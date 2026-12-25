// App-local Capacitor bridge. Included in the generated SceneDelegate target.
import Foundation
import Security
import Capacitor
import AVFoundation
import UIKit
import WebKit
import ImageIO
import UniformTypeIdentifiers
#if DEBUG && targetEnvironment(simulator)
import CoreLocation
#endif

// The switcher can snapshot a window before WebKit delivers visibilitychange.
// Cover this scene synchronously, including any presented app controllers.
// Never capture, blur or retain a copy of the account or replay underneath.
extension SceneDelegate {
    private func coverForSnapshot(_ scene: UIScene) {
        guard let window = window, window.windowScene === scene else { return }
        let cover = runnitSnapshotCover ?? UILabel(frame: window.bounds)
        cover.frame = window.bounds
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.backgroundColor = UIColor(red: 0.016, green: 0.078, blue: 0.153, alpha: 1)
        cover.isOpaque = true
        cover.isUserInteractionEnabled = true
        cover.accessibilityViewIsModal = true
        cover.text = "RUNNIT"
        cover.font = .systemFont(ofSize: 28, weight: .heavy)
        cover.textAlignment = .center
        cover.textColor = .white
        if cover.superview !== window {
            window.addSubview(cover)
            runnitSnapshotCover = cover
        } else {
            window.bringSubviewToFront(cover)
        }
    }

    func sceneWillResignActive(_ scene: UIScene) {
        coverForSnapshot(scene)
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        // A presentation can finish between deactivation and the snapshot.
        coverForSnapshot(scene)
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        guard window?.windowScene === scene else { return }
        runnitSnapshotCover?.removeFromSuperview()
        runnitSnapshotCover = nil
    }
}

// Build 951 stored exactly one byte here. A locked/unreadable file must
// never be mistaken for an uninstall and wipe the shared auth service.
enum RunnitInstallation {
    static func prepare(in folder: URL, reset: () throws -> Void) throws {
        let fm = FileManager.default
        let marker = folder.appendingPathComponent("installation-v1")
        let invalid = CocoaError(.fileReadCorruptFile)
        let directory = try fm.attributesOfItem(atPath: folder.path)
        guard directory[.type] as? FileAttributeType == .typeDirectory else { throw invalid }
        let attributes: [FileAttributeKey: Any]
        do {
            attributes = try fm.attributesOfItem(atPath: marker.path)
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
            // Confirm the parent is still readable. FileManager.fileExists
            // alone returns false on both missing files and access errors.
            guard try !fm.contentsOfDirectory(atPath: folder.path).contains(marker.lastPathComponent)
            else { throw invalid }
            try reset()
            try Data([1]).write(to: marker, options: .atomic)
            return
        }
        guard attributes[.type] as? FileAttributeType == .typeRegular,
              (attributes[.size] as? NSNumber)?.intValue == 1,
              try Data(contentsOf: marker) == Data([1]) else { throw invalid }
    }
}

final class RunnitBridgeViewController: CAPBridgeViewController {
    private func configureAmbientAudio() {
        // Game audio is optional and must obey the hardware Silent switch.
        // Do not activate a recording or background playback audio session.
        do { try AVAudioSession.sharedInstance().setCategory(.ambient, mode: .default) }
        catch { /* Audio configuration must not block the bridge. */ }
    }

    @objc private func mediaServicesWereReset(_ notification: Notification) {
        // The system posts this notification on the main thread. Restore
        // configuration only; never restart playback or activate the session.
        configureAmbientAudio()
    }

    override func capacitorDidLoad() {
        let center = NotificationCenter.default
        // A repeated bridge load must not register the same observer twice.
        center.removeObserver(self, name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
        center.addObserver(self, selector: #selector(mediaServicesWereReset(_:)),
                           name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
        configureAmbientAudio()
        bridge?.registerPluginInstance(RunnitSessionVault())
        bridge?.registerPluginInstance(RunnitSensorProbe())
        bridge?.registerPluginInstance(RunnitTimeCard())
        bridge?.registerPluginInstance(RunnitHaptics())
        #if DEBUG && targetEnvironment(simulator)
        NSLog("RUNNIT_SMOKE bridge registered; nonce %@", RunnitPreviewSmoke.nonce() == nil ? "missing" : "present")
        #endif
    }

    deinit {
        NotificationCenter.default.removeObserver(self, name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
    }
}

@objc(RunnitHaptics)
public final class RunnitHaptics: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RunnitHaptics"
    public let jsName = "RunnitHaptics"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "feedback", returnType: CAPPluginReturnPromise)
    ]
    @MainActor private static var lastImpact: TimeInterval?

    // Optional UI feedback only. The caller owns opt-in and must only send
    // finish after measurement has ended. Never schedule a pulse for GO.
    @objc public func feedback(_ call: CAPPluginCall) {
        let requested = ProcessInfo.processInfo.systemUptime
        guard let options = call.options as? [String: Any], options.count == 2,
              let kind = options["kind"] as? String, let page = options["page"] as? String
        else { call.reject("Invalid feedback"); return }
        let style: UIImpactFeedbackGenerator.FeedbackStyle
        switch (kind, page) {
        case ("preview", "/settings"), ("preview", "/home"), ("preview", "/coach"):
            style = .light
        case ("reaction", "/start"):
            style = .rigid
        case ("finish", "/demo"), ("finish", "/ghost-run"), ("finish", "/map"), ("finish", "/routes"):
            style = .medium
        default:
            call.reject("Invalid feedback")
            return
        }
        DispatchQueue.main.async {
            guard UIApplication.shared.applicationState == .active,
                  let controller = self.bridge?.viewController,
                  let web = self.bridge?.webView, let window = web.window,
                  controller.viewIfLoaded?.window === window, window.isKeyWindow,
                  window.windowScene?.activationState == .foregroundActive,
                  !controller.isBeingPresented, !controller.isBeingDismissed,
                  controller.transitionCoordinator == nil, controller.presentedViewController == nil,
                  !web.isLoading, !web.isHidden, web.alpha > 0, let url = web.url,
                  url.absoluteString.hasPrefix("capacitor://localhost/"),
                  let route = URLComponents(url: url, resolvingAgainstBaseURL: false),
                  route.scheme == "capacitor", route.percentEncodedHost == "localhost",
                  route.port == nil, route.user == nil, route.password == nil,
                  route.fragment == nil, route.percentEncodedPath == page
            else { call.reject("Feedback unavailable"); return }

            // Drop stale or repeated requests across all bridge instances.
            // A busy main queue must never turn feedback into a delayed cue.
            let now = ProcessInfo.processInfo.systemUptime
            guard let probe = self.bridge?.plugin(withName: "RunnitSensorProbe") as? RunnitSensorProbe,
                  !probe.isCollectingSamples,
                  now >= requested, now - requested <= 0.1,
                  Self.lastImpact.map({ now - $0 >= 0.5 }) ?? true
            else { call.reject("Feedback unavailable"); return }
            Self.lastImpact = now
            UIImpactFeedbackGenerator(style: style).impactOccurred()
            call.resolve()
        }
    }
}

@objc(RunnitTimeCard)
public final class RunnitTimeCard: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RunnitTimeCard"
    public let jsName = "RunnitTimeCard"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareStats", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareRoute", returnType: CAPPluginReturnPromise)
    ]
    private static let byteLimit = 6 * 1024 * 1024
    @MainActor private static weak var activeCall: CAPPluginCall?

    // ImageIO may accept trailing bytes or expose only the default frame
    // of an APNG. Require exactly one terminated, non-animated stream.
    private static func singlePNG(_ data: Data) -> Bool {
        guard data.starts(with: [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]) else { return false }
        var offset = 8
        while offset <= data.count - 12 {
            let size = data[offset..<(offset + 4)].reduce(0) { ($0 << 8) | Int($1) }
            guard size <= data.count - offset - 12 else { return false }
            let type = data[(offset + 4)..<(offset + 8)]
            if type.elementsEqual("acTL".utf8) || type.elementsEqual("fcTL".utf8) ||
                type.elementsEqual("fdAT".utf8) { return false }
            if type.elementsEqual("IEND".utf8) { return size == 0 && offset + 12 == data.count }
            offset += 12 + size
        }
        return false
    }

    private static func redraw(_ png: String) -> CGImage? {
        guard let data = Data(base64Encoded: png), data.count <= byteLimit,
              data.base64EncodedString() == png, singlePNG(data),
              let source = CGImageSourceCreateWithData(data as CFData, nil),
              CGImageSourceGetType(source) as String? == UTType.png.identifier,
              CGImageSourceGetCount(source) == 1, CGImageSourceGetStatus(source) == .statusComplete,
              let info = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              info[kCGImagePropertyPixelWidth] as? Int == 1080,
              info[kCGImagePropertyPixelHeight] as? Int == 1080,
              let pixels = CGImageSourceCreateImageAtIndex(source, 0,
                  [kCGImageSourceShouldCacheImmediately: true] as CFDictionary),
              CGImageSourceGetStatusAtIndex(source, 0) == .statusComplete,
              pixels.width == 1080, pixels.height == 1080,
              let space = CGColorSpace(name: CGColorSpace.sRGB),
              let canvas = CGContext(data: nil, width: 1080, height: 1080, bitsPerComponent: 8,
                  bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        else { return nil }
        // Flatten transparency. Only fresh sRGB pixels enter UIKit.
        let bounds = CGRect(x: 0, y: 0, width: 1080, height: 1080)
        canvas.setFillColor(red: 1, green: 1, blue: 1, alpha: 1)
        canvas.fill(bounds)
        canvas.draw(pixels, in: bounds)
        return canvas.makeImage()
    }

    // URL.path can normalise a trailing slash or an encoded separator.
    // Pin the exact bundled route for the whole lifetime of one sheet.
    @MainActor private func cardPath() -> String? {
        guard let url = bridge?.webView?.url, url.scheme == "capacitor", url.host == "localhost",
              url.port == nil, url.user == nil, url.password == nil,
              let parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
        else { return nil }
        let path = parts.percentEncodedPath
        if path == "/routes" {
            guard parts.fragment == nil, let query = parts.percentEncodedQuery,
                  query.range(of: "^run=(local-|shared-)?[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$",
                              options: .regularExpression) != nil else { return nil }
            return path + "?" + query
        }
        guard path == "/ghost-run" || path == "/map" || path == "/stats" else { return nil }
        return path
    }

    @MainActor private func presenter() -> UIViewController? {
        guard UIApplication.shared.applicationState == .active,
              let controller = bridge?.viewController, let window = controller.viewIfLoaded?.window,
              window.isKeyWindow, window.windowScene?.activationState == .foregroundActive,
              !controller.isBeingPresented, !controller.isBeingDismissed,
              controller.transitionCoordinator == nil, controller.presentedViewController == nil
        else { return nil }
        return controller
    }

    @objc public func share(_ call: CAPPluginCall) {
        presentCard(call, source: .race)
    }

    @objc public func shareStats(_ call: CAPPluginCall) {
        presentCard(call, source: .stats)
    }

    @objc public func shareRoute(_ call: CAPPluginCall) {
        presentCard(call, source: .route)
    }

    private enum CardSource: Sendable { case race, stats, route }

    private func presentCard(_ call: CAPPluginCall, source: CardSource) {
        guard let png = call.getString("png"), !png.isEmpty, png.utf8.count <= Self.byteLimit / 3 * 4
        else { call.reject("Invalid time card"); return }
        DispatchQueue.main.async {
            guard Self.activeCall == nil, let path = self.cardPath(),
                  (path == "/stats") == (source == .stats),
                  path.hasPrefix("/routes?run=") == (source == .route), self.presenter() != nil
            else { call.reject("Sharing unavailable"); return }
            Self.activeCall = call
            DispatchQueue.global(qos: .userInitiated).async {
                let image = autoreleasepool { Self.redraw(png) }
                DispatchQueue.main.async {
                    guard let image = image, self.cardPath() == path, let presenter = self.presenter() else {
                        Self.activeCall = nil
                        call.reject("Sharing unavailable")
                        return
                    }
                    let activity = UIActivityViewController(activityItems: [UIImage(cgImage: image)], applicationActivities: nil)
                    activity.excludedActivityTypes = [.saveToCameraRoll]
                    if let popover = activity.popoverPresentationController {
                        let bounds = presenter.view.bounds
                        popover.sourceView = presenter.view
                        popover.sourceRect = CGRect(x: bounds.midX, y: bounds.midY, width: 1, height: 1)
                        popover.permittedArrowDirections = []
                    }
                    activity.completionWithItemsHandler = { _, completed, _, error in
                        DispatchQueue.main.async {
                            guard Self.activeCall === call else { return }
                            Self.activeCall = nil
                            if error != nil || self.cardPath() != path { call.reject("Sharing failed") }
                            else { call.resolve(["completed": completed]) }
                        }
                    }
                    presenter.present(activity, animated: true)
                    if activity.presentingViewController == nil {
                        Self.activeCall = nil
                        call.reject("Sharing unavailable")
                    }
                }
            }
        }
    }
}

@objc(RunnitSessionVault)
public class RunnitSessionVault: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RunnitSessionVault"
    public let jsName = "RunnitSessionVault"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "readSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "previewSmokeComplete", returnType: CAPPluginReturnPromise)
    ]
    private let queue = DispatchQueue(label: "runnit.session.vault")
    private let service = (Bundle.main.bundleIdentifier ?? "runnit.preview") + ".auth.v1"
    private var prepared = false

    private func validKey(_ call: CAPPluginCall) -> String? {
        guard let key = call.getString("key"),
              key.range(of: #"^sb-[a-zA-Z0-9-]{1,100}-auth-token(-code-verifier|-user)?$"#, options: .regularExpression) != nil
        else { call.reject("Invalid auth storage key"); return nil }
        return key
    }
    private func query(_ key: String? = nil) -> [String: Any] {
        var q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrSynchronizable as String: false
        ]
        if let key = key { q[kSecAttrAccount as String] = key }
        return q
    }
    // Keychain may outlive an uninstall. A non-backed-up sandbox marker
    // prevents silently restoring a session from a previous installation.
    private func prepare() throws {
        if prepared { return }
        let fm = FileManager.default
        var folder = try fm.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                appropriateFor: nil, create: true).appendingPathComponent("RunnitAuth", isDirectory: true)
        try fm.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
        try RunnitInstallation.prepare(in: folder) {
            let status = SecItemDelete(query() as CFDictionary)
            guard status == errSecSuccess || status == errSecItemNotFound else {
                throw NSError(domain: "RunnitSessionVault", code: Int(status))
            }
        }
        prepared = true
    }

    @objc public func previewSmokeComplete(_ call: CAPPluginCall) {
        guard let nonce = RunnitPreviewSmoke.nonce() else { call.reject("Preview smoke disabled"); return }
        guard let surface = call.getString("surface") else { call.reject("Unknown preview surface"); return }
        #if DEBUG && targetEnvironment(simulator)
        if let mode = RunnitPreviewSmoke.accountMode {
            DispatchQueue.main.async {
                self.writeAccountMarker(call, mode: mode, surface: surface, nonce: nonce)
            }
            return
        }
        if RunnitPreviewSmoke.upgrade951 && (surface == "intro" || surface == "home") {
            DispatchQueue.main.async {
                guard UIApplication.shared.applicationState == .active,
                      RunnitPreviewSmoke.denialStage == .initial,
                      self.bridge?.webView?.url?.absoluteString == "capacitor://localhost/" + surface
                else { call.reject("Unexpected upgrade surface"); return }
                if surface == "intro" {
                    guard !RunnitPreviewSmoke.upgradeVerified, call.getBool("upgrade951") == true
                    else { call.reject("Missing upgrade readback"); return }
                    RunnitPreviewSmoke.upgradeVerified = true
                } else if !RunnitPreviewSmoke.upgradeVerified {
                    call.reject("Upgrade intro required"); return
                }
                self.writePreviewMarker(call, surface: surface, nonce: nonce)
            }
            return
        }
        if surface == "denied" {
            DispatchQueue.main.async {
                guard RunnitPreviewSmoke.checkDenial, RunnitPreviewSmoke.denialStage == .observed,
                      UIApplication.shared.applicationState == .active,
                      self.bridge?.webView?.url?.absoluteString == "capacitor://localhost/native-sensors",
                      CLLocationManager().authorizationStatus == .denied
                else { call.reject("No simulator denial"); return }
                RunnitPreviewSmoke.denialStage = .finished
                self.writePreviewMarker(call, surface: surface, nonce: nonce)
            }
            return
        }
        #endif
        guard surface == "intro" || surface == "home" else { call.reject("Unknown preview surface"); return }
        writePreviewMarker(call, surface: surface, nonce: nonce)
    }

    #if DEBUG && targetEnvironment(simulator)
    @MainActor private func accountPage(_ surface: String) -> Bool {
        guard UIApplication.shared.applicationState == .active,
              let page = RunnitPreviewSmoke.localPage(bridge?.webView?.url) else { return false }
        if surface == "account-exit" { return true }
        guard page.fragment == nil, page.query == nil || surface == "account-sprint" else { return false }
        switch surface {
        case "account-verify": return page.percentEncodedPath == "/home"
        case "account-home": return page.percentEncodedPath == "/home"
        case "account-sprint": return page.percentEncodedPath == "/races"
        case "account-rankings": return page.percentEncodedPath == "/leaderboard"
        case "account-routes": return page.percentEncodedPath == "/routes"
        case "account-creator": return page.percentEncodedPath == "/runner"
        case "account-profile": return page.percentEncodedPath == "/profile"
        default: return false
        }
    }

    @MainActor private func writeAccountMarker(_ call: CAPPluginCall, mode: String, surface: String, nonce: String) {
        let order = mode == "verify" ? ["account-verify"] :
            ["account-home", "account-sprint", "account-routes", "account-rankings", "account-profile", "account-creator", "account-exit"]
        let step = RunnitPreviewSmoke.accountStep
        guard order.indices.contains(step), order[step] == surface, accountPage(surface)
        else { call.reject("Unexpected account surface"); return }
        // A second bridge instance must not advance a pending capture. Any
        // failure leaves this process closed, even under a WebView reload.
        RunnitPreviewSmoke.accountStep = -1
        do {
            let folder = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask,
                appropriateFor: nil, create: true)
            let prefix = "runnit-smoke-" + nonce + "-" + surface
            let file = folder.appendingPathComponent(prefix + ".json")
            let ack = folder.appendingPathComponent(prefix + ".captured")
            guard !FileManager.default.fileExists(atPath: file.path), !FileManager.default.fileExists(atPath: ack.path)
            else { call.reject("Stale account marker"); return }
            let marker = ["schema": "runnit-ios-account-v1", "nonce": nonce, "surface": surface]
            let data = try JSONSerialization.data(withJSONObject: marker)
            try data.write(to: file, options: .atomic)
            if surface == "account-verify" || surface == "account-exit" {
                RunnitPreviewSmoke.accountStep = step + 1
                call.resolve()
                return
            }
            waitForAccountCapture(call, surface: surface, ack: ack, next: step + 1, remaining: 900)
        } catch { call.reject("Account marker failed") }
    }

    @MainActor private func waitForAccountCapture(_ call: CAPPluginCall, surface: String, ack: URL,
                                                   next: Int, remaining: Int) {
        // simctl may take more than 15 seconds to return after saving
        // the PNG. Keep verifying the frontmost local route until the ack.
        if remaining == 900 { RunnitPreviewSmoke.trace("capture waiting") }
        if remaining == 0 { RunnitPreviewSmoke.trace("capture deadline") }
        guard accountPage(surface) else {
            RunnitPreviewSmoke.trace("capture changed")
            call.reject("Account surface changed")
            return
        }
        if FileManager.default.fileExists(atPath: ack.path) {
            RunnitPreviewSmoke.trace("capture accepted")
            RunnitPreviewSmoke.accountStep = next
            call.resolve()
            return
        }
        guard remaining > 0 else { call.reject("Missing simulator screenshot"); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
            self.waitForAccountCapture(call, surface: surface, ack: ack, next: next, remaining: remaining - 1)
        }
    }
    #endif

    private func writePreviewMarker(_ call: CAPPluginCall, surface: String, nonce: String) {
        do {
            let folder = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask,
                appropriateFor: nil, create: true)
            var marker: [String: Any] = [
                "nonce": nonce, "schema": RunnitPreviewSmoke.checkDenial ? "runnit-ios-smoke-v3" : "runnit-ios-smoke-v2",
                "surface": surface,
                "sensorBridge": true, "vaultRoundTrip": true
            ]
            if RunnitPreviewSmoke.upgrade951 {
                marker["schema"] = "runnit-ios-smoke-v4"
                marker["upgrade951"] = true
            }
            if surface == "denied" { marker["locationAuthorization"] = "denied" }
            let data = try JSONSerialization.data(withJSONObject: marker)
            let prefix = "runnit-smoke-" + nonce + "-" + surface
            try data.write(to: folder.appendingPathComponent(prefix + ".json"), options: .atomic)
            RunnitPreviewSmoke.trace(surface)
            if surface == "intro" || (surface == "home" && RunnitPreviewSmoke.checkDenial) {
                let ack = folder.appendingPathComponent(prefix + ".captured")
                // Keep each screen still until simctl captures it. Never block the main thread.
                DispatchQueue.global(qos: .utility).async {
                    for _ in 0..<900 {
                        if FileManager.default.fileExists(atPath: ack.path) {
                            #if DEBUG && targetEnvironment(simulator)
                            if surface == "home" {
                                DispatchQueue.main.async {
                                    guard RunnitPreviewSmoke.checkDenial, RunnitPreviewSmoke.denialStage == .initial,
                                          UIApplication.shared.applicationState == .active,
                                          self.bridge?.webView?.url?.absoluteString == "capacitor://localhost/home",
                                          CLLocationManager().authorizationStatus == .denied
                                    else { call.reject("Simulator must deny location"); return }
                                    RunnitPreviewSmoke.denialStage = .armed
                                    call.resolve(["checkDeniedLocation": true])
                                }
                                return
                            }
                            #endif
                            call.resolve()
                            return
                        }
                        Thread.sleep(forTimeInterval: 0.1)
                    }
                    call.reject("Missing simulator screenshot")
                }
            } else {
                call.resolve()
            }
        } catch { call.reject("Preview smoke marker failed") }
    }

    @objc public func readSession(_ call: CAPPluginCall) {
        RunnitPreviewSmoke.trace("vault read")
        guard let key = validKey(call) else { return }
        queue.async {
            do { try self.prepare() } catch { RunnitPreviewSmoke.trace("vault prepare failed code \((error as NSError).code) domain \((error as NSError).domain == NSCocoaErrorDomain ? "Cocoa" : (error as NSError).domain == "RunnitSessionVault" ? "Keychain" : "other")"); call.reject("Secure storage unavailable"); return }
            var q = self.query(key)
            q[kSecReturnData as String] = true
            q[kSecMatchLimit as String] = kSecMatchLimitOne
            var raw: CFTypeRef?
            let status = SecItemCopyMatching(q as CFDictionary, &raw)
            if status == errSecItemNotFound { call.resolve(["value": NSNull()]); return }
            guard status == errSecSuccess, let data = raw as? Data,
                  let value = String(data: data, encoding: .utf8) else {
                RunnitPreviewSmoke.trace("vault read failed"); call.reject("Secure storage read failed"); return
            }
            call.resolve(["value": value])
        }
    }
    @objc public func writeSession(_ call: CAPPluginCall) {
        RunnitPreviewSmoke.trace("vault write")
        guard let key = validKey(call) else { return }
        guard let value = call.getString("value"), let data = value.data(using: .utf8),
              data.count <= 262144 else { call.reject("Invalid session value"); return }
        queue.async {
            do { try self.prepare() } catch { RunnitPreviewSmoke.trace("vault prepare failed code \((error as NSError).code) domain \((error as NSError).domain == NSCocoaErrorDomain ? "Cocoa" : (error as NSError).domain == "RunnitSessionVault" ? "Keychain" : "other")"); call.reject("Secure storage unavailable"); return }
            let q = self.query(key)
            let changes: [String: Any] = [
                kSecValueData as String: data,
                kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            ]
            var status = SecItemUpdate(q as CFDictionary, changes as CFDictionary)
            if status == errSecItemNotFound {
                var item = q
                for (name, value) in changes { item[name] = value }
                status = SecItemAdd(item as CFDictionary, nil)
            }
            guard status == errSecSuccess else { RunnitPreviewSmoke.trace("vault write failed"); call.reject("Secure storage write failed"); return }
            call.resolve()
        }
    }
    @objc public func removeSession(_ call: CAPPluginCall) {
        RunnitPreviewSmoke.trace("vault remove")
        guard let key = validKey(call) else { return }
        queue.async {
            do { try self.prepare() } catch { RunnitPreviewSmoke.trace("vault prepare failed code \((error as NSError).code) domain \((error as NSError).domain == NSCocoaErrorDomain ? "Cocoa" : (error as NSError).domain == "RunnitSessionVault" ? "Keychain" : "other")"); call.reject("Secure storage unavailable"); return }
            let status = SecItemDelete(self.query(key) as CFDictionary)
            guard status == errSecSuccess || status == errSecItemNotFound else {
                call.reject("Secure storage removal failed"); return
            }
            call.resolve()
        }
    }
}


// Only the CI-launched, debug simulator preview can create a smoke marker.
enum RunnitPreviewSmoke {
    #if DEBUG && targetEnvironment(simulator)
    enum DenialStage { case initial, armed, observed, finished }
    @MainActor static var denialStage = DenialStage.initial
    @MainActor static var upgradeVerified = false
    @MainActor static var accountStep = 0
    static let accountMode = ProcessInfo.processInfo.environment["RUNNIT_SMOKE_ACCOUNT"]

    static func localPage(_ url: URL?) -> URLComponents? {
        guard let url = url, let page = URLComponents(url: url, resolvingAgainstBaseURL: false),
              page.scheme == "capacitor", page.percentEncodedHost == "localhost",
              page.port == nil, page.user == nil, page.password == nil,
              url.absoluteString == "capacitor://localhost" || url.absoluteString.hasPrefix("capacitor://localhost/")
        else { return nil }
        return page
    }
    #endif
    static var upgrade951: Bool {
        #if DEBUG && targetEnvironment(simulator)
        return checkDenial && ProcessInfo.processInfo.environment["RUNNIT_SMOKE_UPGRADE_951"] == "1"
        #else
        return false
        #endif
    }
    static var checkDenial: Bool {
        #if DEBUG && targetEnvironment(simulator)
        return nonce() != nil && ProcessInfo.processInfo.environment["RUNNIT_SMOKE_DENIED"] == "1"
        #else
        return false
        #endif
    }
    static func trace(_ stage: String) {
        #if DEBUG && targetEnvironment(simulator)
        guard nonce() != nil else { return }
        NSLog("RUNNIT_SMOKE %@", stage)
        #endif
    }
    static func nonce() -> String? {
        #if DEBUG && targetEnvironment(simulator)
        // Any present account flag selects this protocol exclusively. Invalid
        // combinations must not fall through to a guest or upgrade marker.
        if let mode = accountMode {
            let environment = ProcessInfo.processInfo.environment
            guard mode == "verify" || mode == "restore",
                  environment["RUNNIT_SMOKE_DENIED"] == nil,
                  environment["RUNNIT_SMOKE_UPGRADE_951"] == nil else { return nil }
        }
        guard Bundle.main.bundleIdentifier == "app.runnit.ios",
              let value = ProcessInfo.processInfo.environment["RUNNIT_SMOKE_NONCE"],
              value.utf8.count == 32,
              value.range(of: #"^[a-f0-9]{32}$"#, options: .regularExpression) != nil
        else { return nil }
        return value
        #else
        return nil
        #endif
    }
}
