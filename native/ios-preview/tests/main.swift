import Foundation
func check(_ condition: @autoclosure () -> Bool, _ message: String) {
    if !condition() { fatalError(message) }
}
check(RunnitSprintEstimator(targetM: 75, anchorSeconds: 0) == nil, "archived distance")
check(RunnitSprintEstimator(targetM: 10, anchorSeconds: 0) == nil, "unsupported distance")
check(RunnitSprintEstimator(targetM: 50, anchorSeconds: -4) == nil, "stale anchor")
for target in [50,60,100] {
    var run = RunnitSprintEstimator(targetM: target, anchorSeconds: 0)!
    for i in 1...(target/5) { check(run.accept(seconds: Double(i), displacementM: Double(i*5), segmentM: 5, accuracyM: 3), "valid fix") }
    check(run.finishSeconds == nil, "one beyond is insufficient")
    let time = Double(target/5)
    check(run.accept(seconds: time+1, displacementM: Double(target)+5, segmentM: 5, accuracyM: 3), "confirmation")
    check(abs((run.finishSeconds ?? -1)-time)<0.001, "finish must use first crossing")
}
var run = RunnitSprintEstimator(targetM: 50, anchorSeconds: 0)!
check(!run.accept(seconds: 1, displacementM: 100, segmentM: 100, accuracyM: 3), "jump rejected")
check(!run.accept(seconds: 1, displacementM: 5, segmentM: 5, accuracyM: 20), "poor accuracy rejected")
check(run.accept(seconds: 1, displacementM: 5, segmentM: 5, accuracyM: 3), "rejections did not replace prior")
check(!run.accept(seconds: 1, displacementM: 6, segmentM: 1, accuracyM: 3), "duplicate rejected")
check(!run.accept(seconds: 5, displacementM: 20, segmentM: 15, accuracyM: 3), "gap rejected")
check(run.invalid && run.finishSeconds == nil, "gap invalidates")
var crossing = RunnitSprintEstimator(targetM: 50, anchorSeconds: 0)!
for i in 1...6 { check(crossing.accept(seconds: Double(i), displacementM: Double(i*8), segmentM: 8, accuracyM: 3), "approach") }
check(crossing.accept(seconds: 7, displacementM: 52, segmentM: 4, accuracyM: 3), "cross")
check(crossing.accept(seconds: 8, displacementM: 49, segmentM: 3, accuracyM: 3), "return below")
check(crossing.accept(seconds: 9, displacementM: 53, segmentM: 4, accuracyM: 3), "second crossing")
check(crossing.finishSeconds == nil, "crossing reset")
check(crossing.accept(seconds: 10, displacementM: 56, segmentM: 3, accuracyM: 3), "confirm")
check(abs((crossing.finishSeconds ?? -1)-8.25)<0.001, "interpolation")
// An explicit active acquisition outage invalidates even a short gap.
for target in [50, 60, 100] {
    var interrupted = RunnitSprintEstimator(targetM: target, anchorSeconds: 0)!
    for i in 1...(target/5) {
        check(interrupted.accept(seconds: Double(i), displacementM: Double(i*5), segmentM: 5, accuracyM: 3), "outage approach")
    }
    check(interrupted.crossing != nil && interrupted.finishSeconds == nil, "unconfirmed candidate before outage")
    let distance = interrupted.distanceM
    let accepted = interrupted.accepted
    interrupted.invalidate()
    check(interrupted.invalid, "explicit outage invalidates native diagnostic")
    check(!interrupted.accept(seconds: Double(target/5)+1, displacementM: Double(target)+5, segmentM: 5, accuracyM: 3), "post-outage fix cannot confirm")
    check(interrupted.finishSeconds == nil && interrupted.distanceM == distance && interrupted.accepted == accepted, "preserve observed evidence without finish")
    var completed = RunnitSprintEstimator(targetM: target, anchorSeconds: 0)!
    for i in 1...(target/5+1) {
        check(completed.accept(seconds: Double(i), displacementM: Double(i*5), segmentM: 5, accuracyM: 3), "completed sprint")
    }
    let finish = completed.finishSeconds
    completed.invalidate()
    check(finish != nil && completed.finishSeconds == finish && !completed.invalid, "terminal finish immutable")
}
print("Swift sprint estimator synthetic tests passed")

func syntheticMotion(_ period: Double, gap: Bool = false) -> RunnitMotionCapture {
    var capture = RunnitMotionCapture()
    for i in 0...500 {
        let t = Double(i) * 0.02
        if gap && t > 3 && t < 4 { continue }
        let phase = t.truncatingRemainder(dividingBy: period)
        let nearest = min(phase, period-phase)
        capture.push(time:t, magnitude:0.5 + 8 * exp(-pow(nearest/0.035,2)))
    }
    return capture
}
let running = syntheticMotion(0.3)
let rhythm = running.summarize(from: 0, through: 9)
check(rhythm.state == "sprint-like", "synthetic running rhythm")
check(abs((rhythm.cadence ?? 0)-200) < 1, "synthetic cadence")
let clipped = running.summarize(from: 2, through: 5)
check(clipped.candidates < rhythm.candidates && clipped.samples < rhythm.samples, "clip to actual sprint window")
check(clipped.candidates >= 8 && clipped.candidates <= 11, "window peak count")
let walking = syntheticMotion(0.6).summarize(from:0,through:9)
check(walking.state == "other-rhythm", "walking not sprint rhythm")
let missing = syntheticMotion(0.3,gap:true).summarize(from:0,through:9)
check(missing.gaps == 1 && missing.cadence == nil && missing.state == "incomplete", "no cadence over gap")
var stationary = RunnitMotionCapture()
for i in 0...200 { stationary.push(time:Double(i)*0.02,magnitude:0.1) }
stationary.push(time:4.1,magnitude:Double.nan)
stationary.push(time:3,magnitude:10)
let still = stationary.summarize(from:0,through:4)
check(still.candidates == 0 && still.cadence == nil && still.samples == 201, "invalid and stationary samples")
// Missing boundary coverage must not be hidden by high aggregate coverage.
do {
    for (first, last) in [(0.28, 6.0), (0.0, 5.72)] {
        var capture = RunnitMotionCapture()
        for i in 0...300 {
            let time = Double(i) * 0.02
            if time >= first && time <= last { capture.push(time: time, magnitude: 0.1) }
        }
        let summary = capture.summarize(from: 0, through: 6)
        check(summary.coverage >= 0.95 && summary.gaps == 1 && summary.state == "incomplete", "motion boundary gap despite high coverage")
        let speeds = (0...6).map { (time: Double($0), speed: 8.0, rms: 0.5) }
        check(RunnitMotionFairPlayWindow.evaluate(from: 0, through: 6, speeds: speeds, motion: summary).transport == .insufficient, "missing motion edge cannot establish transport pattern")
    }
    let complete = syntheticMotion(0.3).summarize(from: 0.01, through: 6.01)
    check(complete.gaps == 0 && complete.state == "sprint-like", "normal sample alignment at window edges")
}
// Full-window FairPlay cadence must not silently use only the last ten peaks.
do {
    var capture = RunnitMotionCapture()
    for i in 0...300 {
        let t = Double(i) * 0.02
        // Regular 0.2s peaks for the first four seconds, then 0.4s peaks.
        let period = t < 4 ? 0.2 : 0.4
        let phase = t.truncatingRemainder(dividingBy: period)
        let nearest = min(phase, period-phase)
        capture.push(time: t, magnitude: 0.5 + 8 * exp(-pow(nearest/0.035,2)))
    }
    let recent = capture.summarize(from: 0, through: 6)
    let full = capture.summarize(from: 0, through: 6, fullWindowCadence: true)
    check(recent.candidates == full.candidates && recent.samples == full.samples, "same captured window and peaks")
    check(abs((full.cadence ?? 0) - 300) < 1, "full window cadence uses early intervals")
    check(recent.cadence != full.cadence, "recent cadence remains distinct")
    let steady = syntheticMotion(0.3)
    let regular = steady.summarize(from: 0, through: 6, fullWindowCadence: true)
    check(abs((regular.cadence ?? 0) - 200) < 1 && regular.state == "sprint-like", "steady cadence unchanged")
}
// A sparse capture must still satisfy the native report count contract.
do {
    var capture = RunnitMotionCapture()
    capture.push(time: 2, magnitude: 0.1)
    let summary = capture.summarize(from: 0, through: 4)
    check(summary.samples == 1 && summary.gaps == 1 && summary.state == "incomplete", "single sample with two missing edges stays bridge-compatible")
    let empty = capture.summarize(from: 3, through: 4)
    check(empty.samples == 0 && empty.gaps == 0 && empty.state == "incomplete", "empty window stays bridge-compatible")
    capture.push(time: 3, magnitude: 0.1)
    let sparse = capture.summarize(from: 0, through: 4)
    check(sparse.samples == 2 && sparse.gaps == 2 && sparse.state == "incomplete", "multiple missing intervals stay bridge-compatible")
}
print("Swift motion candidate synthetic tests passed")


// Experimental Kalman core: deterministic synthetic input, not field evidence.
do {
    var axis = RunnitKalmanAxis(accuracyM: 3)!
    for _ in 0..<50 { precondition(axis.predict(dt: 0.02, acceleration: 2)) }
    precondition(abs(axis.position - 1) < 0.000001)
    precondition(abs(axis.velocity - 2) < 0.000001)
    let prior = axis.position
    precondition(!axis.observe(position: 500, accuracyM: 2))
    precondition(axis.position == prior)
    precondition(!axis.predict(dt: 1, acceleration: 0))
    precondition(!axis.predict(dt: 0.02, acceleration: .nan))
    let variance = axis.p00
    precondition(axis.observe(position: 1.2, accuracyM: 3))
    precondition(axis.position > prior && axis.position < 1.2)
    precondition(axis.p00 >= 0 && axis.p00 < variance && axis.p11 >= 0)
    precondition(RunnitKalmanAxis(accuracyM: 20) == nil)
}


do {
    let plane = RunnitLocalPlane(latitude: 0, longitude: 179.9999)!
    let p = plane.project(latitude: 0.0001, longitude: -179.9999)!
    precondition(abs(p.east - 22.239) < 0.02 && abs(p.north - 11.1195) < 0.02)
    precondition(plane.project(latitude: 1, longitude: 0) == nil)
    precondition(RunnitLocalPlane(latitude: 90, longitude: 0) == nil)
    var filter = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    for i in 1...50 {
        precondition(filter.predict(to: Double(i)/50, eastAcceleration: 2, northAcceleration: 2))
    }
    precondition(abs(filter.distanceM - sqrt(2)) < 0.000001)
    precondition(abs(filter.speedMps - 2*sqrt(2)) < 0.000001)
    let old = filter.east.position
    precondition(!filter.observe(at: 1, east: 1.2, north: 500, accuracyM: 3))
    precondition(filter.east.position == old)
    precondition(!filter.observe(at: 0.9, east: 1, north: 1, accuracyM: 3))
    precondition(filter.observe(at: 1, east: 1.2, north: 1.2, accuracyM: 3))
    precondition(!filter.observe(at: 1, east: 1.2, north: 1.2, accuracyM: 3))
    precondition(!filter.predict(to: 5, eastAcceleration: 0, northAcceleration: 0))
}


do {
    var timeline = RunnitFusionTimeline(filter: RunnitKalmanPlane(time: 0, accuracyM: 3)!)
    for i in 1...100 {
        precondition(timeline.push(.init(time: Double(i)/50, east: 2, north: 0)))
    }
    precondition(timeline.observe(time: 0.99, east: 0.9801, north: 0, accuracyM: 3))
    precondition(abs(timeline.filter.distanceM - 0.9801) < 0.000001)
    precondition(!timeline.observe(time: 0.9, east: 0, north: 0, accuracyM: 3))
    precondition(!timeline.observe(time: 2.1, east: 4, north: 0, accuracyM: 3))
    precondition(timeline.observe(time: 2, east: 4, north: 0, accuracyM: 3))
    precondition(abs(timeline.filter.distanceM - 4) < 0.000001)
    var gap = RunnitFusionTimeline(filter: RunnitKalmanPlane(time: 0, accuracyM: 3)!)
    precondition(gap.push(.init(time: 1, east: 0, north: 0)))
    precondition(!gap.observe(time: 1, east: 0, north: 0, accuracyM: 3))
    precondition(gap.filter.time == 0)
}


do {
    let identity: [Double] = [1,0,0,0,1,0,0,0,1]
    let rotated: [Double] = [0,-1,0,1,0,0,0,0,1]
    let a = RunnitEarthAcceleration.project(x: 1, y: 0, z: 0, matrix: identity)!
    let b = RunnitEarthAcceleration.project(x: 0, y: 1, z: 0, matrix: rotated)!
    check(abs(a.north - 9.80665) < 0.000001 && abs(a.east) < 0.000001, "north axis")
    check(abs(a.north-b.north) < 0.000001 && abs(a.east-b.east) < 0.000001, "rotation invariant")
    check(RunnitEarthAcceleration.project(x: .nan, y: 0, z: 0, matrix: identity) == nil, "invalid acceleration")
    var fusion = RunnitNativeFusion(filter: RunnitKalmanPlane(time: 0, accuracyM: 3)!)
    fusion.observe(time: 1, east: 1, north: 0, accuracy: 3)
    check(fusion.accepted == 0, "wait for IMU")
    for i in 1...50 { fusion.push(.init(time: Double(i)/50, east: 2, north: 0)) }
    check(fusion.accepted == 1 && !fusion.failed, "queued GPS applied at measurement time")
    check(abs(fusion.timeline.filter.distanceM-1) < 0.000001, "fused displacement")
    var gap = RunnitNativeFusion(filter: RunnitKalmanPlane(time: 0, accuracyM: 3)!)
    gap.observe(time: 1, east: 1, north: 0, accuracy: 3)
    gap.push(.init(time: 1, east: 2, north: 0))
    check(gap.failed && gap.accepted == 0, "gap fails closed")
}


do {
    for matrix: [Double] in [[0,0,0,0,0,0,0,0,0], [2,0,0,0,1,0,0,0,1], [1,0,0,1,0,0,0,0,1], [-1,0,0,0,1,0,0,0,1], [1,0,0,0,1,0,0,0,Double.nan]] {
        check(RunnitEarthAcceleration.project(x: 0.1, y: 0, z: 0, matrix: matrix) == nil, "reject invalid rotation")
    }
    let c = sqrt(0.5)
    let tilted: [Double] = [c,0,c,0,1,0,-c,0,c]
    let a = RunnitEarthAcceleration.project(x: c, y: 0, z: -c, matrix: tilted)!
    check(abs(a.north - 9.80665) < 0.000001 && abs(a.east) < 0.000001, "tilted phone preserves north acceleration")
}


do {
    var plane = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    check(plane.predict(to: 0.1, eastAcceleration: 0, northAcceleration: 0), "predict for joint gate")
    let before = plane.distanceM
    check(!plane.observe(at: 0.1, east: 14, north: 14, accuracyM: 3), "reject diagonal outlier")
    check(plane.distanceM == before && plane.lastObservation == 0, "joint rejection is atomic")
    check(plane.observe(at: 0.1, east: 14, north: 0, accuracyM: 3), "accept plausible axial innovation")
    var precise = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    var noisy = precise
    check(precise.predict(to: 0.1, eastAcceleration: 0, northAcceleration: 0), "predict precise")
    check(noisy.predict(to: 0.1, eastAcceleration: 0, northAcceleration: 0), "predict noisy")
    check(precise.observe(at: 0.1, east: 3, north: 0, accuracyM: 1), "precise observation")
    check(noisy.observe(at: 0.1, east: 3, north: 0, accuracyM: 10), "noisy observation")
    check(precise.distanceM > noisy.distanceM, "more precise GPS receives greater weight")
}


do {
    var bias = RunnitStationaryBias()
    for i in 0...60 {
        bias.push(time: Double(i)*0.02, east: 0.1, north: -0.05, rotation: 0.01, magnitude: 0.12)
    }
    let estimate = bias.estimate(at: 1.22)
    check(estimate != nil && abs(estimate!.east-0.1) < 0.000001, "stationary bias estimate")
    check(bias.estimate(at: 1.5) == nil, "reject stale calibration")
    bias.push(time: 1.24, east: 0.1, north: 0, rotation: 0.5, magnitude: 0.1)
    check(bias.estimate(at: 1.24) == nil, "rotation resets calibration")
    for i in 0...60 {
        bias.push(time: 2+Double(i)*0.02, east: i % 2 == 0 ? 0.3 : -0.3, north: 0, rotation: 0, magnitude: 0.3)
    }
    check(bias.estimate(at: 3.2) == nil, "reject unstable acceleration")
}


do {
    var plane = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    check(plane.predict(to: 0.2, eastAcceleration: 1, northAcceleration: 1), "predict small drift")
    let speed = plane.speedMps
    check(!plane.observeStationary(at: 0.1), "reject stale zero velocity")
    check(plane.observeStationary(at: 0.2), "accept confirmed stationary update")
    check(plane.speedMps < speed && plane.lastObservation == 0, "reduce drift without refreshing GPS")
    var moving = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    check(moving.predict(to: 0.2, eastAcceleration: 5, northAcceleration: 0), "predict moving runner")
    let before = moving.speedMps
    check(!moving.observeStationary(at: 0.2) && moving.speedMps == before, "reject moving state atomically")
}


do {
    var evidence = RunnitStationaryEvidence()
    for i in 0...60 {
        evidence.motion(time: Double(i)*0.02, magnitude: 0.1, rotation: 0.01)
    }
    check(!evidence.confirmed(at: 1.2), "IMU alone cannot establish rest")
    evidence.gps(time: 0.2, speed: 0.1, accuracy: 0.2)
    evidence.gps(time: 1.2, speed: 0.1, accuracy: 0.2)
    check(evidence.confirmed(at: 1.2), "overlapping stationary evidence")
    check(!evidence.confirmed(at: 1.4), "reject stale motion evidence")
    evidence.gps(time: 1.21, speed: 4, accuracy: 0.1)
    check(!evidence.confirmed(at: 1.21), "constant velocity is not rest")
    evidence.gps(time: 1.22, speed: 0, accuracy: -1)
    check(!evidence.confirmed(at: 1.22), "unknown speed accuracy is not rest")
    evidence.motion(time: 1.23, magnitude: 0.1, rotation: 1)
    check(!evidence.confirmed(at: 1.23), "rotation invalidates evidence")
}


do {
    var plane = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    check(plane.predict(to: 0.2, eastAcceleration: 0, northAcceleration: 0), "predict GPS velocity")
    check(plane.observe(at: 0.2, east: 0, north: 0, accuracyM: 3), "position before velocity")
    var noisy = plane
    check(!plane.observeGPSVelocity(at: 0.1, speed: 4, speedAccuracy: 0.2, course: 90, courseAccuracy: 5), "reject stale velocity")
    check(!plane.observeGPSVelocity(at: 0.2, speed: 4, speedAccuracy: 0.2, course: 90, courseAccuracy: -1), "reject unknown course accuracy")
    check(plane.observeGPSVelocity(at: 0.2, speed: 4, speedAccuracy: 0.2, course: 90, courseAccuracy: 5), "accept eastward velocity")
    check(noisy.observeGPSVelocity(at: 0.2, speed: 4, speedAccuracy: 2, course: 90, courseAccuracy: 30), "accept noisy velocity")
    check(plane.east.velocity > noisy.east.velocity && abs(plane.north.velocity) < 0.000001, "accuracy weighting and course convention")
}


do {
    let initial = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    var withVelocity = RunnitNativeFusion(filter: initial)
    var baseline = RunnitNativeFusion(filter: initial)
    let v = RunnitGPSVelocity(speed: 2, speedAccuracy: 0.2, course: 90, courseAccuracy: 5)
    withVelocity.observe(time: 0.2, east: 0, north: 0, accuracy: 3, velocity: v)
    baseline.observe(time: 0.2, east: 0, north: 0, accuracy: 3)
    for i in 1...10 {
        let sample = RunnitFusionTimeline.Sample(time: Double(i)*0.02, east: 0, north: 0)
        withVelocity.push(sample); baseline.push(sample)
    }
    check(withVelocity.accepted == 1 && !withVelocity.failed, "queued velocity accepted at measurement time")
    check(withVelocity.timeline.filter.speedMps > baseline.timeline.filter.speedMps, "queued velocity affects estimate")
    withVelocity.observe(time: 0.2, east: 0, north: 0, accuracy: 3, velocity: v)
    check(withVelocity.accepted == 1, "duplicate velocity not applied")
}


do {
    var plane = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    let initial = plane.positionUncertaintyM!
    check(initial > 0 && plane.velocityUncertaintyMps! > 0, "initial uncertainty is positive")
    check(plane.predict(to: 0.2, eastAcceleration: 0, northAcceleration: 0), "predict uncertainty")
    let predicted = plane.positionUncertaintyM!
    check(predicted > initial, "position uncertainty grows without GPS")
    check(plane.observe(at: 0.2, east: 0, north: 0, accuracyM: 3), "observe position uncertainty")
    check(plane.positionUncertaintyM! < predicted, "position observation reduces uncertainty")
    let velocityBefore = plane.velocityUncertaintyMps!
    check(plane.observeGPSVelocity(at: 0.2, speed: 1, speedAccuracy: 0.2, course: 90, courseAccuracy: 5), "observe velocity uncertainty")
    check(plane.velocityUncertaintyMps! < velocityBefore, "velocity observation reduces uncertainty")
}


do {
    var fusion = RunnitNativeFusion(filter: RunnitKalmanPlane(time: 0, accuracyM: 3)!)
    check(!fusion.isGPSFresh(at: 0), "anchor alone is not a fresh observation")
    fusion.observe(time: 0.2, east: 0, north: 0, accuracy: 3)
    for i in 1...10 {
        fusion.push(.init(time: Double(i)*0.02, east: 0, north: 0))
    }
    check(fusion.isGPSFresh(at: 0.2), "accepted GPS is fresh")
    check(!fusion.isGPSFresh(at: 0.1), "reject backwards freshness clock")
    for i in 11...161 {
        fusion.push(.init(time: Double(i)*0.02, east: 0, north: 0))
    }
    check(fusion.failed && !fusion.isGPSFresh(at: 3.22), "GPS outage fails closed")
    fusion.observe(time: 3.22, east: 0, north: 0, accuracy: 3)
    check(fusion.accepted == 1, "failed fusion cannot silently recover")
}

do {
    check(RunnitKalmanPlane.goAnchorAccuracy(accuracyM: 3, age: 0) == 3, "fresh anchor unchanged")
    check(RunnitKalmanPlane.goAnchorAccuracy(accuracyM: 3, age: 1) == 3.5, "older anchor inflated")
    check(RunnitKalmanPlane.goAnchorAccuracy(accuracyM: 3, age: 1.01) == nil, "stale anchor rejected")
    check(RunnitKalmanPlane.goAnchorAccuracy(accuracyM: 3, age: -1) == nil, "future anchor rejected")
    check(RunnitKalmanPlane.goAnchorAccuracy(accuracyM: .nan, age: 0) == nil, "invalid accuracy rejected")
}

do {
    var timeline = RunnitFusionTimeline(filter: RunnitKalmanPlane(time: 0, accuracyM: 3)!)
    for i in 1...10 {
        check(timeline.push(.init(time: Double(i)*0.02, east: 2, north: 0)), "buffer acceleration")
    }
    let predicted = timeline.predictedState()!
    check(abs(predicted.time - 0.2) < 0.000001 && predicted.distanceM > 0, "predict between fixes")
    check(timeline.filter.time == 0 && timeline.filter.distanceM == 0, "prediction leaves committed state unchanged")
    check(timeline.observe(time: 0.1, east: 0, north: 0, accuracyM: 3), "delayed correction remains possible")
    check(timeline.predictedState()!.time == 0.2, "replay remaining samples")
    var gap = RunnitFusionTimeline(filter: RunnitKalmanPlane(time: 0, accuracyM: 3)!)
    check(gap.push(.init(time: 0.3, east: 0, north: 0)), "buffer gap")
    check(gap.predictedState() == nil, "reject prediction across motion gap")
}

do {
    for target in [50, 60, 100] {
        var plane = RunnitKalmanPlane(time: 0, accuracyM: 3)!
        // Accelerate at 10 m/s² for one second, then coast at 10 m/s.
        for i in 1...4 {
            check(plane.predict(to: Double(i)/4, eastAcceleration: 10, northAcceleration: 0), "accelerate crossing fixture")
        }
        let expected = (Double(target)-5)/10+1
        for i in 5...Int(expected*4-1) {
            check(plane.predict(to: Double(i)/4, eastAcceleration: 0, northAcceleration: 0), "coast crossing fixture")
            if i % 4 == 0 {
                check(plane.observe(at: Double(i)/4, east: 5 + 10*(Double(i)/4-1), north: 0, accuracyM: 3), "periodic GPS correction in crossing fixture")
            }
        }
        let before = plane
        check(plane.predict(to: expected, eastAcceleration: 0, northAcceleration: 0), "reach target")
        check(abs((RunnitFusionCrossing.estimate(targetM: target, go: 0, before: before, after: plane) ?? -1)-expected)<0.000001, "interpolate target crossing")
        check(RunnitFusionCrossing.estimate(targetM: target, go: 0, before: plane, after: before) == nil, "reject reversed samples")
        check(RunnitFusionCrossing.estimate(targetM: target, go: 0, before: before, after: before) == nil, "reject duplicate samples")
        check(RunnitFusionCrossing.estimate(targetM: target, go: expected, before: before, after: plane) == nil, "reject pre-GO samples")
    }
}

do {
    var plane = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    for i in 1...21 {
        let time = Double(i)/4
        check(plane.predict(to: time, eastAcceleration: i <= 4 ? 10 : 0, northAcceleration: 0), "crossing setup")
        if i % 4 == 0 {
            let distance = 5 + 10*(time-1)
            check(plane.observe(at: time, east: distance, north: 0, accuracyM: 3), "crossing setup correction")
        }
    }
    var timeline = RunnitFusionTimeline(filter: plane, targetM: 50)
    check(timeline.push(.init(time: 5.5, east: 0, north: 0)), "crossing buffer")
    check(timeline.correctedCrossing == nil, "prediction alone cannot commit crossing")
    check(timeline.crossingUncertainty == nil, "prediction alone cannot commit uncertainty")
    check(timeline.observe(time: 5.5, east: 50, north: 0, accuracyM: 3), "accept crossing correction")
    check(timeline.correctedCrossing != nil, "GPS-supported candidate")
    check((timeline.crossingUncertainty ?? -1) > 0, "crossing has positive timing uncertainty")
    check(timeline.push(.init(time: 5.75, east: 0, north: 0)), "buffer next fix")
    check(timeline.observe(time: 5.75, east: 45, north: 0, accuracyM: 1), "accept retreat correction")
    check(timeline.correctedCrossing == nil, "retract crossing after correction below target")
    check(timeline.crossingUncertainty == nil, "retract paired uncertainty")
}

do {
    let estimate = RunnitFusionCrossing.timingUncertainty(positionRMS: 1, radialSpeed: 10, interval: 0.02)!
    check(abs(estimate - 0.11) < 0.000001, "timing uncertainty includes sampling allowance")
    check(RunnitFusionCrossing.timingUncertainty(positionRMS: 2, radialSpeed: 10, interval: 0.02)! > estimate, "worse position increases timing uncertainty")
    check(RunnitFusionCrossing.timingUncertainty(positionRMS: 1, radialSpeed: 5, interval: 0.02)! > estimate, "slower radial crossing increases timing uncertainty")
    check(RunnitFusionCrossing.timingUncertainty(positionRMS: 1, radialSpeed: 0, interval: 0.02) == nil, "reject stationary crossing")
    check(RunnitFusionCrossing.timingUncertainty(positionRMS: .nan, radialSpeed: 10, interval: 0.02) == nil, "reject invalid covariance")
    check(RunnitFusionCrossing.timingUncertainty(positionRMS: 1, radialSpeed: 10, interval: 0.3) == nil, "reject sampling gap")
}

do {
    typealias Q = RunnitCrossingQuality
    check(Q.classify(failed: false, fresh: true, crossing: 6, uncertainty: 0.1) == .lowUncertainty, "inclusive provisional threshold")
    check(Q.classify(failed: false, fresh: true, crossing: 6, uncertainty: 0.101) == .elevatedUncertainty, "above target")
    check(Q.classify(failed: true, fresh: true, crossing: 6, uncertainty: 0.01) == .invalid, "failure overrides quality")
    check(Q.classify(failed: false, fresh: false, crossing: 6, uncertainty: 0.01) == .invalid, "stale crossing invalid")
    check(Q.classify(failed: false, fresh: true, crossing: nil, uncertainty: nil) == .unavailable, "no crossing yet")
    check(Q.classify(failed: false, fresh: true, crossing: 6, uncertainty: nil) == .invalid, "incomplete pair")
    check(Q.classify(failed: false, fresh: true, crossing: 6, uncertainty: .nan) == .invalid, "invalid uncertainty")
    let fusion = RunnitNativeFusion(filter: RunnitKalmanPlane(time: 0, accuracyM: 3)!, targetM: 50)
    check(fusion.crossingQuality(at: 0) == .unavailable, "adapter starts without crossing")
}

do {
    var plane = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    for i in 1...21 {
        let time = Double(i)/4
        check(plane.predict(to: time, eastAcceleration: i <= 4 ? 10 : 0, northAcceleration: 0), "retreat fixture")
        if i % 4 == 0 {
            check(plane.observe(at: time, east: 5+10*(time-1), north: 0, accuracyM: 3), "retreat fixture GPS")
        }
    }
    var timeline = RunnitFusionTimeline(filter: plane, targetM: 50)
    // Cross 50m, reverse, then receive a GPS correction above the target.
    for i in 22...26 {
        check(timeline.push(.init(time: Double(i)/4, east: i == 22 ? 0 : -40, north: 0)), "buffer retreat")
    }
    check(timeline.predictedState()!.distanceM < 50, "prediction retreated below target")
    check(timeline.observe(time: 6.5, east: 55, north: 0, accuracyM: 0), "accept correction after retreat")
    check(timeline.filter.distanceM >= 50, "correction above target")
    check(timeline.correctedCrossing == nil && timeline.crossingUncertainty == nil, "correction cannot resurrect abandoned crossing")
}

do {
    let plane = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    var covered = RunnitNativeFusion(filter: plane)
    covered.push(.init(time: 0.1, east: 0, north: 0))
    covered.observe(time: 0.1, east: 1000, north: 0, accuracy: 1)
    check(covered.failed && covered.accepted == 0, "covered rejected fix fails immediately")
    check(!covered.isGPSFresh(at: 0.1), "rejected fix cannot refresh GPS")
    var queued = RunnitNativeFusion(filter: plane)
    queued.observe(time: 0.1, east: 1000, north: 0, accuracy: 1)
    check(!queued.failed && queued.accepted == 0, "future fix waits for IMU coverage")
    queued.push(.init(time: 0.1, east: 0, north: 0))
    check(queued.failed && queued.accepted == 0, "queued rejection matches immediate rejection")
    var valid = RunnitNativeFusion(filter: plane)
    valid.push(.init(time: 0.1, east: 0, north: 0))
    valid.observe(time: 0.1, east: 0, north: 0, accuracy: 1)
    valid.observe(time: 0.1, east: 1000, north: 0, accuracy: 1)
    check(!valid.failed && valid.accepted == 1, "duplicate accepted timestamp ignored")
}

do {
    typealias E = RunnitFairPlayEvidence
    check(E.speedAgreement(gpsSpeed: 10, gpsAccuracy: 0.2, fusionSpeed: 9, fusionRMS: 0.3) == .consistent, "ordinary sprint agreement")
    check(E.speedAgreement(gpsSpeed: 20, gpsAccuracy: 0.2, fusionSpeed: 5, fusionRMS: 0.3) == .inconsistent, "large speed contradiction")
    check(E.speedAgreement(gpsSpeed: 20, gpsAccuracy: 3, fusionSpeed: 5, fusionRMS: 0.3) == .insufficient, "poor GPS not a contradiction")
    check(E.speedAgreement(gpsSpeed: nil, gpsAccuracy: nil, fusionSpeed: 5, fusionRMS: 0.3) == .insufficient, "missing GPS")
    check(E.speedAgreement(gpsSpeed: 10, gpsAccuracy: 0.2, fusionSpeed: 9, fusionRMS: .nan) == .insufficient, "invalid uncertainty")
    check(E.speedAgreement(gpsSpeed: 10, gpsAccuracy: 0, fusionSpeed: 8, fusionRMS: 0) == .consistent, "inclusive tolerance")
}

do {
    typealias E = RunnitFairPlayEvidence
    check(E.accelerationEvidence(startSpeed: 0, endSpeed: 8, startRMS: 0.2, endRMS: 0.2, interval: 1) == .consistent, "plausible sprint acceleration")
    check(E.accelerationEvidence(startSpeed: 0, endSpeed: 20, startRMS: 0.1, endRMS: 0.1, interval: 1) == .inconsistent, "large sustained speed change")
    check(E.accelerationEvidence(startSpeed: 20, endSpeed: 0, startRMS: 0.1, endRMS: 0.1, interval: 1) == .inconsistent, "large sustained deceleration")
    check(E.accelerationEvidence(startSpeed: 0, endSpeed: 20, startRMS: 1, endRMS: 1, interval: 1) == .consistent, "uncertainty allowance")
    check(E.accelerationEvidence(startSpeed: 0, endSpeed: 20, startRMS: 3, endRMS: 1, interval: 1) == .insufficient, "poor speed estimate")
    check(E.accelerationEvidence(startSpeed: 0, endSpeed: 20, startRMS: 0, endRMS: 0, interval: 0.1) == .insufficient, "short spike not evidence")
    check(E.accelerationEvidence(startSpeed: 0, endSpeed: 20, startRMS: 0, endRMS: 0, interval: 3) == .insufficient, "long interval not evidence")
    check(E.accelerationEvidence(startSpeed: .nan, endSpeed: 20, startRMS: 0, endRMS: 0, interval: 1) == .insufficient, "invalid speed")
}

do {
    typealias E = RunnitFairPlayEvidence
    check(E.displacementEvidence(distance: 12, startAccuracy: 1, endAccuracy: 1, interval: 1) == .consistent, "plausible sprint displacement")
    check(E.displacementEvidence(distance: 50, startAccuracy: 1, endAccuracy: 1, interval: 1) == .inconsistent, "large precise GPS jump")
    check(E.displacementEvidence(distance: 21, startAccuracy: 1, endAccuracy: 1, interval: 1) == .consistent, "inclusive speed envelope")
    check(E.displacementEvidence(distance: 21, startAccuracy: 0.5, endAccuracy: 0.5, interval: 1) == .inconsistent, "smaller uncertainty exposes contradiction")
    check(E.displacementEvidence(distance: 50, startAccuracy: 6, endAccuracy: 1, interval: 1) == .insufficient, "poor fix not evidence")
    check(E.displacementEvidence(distance: 50, startAccuracy: 1, endAccuracy: 1, interval: 0) == .insufficient, "duplicate timestamp")
    check(E.displacementEvidence(distance: 50, startAccuracy: 1, endAccuracy: 1, interval: 3) == .insufficient, "long gap")
    check(E.displacementEvidence(distance: .infinity, startAccuracy: 1, endAccuracy: 1, interval: 1) == .insufficient, "invalid distance")
}

do {
    typealias E = RunnitFairPlayEvidence
    let motion = RunnitMotionSummary(candidates: 12, samples: 200, gaps: 0, coverage: 0.98, cadence: 180, state: "sprint-like")
    check(E.strideEvidence(motion: motion, speed: 9, speedRMS: 0.2, duration: 4) == .consistent, "plausible step length")
    check(E.strideEvidence(motion: motion, speed: 20, speedRMS: 0.2, duration: 4) == .inconsistent, "implausibly long inferred steps")
    check(E.strideEvidence(motion: motion, speed: 16, speedRMS: 1, duration: 4) == .consistent, "allow speed uncertainty")
    check(E.strideEvidence(motion: motion, speed: 20, speedRMS: 2, duration: 4) == .insufficient, "poor speed estimate")
    check(E.strideEvidence(motion: motion, speed: 9, speedRMS: 0.2, duration: 1) == .insufficient, "short window")
    check(E.strideEvidence(motion: motion, speed: 0, speedRMS: 0, duration: 4) == .insufficient, "stationary motion not running evidence")
    let incomplete = RunnitMotionSummary(candidates: 12, samples: 200, gaps: 1, coverage: 0.98, cadence: 180, state: "incomplete")
    check(E.strideEvidence(motion: incomplete, speed: 20, speedRMS: 0.2, duration: 4) == .insufficient, "motion gap not evidence")
    let noCadence = RunnitMotionSummary(candidates: 0, samples: 200, gaps: 0, coverage: 0.98, cadence: nil, state: "insufficient")
    check(E.strideEvidence(motion: noCadence, speed: 20, speedRMS: 0.2, duration: 4) == .insufficient, "missing peaks not evidence")
}

do {
    typealias E = RunnitTransportEvidence
    let quiet = RunnitMotionSummary(candidates: 0, samples: 250, gaps: 0, coverage: 0.98, cadence: nil, state: "insufficient")
    let running = RunnitMotionSummary(candidates: 16, samples: 250, gaps: 0, coverage: 0.98, cadence: 192, state: "sprint-like")
    check(E.evaluate(motion: quiet, minimumSpeed: 7, maximumSpeedRMS: 0.2, duration: 5) == .transportLike, "sustained speed without peaks")
    check(E.evaluate(motion: running, minimumSpeed: 7, maximumSpeedRMS: 0.2, duration: 5) == .noPattern, "running rhythm")
    check(E.evaluate(motion: quiet, minimumSpeed: 2, maximumSpeedRMS: 0.2, duration: 5) == .insufficient, "low speed")
    check(E.evaluate(motion: quiet, minimumSpeed: 7, maximumSpeedRMS: 1, duration: 5) == .insufficient, "uncertain sustained speed")
    check(E.evaluate(motion: quiet, minimumSpeed: 7, maximumSpeedRMS: 0.2, duration: 2) == .insufficient, "short window")
    let gap = RunnitMotionSummary(candidates: 0, samples: 250, gaps: 1, coverage: 0.98, cadence: nil, state: "incomplete")
    check(E.evaluate(motion: gap, minimumSpeed: 7, maximumSpeedRMS: 0.2, duration: 5) == .insufficient, "missing motion not transport evidence")
    let sparse = RunnitMotionSummary(candidates: 0, samples: 30, gaps: 0, coverage: 0.98, cadence: nil, state: "insufficient")
    check(E.evaluate(motion: sparse, minimumSpeed: 7, maximumSpeedRMS: 0.2, duration: 5) == .insufficient, "sparse sampling")
}

do {
    func fixture(force: Double = 0.5, impact: Double = 40, gap: Double = 0, count: Int = 16) -> Bool {
        var evidence = RunnitBallisticEvidence()
        for i in 0..<count { evidence.push(time: Double(i) * 0.02, specificForce: force) }
        evidence.push(time: Double(count) * 0.02 + gap, specificForce: impact)
        return evidence.detected
    }
    check(fixture(), "free fall followed by impact")
    check(!fixture(force: 9.81), "impact without free fall")
    check(!fixture(impact: 12), "free fall without impact")
    check(!fixture(gap: 0.2), "sampling gap invalidates free fall")
    check(!fixture(count: 5), "brief low force not ballistic evidence")
    check(!fixture(count: 120), "excessively long low force")
    var delayed = RunnitBallisticEvidence()
    for i in 0..<16 { delayed.push(time: Double(i) * 0.02, specificForce: 0.5) }
    for i in 16..<26 { delayed.push(time: Double(i) * 0.02, specificForce: 9.81) }
    delayed.push(time: 0.52, specificForce: 40)
    check(!delayed.detected, "late impact not associated")
}

do {
    func rotated(_ rate: Double?, gap: Bool = false) -> RunnitBallisticEvidence {
        var e = RunnitBallisticEvidence()
        for i in 0..<16 {
            e.push(time: Double(i)*0.02, specificForce: 0.5, rotationRate: gap && i == 10 ? nil : rate)
        }
        e.push(time: 0.32, specificForce: 40)
        return e
    }
    check(rotated(8).rotationCorroborated, "rotation during free fall")
    check(rotated(0).detected && !rotated(0).rotationCorroborated, "nonrotating ballistic event")
    check(rotated(nil).detected && !rotated(nil).rotationCorroborated, "missing gyro does not suppress event")
    check(!rotated(8, gap: true).rotationCorroborated, "missing gyro resets rotation accumulation")
    check(!rotated(.nan).rotationCorroborated, "invalid gyro")
    check(!rotated(100).rotationCorroborated, "out of range gyro")
}

do {
    typealias A = RunnitFairPlayAssessment
    func assess(_ values: [RunnitFairPlayEvidence], _ transport: RunnitTransportEvidence = .noPattern, _ ballistic: Bool? = false) -> A {
        A.evaluate(speed: values[0], acceleration: values[1], displacement: values[2], stride: values[3], transport: transport, ballistic: ballistic)
    }
    check(assess([.consistent,.consistent,.consistent,.consistent]) == .noContradiction, "complete consistent evidence")
    check(assess([.consistent,.consistent,.insufficient,.consistent]) == .insufficient, "missing kinematics")
    check(assess([.insufficient,.insufficient,.insufficient,.insufficient], .insufficient) == .insufficient, "no evidence")
    check(assess([.inconsistent,.consistent,.consistent,.consistent]) == .review, "single contradiction for review")
    check(assess([.inconsistent,.inconsistent,.inconsistent,.inconsistent]) == .review, "correlated contradictions do not escalate")
    check(assess([.consistent,.consistent,.consistent,.consistent], .transportLike) == .review, "ambiguous transport review")
    check(assess([.insufficient,.insufficient,.insufficient,.insufficient], .insufficient, true) == .review, "ballistic review not verdict")
    check(assess([.consistent,.consistent,.consistent,.consistent], .insufficient) == .insufficient, "missing transport evidence")
}

do {
    typealias A = RunnitFairPlayAssessment
    check(A.evaluate(speed: .consistent, acceleration: .consistent, displacement: .consistent, stride: .consistent, transport: .noPattern, ballistic: nil) == .insufficient, "missing ballistic coverage cannot be clean")
    check(A.evaluate(speed: .inconsistent, acceleration: .consistent, displacement: .consistent, stride: .consistent, transport: .noPattern, ballistic: nil) == .review, "missing ballistic coverage does not hide contradiction")
    check(A.evaluate(speed: .consistent, acceleration: .consistent, displacement: .consistent, stride: .consistent, transport: .noPattern, ballistic: false) == .noContradiction, "observed absence with complete evidence")
}

do {
    var capture = RunnitBallisticCapture()
    for i in 0...100 {
        let force: Double = i >= 60 && i < 76 ? 0.5 : (i == 76 ? 40 : 9.81)
        capture.push(time: Double(i)*0.02, specificForce: force, rotationRate: 8)
    }
    check(capture.summarize(from: 0, through: 1).detected == false, "post-finish event excluded")
    check(capture.summarize(from: 0, through: 2).detected == true, "in-window event detected")
    check(capture.summarize(from: 0, through: 1.4).detected == false, "impact outside window excluded")
    check(capture.summarize(from: -0.2, through: 1).detected == nil, "missing leading coverage")
    check(capture.summarize(from: 0, through: 0.2).detected == nil, "short window")
    var gap = RunnitBallisticCapture()
    for i in 0...50 where i != 20 && i != 21 && i != 22 {
        gap.push(time: Double(i)*0.02, specificForce: 9.81, rotationRate: nil)
    }
    check(gap.summarize(from: 0, through: 1).detected == nil, "gap cannot imply absence")
}

do {
    var timeline = RunnitFusionTimeline(filter: RunnitKalmanPlane(time: 0, accuracyM: 1)!)
    for i in 1...10 {
        check(timeline.push(.init(time: Double(i)*0.02, east: 0, north: 0)), "FairPlay replay sample")
    }
    check(timeline.observe(time: 0.2, east: 0, north: 0, accuracyM: 1), "FairPlay accepted fix")
    check(timeline.fairPlaySamples.count == 1, "one aligned evidence sample")
    check(timeline.fairPlaySamples.first?.time == 0.2, "evidence timestamp")
    check(timeline.fairPlaySamples.first?.speed == .insufficient, "missing GPS velocity")
    check(timeline.fairPlaySamples.first?.acceleration == .insufficient, "short acceleration interval")
    check(!timeline.observe(time: 0.2, east: 0, north: 0, accuracyM: 1), "duplicate rejected")
    check(timeline.fairPlaySamples.count == 1, "rejected fix adds no evidence")
}

do {
    let motion = RunnitMotionSummary(candidates: 0, samples: 250, gaps: 0, coverage: 1, cadence: nil, state: "insufficient")
    let points = (0...5).map { (time: Double($0), speed: 8.0, rms: 0.5) }
    check(RunnitMotionFairPlayWindow.evaluate(from: 0, through: 5, speeds: points, motion: motion).transport == .transportLike, "matched transport window")
    check(RunnitMotionFairPlayWindow.evaluate(from: 0, through: 5, speeds: Array(points.dropFirst()), motion: motion).transport == .insufficient, "missing start coverage")
    check(RunnitMotionFairPlayWindow.evaluate(from: 0, through: 5, speeds: points.filter { $0.time != 2 }, motion: motion).transport == .insufficient, "missing interior coverage")
    check(RunnitMotionFairPlayWindow.evaluate(from: 0, through: 5, speeds: points + [(time: 6, speed: 0, rms: 9)], motion: motion).transport == .transportLike, "post-finish speed ignored")
}

do {
    func assess(_ time: Double, _ evidence: RunnitFairPlayEvidence, _ ballistic: Bool? = false) -> RunnitFairPlayAssessment {
        RunnitFairPlayRaceSummary.evaluate(from: 0, through: 5,
            samples: [(time: time, speed: evidence, acceleration: .consistent)],
            displacementContradictionTime: nil, stride: .consistent, transport: .noPattern, ballistic: ballistic)
    }
    check(assess(2, .inconsistent) == .review, "in-window contradiction")
    check(assess(6, .inconsistent) == .insufficient, "post-finish contradiction ignored")
    check(assess(0, .inconsistent) == .insufficient, "GO boundary excluded")
    check(assess(2, .consistent) == .insufficient, "sparse consistency not clean")
    check(assess(2, .consistent, true) == .review, "ballistic review")
    check(assess(2, .consistent, nil) == .insufficient, "missing ballistic evidence")
    // GPS may confirm a crossing only after the actual interpolated finish.
    for (time, expected) in [(104.0, RunnitFairPlayAssessment.review), (105.0, .review), (105.1, .insufficient), (100.0, .insufficient), (Double.nan, .insufficient)] {
        let result = RunnitFairPlayRaceSummary.evaluate(from: 100, through: 105, samples: [],
            displacementContradictionTime: time, stride: .insufficient, transport: .insufficient, ballistic: nil)
        check(result == expected, "displacement contradiction belongs to final race window")
    }
}

 // Shared GPS velocity validation retains every original boundary.
 for speed in [-Double.infinity, -1, 0, 1, 15, 15.01, Double.infinity, Double.nan] {
    check(RunnitGPSVelocity.isValid(speed: speed, speedAccuracy: 0, course: 0, courseAccuracy: 0) == (speed.isFinite && speed >= 1 && speed <= 15), "GPS speed boundary")
 }
 for accuracy in [-1.0, 0, 2, 2.01, Double.nan] {
    check(RunnitGPSVelocity.isValid(speed: 4, speedAccuracy: accuracy, course: 0, courseAccuracy: 0) == (accuracy.isFinite && accuracy >= 0 && accuracy <= 2), "GPS speed accuracy boundary")
 }
 for course in [-1.0, 0, 359.99, 360, Double.nan] {
    check(RunnitGPSVelocity.isValid(speed: 4, speedAccuracy: 0, course: course, courseAccuracy: 0) == (course.isFinite && course >= 0 && course < 360), "GPS course boundary")
 }
 for accuracy in [-1.0, 0, 30, 30.01, Double.nan] {
    check(RunnitGPSVelocity.isValid(speed: 4, speedAccuracy: 0, course: 0, courseAccuracy: accuracy) == (accuracy.isFinite && accuracy >= 0 && accuracy <= 30), "GPS course accuracy boundary")
 }

 // Verify velocity and stationary covariance against the original equations.
 for stationary in [false, true] {
    var axis = RunnitKalmanAxis(accuracyM: 3)!
    check(axis.predict(dt: 0.2, acceleration: 1), "predict before covariance update")
    let old00 = axis.p00, old11 = axis.p11
    let old01 = 0.2 * 25.0 + 9.0 * pow(0.2, 3) / 2
    let r = stationary ? 0.04 : 0.5
    let k0 = old01 / (old11+r), k1 = old11 / (old11+r)
    let expected00 = max(0, old00 - 2*k0*old01 + k0*k0*(old11+r))
    let expected01 = (1-k1)*(old01-k0*old11) + k0*k1*r
    let expected11 = pow(1-k1,2)*old11 + k1*k1*r
    let accepted = stationary ? axis.observeStationaryVelocity() : axis.observeVelocity(0.3, variance: r)
    check(accepted, "velocity covariance update accepted")
    check(abs(axis.p00-expected00)<1e-12 && abs(axis.p11-expected11)<1e-12, "original covariance equations")
    check(axis.predict(dt: 0.1, acceleration: 0), "predict after covariance update")
    let next00 = expected00 + 2 * 0.1 * expected01 + 0.1 * 0.1 * expected11 + 9.0 * pow(0.1,4)/4
    check(abs(axis.p00-next00)<1e-12, "cross covariance preserved")
 }

 // Each caller retains its own accuracy limit.
 for limit in [5.0, 15.0] {
    for value in [-Double.infinity, -1, 0, limit, limit + 0.01, Double.infinity, Double.nan] {
        check(RunnitGPSAccuracy.isValid(value, maximum: limit) == (value.isFinite && value >= 0 && value <= limit), "GPS accuracy boundary")
    }
 }

do {
    let plane = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    for target in [50, 60, 100] {
        var queued = RunnitNativeFusion(filter: plane, targetM: target)
        for i in 1...17 {
            queued.observe(time: Double(i) * 0.1, east: .nan, north: 0, accuracy: 3)
            queued.observe(time: Double(i) * 0.1, east: 0, north: .infinity, accuracy: 3)
        }
        check(!queued.failed && queued.accepted == 0, "malformed coordinates cannot fill queue")
        queued.observe(time: 0.1, east: 0, north: 0, accuracy: 3)
        queued.push(.init(time: 0.1, east: 0, north: 0))
        check(!queued.failed && queued.accepted == 1, "valid replacement timestamp accepted")
        queued.push(.init(time: 0.2, east: 0, north: 0))
        queued.observe(time: 0.2, east: -.infinity, north: 0, accuracy: 3)
        check(!queued.failed && queued.accepted == 1, "covered malformed fix ignored")
        queued.observe(time: 0.2, east: 0, north: 0, accuracy: 3)
        check(!queued.failed && queued.accepted == 2, "covered valid replacement accepted")
    }
}

do {
    let plane = RunnitKalmanPlane(time: 0, accuracyM: 3)!
    for target in [50, 60, 100] {
        var fusion = RunnitNativeFusion(filter: plane, targetM: target)
        fusion.push(.init(time: 0.25, east: 0, north: 0))
        fusion.observe(time: 0.25, east: 0, north: 0, accuracy: 3)
        check(!fusion.failed && fusion.accepted == 1, "inclusive motion gap boundary")
        fusion.observe(time: 0.6, east: 0, north: 0, accuracy: 3)
        fusion.push(.init(time: 0.501, east: 0, north: 0))
        check(fusion.failed && fusion.accepted == 1, "motion gap fails before queued GPS is covered")
        check(!fusion.isGPSFresh(at: 0.501), "failed fusion cannot advertise fresh GPS")
        fusion.push(.init(time: 0.6, east: 0, north: 0))
        check(fusion.accepted == 1, "late coverage cannot recover invalid fusion")
    }
}

do {
    for target in [50, 60, 100] {
        let plane = RunnitKalmanPlane(time: 100, accuracyM: 3)!
        var fusion = RunnitNativeFusion(filter: plane, targetM: target)
        check(fusion.isMotionFresh(at: 100.25), "initial GO grace includes exact boundary")
        check(!fusion.isMotionFresh(at: 100.251), "missing initial motion is stale")
        fusion.push(.init(time: 100.25, east: 0, north: 0))
        fusion.observe(time: 100.25, east: 0, north: 0, accuracy: 3)
        check(fusion.isMotionFresh(at: 100.5), "exact motion freshness boundary")
        check(fusion.isGPSFresh(at: 100.501), "GPS still fresh between watchdog ticks")
        check(fusion.timeline.predictedState() != nil, "prediction alone cannot prove current IMU coverage")
        check(!fusion.isMotionFresh(at: 100.501), "terminal summary must reject stale motion")
        check(!fusion.isMotionFresh(at: 100.249), "backwards motion freshness clock")
        check(!fusion.isMotionFresh(at: .nan), "nonfinite clock rejected")
        fusion.push(.init(time: 100.5, east: 0, north: 0))
        check(fusion.isMotionFresh(at: 100.5), "new valid motion restores freshness before watchdog failure")
        fusion.push(.init(time: 100.751, east: 0, north: 0))
        check(fusion.failed && !fusion.isMotionFresh(at: 100.751), "failed fusion never advertises fresh motion")
    }
}

do {
    for target in [50, 60, 100] {
        let plane = RunnitKalmanPlane(time: 100, accuracyM: 3)!
        var fusion = RunnitNativeFusion(filter: plane, targetM: target)
        fusion.push(.init(time: 100.125, east: 0, north: 0))
        fusion.observe(time: 100.125, east: 0, north: 0, accuracy: 3)
        fusion.observe(time: 100.25, east: 0, north: 0, accuracy: 3)
        check(fusion.accepted == 1, "in-race GPS fix queued until IMU coverage")
        check(fusion.isGPSFresh(at: 100.25) && fusion.isMotionFresh(at: 100.25), "both sensors fresh despite pending fix")
        check(!fusion.hasCoverage(through: 100.25), "freshness cannot establish finish coverage")
        fusion.observe(time: 100.375, east: 0, north: 0, accuracy: 3)
        fusion.push(.init(time: 100.25, east: 0, north: 0))
        check(fusion.accepted == 2, "covered in-race GPS fix drained")
        check(fusion.hasCoverage(through: 100.25), "exact finish boundary covered even with later confirmation queued")
        check(!fusion.hasCoverage(through: 100.251), "unobserved tail remains uncovered")
        check(!fusion.hasCoverage(through: .nan) && !fusion.hasCoverage(through: .infinity), "invalid finish rejected")
        fusion.push(.init(time: 100.375, east: 0, north: 0))
        check(fusion.accepted == 3 && fusion.hasCoverage(through: 100.375), "later coverage drains confirmation")
        fusion.push(.init(time: 100.75, east: 0, north: 0))
        check(fusion.failed && !fusion.hasCoverage(through: 100.25), "failed fusion cannot advertise coverage")
    }
}

do {
    for target in [50, 60, 100] {
        var timeline = RunnitFusionTimeline(filter: RunnitKalmanPlane(time: 100, accuracyM: 3)!, targetM: target)
        check(timeline.push(.init(time: 100.125, east: 2, north: 0)), "first motion")
        check(timeline.observe(time: 100.125, east: 0, north: 0, accuracyM: 3), "committed fix")
        check(timeline.push(.init(time: 100.25, east: 2, north: 0)), "motion through finish")
        check(timeline.push(.init(time: 100.375, east: 30, north: 0)), "post-finish movement")
        let finish = timeline.predictedState(through: 100.25)!
        let partial = timeline.predictedState(through: 100.1875)!
        let live = timeline.predictedState()!
        check(finish.time == 100.25 && partial.time == 100.1875, "exact bounded prediction")
        check(abs(finish.speedMps - partial.speedMps - 0.125) < 1e-8, "partial step integrates only through cutoff")
        check(live.speedMps > finish.speedMps, "later acceleration excluded")
        check(timeline.filter.time == 100.125, "read-only snapshot preserves committed state")
        check(timeline.predictedState(through: 100.125)?.time == 100.125, "exact committed boundary")
        check(timeline.predictedState(through: 100.376) == nil, "no extrapolation beyond coverage")
        check(timeline.predictedState(through: .nan) == nil, "invalid cutoff")
        check(timeline.observe(time: 100.375, east: live.distanceM, north: 0, accuracyM: 3), "post-finish correction")
        check(timeline.predictedState(through: 100.25) == nil, "no rewind through committed GPS correction")
        check(timeline.predictedState()?.time == 100.375, "live snapshot remains available")
    }
}

do {
    for target in [50, 60, 100] {
        var estimator = RunnitSprintEstimator(targetM: target, anchorSeconds: 0)!
        let approach = Double(target) - 2
        for i in 1...10 {
            check(estimator.accept(seconds: Double(i), displacementM: approach * Double(i)/10,
                segmentM: approach/10, accuracyM: 3), "candidate approach")
        }
        check(estimator.accept(seconds: 11, displacementM: Double(target)+2, segmentM: 4, accuracyM: 3), "first crossing")
        check(estimator.crossing == 10.5 && estimator.finishSeconds == nil, "candidate available before confirmation")
        check(estimator.accept(seconds: 12, displacementM: Double(target)-1, segmentM: 3, accuracyM: 3), "retreat")
        check(estimator.crossing == nil, "retreat clears candidate")
        check(estimator.accept(seconds: 13, displacementM: Double(target)+1, segmentM: 2, accuracyM: 3), "replacement crossing")
        check(estimator.crossing == 12.5, "new candidate")
        check(estimator.accept(seconds: 14, displacementM: Double(target)+3, segmentM: 2, accuracyM: 3), "confirm")
        check(estimator.finishSeconds == estimator.crossing, "same candidate confirmed")

        for queued in [false, true] {
            var fusion = RunnitNativeFusion(filter: RunnitKalmanPlane(time: 100, accuracyM: 3)!, targetM: target)
            fusion.push(.init(time: 100.125, east: 0, north: 0))
            fusion.observe(time: 100.125, east: 0, north: 0, accuracy: 3)
            fusion.setFinishCandidate(100.25)
            if queued {
                fusion.observe(time: 100.1875, east: 0, north: 0, accuracy: 3)
                fusion.observe(time: 100.375, east: 0, north: 0, accuracy: 3)
                fusion.push(.init(time: 100.25, east: 0, north: 0))
                check(fusion.accepted == 2, "earlier queued correction applied first")
            } else {
                fusion.push(.init(time: 100.25, east: 0, north: 0))
            }
            let expected = fusion.timeline.predictedState(through: 100.25)!
            fusion.push(.init(time: 100.375, east: 8, north: 0))
            if !queued { fusion.observe(time: 100.375, east: 0, north: 0, accuracy: 3) }
            check(!fusion.failed, "healthy delayed confirmation")
            check(fusion.timeline.predictedState(through: 100.25) == nil, "old state no longer in live timeline")
            let saved = fusion.finishState(at: 100.25)
            check(saved?.time == expected.time && saved?.speedMps == expected.speedMps &&
                saved?.positionUncertaintyM == expected.positionUncertaintyM, "retain causal snapshot")
            fusion.setFinishCandidate(100.25)
            check(fusion.finishState(at: 100.25) != nil, "confirmation preserves same candidate")
            fusion.setFinishCandidate(nil)
            check(fusion.finishState(at: 100.25) == nil, "retreat removes stale snapshot")
            fusion.setFinishCandidate(100.5)
            fusion.push(.init(time: 100.5, east: 0, north: 0))
            fusion.observe(time: 100.625, east: 0, north: 0, accuracy: 3)
            fusion.push(.init(time: 100.625, east: 0, north: 0))
            check(fusion.finishState(at: 100.5)?.time == 100.5, "replacement snapshot retained")
            check(fusion.finishState(at: 100.25) == nil, "old candidate never reused")
            fusion.push(.init(time: 101, east: 0, north: 0))
            check(fusion.failed && fusion.finishState(at: 100.5) == nil, "failure suppresses snapshot")
        }
    }
}


// A late GPS confirmation can arrive after a capture buffer fills. Only
// omissions through the selected (inclusive) finish affect its evidence.
// Deliberately exceed the requested sampling rate to exercise the hard cap.
do {
    var motion = RunnitMotionCapture()
    var ballistic = RunnitBallisticCapture()
    for i in 0..<3000 {
        let t = Double(i) / 125
        let phase = t.truncatingRemainder(dividingBy: 0.3)
        let nearest = min(phase, 0.3-phase)
        motion.push(time: t, magnitude: 0.5 + 8 * exp(-pow(nearest/0.035,2)))
        ballistic.push(time: t, specificForce: 9.80665, rotationRate: 0)
    }
    let go = 14.0, finish = 23.99
    let before = motion.summarize(from: go, through: finish)
    let beforeFull = motion.summarize(from: go, through: finish, fullWindowCadence: true)
    check(before.state == "sprint-like" && before.cadence != nil, "complete sprint before motion cap")
    check(beforeFull.state == "sprint-like" && beforeFull.cadence != nil, "complete full-window cadence before cap")
    check(ballistic.summarize(from: go, through: finish).detected == false, "complete negative ballistic evidence")
    motion.push(time: 24, magnitude: 0)
    ballistic.push(time: 24, specificForce: 9.80665, rotationRate: 0)
    motion.push(time: 24.01, magnitude: 0)
    ballistic.push(time: 24.01, specificForce: 9.80665, rotationRate: 0)
    let after = motion.summarize(from: go, through: finish)
    let afterFull = motion.summarize(from: go, through: finish, fullWindowCadence: true)
    check(after.state == before.state && after.cadence == before.cadence &&
        after.samples == before.samples && after.candidates == before.candidates &&
        after.gaps == before.gaps && after.coverage == before.coverage, "post-finish omission cannot change motion summary")
    check(afterFull.state == beforeFull.state && afterFull.cadence == beforeFull.cadence, "post-finish omission cannot change FairPlay cadence")
    check(ballistic.summarize(from: go, through: finish).detected == false, "post-finish omission cannot change negative ballistic evidence")
    for end in [24.0,24.01,24.5] {
        let incomplete = motion.summarize(from: go, through: end)
        check(incomplete.gaps == 1 && incomplete.coverage >= 0.95 && incomplete.state == "incomplete" &&
            incomplete.cadence == nil, "omission at or before finish counts one trailing gap even with high coverage")
        let full = motion.summarize(from: go, through: end, fullWindowCadence: true)
        check(full.state == "incomplete" && full.gaps == 1 && full.cadence == nil, "full-window cadence shares trailing gap")
        check(ballistic.summarize(from: go, through: end).detected == nil, "missing samples at finish cannot establish negative ballistic evidence")
    }
    // A delayed omitted sample earlier than the first omitted callback must
    // also invalidate the window. It cannot change the retained sample count.
    motion.push(time: 23.995, magnitude: 0)
    ballistic.push(time: 23.995, specificForce: 9.80665, rotationRate: 0)
    let late = motion.summarize(from: go, through: 23.995)
    check(late.state == "incomplete" && late.gaps == 1, "earliest omitted motion timestamp wins")
    let beforeLate = motion.summarize(from: go, through: 23.994)
    check(beforeLate.gaps == 0 && beforeLate.state == before.state, "omission after window is not a gap")
    let empty = motion.summarize(from: 24.0, through: 25.0)
    check(empty.samples == 0 && empty.gaps == 0 && empty.state == "incomplete", "truncated empty window respects bridge bounds")
    let single = motion.summarize(from: 23.991, through: 24.0)
    check(single.samples == 1 && single.gaps == 1 && single.state == "incomplete", "truncated single-sample window respects bridge bounds")
    check(ballistic.summarize(from: go, through: 23.995).detected == nil, "earliest omitted ballistic timestamp wins")
    check(motion.summarize(from: 0, through: 24.01).samples == 3000, "native capture cap unchanged")
    check(motion.summarize(from: go, through: finish).state == before.state, "earlier complete window preserved")
    check(ballistic.summarize(from: go, through: finish).detected == false, "earlier complete ballistic window preserved")
}

// Delayed preparation IMU observations must use exactly the same rest
// predicate as the evidence used to initialize the GO anchor.
do {
    for (magnitude, rotation, expected) in [(0.0, 0.0, true), (0.5, 0.1, true),
        (0.50001, 0.1, false), (0.5, 0.10001, false), (-0.01, 0.0, false),
        (0.0, -0.01, false), (Double.nan, 0.0, false), (0.0, Double.infinity, false)] {
        check(RunnitStationaryEvidence.supportsRest(magnitude: magnitude, rotation: rotation) == expected,
            "shared rest predicate at boundary")
        var evidence = RunnitStationaryEvidence()
        for i in 0...60 { evidence.motion(time: Double(i)*0.02, magnitude: 0.1, rotation: 0.01) }
        evidence.gps(time: 0.2, speed: 0.1, accuracy: 0.2)
        evidence.gps(time: 1.2, speed: 0.1, accuracy: 0.2)
        check(evidence.confirmed(at: 1.25), "initial rest evidence")
        evidence.motion(time: 1.24, magnitude: magnitude, rotation: rotation)
        check(evidence.confirmed(at: 1.25) == expected, "late preparation rest evidence shares predicate")
    }
}

// The same GPS-rest predicate is used before arm and for a late preparation fix.
do {
    for (speed, accuracy, expected) in [(0.0, 0.0, true), (0.25, 0.25, true),
        (0.25001, 0.25, false), (0.5, 0.0, true), (0.51, 0.0, false),
        (0.0, -1.0, false), (-0.01, 0.0, false), (Double.nan, 0.0, false),
        (0.0, Double.infinity, false)] {
        check(RunnitStationaryEvidence.supportsGPSRest(speed: speed, accuracy: accuracy) == expected,
            "shared GPS rest predicate")
        var evidence = RunnitStationaryEvidence()
        for i in 0...60 { evidence.motion(time: Double(i)*0.02, magnitude: 0.1, rotation: 0.01) }
        evidence.gps(time: 0.2, speed: 0.1, accuracy: 0.2)
        evidence.gps(time: 1.2, speed: 0.1, accuracy: 0.2)
        check(evidence.confirmed(at: 1.25), "initial rest evidence")
        evidence.gps(time: 1.24, speed: speed, accuracy: accuracy)
        check(evidence.confirmed(at: 1.25) == expected, "late GPS rest evidence shares predicate")
    }
    // A preparation fix cannot update the post-GO filter even at GO exactly.
    for target in [50, 60, 100] {
        var fusion = RunnitNativeFusion(filter: RunnitKalmanPlane(time: 100, accuracyM: 3)!, targetM: target)
        for t in [99.99, 100.0] { fusion.observe(time: t, east: 0, north: 0, accuracy: 3) }
        check(fusion.accepted == 0 && !fusion.failed, "pre-GO correction excluded")
        fusion.observe(time: 100.125, east: 0, north: 0, accuracy: 3)
        fusion.push(.init(time: 100.125, east: 0, north: 0))
        check(fusion.accepted == 1 && !fusion.failed, "post-GO correction still accepted")
    }
}

 // The original raw velocity bounds and the correlation inflation have
 // different jobs. A valid observation must not be re-gated as inflated data.
do {
    for target in [50, 60, 100] {
        let go = 100.0, t = 100.125
        let initial = RunnitKalmanPlane(time: go, accuracyM: 3)!
        var positionOnly = initial
        check(positionOnly.predict(to: t, eastAcceleration: 0, northAcceleration: 0), "velocity fixture prediction")
        check(positionOnly.observe(at: t, east: 0, north: 0, accuracyM: 3), "velocity fixture position")
        for (speedAccuracy, courseAccuracy) in [(0.2, 5.0), (1.0, 15.0), (1.5, 20.0), (2.0, 30.0)] {
            let v = RunnitGPSVelocity(speed: 4, speedAccuracy: speedAccuracy, course: 90, courseAccuracy: courseAccuracy)
            var weighted = positionOnly
            var unweighted = positionOnly
            check(weighted.observeGPSVelocity(at: t, speed: v.speed, speedAccuracy: v.speedAccuracy,
                course: v.course, courseAccuracy: v.courseAccuracy, correlatedWithPosition: true), "valid raw velocity accepted with correlation inflation")
            check(unweighted.observeGPSVelocity(at: t, speed: v.speed, speedAccuracy: v.speedAccuracy,
                course: v.course, courseAccuracy: v.courseAccuracy), "valid unweighted velocity")
            check(weighted.speedMps > positionOnly.speedMps && weighted.speedMps < unweighted.speedMps,
                "correlation downweights rather than rejects velocity")
            if speedAccuracy <= 1 && courseAccuracy <= 15 {
                var old = positionOnly
                check(old.observeGPSVelocity(at: t, speed: v.speed, speedAccuracy: v.speedAccuracy * 2,
                    course: v.course, courseAccuracy: v.courseAccuracy * 2), "previously eligible velocity")
                check(old.east.velocity == weighted.east.velocity && old.north.velocity == weighted.north.velocity &&
                    old.positionUncertaintyM == weighted.positionUncertaintyM &&
                    old.velocityUncertaintyMps == weighted.velocityUncertaintyMps, "previously admitted observations keep identical weighting")
            }
            for queued in [false, true] {
                var fusion = RunnitNativeFusion(filter: initial, targetM: target)
                if !queued { fusion.push(.init(time: t, east: 0, north: 0)) }
                fusion.observe(time: t, east: 0, north: 0, accuracy: 3, velocity: v)
                if queued { fusion.push(.init(time: t, east: 0, north: 0)) }
                check(fusion.accepted == 1 && !fusion.failed &&
                    fusion.timeline.filter.speedMps == weighted.speedMps &&
                    fusion.timeline.filter.velocityUncertaintyMps == weighted.velocityUncertaintyMps,
                    "immediate and queued correction use identical correlation weighting")
            }
        }
        for (speedAccuracy, courseAccuracy) in [(2.001, 30.0), (2.0, 30.001), (-1.0, 0.0), (0.0, Double.nan)] {
            var weighted = positionOnly
            check(!weighted.observeGPSVelocity(at: t, speed: 4, speedAccuracy: speedAccuracy,
                course: 90, courseAccuracy: courseAccuracy, correlatedWithPosition: true),
                "invalid raw accuracy remains rejected")
            check(weighted.speedMps == positionOnly.speedMps &&
                weighted.velocityUncertaintyMps == positionOnly.velocityUncertaintyMps,
                "invalid optional velocity cannot mutate the filter")
            var fusion = RunnitNativeFusion(filter: initial, targetM: target)
            fusion.observe(time: t, east: 0, north: 0, accuracy: 3,
                velocity: RunnitGPSVelocity(speed: 4, speedAccuracy: speedAccuracy, course: 90, courseAccuracy: courseAccuracy))
            fusion.push(.init(time: t, east: 0, north: 0))
            check(fusion.accepted == 1 && !fusion.failed && fusion.timeline.filter.speedMps == positionOnly.speedMps,
                "invalid optional velocity retains valid position correction")
        }
    }
}

// Optional orientation shares the existing bounded motion buffer and preserves
// the aggregate cadence path. Export timestamps are native-arm relative.
do {
    let attitude = RunnitMotionOrientation(acceleration: [3,4,0], gravity: [0,0,-9.80665],
        rotationRate: [0.1,0.2,0.3], matrix: [1,0,0,0,1,0,0,0,1])!
    check(RunnitMotionOrientation(acceleration: [3,4], gravity: [0,0,-9.8],
        rotationRate: [0,0,0], matrix: [1,0,0,0,1,0,0,0,1]) == nil, "invalid vector rejected")
    check(RunnitMotionOrientation(acceleration: [3,4,0], gravity: [0,0,-9.8],
        rotationRate: [0,0,Double.nan], matrix: [1,0,0,0,1,0,0,0,1]) == nil, "nonfinite orientation rejected")
    var detailed = RunnitMotionCapture(), baseline = RunnitMotionCapture()
    for i in 0...100 {
        let t = Double(i)*0.02
        baseline.push(time:t,magnitude:5)
        detailed.push(time:t,magnitude:5,orientation:i == 40 ? nil : attitude)
    }
    let plain = baseline.summarize(from:0.5,through:1.5)
    let enriched = detailed.summarize(from:0.5,through:1.5)
    check(plain.candidates == enriched.candidates && plain.samples == enriched.samples &&
          plain.state == enriched.state && plain.coverage == enriched.coverage, "orientation must not alter aggregate")
    let trace = detailed.orientationTrace(from:0.5,through:1.5,trueNorth:false)!
    check(trace.motion.count == 50 && trace.retained_samples == 51 &&
          trace.missing_orientation_samples == 1, "same sample window and missing detail")
    check(trace.motion.first?.t_ms == 0 && trace.motion.last?.t_ms == 1000 &&
          trace.motion.allSatisfy { $0.t_ms == $0.attitude_t_ms }, "same-event relative timestamps")
    check(trace.reference_frame == "xArbitraryZVertical" && !trace.truncated, "frame and cutoff")
    let data = try! JSONEncoder().encode(trace)
    let json = try! JSONSerialization.jsonObject(with:data) as! [String:Any]
    check(json["time_origin"] as? String == "native_arm" && json["attitude_frame"] as? String == "reference-to-device-v1" &&
          json["runId"] == nil && json["latitude"] == nil, "local schema and no identifier")
    check(detailed.orientationTrace(from:2,through:1,trueNorth:false) == nil, "invalid window")
    for target in [50,60,100] {
        let nativeTarget = RunnitSprintEstimator(targetM: target, anchorSeconds: 0)!.targetM
        check(RunnitOrientationTrace.localGhostTarget(nativeTarget, filename:"runnit-ghost-run-\(target)m.json") == target,
              "native Double target must match integer Ghost filename")
        for wrong in ["runnit-ghost-run-\(nativeTarget)m.json", "runnit-duel-run-\(target)m.json", "runnit-ghost-run-25m.json"] {
            check(RunnitOrientationTrace.localGhostTarget(nativeTarget, filename:wrong) == nil, "wrong filename rejected")
        }
    }
    check(RunnitOrientationTrace.localGhostTarget(75, filename:"runnit-ghost-run-75m.json") == nil,
          "retired target rejected even with matching filename")
    for value in [Double.nan, Double.infinity, 50.1, 25] {
        check(RunnitOrientationTrace.localGhostTarget(value, filename:"runnit-ghost-run-50m.json") == nil, "invalid target")
    }
    for status in ["completed","stopped"] {
        func match(_ reportedStatus: String?, _ reportedElapsed: Double?, _ reportedArm: Double?, elapsed: Double = 1800) -> Bool {
            trace.matchesTerminalWindow(status:status, elapsedMs:elapsed, armOffsetMs:800,
                reportedStatus:reportedStatus, reportedElapsedMs:reportedElapsed, reportedArmOffsetMs:reportedArm)
        }
        check(match(status,1800,800) && match(status,1800.00000000001,800), "matching terminal window")
        check(!match("running",1800,800) && !match(status,1801,800) && !match(status,1800,801), "mismatched terminal snapshot")
        check(!match(status,nil,800) && !match(status,1800,nil) && !match(status,Double.nan,800), "missing or nonfinite clock evidence")
        check(!match(status,1799,800,elapsed:1799), "trace cannot exceed observed native arm window")
    }
    var full = RunnitMotionCapture()
    for i in 0...3000 { full.push(time:Double(i)/200,magnitude:5,orientation:attitude) }
    check(full.orientationTrace(from:0,through:14,trueNorth:true)?.truncated == false, "later omission cannot truncate earlier finish")
    check(full.orientationTrace(from:0,through:15,trueNorth:true)?.truncated == true, "omission at cutoff is explicit")

    // A long Solo can outlive the 30 s probe. Match the native arm window,
    // preserve the full web trace and never attach to a different snapshot.
    let snapshot = RunnitDiagnosticAttachment(trace: full.orientationTrace(from: 0, through: 15, trueNorth: true)!,
        target: 100, status: "completed", elapsedMs: 30000, armOffsetMs: 1000)
    let diagnostic: [String: Any] = ["status": "completed", "diagnostic_only": true, "elapsedMs": 30000,
        "sprint": ["targetM": 100, "startOffsetMs": 1000]]
    var report: [String: Any] = ["schema": "runnit-ghost-diagnostic-v1", "target_distance_m": 100,
        "elapsed_ms": 78000, "native_diagnostic_pending": false, "native_diagnostic": diagnostic,
        "native_orientation_trace": NSNull(), "motion": (0..<4680).map { ["t_ms": Double($0) * 1000 / 60] }]
    let original = try JSONSerialization.data(withJSONObject: report)
    let output = snapshot.addingOrientation(to: original)
    let result = try JSONSerialization.jsonObject(with: output) as! [String: Any]
    let attached = result["native_orientation_trace"] as? [String: Any]
    check(result["elapsed_ms"] as? Int == 78000 && (result["motion"] as? [Any])?.count == 4680, "web trace intact")
    check((attached?["motion"] as? [Any])?.count == 3000, "only the captured native prefix is attached")
    report["native_diagnostic_pending"] = true
    let pending = try JSONSerialization.data(withJSONObject: report)
    check(snapshot.addingOrientation(to: pending) == pending, "pending export unchanged")
    report["native_diagnostic_pending"] = false
    report["target_distance_m"] = 60
    let other = try JSONSerialization.data(withJSONObject: report)
    check(snapshot.addingOrientation(to: other) == other, "different sprint unchanged")
}
print("Swift orientation export synthetic tests passed")
