import { isSprintDistance } from './sprintDistance.ts';
import { duelObservedStepMetrics, hasIncompleteDuelMotionEvidence } from './duelMotionEvidence.ts';

export type Performance = { speed: number | null; acceleration: number | null; stride: number | null; cadence: number | null };
export type SpeedRow = {
  max_speed_mps?: number | null;
  max_accel_mps2?: number | null;
  step_length_m_avg?: number | null;
  steps_count?: number | null;
  time_ms?: number | null;
  metrics_json?: unknown;
  elapsed_ms?: number | null;
  observed_distance_m?: number | null;
  target_distance_m?: number | null;
  motion_permission?: string | null;
  motion_samples?: number | null;
  motion_gaps?: number | null;
  interrupted?: boolean | null;
};
function positiveMetric(value: unknown, max: number, min = 0): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > min && value <= max ? value : null;
}
function largest(values: (number | null)[]): number | null {
  return values.reduce<number | null>((max, value) =>
    value === null ? max : max === null ? value : Math.max(max, value), null);
}

export function profilePerformance(duels: readonly SpeedRow[], ghosts: readonly SpeedRow[]): Performance {
  // Duel queries can supply prefiltered metrics without a target column.
  // Never infer a target from the GPS distance at the confirmation fix.
  const duelRows = duels.filter(row => row.target_distance_m === undefined || isSprintDistance(row.target_distance_m));
  const ghostRows = ghosts.filter(row => isSprintDistance(row.target_distance_m));
  const cadence = (steps: unknown, duration: unknown) => {
    const count = positiveMetric(steps, 100000);
    const time = positiveMetric(duration, 3600000);
    return count !== null && Number.isInteger(count) && time !== null
      ? positiveMetric(count * 60000 / time, 300, 25) : null;
  };
  // Permission alone does not establish a complete measurement. Use the
  // persisted evidence already available in Ghost summaries; do not infer
  // continuous coverage or verified cadence from aggregate counts.
  // New duel summaries explicitly report incomplete motion. Keep legacy rows
  // without this field compatible, but never turn known partial counts into
  // full-race stride or cadence records. Uncertain rhythm alone is not a gap.
  const duelMotion = duelRows.filter(row => !hasIncompleteDuelMotionEvidence(row.metrics_json)).map(row => ({
    // Retain standalone stride values from historical rows without a count.
    // This read-only exception is never used for new or recovered writes.
    ...duelObservedStepMetrics(row.steps_count ?? undefined, row.step_length_m_avg ?? undefined, row.metrics_json, true),
    timeMs: row.time_ms,
  }));
  const ghostMotion = ghostRows.filter(row => row.motion_permission === 'granted' &&
    typeof row.motion_samples === 'number' && Number.isInteger(row.motion_samples) &&
    row.motion_samples >= 10 && row.motion_gaps === 0 && row.interrupted === false);
  const ghostStride = ghostMotion.map(row => {
    const steps = positiveMetric(row.steps_count, 100000);
    // Finished rows count steps up to the estimated finish, not the later
    // confirmation fix. Require a supported target and observed crossing.
    const target = row.target_distance_m;
    const observed = positiveMetric(row.observed_distance_m, 10000);
    const distance = typeof target === 'number' && isSprintDistance(target) &&
      observed !== null && observed >= target ? target : null;
    return steps !== null && Number.isInteger(steps) && distance !== null &&
      positiveMetric(row.elapsed_ms, 3600000) !== null
      ? positiveMetric(distance / steps, 3, .2) : null;
  });
  return {
    speed: largest([...duelRows, ...ghostRows].map(row => positiveMetric(row.max_speed_mps, 12.5, .2))),
    acceleration: largest([...duelRows, ...ghostRows].map(row => positiveMetric(row.max_accel_mps2, 15, .1))),
    stride: largest([...duelMotion.map(row => positiveMetric(row.stepLengthAvgM, 3, .2)), ...ghostStride]),
    cadence: largest([...duelMotion.map(row => cadence(row.stepsCount, row.timeMs)),
      ...ghostMotion.map(row => cadence(row.steps_count, row.elapsed_ms))]),
  };
}

/** A SELECT against an older schema can fail with PostgreSQL undefined_column.
 * Only the exact optional field permits a legacy read; other errors stay visible.
 * Unlike a write, this retry cannot duplicate a saved measurement. */
export function isMissingGhostAccelerationRead(status: number, error: unknown): boolean {
  if (status !== 400 || !error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; message?: unknown };
  return e.code === '42703' && typeof e.message === 'string' &&
    /\bghost_run_sessions\.max_accel_mps2\b/.test(e.message);
}
