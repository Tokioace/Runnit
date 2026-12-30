import type { PublicStandings } from '../db/homeStandings.ts';
import type { RankedRecord, RecordMetric, SprintRegion } from '../db/sprintPages.ts';
import type { SprintDistance } from './sprintDistance.ts';

type Snapshot = {legacy:boolean; full:boolean; ranks:Map<string,number>};
type History = {viewer:string; boards:Map<string,Snapshot>};
const sessions = new WeakMap<AbortSignal,History>();

// Retain only public IDs and places for one sign-in. A runner absent from
// either response, a new competition, or a changed contract has no delta.
function movement(key:string, viewer:string|undefined, session:AbortSignal|undefined,
  legacy:boolean, full:boolean, visit:(place:(id:string,rank:number)=>void)=>void) {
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
  const last = history.boards.get(key);
  const previous = last?.legacy===legacy && last.full===full ? last.ranks : undefined;
  const ranks = new Map<string,number>();
  visit((id,rank)=>{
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

export function rankingMovement(board:PublicStandings, distance:SprintDistance,
  viewer?:string, session?:AbortSignal, legacy=false, scope='global') {
  return movement(JSON.stringify([distance,scope]),viewer,session,legacy,board.total!==undefined,place=>{
    board.scores.forEach(({ms,id,rank},i,scores)=>{
      // On 951 neither a tie nor the final row of a capped board is definitive.
      if (legacy && (scores[i-1]?.ms===ms || scores[i+1]?.ms===ms || (board.total===undefined && rank===100))) return;
      place(id,rank);
    });
  });
}

// An unpaged ladder may include a separate personal row with a server rank.
// The DOM index or the rounded value on screen cannot determine that place.
export function recordMovement(rows:readonly Pick<RankedRecord,'user_id'|'rank_position'>[],
  category:RecordMetric|SprintDistance|'elo'|'ladder', region:SprintRegion|null|undefined,
  viewer?:string|null, session?:AbortSignal, full=false) {
  const key=JSON.stringify(['records',category,region?.p_scope??'global',region?.p_country,region?.p_city]);
  return movement(key,viewer??undefined,session,false,full,place=>{
    for(const row of rows) place(row.user_id,row.rank_position);
  });
}

export function movementLabel(delta?:number) {
  if(!delta)return '';
  const count=Math.abs(delta);
  return count+(count===1?' Platz':' Plätze')+(delta>0?' gestiegen':' gefallen')+' seit dem letzten Abruf';
}
