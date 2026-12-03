import { nativeSprintObservationMs, type ProbeReport } from './nativeSensorProbe.ts';

import type { NativeArmTiming } from './ghostNativePreparation';

/** Local shadow report only. Never promote a diagnostic crossing to a race result. */
export function ghostNativeDiagnostic(report: ProbeReport | null | undefined, target: number, finished: boolean, webElapsedMs?: number, armTiming?: NativeArmTiming | null) {
 if (![50, 75, 100].includes(target) || !report?.sprint || report.sprint.targetM !== target) return null;
 const {runId: _runId, experimentalFusion, experimentalFairPlay, ...base} = report;
 const sprint = report.sprint;
 const observationMs = nativeSprintObservationMs(report.elapsedMs, sprint.startOffsetMs);
 const completed = finished && report.status === 'completed' && !sprint.invalid &&
   sprint.finishMs !== null && Number.isFinite(sprint.finishMs) && sprint.finishMs > 0 && sprint.finishMs <= 30000 &&
   observationMs !== null && sprint.finishMs <= observationMs + 100 &&
   Number.isFinite(sprint.distanceM) && sprint.distanceM >= target && Number.isInteger(sprint.accepted) && sprint.accepted >= 2;
 const fusion = experimentalFusion;
 const crossing = completed && fusion && !fusion.failed && fusion.accepted > 0 &&
   fusion.crossingSeconds !== undefined && Number.isFinite(fusion.crossingSeconds) &&
   fusion.crossingSeconds > 0 && observationMs !== null && fusion.crossingSeconds * 1000 <= observationMs + 100 &&
   fusion.crossingUncertaintySeconds !== undefined && Number.isFinite(fusion.crossingUncertaintySeconds) &&
   fusion.crossingUncertaintySeconds >= 0 &&
   (fusion.crossingQuality === 'lowUncertainty' || fusion.crossingQuality === 'elevatedUncertainty');
 // Provisional diagnostic threshold, not an independent cheating detector.
 const comparable = completed && typeof webElapsedMs === 'number' && Number.isFinite(webElapsedMs) &&
   webElapsedMs > 0 && webElapsedMs <= 30000 && sprint.finishMs! <= 30000;
 const deltaMs = comparable ? Math.abs(webElapsedMs! - sprint.finishMs!) : null;
 const comparison = deltaMs === null ? 'insufficient' : deltaMs > 1000 ? 'review' : 'within_provisional_tolerance';
 const safeFusion = fusion ? {
   ...fusion,
   crossingSeconds: crossing ? fusion.crossingSeconds : undefined,
   crossingUncertaintySeconds: crossing ? fusion.crossingUncertaintySeconds : undefined,
   crossingQuality: crossing ? fusion.crossingQuality : fusion.failed ? 'invalid' : 'unavailable',
 } : undefined;
 return {...base, sprint: {...sprint, finishMs: completed ? sprint.finishMs : null},
   experimentalFusion: safeFusion,
   experimentalFairPlay: completed ? experimentalFairPlay : undefined,
   diagnostic_only: true, native_finish_available: completed,
   ...(armTiming && Number.isFinite(armTiming.earliest_offset_ms) && Number.isFinite(armTiming.latest_offset_ms) &&
      armTiming.earliest_offset_ms >= 0 && armTiming.latest_offset_ms >= armTiming.earliest_offset_ms ?
      {native_arm_timing: {earliest_offset_ms: armTiming.earliest_offset_ms, latest_offset_ms: armTiming.latest_offset_ms}} : {}),
   timing_comparison: {status: comparison, absolute_delta_ms: deltaMs, tolerance_ms: 1000, calibrated: false}};
}
