// Offline descriptive evaluation only. No network, database, coordinates or ranking writes.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { MAX_MOTION_GAP_MS, MAX_RACE_MOTION_SAMPLES } from '../src/lib/motionGap.ts';
import { MAX_GPS_OBSERVATION_INTERVAL_MS, MAX_SPEED_MPS, MIN_SAMPLE_INTERVAL_MS } from '../src/lib/sprintGps.ts';
import { hasIncompleteDuelMotionEvidence } from '../src/lib/duelMotionEvidence.ts';
import { isLocalRhythmDiagnostic } from '../src/lib/rhythmRaceDiagnostic.ts';

import { SPRINT_DISTANCES as distances } from '../src/lib/sprintDistance.ts';
const trialModes = ['browser','ghost','duel'];
const reportKeys = new Set([
  'schema','source','eligibility','targetMeters','observedDistanceMeters','durationSeconds',
  'acceptedSamples','rejectedSamples','maxSpeedMps','finished','staleFixesIgnored','stopReason',
  'observationMs','crossingIntervalMs','gpsObservationGapCount','gpsLongestObservationGapMs',
  'finishTimingMethod','referenceSeconds','differenceSeconds','disclaimer'
]);
const optionalBrowserKeys = ['peakSpeedInterval','peakSpeedPositionContext','maxAccelMps2','peakAccelerationInterval'];
const nonnegative = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const positive = n => nonnegative(n) && n > 0;
const count = n => Number.isSafeInteger(n) && n >= 0;
const stopReasons = new Set(['finish','manual','background','pagehide','permission-denied','position-unavailable','timeout','gps-error','duration-limit','clock-change']);
const requireThat = (ok, message) => { if (!ok) throw new Error(message); };

// Common timing/quality contract for the actual source schemas.
function validateMeasurement(report, distance, explicitRecovery = false) {
  requireThat(typeof report.finished === 'boolean' &&
    nonnegative(report.observedDistanceMeters) && nonnegative(report.maxSpeedMps) && report.maxSpeedMps <= MAX_SPEED_MPS &&
    [report.acceptedSamples,report.rejectedSamples,report.gpsObservationGapCount].every(count) &&
    (report.observationMs === null || nonnegative(report.observationMs)), 'Invalid measurement aggregates');
  requireThat(report.gpsObservationGapCount === 0 ? report.gpsLongestObservationGapMs === null :
    positive(report.gpsLongestObservationGapMs) && report.gpsLongestObservationGapMs > MAX_GPS_OBSERVATION_INTERVAL_MS, 'Inconsistent GPS gaps');
  const gap = report.gpsObservationGapCount > 0;
  if (!report.finished) {
    requireThat(report.durationSeconds === null && report.finishTimingMethod === null && report.crossingIntervalMs === null, 'Inconsistent unfinished report');
    return { finished: false, gap, method: null };
  }
  requireThat(positive(report.durationSeconds) && report.durationSeconds <= 300 &&
    report.observedDistanceMeters >= distance && report.acceptedSamples >= 3, 'Invalid finish time');
  // Ghost and duel publish millisecond-rounded durations. Compare at that
  // precision, without inventing a missing confirmation observation.
  requireThat(nonnegative(report.observationMs) && Math.round(report.observationMs) >= Math.round(report.durationSeconds*1000), 'Finish exceeds observed GPS time');
  // This is the interval between two accepted fixes. Its first fix can
  // precede GO, so the elapsed race time is not an upper bound.
  requireThat(report.finishTimingMethod === 'interpolated' ?
    positive(report.crossingIntervalMs) && report.crossingIntervalMs >= MIN_SAMPLE_INTERVAL_MS &&
    report.crossingIntervalMs <= MAX_GPS_OBSERVATION_INTERVAL_MS :
    report.finishTimingMethod === 'observed-after-gap' && report.crossingIntervalMs === null && (gap || explicitRecovery), 'Inconsistent finish timing');
  return { finished: true, gap, method: report.finishTimingMethod };
}

function validateReference(referenceSeconds) {
  requireThat(referenceSeconds === null || (positive(referenceSeconds) && referenceSeconds <= 180), 'Invalid reference comparison');
}

function validateReport(report, distance) {
  requireThat(report && typeof report === 'object' && !Array.isArray(report) &&
    [...reportKeys].every(k=>Object.hasOwn(report,k)) && Object.keys(report).every(k => reportKeys.has(k) || optionalBrowserKeys.includes(k)), 'Missing or unexpected report fields');
  validateBrowserPeakFields(report);
  requireThat(report.schema === 'runnit-gps-field-v1' && report.source === 'device-gps' &&
    report.eligibility === 'not-eligible' && report.targetMeters === distance, 'Incompatible field report');
  requireThat(typeof report.finished === 'boolean' && stopReasons.has(report.stopReason), 'Invalid finish status');
  requireThat(count(report.staleFixesIgnored), 'Invalid measurement aggregates');
  requireThat(report.disclaimer === 'Experimental device GPS data. Not valid for leaderboards or verified races.', 'Invalid field disclaimer');
  const result = validateMeasurement(report, distance);
  requireThat((report.stopReason === 'finish') === result.finished, 'Inconsistent finish status');
  if (!result.finished) {
    requireThat(report.referenceSeconds === null && report.differenceSeconds === null, 'Inconsistent unfinished report');
    return {...result, error:null, stopReason:report.stopReason};
  }
  validateReference(report.referenceSeconds);
  if (report.referenceSeconds === null) {
    requireThat(report.differenceSeconds === null, 'Inconsistent reference comparison');
    return {...result, error:null, stopReason:report.stopReason};
  }
  requireThat(Number.isFinite(report.differenceSeconds), 'Invalid reference comparison');
  const error = report.durationSeconds - report.referenceSeconds;
  requireThat(Math.abs(error - report.differenceSeconds) <= 1e-6, 'Inconsistent reference difference');
  return {...result, error, stopReason:report.stopReason};
}

const ghostKeys = new Set([
  'schema','note','raw_location_included','target_distance_m','run_state','elapsed_ms',
  'observed_distance_m','steps_count','gps_accepted','gps_rejected','motion_samples',
  'motion_gaps','max_speed_mps','motion_permission','interrupted','recorded_at',
  'diagnostics','native_diagnostic_pending','native_diagnostic','native_orientation_trace','gps','motion','rhythm_diagnostic'
]);

// Build 951 and later freeze recorded_at at the terminal event. Re-exporting
// after the bridge replies can add native evidence and reorder JSON keys.
// Compare the Web capture only on an exact timestamp match. Parallel devices
// can finish in the same millisecond with distinct samples. Never infer an
// identity for older reports without the producer's precise timestamp.
export function checkGhostCapture(captures, report) {
  const stamp=report.recorded_at;
  if(typeof stamp!=='string' || stamp.length!==24 || !Number.isFinite(Date.parse(stamp)) ||
     new Date(stamp).toISOString()!==stamp)return;
  const {native_diagnostic_pending,native_diagnostic,native_orientation_trace,...web}=report;
  const previous=captures.get(stamp) ?? [];
  requireThat(!previous.some(other=>isDeepStrictEqual(other,web)), 'Repeated Ghost capture');
  previous.push(web);
  captures.set(stamp,previous);
}

function validateGhostReport(report, distance, referenceSeconds) {
  requireThat(report && typeof report === 'object' && !Array.isArray(report) &&
    Object.keys(report).every(k => ghostKeys.has(k)) &&
    report.schema === 'runnit-ghost-diagnostic-v1' && report.raw_location_included === false &&
    report.note === 'Experimentelle Messung, weder offizieller Rekord noch Anti-Cheat-Nachweis.' &&
    report.target_distance_m === distance, 'Incompatible Ghost report');
  if (Object.hasOwn(report,'rhythm_diagnostic')) requireThat(isLocalRhythmDiagnostic(report.rhythm_diagnostic), 'Invalid rhythm diagnostic');
  if (Object.hasOwn(report,'native_orientation_trace') && report.native_orientation_trace !== null) {
    requireThat(report.native_diagnostic_pending === false, 'Invalid native orientation trace');
    validateNativeOrientationTrace(report.native_orientation_trace);
  }
  requireThat(['finished','stopped'].includes(report.run_state) &&
    typeof report.interrupted === 'boolean' && !(report.run_state === 'finished' && report.interrupted) &&
    (report.elapsed_ms === null || count(report.elapsed_ms)), 'Invalid Ghost finish status');
  const d = report.diagnostics;
  requireThat(d && typeof d === 'object' && !Array.isArray(d), 'Missing Ghost timing diagnostics');
  // Timing uses only Web aggregates. A conflicting motion trace can rule
  // out step comparisons below without invalidating the GPS finish.
  const measurement = {
    finished:report.run_state === 'finished',
    durationSeconds:report.elapsed_ms === null ? null : report.elapsed_ms/1000,
    observedDistanceMeters:report.observed_distance_m,
    maxSpeedMps:report.max_speed_mps,
    acceptedSamples:report.gps_accepted,
    rejectedSamples:report.gps_rejected,
    observationMs:d.observationMs,
    crossingIntervalMs:d.crossingIntervalMs,
    gpsObservationGapCount:d.gpsObservationGapCount,
    gpsLongestObservationGapMs:d.gpsLongestObservationGapMs,
    finishTimingMethod:d.finishTimingMethod,
  };
  const result = validateMeasurement(measurement, distance);
  validateReference(referenceSeconds);
  return {...result,
    error:result.finished && referenceSeconds !== null ? measurement.durationSeconds-referenceSeconds : null,
    // The existing Ghost schema does not record an exact stop reason.
    stopReason:result.finished ? 'finish' : 'stopped-unspecified'};
}

const duelKeys = new Set([
  'schema','raw_location_included','source','eligibility','targetMeters','observedDistanceMeters','durationSeconds',
  'acceptedSamples','rejectedSamples','maxSpeedMps','finished','observationMs','crossingIntervalMs',
  'gpsObservationGapCount','gpsLongestObservationGapMs','finishTimingMethod','recoveryEpisodes'
]);
// No runner IDs or timestamps are exported. An older export can lack
// performance, rhythm or nested peak metadata. Missing fields cannot
// establish a second measurement. Different observations present on both
// sides can distinguish a real tie. Both reports still require validation.
function sameMeasuredEvidence(a,b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  return Object.keys(a).every(key => !Object.hasOwn(b,key) || sameMeasuredEvidence(a[key],b[key]));
}

// Compare each pair, including across plans. A shorter report may be
// indistinguishable from two different, more detailed observations.
export function repeatedDuelTrials(trials) {
  const rows = trials.filter(row => row?.report);
  return new Set(rows.filter((row,i) => rows.some((other,j) =>
    i !== j && sameMeasuredEvidence(row.report, other.report))));
}

// The browser can export one finish again after a reference correction.
// Compare shared device fields as in duels. An older projection may lack
// a peak diagnostic. Its absence cannot establish an independent finish.
function repeatedBrowserFinishes(trials) {
  const rows = trials.filter(row => row?.report?.finished === true);
  const captures = rows.map(({report}) => {
    const {referenceSeconds, differenceSeconds, ...measurement} = report;
    return measurement;
  });
  return new Set(rows.filter((row,i) => captures.some((other,j) =>
    i !== j && sameMeasuredEvidence(captures[i],other))));
}

function validateDuelReport(report, distance, referenceSeconds) {
  requireThat(report && typeof report === 'object' && !Array.isArray(report) &&
    Object.keys(report).every(k => duelKeys.has(k) || k === 'performance' || k === 'rhythm_diagnostic') && [...duelKeys].every(k => Object.hasOwn(report,k)) &&
    report.schema === 'runnit-duel-diagnostic-v1' && report.raw_location_included === false &&
    report.source === 'device-gps' && report.eligibility === 'not-eligible' &&
    report.targetMeters === distance && report.finished === true && count(report.recoveryEpisodes),
    'Incompatible duel reference report');
  if (Object.hasOwn(report,'performance')) validateDuelPerformance(report.performance);
  if (Object.hasOwn(report,'rhythm_diagnostic')) requireThat(isLocalRhythmDiagnostic(report.rhythm_diagnostic), 'Invalid rhythm diagnostic');
  const recovered = report.recoveryEpisodes > 0;
  const result = validateMeasurement(report, distance, recovered);
  // Match duelReferenceReport's integer-ms / 1000 projection. Multiplying
  // the exported seconds back by 1000 alone can leave a binary fraction.
  requireThat(Math.round(report.durationSeconds * 1000) / 1000 === report.durationSeconds,
    'Invalid duel millisecond precision');
  validateReference(referenceSeconds);
  return {...result, recovered, error: referenceSeconds === null ? null : report.durationSeconds-referenceSeconds, stopReason:'finish'};
}

const performanceKeys = ['steps','speedInterval','accelerationInterval'];
const performanceUnits = {steps:'Steps',speedInterval:'Mps',accelerationInterval:'Mps2'};
const speedOffsets = ['startOffsetMs','endOffsetMs'];
const accelerationOffsets = ['startOffsetMs','middleOffsetMs','endOffsetMs'];
const exactKeys = (value,keys) => value && typeof value==='object' && !Array.isArray(value) &&
  Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k));
// Match the native local-export contract, not the Web GO window. Only
// structural/producer bounds are checked; orientation is never performance evidence.
export function validateNativeOrientationTrace(trace) {
  const keys=['schema','attitude_frame','time_origin','diagnostic_only','reference_frame',
    'duration_ms','retained_samples','missing_orientation_samples','truncated','motion'];
  const sampleKeys=['t_ms','ax','ay','az','magnitude','gravity_mps2','rotation_rate_rad_s','attitude_matrix','attitude_t_ms'];
  const finiteVector=(v,n)=>Array.isArray(v) && v.length===n && Array.from(v).every(Number.isFinite);
  const error='Invalid native orientation trace';
  requireThat(exactKeys(trace,keys) &&
    trace.schema==='runnit-native-orientation-v1' && trace.attitude_frame==='reference-to-device-v1' &&
    trace.time_origin==='native_arm' && trace.diagnostic_only===true &&
    ['xTrueNorthZVertical','xArbitraryZVertical'].includes(trace.reference_frame) &&
    nonnegative(trace.duration_ms) && trace.duration_ms<=30000 &&
    count(trace.retained_samples) && trace.retained_samples<=3000 &&
    count(trace.missing_orientation_samples) && typeof trace.truncated==='boolean' &&
    Array.isArray(trace.motion) &&
    trace.motion.length+trace.missing_orientation_samples===trace.retained_samples, error);
  let previous=-1;
  for(const sample of trace.motion){
    requireThat(exactKeys(sample,sampleKeys) &&
      nonnegative(sample.t_ms) && sample.t_ms>previous && sample.t_ms<=trace.duration_ms &&
      sample.attitude_t_ms===sample.t_ms &&
      [sample.ax,sample.ay,sample.az].every(Number.isFinite) &&
      nonnegative(sample.magnitude) && sample.magnitude<200 &&
      finiteVector(sample.gravity_mps2,3) && finiteVector(sample.rotation_rate_rad_s,3) &&
      finiteVector(sample.attitude_matrix,9), error);
    previous=sample.t_ms;
  }
}
const nullableCount = v => v===null || count(v);
const nullableNonnegative = v => v===null || nonnegative(v);
function validOffsets(value,keys) {
  return value && typeof value==='object' && keys.every(k=>Number.isFinite(value[k])) &&
    keys.slice(1).every((k,i)=>value[k]>value[keys[i]]);
}
function validPeakSpeedPositionContext(v) {
  const neighbor = value => value===null || (exactKeys(value,['durationMs','speedMps']) &&
    positive(value.durationMs) && nonnegative(value.speedMps));
  return exactKeys(v,['segmentDistanceM','combinedReportedAccuracyM','reportedAccuracyRateMps',
      'nominalAccuracyRegionsOverlap','neighboringIntervals']) &&
      [v.segmentDistanceM,v.combinedReportedAccuracyM,v.reportedAccuracyRateMps].every(nonnegative) &&
      typeof v.nominalAccuracyRegionsOverlap==='boolean' && exactKeys(v.neighboringIntervals,['before','after']) &&
      neighbor(v.neighboringIntervals.before) && neighbor(v.neighboringIntervals.after);
}
function validSpeedInterval(v) {
  return exactKeys(v,[...speedOffsets,'durationMs','startAccuracyM','endAccuracyM']) &&
    validOffsets(v,speedOffsets) && positive(v.durationMs) && nonnegative(v.startAccuracyM) && nonnegative(v.endAccuracyM);
}
function validAccelerationInterval(v) {
  return exactKeys(v,[...accelerationOffsets,'previousSpeedMps','currentSpeedMps']) &&
    validOffsets(v,accelerationOffsets) && nonnegative(v.previousSpeedMps) && nonnegative(v.currentSpeedMps);
}
function validateBrowserPeakFields(report) {
  // The field screen exports these diagnostic additions. Keep the old
  // minimal schema valid; unknown keys, including nested coordinates, fail.
  const optional = (key, valid) => !Object.hasOwn(report,key) || report[key]===null || valid(report[key]);
  requireThat(
    optional('peakSpeedInterval',validSpeedInterval) &&
    optional('peakSpeedPositionContext',validPeakSpeedPositionContext) &&
    optional('maxAccelMps2',nonnegative) &&
    optional('peakAccelerationInterval',validAccelerationInterval),
    'Invalid browser peak diagnostics');
}
function validateDuelPerformance(p) {
  const keys=['stepsCount','stepCounterVersion','motionSamples','motionGapCount','motionEvidence',
    'peakSpeedInterval','maxAccelMps2','peakAccelerationInterval'];
  const hasContext=p && Object.hasOwn(p,'peakSpeedPositionContext');
  requireThat(exactKeys(p,hasContext?[...keys,'peakSpeedPositionContext']:keys) &&
    (!hasContext || p.peakSpeedPositionContext===null || validPeakSpeedPositionContext(p.peakSpeedPositionContext)) &&
    nullableCount(p.stepsCount) && typeof p.stepCounterVersion==='string' &&
    nullableCount(p.motionSamples) && nullableCount(p.motionGapCount) &&
    [null,'incomplete','consistent','uncertain'].includes(p.motionEvidence) &&
    nullableNonnegative(p.maxAccelMps2) &&
    // Older duel exports can contain only the relative offsets.
    (p.peakSpeedInterval===null || validSpeedInterval(p.peakSpeedInterval) ||
      (exactKeys(p.peakSpeedInterval,speedOffsets) && validOffsets(p.peakSpeedInterval,speedOffsets))) &&
    (p.peakAccelerationInterval===null || validAccelerationInterval(p.peakAccelerationInterval) ||
      (exactKeys(p.peakAccelerationInterval,accelerationOffsets) && validOffsets(p.peakAccelerationInterval,accelerationOffsets))),
    'Invalid duel performance evidence');
}
function validatePerformanceReference(ref) {
  requireThat(exactKeys(ref,performanceKeys) && nullableCount(ref.steps),'Invalid performance reference');
  for(const [key,offsets,unit] of [['speedInterval',speedOffsets,'valueMps'],['accelerationInterval',accelerationOffsets,'valueMps2']]) {
    const value=ref[key];
    requireThat(value===null || (exactKeys(value,[...offsets,unit]) && validOffsets(value,offsets) &&
      value.startOffsetMs>=0 && nonnegative(value[unit])), 'Invalid reference interval');
  }
}
// Ghost exports the same Web GO-to-finish prefix used for the counters.
// Older summaries without a trace retain their aggregate checks. A present
// trace must agree, even when both counters repeat the same reported length.
function matchesGhostMotionWindow(report) {
  const {motion,elapsed_ms,diagnostics}=report;
  // The exporter discloses an omission only if it affected the prefix.
  if(diagnostics.motionTraceFirstOmittedMs!=null)return false;
  if(!Object.hasOwn(report,'motion'))return true;
  if(!Array.isArray(motion)||motion.length!==report.motion_samples)return false;
  let previous=0;
  for(let i=0;i<motion.length;i++){
    const time=motion[i]?.t_ms;
    if(!nonnegative(time)||(i>0&&time<=previous)||time-previous>MAX_MOTION_GAP_MS)return false;
    previous=time;
  }
  // Only elapsed_ms is rounded (and clamped to at least 1). Reject a
  // trailing gap or a post-finish observation only if no cutoff can fit.
  return Math.round(previous)<=elapsed_ms && elapsed_ms-.5-previous<=MAX_MOTION_GAP_MS;
}

// A local rhythm summary cannot repair gaps in the source capture.
// Keep the motion checks independent of the legacy counter version.
function hasMotionEvidence(report,ghost) {
  if(ghost)return report.motion_permission==='granted' && count(report.motion_samples) &&
    report.motion_samples>0 && report.motion_samples<=MAX_RACE_MOTION_SAMPLES && report.motion_gaps===0 &&
    report.diagnostics.motionTraceTruncated===false && report.interrupted===false && matchesGhostMotionWindow(report);
  const p=report.performance;
  return !!p && count(p.motionSamples) && p.motionSamples<=MAX_RACE_MOTION_SAMPLES &&
    !hasIncompleteDuelMotionEvidence(p) && p.motionGapCount===0 &&
    (p.motionEvidence==='consistent'||p.motionEvidence==='uncertain');
}
function performanceErrors(report,mode,ref,result,motionEvidence) {
  const values={steps:null,speedInterval:null,accelerationInterval:null};
  if(!result.finished)return values;
  const ghost=mode==='ghost';
  const p=ghost?report.diagnostics:report.performance;
  if(!p)return values;
  // A step count of zero can be observed. Missing/insufficient motion
  // evidence is not a measured zero. These are descriptive evidence gates,
  // not a calibrated step-accuracy criterion.
  const steps=ghost?report.steps_count:p.stepsCount;
  const stepEvidence=p.stepCounterVersion==='live-peak-sprint-v1' && motionEvidence;
  if(ref.steps!==null && count(steps) && stepEvidence)values.steps=steps-ref.steps;
  const finishMs=ghost?report.elapsed_ms:Math.round(report.durationSeconds*1000);
  for(const [key,offsets,unit,interval,measured] of [
    ['speedInterval',speedOffsets,'valueMps',p.peakSpeedInterval,ghost?report.max_speed_mps:report.maxSpeedMps],
    ['accelerationInterval',accelerationOffsets,'valueMps2',p.peakAccelerationInterval,p.maxAccelMps2],
  ]) {
    const reference=ref[key];
    // Match the exact relative GPS support window, not a point radar
    // maximum or an interval overlapping the start/finish.
    if(reference && validOffsets(interval,offsets) && interval.startOffsetMs>=0 &&
       interval.endOffsetMs<=finishMs && offsets.every(k=>interval[k]===reference[k]) &&
       nonnegative(measured))values[key]=measured-reference[unit];
  }
  return values;
}

/** Prepare empty slots only. Never infer a trial outcome from an export. */
export function createFieldTrialPlan(mode = 'browser', counts = [10,10,10]) {
  requireThat(trialModes.includes(mode), 'Unsupported trial mode');
  requireThat(Array.isArray(counts) && counts.length===distances.length &&
    distances.every((_,i)=>count(counts[i]) && counts[i]>=10 && counts[i]<=50) &&
    counts.reduce((sum,n)=>sum+n,0)<=50, 'Plan 30–50 slots with at least ten per distance');
  const trials=[];
  for(const [index,distanceMeters] of distances.entries()){
    for(let i=0;i<counts[index];i++){
      trials.push({id:'T'+String(trials.length+1).padStart(2,'0'),distanceMeters,outcome:'not-run',report:null,
        ...(mode==='browser'?{}:{referenceSeconds:null,referencePerformance:null})});
    }
  }
  return trials;
}

export function summarizeFieldTrials(trials, mode = 'browser', rhythmComparison = false) {
  requireThat(trialModes.includes(mode), 'Unsupported trial mode');
  requireThat(typeof rhythmComparison==='boolean'&&(!rhythmComparison||mode!=='browser'),
    'Rhythm comparison requires Ghost or duel reference mode');
  const ghost = mode === 'ghost';
  const duel = mode === 'duel';
  const slotKeys = (ghost || duel) ? ['id','distanceMeters','outcome','report','referenceSeconds'] : ['id','distanceMeters','outcome','report'];
  requireThat(Array.isArray(trials) && trials.length >= 30 && trials.length <= 50,
    'Record 30–50 preplanned trial slots');
  const withPerformance = (ghost || duel) && trials.some(t=>t && Object.hasOwn(t,'referencePerformance'));
  const seen = new Set();
  const ghostCaptures = new Map();
  const repeated = duel ? repeatedDuelTrials(trials) : ghost ? null : repeatedBrowserFinishes(trials);
  // Legacy manifests are evaluated separately, never pooled with 60 m.
  const archived = trials.some(trial => trial?.distanceMeters === 75);
  const planDistances = archived ? [50, 75, 100] : distances;
  const groups = planDistances.map(distance => ({distance,planned:0,attempted:0,notRun:0,
    ...(duel || repeated?.size ? {identicalReports:0} : {}),
    noExport:0,invalidExport:0,referencesWithoutReport:0,unfinished:0,finished:0,withoutReference:0,withObservationGap:0,
    interpolated:0,observedAfterGap:0,stopReasons:{},errors:[],gapErrors:[],continuousErrors:[],
    explicitRecoveries:0,recoveryErrors:[],noRecoveryErrors:[],
    performance:Object.fromEntries(performanceKeys.map(k=>[k,{provided:0,errors:[]}])),
    rhythm:{provided:0,legacyOnly:0,rhythmOnly:0,neither:0,pairedLegacy:[],pairedRhythm:[],better:0,equal:0,worse:0}}));
  for (const trial of trials) {
    requireThat(trial && typeof trial === 'object' &&
      slotKeys.every(k=>Object.hasOwn(trial,k)) && Object.keys(trial).every(k => slotKeys.includes(k) || (withPerformance && k==='referencePerformance')) &&
      typeof trial.id === 'string' && /^T(?:0[1-9]|[1-4][0-9]|50)$/.test(trial.id) && !seen.has(trial.id), 'Invalid or repeated trial slot');
    seen.add(trial.id);
    const group = groups.find(g => g.distance === trial.distanceMeters);
    requireThat(group, 'Invalid trial distance');
    group.planned++;
    const referencePerformance=Object.hasOwn(trial,'referencePerformance')?trial.referencePerformance:null;
    if(referencePerformance!==null)validatePerformanceReference(referencePerformance);
    let result = null;
    if (trial.outcome === 'report') {
      result = ghost ? validateGhostReport(trial.report, group.distance, trial.referenceSeconds) :
        duel ? validateDuelReport(trial.report, group.distance, trial.referenceSeconds) : validateReport(trial.report, group.distance);
      if (ghost) checkGhostCapture(ghostCaptures, trial.report);
    } else {
      requireThat(['not-run','failed-no-export','failed-invalid-export'].includes(trial.outcome), 'Invalid trial outcome');
      // Invalid originals stay outside the manifest; explicitly account for
      // the attempt rather than silently accepting or repairing its report.
      requireThat(trial.report === null, 'Unexpected report for missing trial');
      if (ghost || duel) validateReference(trial.referenceSeconds);
      if (trial.outcome === 'not-run') {
        requireThat(!(ghost || duel) || trial.referenceSeconds===null,'Unexpected reference for unrun trial');
        requireThat(referencePerformance===null || performanceKeys.every(k=>referencePerformance[k]===null),'Unexpected performance reference for unrun trial');
        group.notRun++;
        continue;
      }
      if(trial.outcome==='failed-no-export')group.noExport++;
      else group.invalidExport++;
    }
    group.attempted++;
    // Validate even ambiguous exports, then keep the attempt and any
    // independent references without attributing a finish to either slot.
    if (!result || repeated?.has(trial)) {
      if (result) group.identicalReports++;
      const reference = ghost || duel ? trial.referenceSeconds : trial.report?.referenceSeconds;
      if(reference!=null)group.referencesWithoutReport++;
      if(referencePerformance)for(const k of performanceKeys)if(referencePerformance[k]!==null)group.performance[k].provided++;
      if(rhythmComparison&&referencePerformance?.steps!=null){
        group.rhythm.provided++;group.rhythm.neither++;
      }
      continue;
    }
    if(referencePerformance){
      const motionEvidence=result.finished && referencePerformance.steps!==null && hasMotionEvidence(trial.report,ghost);
      const errors=performanceErrors(trial.report,mode,referencePerformance,result,motionEvidence);
      for(const k of performanceKeys){
        if(referencePerformance[k]!==null)group.performance[k].provided++;
        if(errors[k]!==null)group.performance[k].errors.push(errors[k]);
      }
      if(rhythmComparison&&referencePerformance.steps!==null){
        const r=group.rhythm;
        r.provided++;
        const legacy=errors.steps;
        const diag=trial.report.rhythm_diagnostic;
        // A matched reference is a count in the same inclusive Web GO/finish
        // window. No inference from app counts, native arm or GPS distance.
        const samples=ghost?trial.report.motion_samples:trial.report.performance?.motionSamples;
        const complete=motionEvidence&&diag?.status==='observed-prefix'&&
          diag.gapCount===0&&diag.sampleCount===samples;
        const rhythm=complete?diag.candidateCount-referencePerformance.steps:null;
        if(legacy===null&&rhythm===null)r.neither++;
        else if(legacy===null)r.rhythmOnly++;
        else if(rhythm===null)r.legacyOnly++;
        else{
          r.pairedLegacy.push(legacy);r.pairedRhythm.push(rhythm);
          const difference=Math.abs(rhythm)-Math.abs(legacy);
          if(difference<0)r.better++;else if(difference>0)r.worse++;else r.equal++;
        }
      }
    }
    group.stopReasons[result.stopReason]=(group.stopReasons[result.stopReason]??0)+1;
    if(result.gap) group.withObservationGap++;
    if(result.recovered) group.explicitRecoveries++;
    if (!result.finished) group.unfinished++;
    else {
      group.finished++;
      if(result.method==='interpolated')group.interpolated++;
      else group.observedAfterGap++;
      if (result.error === null) group.withoutReference++;
      else {
        group.errors.push(result.error);
        (result.gap?group.gapErrors:group.continuousErrors).push(result.error);
        if(duel)(result.recovered?group.recoveryErrors:group.noRecoveryErrors).push(result.error);
      }
    }
  }
  requireThat(groups.every(g => g.planned >= 10), 'Plan at least ten slots per distance');
  const errorSummary = (errors,unit='Seconds') => {
    const absolute = errors.map(Math.abs).sort((a,b)=>a-b);
    const n = absolute.length;
    const middle = Math.floor(n/2);
    return {compared:n,
      [ 'meanSignedError'+unit ]:n ? errors.reduce((a,b)=>a+b,0)/n : null,
      [ 'meanAbsoluteError'+unit ]:n ? absolute.reduce((a,b)=>a+b,0)/n : null,
      [ 'medianAbsoluteError'+unit ]:n ? (n%2 ? absolute[middle] : (absolute[middle-1]+absolute[middle])/2) : null,
      // Nearest rank: conservative for small samples, not a population bound.
      [ 'p95AbsoluteError'+unit ]:n ? absolute[Math.ceil(.95*n)-1] : null,
      [ 'maxAbsoluteError'+unit ]:n ? absolute[n-1] : null};
  };
  return {
    scope:ghost ? 'experimental-ghost-web-gps-only' : duel ? 'experimental-duel-web-gps-only' : 'experimental-browser-gps-only',
    acceptance:'not-assessed',
    // No pass/fail judgement. An archived series and even a fully
    // populated current series cannot certify independent measurements.
    distanceSet:archived ? 'archive-50-75-100' : 'active-50-60-100',
    coverage:{
      planned:trials.length,
      attempted:groups.reduce((n,g)=>n+g.attempted,0),
      timedWithReference:groups.reduce((n,g)=>n+g.errors.length,0),
      withoutTimingComparison:groups.reduce((n,g)=>n+g.attempted-g.errors.length,0),
      notRun:groups.reduce((n,g)=>n+g.notRun,0),
    },
    distances:groups.map(({errors,gapErrors,continuousErrors,explicitRecoveries,recoveryErrors,noRecoveryErrors,performance,rhythm,...g}) => ({
      ...g, ...errorSummary(errors),
      withObservationGapErrors:errorSummary(gapErrors),
      withoutObservationGapErrors:errorSummary(continuousErrors),
      ...(duel ? {withExplicitRecovery:explicitRecoveries,withExplicitRecoveryErrors:errorSummary(recoveryErrors),
        withoutExplicitRecoveryErrors:errorSummary(noRecoveryErrors)} : {}),
      ...(withPerformance ? {performance:Object.fromEntries(performanceKeys.map(k=>[k,{
        providedReferences:performance[k].provided,...errorSummary(performance[k].errors,performanceUnits[k]),
        unevaluableRate:g.attempted?(g.attempted-performance[k].errors.length)/g.attempted:null
      }]))} : {}),
      ...(rhythmComparison?{rhythmComparison:{
        diagnosticOnly:true,reference:'independent-web-go-finish-footfall-count',
        providedReferences:rhythm.provided,paired:rhythm.pairedLegacy.length,
        legacyOnly:rhythm.legacyOnly,rhythmOnly:rhythm.rhythmOnly,neither:rhythm.neither,
        withoutStepReference:g.attempted-rhythm.provided,
        better:rhythm.better,equal:rhythm.equal,worse:rhythm.worse,
        legacy:errorSummary(rhythm.pairedLegacy,'Steps'),
        rhythm:errorSummary(rhythm.pairedRhythm,'Steps'),
        pairedUnevaluableRate:g.attempted?(g.attempted-rhythm.pairedLegacy.length)/g.attempted:null
      }}:{}),
      unconfirmedFinishRate:g.attempted ? (g.attempted-g.finished)/g.attempted : null,
      unevaluableRate:g.attempted ? (g.attempted-errors.length)/g.attempted : null
    }))
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if(process.argv[2]==='--plan'){
      requireThat(process.argv.length===4 || process.argv.length===7,'Provide a mode and optionally three slot counts');
      const counts=process.argv.length===7?process.argv.slice(4).map(Number):undefined;
      console.log(JSON.stringify(createFieldTrialPlan(process.argv[3],counts),null,2));
    }else{
      const mode = process.argv[2] === '--ghost' ? 'ghost' : process.argv[2] === '--duel' ? 'duel' : 'browser';
      const explicit = mode !== 'browser';
      const rhythmComparison=explicit&&process.argv[3]==='--rhythm';
      const index=explicit?(rhythmComparison?4:3):2;
      requireThat(process.argv.length===index+1, 'Provide one local trial manifest');
      console.log(JSON.stringify(summarizeFieldTrials(JSON.parse(readFileSync(process.argv[index],'utf8')),mode,rhythmComparison),null,2));
    }
  } catch {
    console.error('Field trial manifest invalid or unreadable; review the documented input contract.');
    process.exitCode = 1;
  }
}
