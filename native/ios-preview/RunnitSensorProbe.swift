// Foreground-only diagnostic: live bridge reports contain aggregates only.
// Optional orientation samples are attached in native code to a user-initiated local file.
import Foundation
import UIKit
import CoreLocation
import CoreMotion
import Capacitor

@objc(RunnitSensorProbe)
public class RunnitSensorProbe: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "RunnitSensorProbe"
    public let jsName = "RunnitSensorProbe"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startProbe", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readProbe", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "armSprint", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopProbe", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "previewPing", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareDiagnostic", returnType: CAPPluginReturnPromise)
    ]
    private lazy var gps = CLLocationManager()
    private let motion = CMMotionManager()
    private var timer: Timer?
    private var fusionWatchdog: Timer?
    private var runID: String?
    private var started = 0.0
    private var startedWall = Date.distantPast
    private var elapsed = 0.0
    private var status = "idle"
    // Read on the same queue that starts and retires capture. The feedback
    // bridge must drop even a result pulse while native motion is active.
    @MainActor var isCollectingSamples: Bool { status == "running" }
    private var fixes = 0
    private var rejected = 0
    private var accuracy: Double?
    private var motionSamples = 0
    private var motionGaps = 0
    private var lastMotion: Double?
    private var motionAvailable = false
    private var observer: NSObjectProtocol?
    private var sceneObserver: NSObjectProtocol?
    private var latestGoodFix: CLLocation?
    private var latestFixTimestamp: Date?
    private var sprintAnchor: CLLocation?
    private var sprintPrevious: CLLocation?
    private var sprintStart: Date?
    private var sprintUptime: Double?
    // Relative to probe start; survives terminal cleanup of the active GO clock.
    private var sprintStartOffsetMs: Double?
    private var sprint: RunnitSprintEstimator?
    private var motionCapture = RunnitMotionCapture()
    private var orientationRequested = false
    private var finalOrientation: RunnitOrientationTrace?
    private var ballistic = RunnitBallisticCapture()
    private var fairPlayGPSPrevious: CLLocation?
    private var fairPlayDisplacementContradictionTime: Double?
    private var finalFairPlay: RunnitFairPlayAssessment?
    private var finalMotionFairPlay: (stride: RunnitFairPlayEvidence, transport: RunnitTransportEvidence)?
    private var finalBallistic: (detected: Bool?, rotation: Bool)?
    private var fusion: RunnitNativeFusion?
    private var finalFusion: [String: Any]?
    private var fusionPlane: RunnitLocalPlane?
    private var trueNorthFrame = false
    private var magneticQualityReady = false
    private var fusionPermissionLost = false
    private var stationaryEvidence = RunnitStationaryEvidence()
    private var stationaryBias = RunnitStationaryBias()
    private var sprintBias: (east: Double, north: Double)?
    private var finalMotion: RunnitMotionSummary?

    // Dedicated sandbox namespace for both diagnostic modes. Swift initializes
    // this static property once per process, not once per bridge instance.
    private static let diagnosticExportRoot: URL? = {
        let manager = FileManager.default
        let root = manager.temporaryDirectory.appendingPathComponent("runnit-diagnostic-exports-v1", isDirectory: true)
        do {
            if manager.fileExists(atPath: root.path) {
                try manager.removeItem(at: root)
            }
            return root
        } catch {
            // Do not create another export when old diagnostic cleanup failed.
            return nil
        }
    }()

    public override func load() {
        // Retire files left behind by a previous process before any new share.
        _ = Self.diagnosticExportRoot
        observer = NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification,
            object: nil, queue: .main) { [weak self] _ in
                self?.finish("interrupted"); self?.finalOrientation = nil
                self?.diagnosticGeneration = UUID()
            }
        // UIScene can deactivate without the legacy application callback.
        // Conservative: stop for any scene deactivation, never continue capture.
        sceneObserver = NotificationCenter.default.addObserver(forName: UIScene.willDeactivateNotification,
            object: nil, queue: .main) { [weak self] _ in
                self?.finish("interrupted"); self?.finalOrientation = nil
                self?.diagnosticGeneration = UUID()
            }
    }
    deinit {
        if let observer = observer { NotificationCenter.default.removeObserver(observer) }
        if let sceneObserver = sceneObserver { NotificationCenter.default.removeObserver(sceneObserver) }
        timer?.invalidate()
        motion.stopDeviceMotionUpdates()
    }
    private func motionSummary() -> RunnitMotionSummary {
        let start = sprintUptime ?? started
        let end = sprintUptime.flatMap { t in sprint?.finishSeconds.map { t + $0 } }
            ?? min(started + 30, started + elapsed)
        return motionCapture.summarize(from: start, through: end)
    }
    private func fusionSummary(_ fusion: RunnitNativeFusion, failed: Bool, finishTime: Double? = nil) -> [String: Any] {
        let predicted = fusion.timeline.predictedState()
        // Use the state captured before a later GPS correction, when available.
        // Never reconstruct a missing snapshot by rewinding the filter.
        let snapshot = finishTime == nil ? predicted : fusion.finishState(at: finishTime!)
        let filter = snapshot ?? (finishTime == nil ? fusion.timeline.filter : nil)
        let now = ProcessInfo.processInfo.systemUptime
        let stale = fusion.accepted > 0 && !fusion.isGPSFresh(at: now)
        let unusable = failed || fusion.failed || predicted == nil || stale || !fusion.isMotionFresh(at: now)
        var summary: [String: Any] = ["accepted": fusion.accepted, "failed": unusable]
        if !unusable, let state = snapshot, fusion.accepted > 0, let go = sprintUptime {
            summary["distanceM"] = state.distanceM
            summary["speedMps"] = state.speedMps
            summary["stateOffsetMs"] = (state.time - go) * 1000
        }
        let quality: RunnitCrossingQuality = unusable ? .invalid : fusion.crossingQuality(at: now)
        summary["crossingQuality"] = quality.rawValue
        if quality == .lowUncertainty || quality == .elevatedUncertainty,
           let crossing = fusion.timeline.correctedCrossing, let uncertainty = fusion.timeline.crossingUncertainty {
            summary["crossingSeconds"] = crossing
            summary["crossingUncertaintySeconds"] = uncertainty
        }
        if let value = filter?.positionUncertaintyM { summary["positionUncertaintyM"] = value }
        if let value = filter?.velocityUncertaintyMps { summary["velocityUncertaintyMps"] = value }
        if let age = fusion.gpsAge(at: now) { summary["gpsAgeSeconds"] = age }
        return summary
    }
    private func retainFusionFailure() {
        if let fusion = fusion { finalFusion = fusionSummary(fusion, failed: true) }
    }
    private func checkFusionWatchdog() {
        guard status == "running" else { return }
        let now = ProcessInfo.processInfo.systemUptime
        // Check the existing wall/uptime contract even when GPS is silent
        // or no experimental fusion could be initialized.
        let start = sprintStart ?? startedWall
        let go = sprintUptime ?? started
        if abs(Date().timeIntervalSince(start) - (now - go)) > 1 {
            sprint?.invalidate()
            accuracy = nil
            finish("sensor-error")
            return
        }
        guard let fusion = fusion, sprintUptime != nil else { return }
        guard !fusion.failed, let gpsAge = fusion.gpsAge(at: now),
              gpsAge <= 3, fusion.isMotionFresh(at: now) else {
            retainFusionFailure()
            self.fusion = nil; fusionPlane = nil
            return
        }
    }
    private func report() -> [String: Any] {
        checkFusionWatchdog()
        var result: [String: Any] = [
            "runId": runID ?? "", "status": status,
            "elapsedMs": min(30000, max(0, elapsed * 1000)),
            "gpsFixes": fixes, "rejectedFixes": rejected,
            "motionSamples": motionSamples, "motionGaps": motionGaps,
            "motionAvailable": motionAvailable
        ]
        if let accuracy = accuracy { result["accuracyM"] = accuracy }
        else { result["accuracyM"] = NSNull() }
        if let sprint = sprint {
            var metrics: [String: Any] = ["targetM": sprint.targetM, "distanceM": sprint.distanceM,
                "accepted": sprint.accepted, "rejected": sprint.rejected, "invalid": sprint.invalid]
            if let offset = sprintStartOffsetMs { metrics["startOffsetMs"] = offset }
            if let time = sprint.finishSeconds { metrics["finishMs"] = time * 1000 }
            else { metrics["finishMs"] = NSNull() }
            result["sprint"] = metrics
        }
        let summary = finalMotion ?? motionSummary()
        var motionMetrics: [String: Any] = ["candidates": summary.candidates, "samples": summary.samples,
            "gaps": summary.gaps, "coverage": summary.coverage, "state": summary.state,
            "window": sprint == nil ? "probe" : "sprint"]
        if let cadence = summary.cadence { motionMetrics["cadenceSpm"] = cadence }
        else { motionMetrics["cadenceSpm"] = NSNull() }
        result["motionAnalysis"] = motionMetrics
        if let fusion = fusion {
            result["experimentalFusion"] = fusionSummary(fusion, failed: false)
        }
        if fusion == nil, let finalFusion = finalFusion { result["experimentalFusion"] = finalFusion }
        if status == "completed", let sprint = sprint, !sprint.invalid, sprint.finishSeconds != nil,
           let assessment = finalFairPlay {
            result["experimentalFairPlay"] = assessment.rawValue
        }
        return result
    }
    private func finish(_ reason: String) {
        guard status == "running" else { return }
        elapsed = ProcessInfo.processInfo.systemUptime - started
        status = reason
        finalMotion = motionSummary()
        // Freeze the same diagnostic validity decision before evaluating FairPlay.
        if let fusion = fusion {
            let finishTime = sprintUptime.flatMap { go in sprint?.finishSeconds.map { go + $0 } }
            let incomplete = finishTime.map { !fusion.hasCoverage(through: $0) } ?? false
            finalFusion = fusionSummary(fusion, failed: reason != "completed" || incomplete, finishTime: finishTime)
        }
        let usableFusion = finalFusion?["failed"] as? Bool == false ? fusion : nil
        if reason == "completed", let go = sprintUptime, let crossing = sprint?.finishSeconds,
           let fusion = usableFusion {
            let end = go + crossing
            let start = max(go, end - 6)
            finalMotionFairPlay = RunnitMotionFairPlayWindow.evaluate(from: start, through: end,
                speeds: fusion.timeline.fairPlayMotionSpeeds, motion: motionCapture.summarize(from: start, through: end, fullWindowCadence: true))
        } else { finalMotionFairPlay = nil }
        // Freeze optional detail before clearing the existing capture. Native
        // arm/crossing are a separate clock/window from the Web race.
        if orientationRequested, reason == "completed" || reason == "stopped",
           let go = sprintUptime, sprint?.invalid == false {
            let end = sprint?.finishSeconds.map { go + $0 } ?? min(started + 30, started + elapsed)
            finalOrientation = motionCapture.orientationTrace(from: go, through: end, trueNorth: trueNorthFrame)
        } else { finalOrientation = nil }
        orientationRequested = false
        motionCapture = RunnitMotionCapture()
        if let go = sprintUptime, let crossing = sprint?.finishSeconds, reason == "completed" {
            finalBallistic = ballistic.summarize(from: go, through: go + crossing)
        } else { finalBallistic = nil }
        if reason == "completed", let go = sprintUptime, let crossing = sprint?.finishSeconds {
            let samples = usableFusion?.timeline.fairPlaySamples ?? []
            finalFairPlay = RunnitFairPlayRaceSummary.evaluate(from: go, through: go + crossing,
                samples: samples, displacementContradictionTime: fairPlayDisplacementContradictionTime,
                stride: finalMotionFairPlay?.stride ?? .insufficient,
                transport: finalMotionFairPlay?.transport ?? .insufficient,
                ballistic: finalBallistic?.detected)
        } else { finalFairPlay = nil }
        ballistic = RunnitBallisticCapture()
        stationaryBias = RunnitStationaryBias(); sprintBias = nil
        stationaryEvidence = RunnitStationaryEvidence()
        fusion = nil; fusionPlane = nil
        timer?.invalidate(); timer = nil
        fusionWatchdog?.invalidate(); fusionWatchdog = nil
        fairPlayGPSPrevious = nil
        gps.stopUpdatingLocation()
        motion.stopDeviceMotionUpdates()
        latestGoodFix = nil; latestFixTimestamp = nil; sprintAnchor = nil; sprintPrevious = nil
        sprintStart = nil; sprintUptime = nil
    }
    // A quick background/foreground round trip also retires a file still being prepared.
    private var diagnosticGeneration = UUID()

    @MainActor private func diagnosticPresenter() -> UIViewController? {
        guard UIApplication.shared.applicationState == .active,
              let presenter = bridge?.viewController,
              let window = presenter.viewIfLoaded?.window,
              window.isKeyWindow, window.windowScene?.activationState == .foregroundActive,
              !presenter.isBeingPresented, !presenter.isBeingDismissed,
              presenter.transitionCoordinator == nil,
              presenter.presentedViewController == nil else { return nil }
        return presenter
    }

    // Ghost and duel share one presentation slot across bridge instances.
    // Only the owning call may clean up and settle, even if UIKit replies late.
    @MainActor private static weak var activeDiagnosticCall: CAPPluginCall?
    @MainActor private static var pendingDiagnosticCleanup: URL?
    @MainActor private static func clearDiagnosticDirectory(_ directory: URL) -> Bool {
        do {
            try FileManager.default.removeItem(at: directory)
        } catch let error as CocoaError where error.code == .fileNoSuchFile {
            // iOS may already have removed this temporary directory.
        } catch {
            pendingDiagnosticCleanup = directory
            return false
        }
        pendingDiagnosticCleanup = nil
        return true
    }

    @MainActor private static func finishDiagnosticShare(_ call: CAPPluginCall, directory: URL, failure: String?) {
        guard activeDiagnosticCall === call else { return }
        let removed = clearDiagnosticDirectory(directory)
        activeDiagnosticCall = nil
        guard removed else {
            call.reject("Diagnostic cleanup pending", "RUNNIT_DIAGNOSTIC_CLEANUP")
            return
        }
        if let failure = failure { call.reject(failure) }
        else { call.resolve() }
    }

    // User-initiated local file sharing; no network or sensor state changes.
    @objc public func shareDiagnostic(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), let filename = call.getString("filename"),
              ["runnit-ghost-run-50m.json", "runnit-ghost-run-60m.json", "runnit-ghost-run-100m.json",
               "runnit-duel-run-50m.json", "runnit-duel-run-60m.json", "runnit-duel-run-100m.json"].contains(filename),
              let data = json.data(using: .utf8), !data.isEmpty, data.count <= 16 * 1024 * 1024 else {
            call.reject("Invalid diagnostic file")
            return
        }
        DispatchQueue.main.async {
            guard Self.activeDiagnosticCall == nil,
                  let presenter = self.diagnosticPresenter(),
                  let page = self.bridge?.webView?.url else {
                call.reject("Share sheet unavailable")
                return
            }
            if let pending = Self.pendingDiagnosticCleanup, !Self.clearDiagnosticDirectory(pending) {
                call.reject("Diagnostic cleanup pending", "RUNNIT_DIAGNOSTIC_CLEANUP")
                return
            }
            guard let root = Self.diagnosticExportRoot else {
                call.reject("Could not prepare diagnostic file")
                return
            }
            let directory = root.appendingPathComponent(UUID().uuidString, isDirectory: true)
            let file = directory.appendingPathComponent(filename)
            let generation = self.diagnosticGeneration
            let runID = self.runID
            let attachment: RunnitDiagnosticAttachment?
            if let id = call.getString("nativeRunId"), id == self.runID,
               self.status == "completed" || self.status == "stopped",
               let nativeTarget = self.sprint?.targetM,
               let target = RunnitOrientationTrace.localGhostTarget(nativeTarget, filename: filename),
               let trace = self.finalOrientation {
                attachment = RunnitDiagnosticAttachment(trace: trace, target: target, status: self.status,
                    elapsedMs: min(30000, max(0, self.elapsed * 1000)), armOffsetMs: self.sprintStartOffsetMs)
            } else {
                attachment = nil
            }

            // Reserve before leaving main. Only immutable snapshots enter the encoder.
            Self.activeDiagnosticCall = call
            DispatchQueue.global(qos: .userInitiated).async {
                do {
                    try autoreleasepool {
                        let output = attachment?.addingOrientation(to: data) ?? data
                        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true, attributes: nil)
                        try output.write(to: file, options: [.atomic, .completeFileProtection])
                    }
                } catch {
                    DispatchQueue.main.async {
                        Self.finishDiagnosticShare(call, directory: directory, failure: "Could not prepare diagnostic file")
                    }
                    return
                }
                DispatchQueue.main.async {
                    guard Self.activeDiagnosticCall === call,
                          generation == self.diagnosticGeneration, self.runID == runID,
                          attachment == nil || self.finalOrientation != nil,
                          self.bridge?.webView?.url == page, self.diagnosticPresenter() === presenter else {
                        Self.finishDiagnosticShare(call, directory: directory, failure: "Share sheet unavailable")
                        return
                    }
                    self.presentDiagnostic(file, directory: directory, presenter: presenter, call: call)
                }
            }
        }
    }

    @MainActor private func presentDiagnostic(_ file: URL, directory: URL, presenter: UIViewController, call: CAPPluginCall) {
        let activity = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        if let popover = activity.popoverPresentationController {
            popover.sourceView = presenter.view
            popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 1, height: 1)
            popover.permittedArrowDirections = []
        }
        activity.completionWithItemsHandler = { _, _, _, error in
            DispatchQueue.main.async {
                Self.finishDiagnosticShare(call, directory: directory, failure: error == nil ? nil : "Diagnostic sharing failed")
            }
        }
        presenter.present(activity, animated: true)
        // A refused presentation has no completion callback. A visible
        // sheet, including a slow share, remains owned until completion.
        if activity.presentingViewController == nil {
            activity.completionWithItemsHandler = nil
            Self.finishDiagnosticShare(call, directory: directory, failure: "Share sheet unavailable")
        }
    }

    @objc public func previewPing(_ call: CAPPluginCall) {
        RunnitPreviewSmoke.trace("sensor ping")
        guard RunnitPreviewSmoke.nonce() != nil else { call.reject("Preview smoke disabled"); return }
        // Intentionally do not access CLLocationManager or motion permissions.
        #if DEBUG && targetEnvironment(simulator)
        if let mode = RunnitPreviewSmoke.accountMode {
            DispatchQueue.main.async {
                guard RunnitPreviewSmoke.localPage(self.bridge?.webView?.url) != nil
                else { call.reject("Local preview required"); return }
                call.resolve(["ready": false, "account": mode])
            }
            return
        }
        #endif
        if RunnitPreviewSmoke.upgrade951 {
            call.resolve(["ready": true, "upgrade951": true])
            return
        }
        call.resolve(["ready": true])
    }

    @objc public func startProbe(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard UIApplication.shared.applicationState == .active else {
                call.reject("Probe requires foreground"); return
            }
            guard self.status != "running" else { call.reject("Probe already running"); return }
            self.gps.delegate = self
            let authorization = self.gps.authorizationStatus
            #if DEBUG && targetEnvironment(simulator)
            // The offline CI action must take the ordinary denial branch.
            // Check the same snapshot the switch consumes, before any request
            // or capture. Undetermined, restricted and granted all fail.
            if RunnitPreviewSmoke.checkDenial {
                guard RunnitPreviewSmoke.denialStage == .armed, authorization == .denied,
                      self.bridge?.webView?.url?.absoluteString == "capacitor://localhost/native-sensors",
                      self.runID == nil, call.getString("permissionMode") == nil
                else { call.reject("Expected simulator denial"); return }
                RunnitPreviewSmoke.denialStage = .observed
            }
            #endif
            switch authorization {
            case .notDetermined:
                if call.getString("permissionMode") == "passive" {
                    call.resolve(["status": "permission-denied"]); return
                }
                self.gps.requestWhenInUseAuthorization()
                call.resolve(["status": "permission-requested"]); return
            case .authorizedAlways, .authorizedWhenInUse: break
            default: call.resolve(["status": "permission-denied"]); return
            }
            self.runID = UUID().uuidString.lowercased()
            let currentID = self.runID
            self.started = ProcessInfo.processInfo.systemUptime
            self.startedWall = Date()
            self.elapsed = 0; self.fixes = 0; self.rejected = 0; self.accuracy = nil
            self.motionSamples = 0; self.motionGaps = 0; self.lastMotion = nil
            self.motionCapture = RunnitMotionCapture(); self.finalMotion = nil
            self.finalOrientation = nil
            self.orientationRequested = call.getString("orientationTrace") == "local-export"
            self.ballistic = RunnitBallisticCapture(); self.finalBallistic = nil
            self.stationaryBias = RunnitStationaryBias(); self.sprintBias = nil
            self.stationaryEvidence = RunnitStationaryEvidence()
            self.latestGoodFix = nil; self.latestFixTimestamp = nil; self.sprintAnchor = nil; self.sprintPrevious = nil
            self.sprintStart = nil; self.sprintUptime = nil; self.sprint = nil
            self.sprintStartOffsetMs = nil
            self.fairPlayGPSPrevious = nil; self.fairPlayDisplacementContradictionTime = nil
            self.finalFairPlay = nil
            self.finalMotionFairPlay = nil
            self.finalFusion = nil
            self.fusion = nil; self.fusionPlane = nil
            self.fusionPermissionLost = false
            self.magneticQualityReady = false
            self.trueNorthFrame = CMMotionManager.availableAttitudeReferenceFrames().contains(.xTrueNorthZVertical)
                && self.gps.accuracyAuthorization == .fullAccuracy
            self.motionAvailable = self.motion.isDeviceMotionAvailable
            self.status = "running"
            self.gps.desiredAccuracy = kCLLocationAccuracyBestForNavigation
            self.gps.activityType = .fitness
            self.gps.pausesLocationUpdatesAutomatically = false
            self.gps.distanceFilter = kCLDistanceFilterNone
            self.gps.allowsBackgroundLocationUpdates = false
            self.gps.startUpdatingLocation()
            if self.motionAvailable {
                self.motion.deviceMotionUpdateInterval = 0.02
                self.motion.startDeviceMotionUpdates(using: self.trueNorthFrame ? .xTrueNorthZVertical : .xArbitraryZVertical, to: .main) { [weak self] data, error in
                    guard let self = self, self.status == "running", self.runID == currentID else { return }
                    if ProcessInfo.processInfo.systemUptime - self.started >= 30 { self.finish("completed"); return }
                    if error != nil { self.finish("sensor-error"); return }
                    guard let data = data, data.timestamp.isFinite, data.timestamp >= self.started,
                          data.timestamp <= ProcessInfo.processInfo.systemUptime else { return }
                    if let prior = self.lastMotion {
                        guard data.timestamp > prior else { return }
                        if data.timestamp - prior > 0.25 { self.motionGaps += 1 }
                    }
                    self.lastMotion = data.timestamp
                    self.motionSamples += 1
                    // Core Motion userAcceleration is in g; convert to m/s².
                    let a = data.userAcceleration
                    let magnitude = sqrt(a.x*a.x + a.y*a.y + a.z*a.z) * 9.80665
                    var orientation: RunnitMotionOrientation?
                    if self.orientationRequested, let go = self.sprintUptime, data.timestamp >= go {
                        let g = data.gravity
                        let rate = data.rotationRate
                        let m = data.attitude.rotationMatrix
                        orientation = RunnitMotionOrientation(
                            acceleration: [a.x * 9.80665, a.y * 9.80665, a.z * 9.80665],
                            gravity: [g.x * 9.80665, g.y * 9.80665, g.z * 9.80665],
                            rotationRate: [rate.x, rate.y, rate.z],
                            matrix: [m.m11,m.m12,m.m13,m.m21,m.m22,m.m23,m.m31,m.m32,m.m33])
                    }
                    self.motionCapture.push(time: data.timestamp, magnitude: magnitude, orientation: orientation)
                    if let go = self.sprintUptime, data.timestamp > go {
                        let g = data.gravity
                        let rate = data.rotationRate
                        let force = hypot(hypot(a.x + g.x, a.y + g.y), a.z + g.z) * 9.80665
                        self.ballistic.push(time: data.timestamp, specificForce: force,
                            rotationRate: hypot(hypot(rate.x, rate.y), rate.z))
                    }
                    if self.gps.accuracyAuthorization != .fullAccuracy { self.disableFusionForPermissionLoss() }
                    let magneticReady = data.magneticField.accuracy == .high || data.magneticField.accuracy == .medium
                    let latePreparation = self.sprintUptime.map { data.timestamp <= $0 } ?? false
                    // A queued pre-GO observation cannot become active fusion input.
                    // It may, however, disprove the rest/frame assumption at GO.
                    let rate = data.rotationRate
                    let contradictsRest = latePreparation && !RunnitStationaryEvidence.supportsRest(
                        magnitude: magnitude, rotation: hypot(hypot(rate.x, rate.y), rate.z))
                    if !magneticReady || contradictsRest {
                        self.retainFusionFailure(); self.fusion = nil; self.fusionPlane = nil
                    }
                    if latePreparation { return }
                    self.magneticQualityReady = magneticReady
                    if self.sprint == nil {
                        let rate = data.rotationRate
                        self.stationaryEvidence.motion(time: data.timestamp, magnitude: magnitude,
                            rotation: hypot(hypot(rate.x, rate.y), rate.z))
                        if self.trueNorthFrame, self.magneticQualityReady, !self.fusionPermissionLost {
                            let m = data.attitude.rotationMatrix
                            let rotation = data.rotationRate
                            if let p = RunnitEarthAcceleration.project(x: a.x, y: a.y, z: a.z,
                                matrix: [m.m11,m.m12,m.m13,m.m21,m.m22,m.m23,m.m31,m.m32,m.m33]) {
                                self.stationaryBias.push(time: data.timestamp, east: p.east, north: p.north,
                                    rotation: hypot(hypot(rotation.x, rotation.y), rotation.z), magnitude: magnitude)
                            } else { self.stationaryBias = RunnitStationaryBias() }
                        } else { self.stationaryBias = RunnitStationaryBias() }
                    }
                    if self.trueNorthFrame, self.fusion != nil, data.timestamp > (self.sprintUptime ?? .infinity) {
                        let m = data.attitude.rotationMatrix
                        if let p = RunnitEarthAcceleration.project(x: a.x, y: a.y, z: a.z,
                            matrix: [m.m11,m.m12,m.m13,m.m21,m.m22,m.m23,m.m31,m.m32,m.m33]) {
                            self.fusion?.push(.init(time: data.timestamp, east: p.east - (self.sprintBias?.east ?? 0), north: p.north - (self.sprintBias?.north ?? 0)))
                        } else { self.retainFusionFailure(); self.fusion = nil; self.fusionPlane = nil }
                    }
                }
            }
            let deadline = Timer(timeInterval: 30, repeats: false) { [weak self] _ in
                guard let self = self, self.status == "running", self.runID == currentID else { return }
                self.finish("completed")
            }
            self.timer = deadline
            RunLoop.main.add(deadline, forMode: .common)
            let watchdog = Timer(timeInterval: 0.1, repeats: true) { [weak self] _ in
                guard let self = self, self.status == "running", self.runID == currentID else { return }
                self.checkFusionWatchdog()
            }
            self.fusionWatchdog = watchdog
            RunLoop.main.add(watchdog, forMode: .common)
            call.resolve(self.report())
        }
    }
    @objc public func armSprint(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let id = call.getString("runId"), id == self.runID,
                  self.status == "running", self.sprint == nil,
                  UIApplication.shared.applicationState == .active,
                  let raw = call.getString("targetM"), let target = Int(raw),
                  let fix = self.latestGoodFix else { call.reject("Sprint not ready"); return }
            let now = Date()
            let uptime = ProcessInfo.processInfo.systemUptime
            let age = now.timeIntervalSince(fix.timestamp)
            guard age >= 0, age <= 3, uptime - self.started <= 15,
                  abs(now.timeIntervalSince(self.startedWall) - (uptime - self.started)) <= 1,
                  let estimator = RunnitSprintEstimator(targetM: target, anchorSeconds: -age)
            else { call.reject("Fresh GPS fix and remaining test time required"); return }
            let stationaryAtGO = self.stationaryEvidence.confirmed(at: uptime)
            self.sprintBias = stationaryAtGO ? self.stationaryBias.estimate(at: uptime) : nil
            self.stationaryBias = RunnitStationaryBias()
            self.sprint = estimator
            self.sprintAnchor = fix; self.sprintPrevious = fix
            self.elapsed = uptime - self.started
            self.sprintStartOffsetMs = self.elapsed * 1000
            self.sprintStart = now; self.sprintUptime = uptime
            self.ballistic = RunnitBallisticCapture()
            self.fairPlayGPSPrevious = nil
            self.fairPlayDisplacementContradictionTime = nil
            // Only initialize diagnostic fusion with a recent anchor and independently confirmed rest.
            if age <= 1, stationaryAtGO, self.trueNorthFrame, !self.fusionPermissionLost, self.gps.accuracyAuthorization == .fullAccuracy, self.motionAvailable, self.magneticQualityReady,
               let plane = RunnitLocalPlane(latitude: fix.coordinate.latitude, longitude: fix.coordinate.longitude),
               let goAccuracy = RunnitKalmanPlane.goAnchorAccuracy(accuracyM: fix.horizontalAccuracy, age: age),
               var filter = RunnitKalmanPlane(time: uptime, accuracyM: goAccuracy) {
                _ = filter.observeStationary(at: uptime)
                self.fusionPlane = plane
                self.fusion = RunnitNativeFusion(filter: filter, targetM: target)
            }
            self.stationaryEvidence = RunnitStationaryEvidence()
            call.resolve(self.report())
        }
    }
    @objc public func readProbe(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let id = call.getString("runId"), id == self.runID else {
                call.reject("Unknown probe"); return
            }
            if self.status == "running" {
                self.elapsed = ProcessInfo.processInfo.systemUptime - self.started
                if self.elapsed >= 30 { self.finish("completed") }
            }
            call.resolve(self.report())
        }
    }
    @objc public func stopProbe(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let id = call.getString("runId"), id == self.runID else {
                call.reject("Unknown probe"); return
            }
            let discardOrientation = call.getString("orientationTrace") == "discard"
            if discardOrientation { self.orientationRequested = false }
            self.finish("stopped")
            if discardOrientation { self.finalOrientation = nil }
            call.resolve(self.report())
        }
    }
    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard status == "running" else { return }
        if manager.accuracyAuthorization != .fullAccuracy { disableFusionForPermissionLoss() }
        if ProcessInfo.processInfo.systemUptime - started >= 30 { finish("completed"); return }
        // Validate the preparation clock before any fix can change readiness.
        // Active capture retains its existing GO clock and fusion policy.
        if sprint == nil { checkFusionWatchdog() }
        guard status == "running" else { return }
        for fix in locations {
            let age = Date().timeIntervalSince(fix.timestamp)
            guard fix.timestamp >= startedWall, age >= 0, age <= 3,
                  fix.horizontalAccuracy.isFinite, fix.horizontalAccuracy >= 0 else {
                rejected += 1; continue
            }
            // In preparation and after GO, a duplicate or older fix cannot
            // invalidate newer stationary, fusion or FairPlay evidence.
            if let latest = latestFixTimestamp, fix.timestamp <= latest {
                rejected += 1; continue
            }
            if sprint == nil {
                if manager.accuracyAuthorization == .fullAccuracy, fix.horizontalAccuracy <= 15,
                   CLLocationCoordinate2DIsValid(fix.coordinate) {
                    stationaryEvidence.gps(time: started + fix.timestamp.timeIntervalSince(startedWall),
                        speed: fix.speed, accuracy: fix.speedAccuracy)
                } else { stationaryEvidence = RunnitStationaryEvidence() }
            }
            fixes += 1
            accuracy = fix.horizontalAccuracy
            if latestFixTimestamp.map({ fix.timestamp > $0 }) ?? true {
                latestFixTimestamp = fix.timestamp
                latestGoodFix = fix.horizontalAccuracy <= 15 && CLLocationCoordinate2DIsValid(fix.coordinate) ? fix : nil
            }
            if var measurement = sprint, let anchor = sprintAnchor, let previous = sprintPrevious,
               let start = sprintStart, let uptime = sprintUptime, measurement.finishSeconds == nil, !measurement.invalid {
                if abs(Date().timeIntervalSince(start) - (ProcessInfo.processInfo.systemUptime - uptime)) > 1 {
                    measurement.invalidate(); sprint = measurement; finish("sensor-error"); return
                }
                // Core Location distances require valid coordinates. Preserve
                // the existing fusion failure and break the FairPlay segment.
                guard CLLocationCoordinate2DIsValid(fix.coordinate) else {
                    rejected += 1
                    fairPlayGPSPrevious = nil
                    retainFusionFailure(); fusion = nil; fusionPlane = nil
                    continue
                }
                let seconds = fix.timestamp.timeIntervalSince(start)
                // A late preparation fix cannot correct the post-GO filter,
                // but it can contradict the rest assumption used at arm.
                if seconds <= 0, fusion != nil,
                   (fix.horizontalAccuracy > 15 || !RunnitStationaryEvidence.supportsGPSRest(speed: fix.speed, accuracy: fix.speedAccuracy)) {
                    retainFusionFailure(); fusion = nil; fusionPlane = nil
                }
                let accepted = measurement.accept(seconds: seconds,
                    displacementM: fix.distance(from: anchor), segmentM: fix.distance(from: previous),
                    accuracyM: fix.horizontalAccuracy)
                // Publish the candidate before this fix can advance the fusion.
                fusion?.setFinishCandidate(measurement.crossing.map { uptime + $0 })
                if seconds > 0, let plane = fusionPlane, gps.accuracyAuthorization == .fullAccuracy,
                   let p = plane.project(latitude: fix.coordinate.latitude, longitude: fix.coordinate.longitude) {
                    let velocity: RunnitGPSVelocity? = {
                        guard RunnitGPSVelocity.isValid(speed: fix.speed, speedAccuracy: fix.speedAccuracy, course: fix.course, courseAccuracy: fix.courseAccuracy) else { return nil }
                        return RunnitGPSVelocity(speed: fix.speed, speedAccuracy: fix.speedAccuracy,
                            course: fix.course, courseAccuracy: fix.courseAccuracy)
                    }()
                    fusion?.observe(time: uptime + seconds,
                        east: p.east, north: p.north, accuracy: fix.horizontalAccuracy, velocity: velocity)
                } else if seconds > 0 { retainFusionFailure(); fusion = nil; fusionPlane = nil }
                sprint = measurement
                // Only compare complete post-GO segments before the interpolated finish.
                if !fusionPermissionLost, manager.accuracyAuthorization == .fullAccuracy, seconds > 0,
                   seconds <= (measurement.finishSeconds ?? .infinity),
                   CLLocationCoordinate2DIsValid(fix.coordinate), fix.horizontalAccuracy <= 5 {
                    if let prior = fairPlayGPSPrevious, fix.timestamp > prior.timestamp {
                        let evidence = RunnitFairPlayEvidence.displacementEvidence(
                            distance: fix.distance(from: prior), startAccuracy: prior.horizontalAccuracy,
                            endAccuracy: fix.horizontalAccuracy, interval: fix.timestamp.timeIntervalSince(prior.timestamp))
                        if evidence == .inconsistent {
                            // The finish may only become known on a later GPS fix.
                            // Keep the earliest contradiction endpoint in race uptime.
                            let time = uptime + seconds
                            fairPlayDisplacementContradictionTime = min(fairPlayDisplacementContradictionTime ?? time, time)
                        }
                    }
                    if fairPlayGPSPrevious.map({ fix.timestamp > $0.timestamp }) ?? true { fairPlayGPSPrevious = fix }
                } else { fairPlayGPSPrevious = nil }
                if accepted { sprintPrevious = fix }
                if measurement.invalid { finish("sensor-error"); return }
                if measurement.finishSeconds != nil { finish("completed"); return }
            }
        }
    }
    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard status == "running" else { return }
        if (error as? CLError)?.code == .locationUnknown {
            if sprint == nil {
                let errorAt = Date()
                let uptime = ProcessInfo.processInfo.systemUptime
                // Keep the existing preparation clock contract. An invalid
                // epoch must not become a new GPS ordering boundary.
                guard abs(errorAt.timeIntervalSince(startedWall) - (uptime - started)) <= 1 else {
                    finish("sensor-error"); return
                }
                latestFixTimestamp = max(latestFixTimestamp ?? errorAt, errorAt)
                latestGoodFix = nil
                accuracy = nil
                stationaryEvidence = RunnitStationaryEvidence()
            } else {
                // An explicit interruption cannot confirm a native crossing
                // across missing evidence, even within the silent-gap limit.
                // Keep the official Web race independent of this diagnostic.
                sprint?.invalidate()
                accuracy = nil
                finish("sensor-error")
            }
            return
        }
        finish("sensor-error")
    }
    private func disableFusionForPermissionLoss() {
        fairPlayGPSPrevious = nil; fairPlayDisplacementContradictionTime = nil
        fusionPermissionLost = true
        stationaryEvidence = RunnitStationaryEvidence()
        retainFusionFailure()
        fusion = nil; fusionPlane = nil
    }
    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if manager.authorizationStatus == .denied || manager.authorizationStatus == .restricted {
            finish("sensor-error")
        } else if status == "running", manager.accuracyAuthorization != .fullAccuracy {
            disableFusionForPermissionLoss()
        }
    }
}
