// App-local Capacitor bridge. Included in the generated SceneDelegate target.
import Foundation
import Security
import Capacitor
import AVFoundation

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
        #if DEBUG && targetEnvironment(simulator)
        NSLog("RUNNIT_SMOKE bridge registered; nonce %@", RunnitPreviewSmoke.nonce() == nil ? "missing" : "present")
        #endif
    }

    deinit {
        NotificationCenter.default.removeObserver(self, name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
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
        let marker = folder.appendingPathComponent("installation-v1")
        if !fm.fileExists(atPath: marker.path) {
            let status = SecItemDelete(query() as CFDictionary)
            guard status == errSecSuccess || status == errSecItemNotFound else {
                throw NSError(domain: "RunnitSessionVault", code: Int(status))
            }
            try Data([1]).write(to: marker, options: .atomic)
        }
        prepared = true
    }

    @objc public func previewSmokeComplete(_ call: CAPPluginCall) {
        guard let surface = call.getString("surface"), surface == "intro" || surface == "home"
        else { call.reject("Unknown preview surface"); return }
        guard let nonce = RunnitPreviewSmoke.nonce() else { call.reject("Preview smoke disabled"); return }
        do {
            let folder = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask,
                appropriateFor: nil, create: true)
            let data = try JSONSerialization.data(withJSONObject: [
                "nonce": nonce, "schema": "runnit-ios-smoke-v2", "surface": surface,
                "sensorBridge": true, "vaultRoundTrip": true
            ])
            let prefix = "runnit-smoke-" + nonce + "-" + surface
            try data.write(to: folder.appendingPathComponent(prefix + ".json"), options: .atomic)
            RunnitPreviewSmoke.trace(surface)
            if surface == "intro" {
                let ack = folder.appendingPathComponent(prefix + ".captured")
                // Keep the title still while simctl takes its screenshot. Never block the main thread.
                DispatchQueue.global(qos: .utility).async {
                    for _ in 0..<150 {
                        if FileManager.default.fileExists(atPath: ack.path) { call.resolve(); return }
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
    static func trace(_ stage: String) {
        #if DEBUG && targetEnvironment(simulator)
        guard nonce() != nil else { return }
        NSLog("RUNNIT_SMOKE %@", stage)
        #endif
    }
    static func nonce() -> String? {
        #if DEBUG && targetEnvironment(simulator)
        guard Bundle.main.bundleIdentifier == "app.runnit.ios",
              let value = ProcessInfo.processInfo.environment["RUNNIT_SMOKE_NONCE"],
              value.range(of: #"^[a-f0-9]{32}$"#, options: .regularExpression) != nil
        else { return nil }
        return value
        #else
        return nil
        #endif
    }
}
