import type { PublicStandings } from '../db/homeStandings.ts';
import type { SprintDistance } from './sprintDistance.ts';

type Snapshot = {viewer:string; ranks:Map<number, Map<string,number>>};
const sessions = new WeakMap<AbortSignal,Snapshot>();

// Retain only public IDs and places for one sign-in. A runner absent from
// either response, a new distance, or a changed ranking contract has no delta.
export function rankingMovement(board:PublicStandings, distance:SprintDistance,
  viewer?:string, session?:AbortSignal, legacy=false) {
  const changes = new Map<string,number>();
  if (!session || session.aborted || !viewer) return changes;
  let previous = sessions.get(session);
  if (!previous) {
    session.addEventListener('abort',()=>sessions.delete(session),{once:true});
  }
  if (previous?.viewer!==viewer) {
    previous={viewer,ranks:new Map()};
    sessions.set(session,previous);
  }
  if (legacy) {
    previous.ranks.delete(distance);
    return changes;
  }
  const last = previous.ranks.get(distance);
  const current = new Map<string,number>();
  for (const {id,rank} of board.scores) {
    const before = last?.get(id);
    if (before!==undefined && before!==rank) changes.set(id,before-rank);
    current.set(id,rank);
  }
  previous.ranks.set(distance,current);
  return changes;
}
