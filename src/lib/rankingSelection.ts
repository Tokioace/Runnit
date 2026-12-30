import { navigationTicket } from './navigationTicket.ts';
import type { SprintDistance } from './sprintDistance.ts';

// Neither the competitor nor the region belongs in navigation history.
type Pick = { ticket: string; viewer: string; distance: SprintDistance; rival: string; scope:string };
const picks = new WeakMap<AbortSignal, Pick>();

export function rankingSelection(session: AbortSignal, viewer: string, distance: SprintDistance, rival: string,scope='global') {
  if (session.aborted || !viewer || !rival || viewer === rival) return;
  const ticket = navigationTicket();
  if (!ticket) {
    picks.delete(session);
    // An explicit but unavailable choice is different from a fresh board.
    return { rankingTicket: null };
  }
  picks.set(session, { ticket, viewer, distance, rival,scope });
  return { rankingTicket: ticket };
}

export function selectedRival(session: AbortSignal | undefined, viewer: string | undefined, distance: SprintDistance, state: unknown,scope='global') {
  if (!session || session.aborted || !viewer || !state || typeof state !== 'object' || !('rankingTicket' in state)) return;
  const pick = picks.get(session);
  if (pick && pick.ticket === state.rankingTicket && pick.viewer === viewer && pick.distance === distance && pick.scope===scope) return pick.rival;
}
