import { isRecordedDistance } from './sprintDistance.ts';
type MatchCandidate = {
  id: string;
  target_distance_m: number;
  status: string;
  host_user_id: string | null;
  challenger_user_id: string | null;
  start_at: string | null;
  host_ready: boolean;
  challenger_ready: boolean;
};
/** A local hint is not proof of an active race. A different server-confirmed
 * match can replace an unavailable hint, but never a confirmed race or finish.
 * Call only after a successful exact-duel read returned no row. */
export function canReleaseUnconfirmedDuelHint(input: {
  activeId: string;
  hintId: string | null;
  candidate: MatchCandidate | null;
  userId: string;
  candidateRetired: boolean;
  hasPendingFinish: boolean;
}): boolean {
  const {activeId, hintId, candidate, userId, candidateRetired, hasPendingFinish} = input;
  return activeId === hintId && !hasPendingFinish && !candidateRetired &&
    !!candidate && typeof candidate.id === 'string' && !!candidate.id &&
    candidate.id !== activeId && candidate.status === 'matched' && isRecordedDistance(candidate.target_distance_m) &&
    (candidate.host_user_id === userId || candidate.challenger_user_id === userId) &&
    typeof candidate.host_user_id === 'string' && !!candidate.host_user_id.trim() &&
    typeof candidate.challenger_user_id === 'string' && !!candidate.challenger_user_id.trim() &&
    candidate.host_user_id !== candidate.challenger_user_id &&
    (candidate.start_at === null ||
      (typeof candidate.start_at === 'string' && Number.isFinite(Date.parse(candidate.start_at)) &&
        candidate.host_ready === true && candidate.challenger_ready === true));
}
