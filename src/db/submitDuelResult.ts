import type { DuelWriteAccess } from '../lib/duelWriteAccess.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import { duelObservedStepMetrics } from '../lib/duelMotionEvidence.ts';
import { gpsAccelerationForStorage } from '../lib/sprintGps.ts';

export type DuelMetrics = {
  stepsCount?: number;
  stepLengthAvgM?: number;
  maxSpeedMps?: number;
  maxAccelMps2?: number;
  distanceM?: number;
  metricsJson?: unknown;
};

export async function submitDuelResult(
  supabase: SupabaseClient,
  duelId: string,
  timeMs: number,
  metrics: DuelMetrics | undefined,
  access: DuelWriteAccess,
) {
  if (!access?.signal || ('token' in access ? !access.token : access.preview !== true)) {
    throw new Error('Missing duel session');
  }
  // Apply the same rule to recovered legacy pending finishes at submission.
  const step = duelObservedStepMetrics(metrics?.stepsCount, metrics?.stepLengthAvgM, metrics?.metricsJson);
  return withRequestDeadline(signal => {
    const query = supabase.rpc('submit_duel_result', {
      p_duel_id: duelId,
      p_time_ms: Math.round(timeMs),
      p_steps_count: step.stepsCount ?? null,
      p_step_length_m_avg: step.stepLengthAvgM ?? null,
      p_max_speed_mps: metrics?.maxSpeedMps ?? null,
      p_max_accel_mps2: gpsAccelerationForStorage(metrics?.maxAccelMps2),
      p_distance_m: metrics?.distanceM ?? null,
      p_metrics_json: metrics?.metricsJson ?? null,
    });
    // fetchWithAuth can observe a different login during the async dispatch.
    // Pin this request only. Never put a credential in metrics or storage.
    if ('token' in access) query.setHeader('Authorization', 'Bearer ' + access.token);
    return query.abortSignal(signal);
  }, undefined, access.signal);
}
