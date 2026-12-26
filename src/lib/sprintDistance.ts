/** Only the first set may start new races. Historical results, exports and
 * recovery records retain their original target; never convert 75 into 60. */
export const SPRINT_DISTANCES = [50, 60, 100] as const;
export type SprintDistance = typeof SPRINT_DISTANCES[number];
// Planning minimum shared by the map and preflight. Always check the actual lane.
export const MIN_RUNOUT_M = 20;
export const RECORDED_DISTANCES = [...SPRINT_DISTANCES, 75] as const;
export type RecordedDistance = typeof RECORDED_DISTANCES[number];

export function isSprintDistance(value: unknown): value is SprintDistance {
  return typeof value === 'number' && SPRINT_DISTANCES.some(m => m === value);
}
export function isRecordedDistance(value: unknown): value is RecordedDistance {
  return value === 75 || isSprintDistance(value);
}

export function requestedSprint(search: string): SprintDistance {
  const value = new URLSearchParams(search).get('distance');
  return SPRINT_DISTANCES.find(m => String(m) === value) ?? 50;
}

/** Only a public distance crosses login. Never carry an invite, runner or GPS position. */
export function duelMapEntry(distance: SprintDistance, signedIn: boolean): string {
  if (!isSprintDistance(distance)) return '/races';
  const map = '/map?distance=' + distance;
  return signedIn ? map : '/login?next=' + encodeURIComponent(map);
}
