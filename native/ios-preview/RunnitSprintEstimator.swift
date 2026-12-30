import Foundation

enum RunnitGPSAccuracy {
    static func isValid(_ accuracy: Double, maximum: Double) -> Bool {
        accuracy.isFinite && accuracy >= 0 && accuracy <= maximum
    }
}

// Pure estimator. No Core Location, I/O, network or persistence. All durations
// are seconds relative to the manually armed start; distance is displacement.
struct RunnitSprintEstimator {
    let targetM: Double
    private(set) var distanceM = 0.0
    private(set) var accepted = 0
    private(set) var rejected = 0
    private(set) var finishSeconds: Double?
    private(set) var invalid = false
    private var previousSeconds: Double
    private(set) var crossing: Double?
    private var beyond = 0

    init?(targetM: Int, anchorSeconds: Double) {
        guard [50, 60, 100].contains(targetM), anchorSeconds.isFinite,
              anchorSeconds >= -3, anchorSeconds <= 0 else { return nil }
        self.targetM = Double(targetM)
        self.previousSeconds = anchorSeconds
    }

    // Returns true only when this fix becomes the new accepted anchor-relative sample.
    mutating func accept(seconds: Double, displacementM: Double, segmentM: Double, accuracyM: Double) -> Bool {
        guard !invalid, finishSeconds == nil else { return false }
        guard seconds.isFinite, seconds >= 0, seconds <= 30, displacementM.isFinite,
              displacementM >= 0, segmentM.isFinite, segmentM >= 0,
              RunnitGPSAccuracy.isValid(accuracyM, maximum: 15) else {
            rejected += 1; return false
        }
        let dt = seconds - previousSeconds
        guard dt >= 0.2 else { rejected += 1; return false }
        // A gap cannot support a trustworthy interpolated crossing.
        if dt > 3 { invalid = true; rejected += 1; return false }
        guard segmentM / dt <= 12 else { rejected += 1; return false }
        if displacementM >= targetM {
            beyond += 1
            if crossing == nil {
                let delta = displacementM - distanceM
                let fraction = delta > 0 ? min(1, max(0, (targetM - distanceM) / delta)) : 1
                crossing = max(0, previousSeconds + dt * fraction)
            }
            if beyond >= 2, let t = crossing, t > 0 { finishSeconds = t }
        } else {
            beyond = 0; crossing = nil
        }
        previousSeconds = seconds
        distanceM = displacementM
        accepted += 1
        return true
    }

    mutating func invalidate() { if finishSeconds == nil { invalid = true } }
}


// Experimental motion peaks, not verified steps. Keep the existing bounded
// in-memory capture; optional orientation details are for explicit local export only.
// Analyze the exact selected measurement window.
struct RunnitMotionSummary {
    let candidates: Int
    let samples: Int
    let gaps: Int
    let coverage: Double
    let cadence: Double?
    let state: String
}
// All components originate in one Core Motion event. Acceleration and gravity
// are m/s²; rotation rate is rad/s; attitude maps reference to device.
// Do not project or apply the horizontal Kalman limit to these diagnostic data.
struct RunnitMotionOrientation {
    let acceleration: [Double]
    let gravity: [Double]
    let rotationRate: [Double]
    let matrix: [Double]

    init?(acceleration: [Double], gravity: [Double], rotationRate: [Double], matrix: [Double]) {
        guard acceleration.count == 3, gravity.count == 3, rotationRate.count == 3, matrix.count == 9,
              acceleration.allSatisfy({ $0.isFinite }), gravity.allSatisfy({ $0.isFinite }),
              rotationRate.allSatisfy({ $0.isFinite }), matrix.allSatisfy({ $0.isFinite }) else { return nil }
        self.acceleration = acceleration; self.gravity = gravity
        self.rotationRate = rotationRate; self.matrix = matrix
    }
}
struct RunnitOrientationTrace: Encodable {
    struct Sample: Encodable {
        let t_ms: Double
        let ax: Double
        let ay: Double
        let az: Double
        let magnitude: Double
        let gravity_mps2: [Double]
        let rotation_rate_rad_s: [Double]
        let attitude_matrix: [Double]
        let attitude_t_ms: Double
    }
    let schema = "runnit-native-orientation-v1"
    let attitude_frame = "reference-to-device-v1"
    let time_origin = "native_arm"
    let diagnostic_only = true
    let reference_frame: String
    let duration_ms: Double
    let retained_samples: Int
    let missing_orientation_samples: Int
    let truncated: Bool
    let motion: [Sample]

    // The estimator stores Double metres; the export filename contract uses Int.
    static func localGhostTarget(_ nativeTarget: Double, filename: String) -> Int? {
        guard let target = Int(exactly: nativeTarget), [50, 60, 100].contains(target),
              filename == "runnit-ghost-run-\(target)m.json" else { return nil }
        return target
    }
    func matchesTerminalWindow(status: String, elapsedMs: Double, armOffsetMs: Double?,
                               reportedStatus: String?, reportedElapsedMs: Double?, reportedArmOffsetMs: Double?) -> Bool {
        // 1 microsecond allows only floating-point round-trip/subtraction noise.
        let epsilon = 0.001
        guard status == "completed" || status == "stopped", reportedStatus == status,
              let arm = armOffsetMs, let reportedArm = reportedArmOffsetMs, let reportedElapsed = reportedElapsedMs,
              elapsedMs.isFinite, elapsedMs >= 0, elapsedMs <= 30000,
              arm.isFinite, arm >= 0, arm <= elapsedMs,
              reportedElapsed.isFinite, reportedElapsed >= 0, reportedElapsed <= 30000,
              reportedArm.isFinite, reportedArm >= 0, reportedArm <= reportedElapsed,
              abs(reportedElapsed - elapsedMs) <= epsilon, abs(reportedArm - arm) <= epsilon,
              duration_ms.isFinite, duration_ms >= 0, duration_ms <= elapsedMs - arm + epsilon else { return false }
        return true
    }
}
// Immutable, terminal native data for a manual local export only. Never put
// the orientation samples on the JS bridge or in the account summary.
struct RunnitDiagnosticAttachment {
    let trace: RunnitOrientationTrace
    let target: Int
    let status: String
    let elapsedMs: Double
    let armOffsetMs: Double?

    func addingOrientation(to data: Data) -> Data {
        guard let object = try? JSONSerialization.jsonObject(with: data),
              var payload = object as? [String: Any],
              payload["schema"] as? String == "runnit-ghost-diagnostic-v1",
              payload["target_distance_m"] as? Int == target,
              payload["native_diagnostic_pending"] as? Bool == false,
              let diagnostic = payload["native_diagnostic"] as? [String: Any],
              let sprint = diagnostic["sprint"] as? [String: Any],
              sprint["targetM"] as? Int == target,
              diagnostic["diagnostic_only"] as? Bool == true,
              trace.matchesTerminalWindow(status: status, elapsedMs: elapsedMs, armOffsetMs: armOffsetMs,
                  reportedStatus: diagnostic["status"] as? String, reportedElapsedMs: diagnostic["elapsedMs"] as? Double,
                  reportedArmOffsetMs: sprint["startOffsetMs"] as? Double),
              let encoded = try? JSONEncoder().encode(trace),
              let localTrace = try? JSONSerialization.jsonObject(with: encoded) else { return data }
        payload["native_orientation_trace"] = localTrace
        guard let augmented = try? JSONSerialization.data(withJSONObject: payload),
              augmented.count <= 16 * 1024 * 1024 else { return data }
        return augmented
    }
}

struct RunnitMotionCapture {
    private struct Sample {
        let t: Double
        let magnitude: Double
        let orientation: RunnitMotionOrientation?
    }
    private var samples: [Sample] = []
    // Retain the earliest omitted timestamp, not a global overflow flag.
    private var firstOmittedTime: Double?
    mutating func push(time: Double, magnitude: Double, orientation: RunnitMotionOrientation? = nil) {
        guard time.isFinite, magnitude.isFinite, magnitude >= 0, magnitude < 200,
              samples.last.map({ time > $0.t }) ?? true else { return }
        guard samples.count < 3000 else {
            firstOmittedTime = min(firstOmittedTime ?? time, time)
            return
        }
        samples.append(Sample(t: time, magnitude: magnitude, orientation: orientation))
    }
    // Snapshot once, at terminal native cutoff. Missing or omitted observations
    // are explicit; never fabricate attitude or interpolate across a sensor gap.
    func orientationTrace(from start: Double, through end: Double, trueNorth: Bool) -> RunnitOrientationTrace? {
        guard start.isFinite, end.isFinite, end >= start, end - start <= 30 else { return nil }
        let window = samples.filter { $0.t >= start && $0.t <= end }
        let rows: [RunnitOrientationTrace.Sample] = window.compactMap { sample in
            guard let o = sample.orientation else { return nil }
            let t = (sample.t - start) * 1000
            return .init(t_ms: t, ax: o.acceleration[0], ay: o.acceleration[1], az: o.acceleration[2],
                magnitude: sample.magnitude, gravity_mps2: o.gravity, rotation_rate_rad_s: o.rotationRate,
                attitude_matrix: o.matrix, attitude_t_ms: t)
        }
        return RunnitOrientationTrace(reference_frame: trueNorth ? "xTrueNorthZVertical" : "xArbitraryZVertical",
            duration_ms: (end - start) * 1000, retained_samples: window.count,
            missing_orientation_samples: window.count - rows.count,
            truncated: firstOmittedTime.map { $0 <= end } ?? false, motion: rows)
    }
    private func median(_ values: [Double]) -> Double {
        let sorted = values.sorted()
        let i = sorted.count / 2
        return sorted.count % 2 == 1 ? sorted[i] : (sorted[i-1] + sorted[i]) / 2
    }
    func summarize(from start: Double, through end: Double, fullWindowCadence: Bool = false) -> RunnitMotionSummary {
        let valid = samples.filter { $0.t >= start && $0.t <= end }
        let duration = end - start
        var gaps = 0, segment = 0
        var segments: [Int] = []
        var observed = 0.0
        for i in valid.indices {
            if i > 0 {
                let dt = valid[i].t - valid[i-1].t
                if dt > 0.25 { gaps += 1; segment += 1 }
                else { observed += dt }
            }
            segments.append(segment)
        }
        // Apply the same gap limit at the requested window boundaries.
        // Otherwise a missing edge can pass the aggregate coverage threshold.
        let truncated = firstOmittedTime.map { $0 <= end } ?? false
        if let first = valid.first, first.t - start > 0.25 { gaps += 1 }
        // Like Web race summaries, count lost capture evidence as one
        // trailing gap even when the last retained sample is recent.
        // An omission beyond this inclusive window does not affect it.
        if let last = valid.last, truncated || end - last.t > 0.25 { gaps += 1 }
        // A single sample can have two missing edges, but the bridge's
        // existing summary contract bounds gap counts by sample counts.
        gaps = min(gaps, valid.count)
        let coverage = duration.isFinite && duration > 0 ? min(1, observed / duration) : 0
        var peaks: [(t: Double, segment: Int)] = []
        if valid.count >= 3 {
            for i in 1..<(valid.count - 1) {
                let p = valid[i]
                guard segments[i-1] == segments[i], segments[i+1] == segments[i],
                      p.magnitude >= 4, p.magnitude > valid[i-1].magnitude,
                      p.magnitude >= valid[i+1].magnitude else { continue }
                var left = p.magnitude, right = p.magnitude
                var j = i-1
                while j >= 0 && segments[j] == segments[i] && p.t-valid[j].t <= 0.11 {
                    left = min(left, valid[j].magnitude); j -= 1
                }
                j = i+1
                while j < valid.count && segments[j] == segments[i] && valid[j].t-p.t <= 0.11 {
                    right = min(right, valid[j].magnitude); j += 1
                }
                guard p.magnitude - max(left,right) >= 1.8 else { continue }
                if let last = peaks.last, last.segment == segments[i], p.t-last.t < 0.19 { continue }
                peaks.append((p.t, segments[i]))
            }
        }
        func result(_ state: String, _ cadence: Double? = nil) -> RunnitMotionSummary {
            RunnitMotionSummary(candidates: peaks.count, samples: valid.count, gaps: gaps,
                coverage: coverage, cadence: cadence, state: state)
        }
        guard !truncated, duration >= 1, coverage >= 0.7, gaps == 0, valid.count >= 10 else { return result("incomplete") }
        // FairPlay compares against speed over the full requested window.
        // Keep the existing recent cadence for general motion diagnostics.
        let latest = fullWindowCadence ? peaks : Array(peaks.suffix(10))
        guard latest.count >= 6 else { return result("insufficient") }
        let intervals = (1..<latest.count).map { latest[$0].t - latest[$0-1].t }
        let typical = median(intervals)
        let variation = median(intervals.map { abs($0-typical) }) / typical
        guard typical > 0, variation.isFinite, variation <= 0.2 else { return result("irregular") }
        let cadence = 60 / typical
        guard cadence.isFinite, cadence > 0, cadence <= 320 else { return result("irregular") }
        return result(cadence >= 140 && cadence <= 300 ? "sprint-like" : "other-rhythm", cadence)
    }
}


// Experimental one-axis constant-velocity Kalman core. Acceleration is an
// externally supplied, earth-frame control input (m/s²), not phone-frame magnitude.
// Two independent axes can be used in a local tangent plane. No race authority.
struct RunnitKalmanAxis {
    private(set) var position = 0.0
    private(set) var velocity = 0.0
    private(set) var p00: Double
    private(set) var p11 = 25.0
    private var p01 = 0.0

    init?(accuracyM: Double) {
        guard RunnitGPSAccuracy.isValid(accuracyM, maximum: 15) else { return nil }
        p00 = max(1, accuracyM * accuracyM)
    }

    mutating func predict(dt: Double, acceleration: Double) -> Bool {
        guard dt.isFinite, dt > 0, dt <= 0.25, acceleration.isFinite,
              abs(acceleration) <= 40 else { return false }
        let q = 9.0 // provisional acceleration noise variance
        position += velocity * dt + 0.5 * acceleration * dt * dt
        velocity += acceleration * dt
        p00 += 2 * dt * p01 + dt * dt * p11 + q * pow(dt, 4) / 4
        p01 += dt * p11 + q * pow(dt, 3) / 2
        p11 += q * dt * dt
        return true
    }

    mutating func observeVelocity(_ measurement: Double, variance r: Double) -> Bool {
        let variance = p11 + r
        let innovation = measurement - velocity
        guard measurement.isFinite, abs(measurement) <= 15, r.isFinite, r >= 0.25,
              variance.isFinite, variance > 0, innovation*innovation <= 16*variance else { return false }
        let k0 = p01/variance, k1 = p11/variance
        position += k0*innovation
        velocity += k1*innovation
        updateVelocityCovariance(k0: k0, k1: k1, variance: r)
        return true
    }

    // Zero velocity is an independent measurement, not a position reset.
    mutating func observeStationaryVelocity() -> Bool {
        let r = 0.04
        let variance = p11 + r
        guard variance.isFinite, variance > 0, velocity.isFinite,
              velocity*velocity <= 9*variance, abs(velocity) <= 0.5 else { return false }
        let k0 = p01/variance, k1 = p11/variance
        position -= k0*velocity
        velocity *= 1-k1
        updateVelocityCovariance(k0: k0, k1: k1, variance: r)
        return true
    }

    private mutating func updateVelocityCovariance(k0: Double, k1: Double, variance r: Double) {
        let old00 = p00, old01 = p01, old11 = p11
        p00 = max(0, old00 - 2*k0*old01 + k0*k0*(old11+r))
        p01 = (1-k1)*(old01-k0*old11) + k0*k1*r
        p11 = pow(1-k1,2)*old11 + k1*k1*r
    }

    mutating func observe(position measurement: Double, accuracyM: Double) -> Bool {
        guard measurement.isFinite, abs(measurement) <= 1000, RunnitGPSAccuracy.isValid(accuracyM, maximum: 15) else { return false }
        let r = max(1, accuracyM * accuracyM)
        let innovation = measurement - position
        let variance = p00 + r
        guard variance.isFinite, variance > 0, innovation * innovation <= 16 * variance else { return false }
        let k0 = p00 / variance, k1 = p01 / variance
        let old00 = p00, old01 = p01, old11 = p11
        position += k0 * innovation
        velocity += k1 * innovation
        // Joseph covariance update avoids subtractive cancellation.
        p00 = pow(1-k0, 2) * old00 + k0*k0*r
        p01 = (1-k0)*(old01-k1*old00) + k0*k1*r
        p11 = max(0, old11 - 2*k1*old01 + k1*k1*(old00+r))
        return true
    }
}


// Local tangent-plane approximation for short sprints. Longitude wraps at the
// antimeridian. Polar regions are deliberately unsupported by this approximation.
struct RunnitLocalPlane {
    let latitude: Double
    let longitude: Double
    init?(latitude: Double, longitude: Double) {
        guard latitude.isFinite, abs(latitude) <= 85, longitude.isFinite,
              abs(longitude) <= 180 else { return nil }
        self.latitude = latitude; self.longitude = longitude
    }
    func project(latitude lat: Double, longitude lon: Double) -> (east: Double, north: Double)? {
        guard lat.isFinite, abs(lat) <= 90, lon.isFinite, abs(lon) <= 180 else { return nil }
        let delta = (lon - longitude + 540).truncatingRemainder(dividingBy: 360) - 180
        let scale = 6371000.0 * Double.pi / 180
        let east = delta * scale * cos(latitude * Double.pi / 180)
        let north = (lat - latitude) * scale
        guard hypot(east, north) <= 1000 else { return nil }
        return (east, north)
    }
}

// Both axes commit atomically. Inputs must already share the same earth-frame
// timestamp; delayed GPS observations must not be applied at a later state time.
struct RunnitKalmanPlane {
    private(set) var east: RunnitKalmanAxis
    private(set) var north: RunnitKalmanAxis
    private(set) var time: Double
    private(set) var lastObservation: Double
    init?(time: Double, accuracyM: Double) {
        guard time.isFinite, let axis = RunnitKalmanAxis(accuracyM: accuracyM) else { return nil }
        east = axis; north = axis; self.time = time; lastObservation = time
    }
    // Conservative start allowance for residual motion during anchor age.
    static func goAnchorAccuracy(accuracyM: Double, age: Double) -> Double? {
        guard RunnitGPSAccuracy.isValid(accuracyM, maximum: 15),
              age.isFinite, age >= 0, age <= 1 else { return nil }
        return accuracyM + 0.5 * age
    }
    // Course is clockwise from geographic north. Use conservative isotropic
    // variance to cover both speed and direction uncertainty.
    mutating func observeGPSVelocity(at timestamp: Double, speed: Double, speedAccuracy: Double,
                                     course: Double, courseAccuracy: Double, correlatedWithPosition: Bool = false) -> Bool {
        guard timestamp == time, timestamp == lastObservation,
              RunnitGPSVelocity.isValid(speed: speed, speedAccuracy: speedAccuracy, course: course, courseAccuracy: courseAccuracy) else { return false }
        let angle = course * Double.pi / 180
        // Validate reported GNSS accuracy before inflating its model noise.
        // Inflated values are not new sensor observations or quality limits.
        let scale = correlatedWithPosition ? 2.0 : 1.0
        let r = max(0.25, pow(speedAccuracy * scale + speed*(courseAccuracy * scale)*Double.pi/180, 2))
        let ve = speed*sin(angle), vn = speed*cos(angle)
        let de = ve-east.velocity, dn = vn-north.velocity
        let score = de*de/(east.p11+r) + dn*dn/(north.p11+r)
        guard score.isFinite, score <= 16 else { return false }
        var e = east, n = north
        guard e.observeVelocity(ve, variance: r), n.observeVelocity(vn, variance: r) else { return false }
        east = e; north = n
        return true
    }

    // Caller must establish independent stationary evidence at this timestamp.
    mutating func observeStationary(at timestamp: Double) -> Bool {
        guard timestamp == time, speedMps <= 0.5 else { return false }
        var e = east, n = north
        guard e.observeStationaryVelocity(), n.observeStationaryVelocity() else { return false }
        east = e; north = n
        return true
    }
    // Model-derived radial RMS uncertainty, not a calibrated confidence bound.
    var positionUncertaintyM: Double? {
        guard east.p00.isFinite, north.p00.isFinite, east.p00 >= 0, north.p00 >= 0 else { return nil }
        let value = hypot(sqrt(east.p00), sqrt(north.p00))
        return value.isFinite ? value : nil
    }
    var velocityUncertaintyMps: Double? {
        guard east.p11.isFinite, north.p11.isFinite, east.p11 >= 0, north.p11 >= 0 else { return nil }
        let value = hypot(sqrt(east.p11), sqrt(north.p11))
        return value.isFinite ? value : nil
    }
    var distanceM: Double { hypot(east.position, north.position) }
    var speedMps: Double { hypot(east.velocity, north.velocity) }
    mutating func predict(to timestamp: Double, eastAcceleration: Double, northAcceleration: Double) -> Bool {
        guard timestamp.isFinite, timestamp - lastObservation <= 3,
              hypot(eastAcceleration, northAcceleration) <= 40 else { return false }
        var e = east, n = north
        guard e.predict(dt: timestamp-time, acceleration: eastAcceleration),
              n.predict(dt: timestamp-time, acceleration: northAcceleration) else { return false }
        east = e; north = n; time = timestamp
        return true
    }
    mutating func observe(at timestamp: Double, east eastM: Double, north northM: Double, accuracyM: Double) -> Bool {
        guard timestamp == time, timestamp > lastObservation,
              hypot(eastM, northM) <= 1000,
              RunnitGPSAccuracy.isValid(accuracyM, maximum: 15) else { return false }
        // Joint normalized innovation: diagonal outliers must not pass two
        // independent axis gates. Accuracy is a provisional noise proxy.
        let r = max(1, accuracyM * accuracyM)
        let de = eastM - east.position, dn = northM - north.position
        let score = de*de/(east.p00+r) + dn*dn/(north.p00+r)
        guard score.isFinite, score <= 16 else { return false }
        var e = east, n = north
        guard e.observe(position: eastM, accuracyM: accuracyM),
              n.observe(position: northM, accuracyM: accuracyM) else { return false }
        east = e; north = n; lastObservation = timestamp
        return true
    }
}


// Bounded in-memory acceleration timeline. GPS updates are evaluated at their
// measurement time, not callback time. No extrapolation across missing IMU data.
struct RunnitGPSVelocity {
    static func isValid(speed: Double, speedAccuracy: Double, course: Double, courseAccuracy: Double) -> Bool {
        speed.isFinite && speed >= 1 && speed <= 15 &&
        speedAccuracy.isFinite && speedAccuracy >= 0 && speedAccuracy <= 2 &&
        course.isFinite && course >= 0 && course < 360 &&
        courseAccuracy.isFinite && courseAccuracy >= 0 && courseAccuracy <= 30
    }

    let speed: Double
    let speedAccuracy: Double
    let course: Double
    let courseAccuracy: Double
}

struct RunnitFusionTimeline {
    struct Sample {
        let time: Double
        let east: Double
        let north: Double
    }
    private(set) var filter: RunnitKalmanPlane
    private var samples: [Sample] = []
    var coveredThrough: Double { samples.last?.time ?? filter.time }
    private(set) var correctedCrossing: Double?
    private(set) var crossingUncertainty: Double?
    private(set) var fairPlayMotionSpeeds: [(time: Double, speed: Double, rms: Double)] = []
    private(set) var fairPlaySamples: [(time: Double, speed: RunnitFairPlayEvidence, acceleration: RunnitFairPlayEvidence)] = []
    private let go: Double
    private let targetM: Int?
    init(filter: RunnitKalmanPlane, targetM: Int? = nil) { self.filter = filter; self.go = filter.time; self.targetM = targetM }
    mutating func push(_ sample: Sample) -> Bool {
        guard sample.time.isFinite, sample.time > filter.time,
              sample.time > (samples.last?.time ?? filter.time),
              hypot(sample.east, sample.north) <= 40,
              samples.count < 300 else { return false }
        samples.append(sample)
        return true
    }
    // Read-only prediction: never advance or rewind committed GPS corrections.
    // A terminal snapshot is possible only inside the retained IMU interval.
    func predictedState(through time: Double? = nil) -> RunnitKalmanPlane? {
        let end = time ?? coveredThrough
        guard end.isFinite, end >= filter.time, end <= coveredThrough else { return nil }
        var next = filter
        if end == next.time { return next }
        for sample in samples {
            let timestamp = min(end, sample.time)
            guard timestamp - filter.time <= 3,
                  sample.time - next.time <= 0.25,
                  next.predict(to: timestamp, eastAcceleration: sample.east, northAcceleration: sample.north) else { return nil }
            if timestamp == end { return next }
        }
        return nil
    }
    mutating func observe(time: Double, east: Double, north: Double, accuracyM: Double, velocity: RunnitGPSVelocity? = nil) -> Bool {
        guard time > filter.time, time - filter.time <= 3,
              let last = samples.last, last.time >= time else { return false }
        var next = filter
        var candidate: Double?
        var candidateUncertainty: Double?
        var retreated = false
        for sample in samples {
            let before = next
            let end = min(time, sample.time)
            guard sample.time - next.time <= 0.25,
                  next.predict(to: end, eastAcceleration: sample.east, northAcceleration: sample.north) else { return false }
            if let target = targetM, next.distanceM < Double(target) {
                candidate = nil; candidateUncertainty = nil
                retreated = true
            }
            if let target = targetM, candidate == nil {
                candidate = RunnitFusionCrossing.estimate(targetM: target, go: go, before: before, after: next)
                if candidate != nil, let a = before.positionUncertaintyM, let b = next.positionUncertaintyM {
                    let dt = next.time - before.time
                    candidateUncertainty = RunnitFusionCrossing.timingUncertainty(positionRMS: max(a, b), radialSpeed: (next.distanceM - before.distanceM) / dt, interval: dt)
                }
            }
            if end == time { break }
        }
        // Compare at the GPS timestamp before incorporating that fix.
        let speedEvidence = RunnitFairPlayEvidence.speedAgreement(gpsSpeed: velocity?.speed,
            gpsAccuracy: velocity?.speedAccuracy, fusionSpeed: next.speedMps, fusionRMS: next.velocityUncertaintyMps)
        let accelerationEvidence: RunnitFairPlayEvidence = {
            guard let a = filter.velocityUncertaintyMps, let b = next.velocityUncertaintyMps else { return .insufficient }
            return RunnitFairPlayEvidence.accelerationEvidence(startSpeed: filter.speedMps, endSpeed: next.speedMps,
                startRMS: a, endRMS: b, interval: time - filter.time)
        }()
        guard next.observe(at: time, east: east, north: north, accuracyM: accuracyM) else { return false }
        // Inflate uncertainty because position and velocity may share GNSS errors.
        if let v = velocity {
            _ = next.observeGPSVelocity(at: time, speed: v.speed,
                speedAccuracy: v.speedAccuracy, course: v.course,
                courseAccuracy: v.courseAccuracy, correlatedWithPosition: true)
        }
        if let target = targetM {
            if retreated { correctedCrossing = nil; crossingUncertainty = nil }
            if next.distanceM < Double(target) {
                correctedCrossing = nil; crossingUncertainty = nil
            } else if correctedCrossing == nil, let candidate = candidate, let uncertainty = candidateUncertainty {
                correctedCrossing = candidate; crossingUncertainty = uncertainty
            }
        }
        if time - go <= 30, fairPlaySamples.count < 300 {
            fairPlaySamples.append((time, speedEvidence, accelerationEvidence))
            if let rms = next.velocityUncertaintyMps {
                fairPlayMotionSpeeds.append((time, next.speedMps, rms))
            }
        }
        filter = next
        samples.removeAll { $0.time <= time }
        return true
    }
}


// Core Motion true-north frame: X north, Y west, Z up.
// Attitude rotation matrix maps reference vectors to device vectors;
// transpose maps gravity-free device acceleration back to reference.
struct RunnitEarthAcceleration {
    static func project(x: Double, y: Double, z: Double, matrix m: [Double]) -> (east: Double, north: Double)? {
        guard m.count == 9, m.allSatisfy({ $0.isFinite }),
              x.isFinite, y.isFinite, z.isFinite else { return nil }
        // A proper rotation preserves lengths and handedness. Reject corrupt
        // matrices rather than scaling or reflecting physical acceleration.
        let tolerance = 0.001
        for i in 0..<3 {
            for j in i..<3 {
                let dot = (0..<3).reduce(0.0) { $0 + m[i*3+$1]*m[j*3+$1] }
                guard abs(dot - (i == j ? 1.0 : 0.0)) <= tolerance else { return nil }
            }
        }
        let determinant = m[0]*(m[4]*m[8]-m[5]*m[7])
            - m[1]*(m[3]*m[8]-m[5]*m[6])
            + m[2]*(m[3]*m[7]-m[4]*m[6])
        guard abs(determinant - 1) <= tolerance else { return nil }
        let north = (m[0]*x + m[3]*y + m[6]*z) * 9.80665
        let east = -(m[1]*x + m[4]*y + m[7]*z) * 9.80665
        guard hypot(east, north) <= 40 else { return nil }
        return (east, north)
    }
}

// Diagnostic-only adapter. Wait for IMU coverage of each GPS timestamp.
struct RunnitNativeFusion {
    private(set) var timeline: RunnitFusionTimeline
    private var pending: [(time: Double, east: Double, north: Double, accuracy: Double, velocity: RunnitGPSVelocity?)] = []
    private(set) var accepted = 0
    private(set) var failed = false
    private var finishCandidateTime: Double?
    private var finishSnapshot: RunnitKalmanPlane?
    // Freshness is measured from the last accepted GPS measurement, not callback arrival.
    func gpsAge(at time: Double) -> Double? {
        let age = time - timeline.filter.lastObservation
        return age.isFinite && age >= 0 ? age : nil
    }
    func isGPSFresh(at time: Double) -> Bool {
        guard !failed, accepted > 0, let age = gpsAge(at: time) else { return false }
        return age <= 3
    }
    // The last covered IMU timestamp (or GO before the first sample) is
    // authoritative even if a callback or watchdog tick has not arrived yet.
    func isMotionFresh(at time: Double) -> Bool {
        let age = time - timeline.coveredThrough
        return !failed && age.isFinite && age >= 0 && age <= 0.25
    }
    // push drains every queued GPS fix through coveredThrough before returning.
    // Consequently a covered finish has no unprocessed in-race GPS fix.
    // A queued confirmation after the finish is not required for this gate.
    func hasCoverage(through time: Double) -> Bool {
        !failed && time.isFinite && timeline.coveredThrough >= time
    }
    init(filter: RunnitKalmanPlane, targetM: Int? = nil) { timeline = RunnitFusionTimeline(filter: filter, targetM: targetM) }
    // The GPS estimator owns the candidate; a retreat or replacement clears
    // the snapshot. No second crossing detector or persistent trace.
    mutating func setFinishCandidate(_ time: Double?) {
        guard finishCandidateTime != time else { return }
        finishCandidateTime = time
        finishSnapshot = nil
    }
    private mutating func captureFinishSnapshot() {
        guard !failed, accepted > 0, finishSnapshot == nil, let time = finishCandidateTime,
              pending.first.map({ $0.time > time }) ?? true else { return }
        finishSnapshot = timeline.predictedState(through: time)
    }
    func finishState(at time: Double) -> RunnitKalmanPlane? {
        guard !failed else { return nil }
        if let snapshot = finishSnapshot, snapshot.time == time { return snapshot }
        return timeline.predictedState(through: time)
    }
    func crossingQuality(at time: Double) -> RunnitCrossingQuality {
        RunnitCrossingQuality.classify(failed: failed, fresh: isGPSFresh(at: time),
            crossing: timeline.correctedCrossing, uncertainty: timeline.crossingUncertainty)
    }
    mutating func push(_ sample: RunnitFusionTimeline.Sample) {
        guard !failed else { return }
        // The timeline cannot interpolate across an IMU gap. Fail immediately
        // rather than waiting for the next GPS correction or report prediction.
        guard sample.time - timeline.coveredThrough <= 0.25,
              timeline.push(sample) else { failed = true; pending.removeAll(); return }
        while let fix = pending.first, fix.time <= sample.time {
            captureFinishSnapshot()
            pending.removeFirst()
            if timeline.observe(time: fix.time, east: fix.east, north: fix.north, accuracyM: fix.accuracy, velocity: fix.velocity) { accepted += 1 }
            else { failed = true; pending.removeAll(); return }
        }
        captureFinishSnapshot()
        // Process covered queued fixes first; they may restore freshness.
        if let age = gpsAge(at: sample.time), age > 3 {
            failed = true; pending.removeAll()
        }
    }
    mutating func observe(time: Double, east: Double, north: Double, accuracy: Double, velocity: RunnitGPSVelocity? = nil) {
        guard !failed, time.isFinite, time > timeline.filter.time,
              time > (pending.last?.time ?? timeline.filter.time),
              RunnitGPSAccuracy.isValid(accuracy, maximum: 15) else { return }
        // Non-finite coordinates are malformed input, not a physical outlier.
        // Do not reserve a timestamp or queue slot for an unusable fix.
        guard east.isFinite, north.isFinite else { return }
        if pending.isEmpty && time <= timeline.coveredThrough {
            if let candidate = finishCandidateTime, candidate < time { captureFinishSnapshot() }
            if timeline.observe(time: time, east: east, north: north, accuracyM: accuracy, velocity: velocity) {
                accepted += 1
                captureFinishSnapshot()
            } else {
                failed = true; pending.removeAll()
            }
            return
        }
        guard pending.count < 16 else { failed = true; pending.removeAll(); return }
        pending.append((time, east, north, accuracy, velocity))
        captureFinishSnapshot()
    }
}


// Conservative pre-start bias candidate. Never learn from sprint samples.
struct RunnitStationaryBias {
    private var samples: [(t: Double, e: Double, n: Double)] = []
    mutating func push(time: Double, east: Double, north: Double, rotation: Double, magnitude: Double) {
        guard time.isFinite, rotation.isFinite, rotation >= 0, rotation <= 0.1,
              magnitude.isFinite, magnitude >= 0, magnitude <= 0.5,
              hypot(east, north) <= 0.5 else { samples.removeAll(); return }
        if let last = samples.last, time <= last.t || time-last.t > 0.1 { samples.removeAll() }
        samples.append((time,east,north))
        samples.removeAll { time-$0.t > 2 }
        if samples.count > 200 { samples.removeFirst() }
    }
    func estimate(at time: Double) -> (east: Double, north: Double)? {
        guard let first = samples.first, let last = samples.last, samples.count >= 40,
              last.t-first.t >= 1, time >= last.t, time-last.t <= 0.1 else { return nil }
        let count = Double(samples.count)
        let e = samples.reduce(0.0) { $0+$1.e }/count
        let n = samples.reduce(0.0) { $0+$1.n }/count
        guard samples.allSatisfy({ hypot($0.e-e,$0.n-n) <= 0.2 }) else { return nil }
        return (e,n)
    }
}


// Independent, conservative evidence for a pre-start zero velocity update.
// Low acceleration alone cannot distinguish rest from constant velocity.
struct RunnitStationaryEvidence {
    private var firstMotion: Double?
    private var lastMotion: Double?
    private var firstGPS: Double?
    private var lastGPS: Double?
    static func supportsRest(magnitude: Double, rotation: Double) -> Bool {
        magnitude.isFinite && magnitude >= 0 && magnitude <= 0.5 &&
        rotation.isFinite && rotation >= 0 && rotation <= 0.1
    }
    mutating func motion(time: Double, magnitude: Double, rotation: Double) {
        guard time.isFinite, Self.supportsRest(magnitude: magnitude, rotation: rotation) else {
            firstMotion = nil; lastMotion = nil; return
        }
        if let last = lastMotion, time <= last || time-last > 0.1 {
            firstMotion = nil; lastMotion = nil
        }
        if firstMotion == nil { firstMotion = time }
        lastMotion = time
    }
    static func supportsGPSRest(speed: Double, accuracy: Double) -> Bool {
        speed.isFinite && speed >= 0 && accuracy.isFinite && accuracy >= 0 && speed+accuracy <= 0.5
    }
    mutating func gps(time: Double, speed: Double, accuracy: Double) {
        guard time.isFinite, Self.supportsGPSRest(speed: speed, accuracy: accuracy) else {
            firstGPS = nil; lastGPS = nil; return
        }
        if let last = lastGPS {
            guard time > last else { firstGPS = nil; lastGPS = nil; return }
            if time-last > 1.5 { firstGPS = nil }
        }
        if firstGPS == nil { firstGPS = time }
        lastGPS = time
    }
    func confirmed(at time: Double) -> Bool {
        guard time.isFinite, let m0 = firstMotion, let m1 = lastMotion,
              let g0 = firstGPS, let g1 = lastGPS,
              time >= m1, time-m1 <= 0.1, time >= g1, time-g1 <= 1,
              m1-m0 >= 1, g1-g0 >= 0.5,
              min(m1,g1)-max(m0,g0) >= 0.5 else { return false }
        return true
    }
}


// Experimental crossing candidate, not an official finish. Both samples must
// bracket the target in the same prediction history.
struct RunnitFusionCrossing {
    // First-order timing uncertainty proxy, not a calibrated confidence interval.
    // Use radial crossing speed rather than total speed (which may be tangential).
    static func timingUncertainty(positionRMS: Double, radialSpeed: Double, interval: Double) -> Double? {
        guard positionRMS.isFinite, positionRMS >= 0,
              radialSpeed.isFinite, radialSpeed >= 0.5, radialSpeed <= 15,
              interval.isFinite, interval > 0, interval <= 0.25 else { return nil }
        let value = positionRMS / radialSpeed + interval / 2
        return value.isFinite ? value : nil
    }
    static func estimate(targetM: Int, go: Double, before: RunnitKalmanPlane,
                         after: RunnitKalmanPlane) -> Double? {
        let target = Double(targetM)
        let dt = after.time - before.time
        let start = before.time - go
        let end = after.time - go
        let d0 = before.distanceM, d1 = after.distanceM
        guard [50, 60, 100].contains(targetM), go.isFinite,
              start.isFinite, end.isFinite, start >= 0, end <= 30,
              dt > 0, dt <= 0.25, d0.isFinite, d1.isFinite,
              d0 < target, d1 >= target, d1 > d0,
              (d1 - d0) / dt <= 15 else { return nil }
        let crossing = start + dt * (target - d0) / (d1 - d0)
        return crossing.isFinite && crossing > 0 ? crossing : nil
    }
}


// Diagnostic categories only. Thresholds are provisional engineering targets,
// not verified confidence levels or eligibility for official results.
enum RunnitCrossingQuality: String {
    case unavailable, invalid, lowUncertainty, elevatedUncertainty
    static func classify(failed: Bool, fresh: Bool, crossing: Double?, uncertainty: Double?) -> Self {
        if failed { return .invalid }
        guard let crossing = crossing, let uncertainty = uncertainty else {
            return crossing == nil && uncertainty == nil ? .unavailable : .invalid
        }
        guard crossing.isFinite, crossing > 0, crossing <= 30,
              uncertainty.isFinite, uncertainty >= 0, fresh else { return .invalid }
        return uncertainty <= 0.1 ? .lowUncertainty : .elevatedUncertainty
    }
}


// Diagnostic evidence, never a cheating verdict. Missing or uncertain
// measurements cannot establish a physical contradiction.
enum RunnitFairPlayEvidence: String {
    case insufficient, consistent, inconsistent
    static func speedAgreement(gpsSpeed: Double?, gpsAccuracy: Double?,
                               fusionSpeed: Double?, fusionRMS: Double?) -> Self {
        guard let g = gpsSpeed, let ga = gpsAccuracy, let f = fusionSpeed, let fa = fusionRMS,
              g.isFinite, f.isFinite, ga.isFinite, fa.isFinite,
              g >= 0, f >= 0, ga >= 0, fa >= 0,
              ga <= 2, fa <= 2 else { return .insufficient }
        // Provisional generous tolerance; these estimates may share GPS errors.
        let tolerance = 2 + 3 * (ga + fa)
        return abs(g - f) > tolerance ? .inconsistent : .consistent
    }
}


extension RunnitFairPlayEvidence {
    // Sustained change in scalar speed, not instantaneous phone acceleration.
    // Endpoint error allowances are additive because errors may be correlated.
    static func accelerationEvidence(startSpeed: Double, endSpeed: Double,
                                     startRMS: Double, endRMS: Double,
                                     interval: Double) -> Self {
        guard [startSpeed, endSpeed, startRMS, endRMS, interval].allSatisfy({ $0.isFinite }),
              startSpeed >= 0, endSpeed >= 0, startRMS >= 0, endRMS >= 0,
              startRMS <= 2, endRMS <= 2, interval >= 0.5, interval <= 2 else { return .insufficient }
        let lowerChange = max(0, abs(endSpeed - startSpeed) - 3 * (startRMS + endRMS))
        // Provisional generous envelope, not a physiological hard limit.
        return lowerChange / interval > 15 ? .inconsistent : .consistent
    }
}


extension RunnitFairPlayEvidence {
    // Compare displacement, not accumulated path length. Accuracy radii
    // are heuristic allowances, not calibrated confidence bounds.
    static func displacementEvidence(distance: Double, startAccuracy: Double,
                                     endAccuracy: Double, interval: Double) -> Self {
        guard [distance, startAccuracy, endAccuracy, interval].allSatisfy({ $0.isFinite }),
              distance >= 0, startAccuracy >= 0, endAccuracy >= 0,
              startAccuracy <= 5, endAccuracy <= 5,
              interval >= 0.5, interval <= 2 else { return .insufficient }
        let lowerDistance = max(0, distance - 3 * (startAccuracy + endAccuracy))
        return lowerDistance / interval > 15 ? .inconsistent : .consistent
    }
}


extension RunnitFairPlayEvidence {
    // Speed and motion summary must describe the same window. Motion peaks
    // are not verified footfalls; agreement is not proof of running.
    static func strideEvidence(motion: RunnitMotionSummary, speed: Double,
                               speedRMS: Double, duration: Double) -> Self {
        guard duration.isFinite, duration >= 3, duration <= 10,
              speed.isFinite, speed >= 0, speedRMS.isFinite, speedRMS >= 0, speedRMS <= 1,
              motion.coverage.isFinite, motion.coverage >= 0.9, motion.coverage <= 1,
              motion.gaps == 0, motion.samples >= 60, motion.candidates >= 6,
              motion.state == "sprint-like", let cadence = motion.cadence,
              cadence.isFinite, cadence >= 140, cadence <= 300 else { return .insufficient }
        let lowerSpeed = max(0, speed - 3 * speedRMS)
        guard lowerSpeed >= 3 else { return .insufficient }
        // Allow 20% cadence variation and a generous provisional step length.
        let lowerStepLength = lowerSpeed / (cadence * 1.2 / 60)
        return lowerStepLength > 4 ? .inconsistent : .consistent
    }
}


// A transport-like pattern is ambiguous (e.g. a stabilized phone).
// Keep it separate from physical contradictions and never infer vehicle type.
enum RunnitTransportEvidence: String {
    case insufficient, noPattern, transportLike
    static func evaluate(motion: RunnitMotionSummary, minimumSpeed: Double,
                         maximumSpeedRMS: Double, duration: Double) -> Self {
        guard duration.isFinite, duration >= 4, duration <= 10,
              minimumSpeed.isFinite, minimumSpeed >= 0,
              maximumSpeedRMS.isFinite, maximumSpeedRMS >= 0, maximumSpeedRMS <= 1,
              motion.coverage.isFinite, motion.coverage >= 0.95, motion.coverage <= 1,
              motion.gaps == 0, Double(motion.samples) >= duration * 25,
              motion.candidates >= 0, motion.candidates <= motion.samples,
              motion.state != "incomplete" else { return .insufficient }
        guard minimumSpeed - 3 * maximumSpeedRMS >= 5 else { return .insufficient }
        return motion.candidates <= 1 && motion.state == "insufficient" && motion.cadence == nil
            ? .transportLike : .noPattern
    }
}


// Total specific force (gravity-inclusive accelerometer magnitude, m/s²),
// not Core Motion userAcceleration. A drop and a throw are indistinguishable
// here; the pattern is diagnostic only.
struct RunnitBallisticEvidence {
    private var last: Double?
    private var freeStart: Double?
    private var freeEnd: Double?
    private var count = 0
    private(set) var detected = false
    private(set) var rotationCorroborated = false
    private var rotationAngle = 0.0
    private var previousRotation: Double?

    mutating func push(time: Double, specificForce: Double, rotationRate: Double? = nil) {
        guard time.isFinite, specificForce.isFinite, specificForce >= 0,
              specificForce <= 200 else {
            freeStart = nil; freeEnd = nil; count = 0; last = nil; rotationAngle = 0; previousRotation = nil; return
        }
        let dt = last.map { time - $0 }
        if let previous = last {
            guard time > previous else { return }
            if time - previous > 0.05 {
                freeStart = nil; freeEnd = nil; count = 0; rotationAngle = 0; previousRotation = nil
            }
        }
        last = time
        if specificForce <= 2 {
            if freeEnd != nil { freeStart = nil; freeEnd = nil; count = 0 }
            if freeStart == nil { freeStart = time; rotationAngle = 0; previousRotation = nil }
            if let rate = rotationRate, rate.isFinite, rate >= 0, rate <= 40 {
                if let prior = previousRotation, let dt = dt, dt > 0, dt <= 0.05 {
                    rotationAngle += min(prior, rate) * dt
                }
                previousRotation = rate
            } else { previousRotation = nil; rotationAngle = 0 }
            count += 1
            return
        }
        if let start = freeStart {
            let span = time - start
            if count >= 10, span >= 0.25, span <= 2 { freeEnd = time }
            else { freeEnd = nil }
            freeStart = nil; count = 0
        }
        if let end = freeEnd {
            if time - end > 0.15 { freeEnd = nil }
            else if specificForce >= 30 { detected = true; rotationCorroborated = rotationCorroborated || rotationAngle >= 1.5; freeEnd = nil }
        }
    }
}


// Diagnostic routing, not a probability or cheating verdict. All speed,
// displacement and cadence comparisons share speed/location dependencies.
enum RunnitFairPlayAssessment: String {
    case insufficient, noContradiction, review
    static func evaluate(speed: RunnitFairPlayEvidence,
                         acceleration: RunnitFairPlayEvidence,
                         displacement: RunnitFairPlayEvidence,
                         stride: RunnitFairPlayEvidence,
                         transport: RunnitTransportEvidence,
                         ballistic: Bool?) -> Self {
        let kinematics = [speed, acceleration, displacement, stride]
        // Never count correlated tests as independent votes.
        if kinematics.contains(.inconsistent) || transport == .transportLike || ballistic == true {
            return .review
        }
        // Missing evidence cannot be promoted to a clean assessment.
        guard kinematics.allSatisfy({ $0 == .consistent }),
              transport == .noPattern, ballistic == false else { return .insufficient }
        return .noContradiction
    }
}


// Bounded native-only capture permits replay through the interpolated finish.
struct RunnitBallisticCapture {
    private struct Sample {
        let time: Double
        let force: Double
        let rotation: Double?
    }
    private var samples: [Sample] = []
    // Retain the earliest omitted timestamp, not a global overflow flag.
    private var firstOmittedTime: Double?
    mutating func push(time: Double, specificForce: Double, rotationRate: Double?) {
        guard time.isFinite, samples.last.map({ time > $0.time }) ?? true else { return }
        guard samples.count < 3000 else {
            firstOmittedTime = min(firstOmittedTime ?? time, time)
            return
        }
        samples.append(Sample(time: time, force: specificForce, rotation: rotationRate))
    }
    func summarize(from start: Double, through end: Double) -> (detected: Bool?, rotation: Bool) {
        guard start.isFinite, end.isFinite, end-start >= 0.5, end-start <= 30 else { return (nil, false) }
        var detector = RunnitBallisticEvidence()
        var previous = start
        var complete = firstOmittedTime.map { $0 > end } ?? true
        var count = 0
        for s in samples where s.time >= start && s.time <= end {
            if s.time-previous > 0.05 || !s.force.isFinite || s.force < 0 || s.force > 200 { complete = false }
            detector.push(time: s.time, specificForce: s.force, rotationRate: s.rotation)
            previous = s.time
            count += 1
        }
        if detector.detected { return (true, detector.rotationCorroborated) }
        return (complete && end-previous <= 0.05 && Double(count) >= (end-start)*25 ? false : nil, false)
    }
}


// Evaluate a shared, bounded motion and fusion window. Sparse speed samples
// are not proof of sustained movement; this remains a diagnostic heuristic.
struct RunnitMotionFairPlayWindow {
    static func evaluate(from start: Double, through end: Double,
                         speeds: [(time: Double, speed: Double, rms: Double)],
                         motion: RunnitMotionSummary) -> (stride: RunnitFairPlayEvidence, transport: RunnitTransportEvidence) {
        let duration = end - start
        guard start.isFinite, end.isFinite, duration >= 4, duration <= 10 else { return (.insufficient, .insufficient) }
        let points = speeds.filter { $0.time >= start && $0.time <= end }
        guard points.count >= 4, let first = points.first, let last = points.last,
              first.time-start <= 0.5, end-last.time <= 0.5,
              points.allSatisfy({ $0.speed.isFinite && $0.speed >= 0 && $0.rms.isFinite && $0.rms >= 0 && $0.rms <= 1 }),
              zip(points, points.dropFirst()).allSatisfy({ $0.1.time > $0.0.time && $0.1.time-$0.0.time <= 1.5 }),
              let minimum = points.map({ $0.speed }).min(), let rms = points.map({ $0.rms }).max()
        else { return (.insufficient, .insufficient) }
        return (RunnitFairPlayEvidence.strideEvidence(motion: motion, speed: minimum, speedRMS: rms, duration: duration),
                RunnitTransportEvidence.evaluate(motion: motion, minimumSpeed: minimum, maximumSpeedRMS: rms, duration: duration))
    }
}


// Segment consistency is not full-race coverage. Retain contradictions,
// but do not promote sparse observations into a clean assessment.
struct RunnitFairPlayRaceSummary {
    static func evaluate(from go: Double, through finish: Double,
                         samples: [(time: Double, speed: RunnitFairPlayEvidence, acceleration: RunnitFairPlayEvidence)],
                         displacementContradictionTime: Double?, stride: RunnitFairPlayEvidence,
                         transport: RunnitTransportEvidence, ballistic: Bool?) -> RunnitFairPlayAssessment {
        guard go.isFinite, finish.isFinite, finish > go, finish-go <= 30 else { return .insufficient }
        let window = samples.filter { $0.time > go && $0.time <= finish }
        let speed: RunnitFairPlayEvidence = window.contains { $0.speed == .inconsistent } ? .inconsistent : .insufficient
        let acceleration: RunnitFairPlayEvidence = window.contains { $0.acceleration == .inconsistent } ? .inconsistent : .insufficient
        let displacement: RunnitFairPlayEvidence = displacementContradictionTime.map { $0 > go && $0 <= finish } == true ? .inconsistent : .insufficient
        return RunnitFairPlayAssessment.evaluate(speed: speed, acceleration: acceleration,
            displacement: displacement,
            stride: stride, transport: transport, ballistic: ballistic)
    }
}
