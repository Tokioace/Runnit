import { navigationTicket } from './navigationTicket.ts';
import type { SprintDistance } from './sprintDistance.ts';

// A comparison belongs to one login and one distance. History may outlive
// both, so only an opaque ticket crosses the navigation boundary.
type Pick = { ticket: string; viewer: string; distance: SprintDistance; rival: string };
const picks = new WeakMap<AbortSignal, Pick>();

export function rankingSelection(session: AbortSignal, viewer: string, distance: SprintDistance, rival: string) {
  if (session.aborted || !viewer || !rival || viewer === rival) return;
  const ticket = navigationTicket();
  if (!ticket) {
    picks.delete(session);
    // An explicit but unavailable choice is different from a fresh board.
    return { rankingTicket: null };
  }
  picks.set(session, { ticket, viewer, distance, rival });
  return { rankingTicket: ticket };
}

export function selectedRival(session: AbortSignal | undefined, viewer: string | undefined, distance: SprintDistance, state: unknown) {
  if (!session || session.aborted || !viewer || !state || typeof state !== 'object' || !('rankingTicket' in state)) return;
  const pick = picks.get(session);
  if (pick && pick.ticket === state.rankingTicket && pick.viewer === viewer && pick.distance === distance) return pick.rival;
}
