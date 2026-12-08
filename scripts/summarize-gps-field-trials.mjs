// Offline descriptive evaluation only. No network, database, coordinates or ranking writes.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const distances = [50, 75, 100];
const reportKeys = new Set([
  'schema','source','eligibility','targetMeters','observedDistanceMeters','durationSeconds',
  'acceptedSamples','rejectedSamples','maxSpeedMps','finished','staleFixesIgnored','stopReason',
  'observationMs','crossingIntervalMs','gpsObservationGapCount','gpsLongestObservationGapMs',
  'finishTimingMethod','referenceSeconds','differenceSeconds','disclaimer'
]);
const nonnegative = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const positive = n => nonnegative(n) && n > 0;
const count = n => Number.isSafeInteger(n) && n >= 0;
const stopReasons = new Set(['finish','manual','background','pagehide','permission-denied','position-unavailable','timeout','gps-error','duration-limit','clock-change']);
const requireThat = (ok, message) => { if (!ok) throw new Error(message); };

// Common timing/quality contract for the actual source schemas.
function validateMeasurement(report, distance, explicitRecovery = false) {
  requireThat(typeof report.finished === 'boolean' &&
    nonnegative(report.observedDistanceMeters) && nonnegative(report.maxSpeedMps) &&
    [report.acceptedSamples,report.rejectedSamples,report.gpsObservationGapCount].every(count) &&
    (report.observationMs === null || nonnegative(report.observationMs)), 'Invalid measurement aggregates');
  requireThat(report.gpsObservationGapCount === 0 ? report.gpsLongestObservationGapMs === null :
    positive(report.gpsLongestObservationGapMs) && report.gpsLongestObservationGapMs > 3000, 'Inconsistent GPS gaps');
  const gap = report.gpsObservationGapCount > 0;
  if (!report.finished) {
    requireThat(report.durationSeconds === null && report.finishTimingMethod === null && report.crossingIntervalMs === null, 'Inconsistent unfinished report');
    return { finished: false, gap, method: null };
  }
  requireThat(positive(report.durationSeconds) && report.durationSeconds <= 300 &&
    report.observedDistanceMeters >= distance && report.acceptedSamples >= 3, 'Invalid finish time');
  requireThat(report.finishTimingMethod === 'interpolated' ? positive(report.crossingIntervalMs) && report.crossingIntervalMs <= 3000 :
    report.finishTimingMethod === 'observed-after-gap' && report.crossingIntervalMs === null && (gap || explicitRecovery), 'Inconsistent finish timing');
  return { finished: true, gap, method: report.finishTimingMethod };
}

function validateReference(referenceSeconds) {
  requireThat(referenceSeconds === null || (positive(referenceSeconds) && referenceSeconds <= 180), 'Invalid reference comparison');
}

function validateReport(report, distance) {
  requireThat(report && typeof report === 'object' && !Array.isArray(report) &&
    Object.keys(report).length === reportKeys.size && Object.keys(report).every(k => reportKeys.has(k)), 'Missing or unexpected report fields');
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
  'diagnostics','native_diagnostic_pending','native_diagnostic','gps','motion'
]);

function validateGhostReport(report, distance, referenceSeconds) {
  requireThat(report && typeof report === 'object' && !Array.isArray(report) &&
    Object.keys(report).every(k => ghostKeys.has(k)) &&
    report.schema === 'runnit-ghost-diagnostic-v1' && report.raw_location_included === false &&
    report.note === 'Experimentelle Messung, weder offizieller Rekord noch Anti-Cheat-Nachweis.' &&
    report.target_distance_m === distance, 'Incompatible Ghost report');
  requireThat(['finished','stopped'].includes(report.run_state) &&
    typeof report.interrupted === 'boolean' &&
    (report.elapsed_ms === null || count(report.elapsed_ms)), 'Invalid Ghost finish status');
  const d = report.diagnostics;
  requireThat(d && typeof d === 'object' && !Array.isArray(d), 'Missing Ghost timing diagnostics');
  // Only these aggregate fields are read; neither trace, identity nor native
  // duration is used or emitted. Never relabel a native time as Web GO time.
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
function validateDuelReport(report, distance, referenceSeconds) {
  requireThat(report && typeof report === 'object' && !Array.isArray(report) &&
    Object.keys(report).length === duelKeys.size && Object.keys(report).every(k => duelKeys.has(k)) &&
    report.schema === 'runnit-duel-diagnostic-v1' && report.raw_location_included === false &&
    report.source === 'device-gps' && report.eligibility === 'not-eligible' &&
    report.targetMeters === distance && report.finished === true && count(report.recoveryEpisodes),
    'Incompatible duel reference report');
  const recovered = report.recoveryEpisodes > 0;
  const result = validateMeasurement(report, distance, recovered);
  validateReference(referenceSeconds);
  return {...result, recovered, error: referenceSeconds === null ? null : report.durationSeconds-referenceSeconds, stopReason:'finish'};
}

export function summarizeFieldTrials(trials, mode = 'browser') {
  requireThat(['browser','ghost','duel'].includes(mode), 'Unsupported trial mode');
  const ghost = mode === 'ghost';
  const duel = mode === 'duel';
  const slotKeys = (ghost || duel) ? ['id','distanceMeters','outcome','report','referenceSeconds'] : ['id','distanceMeters','outcome','report'];
  requireThat(Array.isArray(trials) && trials.length >= 30 && trials.length <= 50,
    'Record 30–50 preplanned trial slots');
  const seen = new Set();
  const groups = distances.map(distance => ({distance,planned:0,attempted:0,notRun:0,
    noExport:0,unfinished:0,finished:0,withoutReference:0,withObservationGap:0,
    interpolated:0,observedAfterGap:0,stopReasons:{},errors:[],gapErrors:[],continuousErrors:[],
    explicitRecoveries:0,recoveryErrors:[],noRecoveryErrors:[]}));
  for (const trial of trials) {
    requireThat(trial && typeof trial === 'object' &&
      Object.keys(trial).length === slotKeys.length && Object.keys(trial).every(k => slotKeys.includes(k)) &&
      typeof trial.id === 'string' && /^T(?:0[1-9]|[1-4][0-9]|50)$/.test(trial.id) && !seen.has(trial.id), 'Invalid or repeated trial slot');
    seen.add(trial.id);
    const group = groups.find(g => g.distance === trial.distanceMeters);
    requireThat(group, 'Invalid trial distance');
    group.planned++;
    if (trial.outcome === 'not-run' || trial.outcome === 'failed-no-export') {
      requireThat(trial.report === null && (!(ghost || duel) || trial.referenceSeconds === null), 'Unexpected report for missing trial');
      if (trial.outcome === 'not-run') group.notRun++;
      else { group.attempted++; group.noExport++; }
      continue;
    }
    requireThat(trial.outcome === 'report', 'Invalid trial outcome');
    const result = ghost ? validateGhostReport(trial.report, group.distance, trial.referenceSeconds) :
      duel ? validateDuelReport(trial.report, group.distance, trial.referenceSeconds) : validateReport(trial.report, group.distance);
    group.attempted++;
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
  const errorSummary = errors => {
    const absolute = errors.map(Math.abs).sort((a,b)=>a-b);
    const n = absolute.length;
    const middle = Math.floor(n/2);
    return {compared:n,
      meanSignedErrorSeconds:n ? errors.reduce((a,b)=>a+b,0)/n : null,
      meanAbsoluteErrorSeconds:n ? absolute.reduce((a,b)=>a+b,0)/n : null,
      medianAbsoluteErrorSeconds:n ? (n%2 ? absolute[middle] : (absolute[middle-1]+absolute[middle])/2) : null,
      // Nearest rank: conservative for small samples, not a population bound.
      p95AbsoluteErrorSeconds:n ? absolute[Math.ceil(.95*n)-1] : null,
      maxAbsoluteErrorSeconds:n ? absolute[n-1] : null};
  };
  return {
    scope:ghost ? 'experimental-ghost-web-gps-only' : duel ? 'experimental-duel-web-gps-only' : 'experimental-browser-gps-only',
    acceptance:'not-assessed',
    distances:groups.map(({errors,gapErrors,continuousErrors,explicitRecoveries,recoveryErrors,noRecoveryErrors,...g}) => ({
      ...g, ...errorSummary(errors),
      withObservationGapErrors:errorSummary(gapErrors),
      withoutObservationGapErrors:errorSummary(continuousErrors),
      ...(duel ? {withExplicitRecovery:explicitRecoveries,withExplicitRecoveryErrors:errorSummary(recoveryErrors),
        withoutExplicitRecoveryErrors:errorSummary(noRecoveryErrors)} : {}),
      unconfirmedFinishRate:g.attempted ? (g.noExport+g.unfinished)/g.attempted : null,
      unevaluableRate:g.attempted ? (g.attempted-errors.length)/g.attempted : null
    }))
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const mode = process.argv[2] === '--ghost' ? 'ghost' : process.argv[2] === '--duel' ? 'duel' : 'browser';
    const explicit = mode !== 'browser';
    requireThat(process.argv.length === (explicit ? 4 : 3), 'Provide one local trial manifest');
    console.log(JSON.stringify(summarizeFieldTrials(JSON.parse(readFileSync(process.argv[explicit ? 3 : 2],'utf8')),mode),null,2));
  } catch {
    console.error('Field trial manifest invalid or unreadable; review the documented input contract.');
    process.exitCode = 1;
  }
}
