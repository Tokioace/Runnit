import type { PublicStandings } from '../db/homeStandings.ts';
import type { SprintDistance } from './sprintDistance.ts';

type Snapshot = {legacy:boolean; full:boolean; ranks:Map<string,number>};
type History = {viewer:string; boards:Map<string,Snapshot>};
const sessions = new WeakMap<AbortSignal,History>();

// Retain only public IDs and places for one sign-in. A runner absent from
// either response, a new distance, or a changed ranking contract has no delta.
export function rankingMovement(board:PublicStandings, distance:SprintDistance,
  viewer?:string, session?:AbortSignal, legacy=false, scope='global') {
  const changes = new Map<string,number>();
  if (!session || session.aborted || !viewer) return changes;
  let history = sessions.get(session);
  if (!history) {
    session.addEventListener('abort',()=>sessions.delete(session),{once:true});
  }
  if (history?.viewer!==viewer) {
    history={viewer,boards:new Map()};
    sessions.set(session,history);
  }
  const key=JSON.stringify([distance,scope]);
  const last = history.boards.get(key);
  const full = board.total!==undefined;
  const previous = last?.legacy===legacy && last.full===full ? last.ranks : undefined;
  const ranks = new Map<string,number>();
  const {scores}=board;
  scores.forEach(({ms,id,rank},i)=>{
    // On 951 neither a tie nor the final row of a capped board is definitive.
    if (legacy && (scores[i-1]?.ms===ms || scores[i+1]?.ms===ms || (!full && rank===100))) return;
    const before = previous?.get(id);
    if (before!==undefined && before!==rank) changes.set(id,before-rank);
    ranks.set(id,rank);
  });
  history.boards.delete(key);
  // Browsing cities must not build an unbounded in-memory travel history.
  if(history.boards.size>=12) history.boards.delete(history.boards.keys().next().value!);
  history.boards.set(key,{legacy,full,ranks});
  return changes;
}
