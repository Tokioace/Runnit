import type { SupabaseClient } from '@supabase/supabase-js';
import type { PublicStandings } from './homeStandings.ts';
import { choices, type Look } from '../street/motion/settings.ts';
import { assertLeaderboardRows } from '../lib/leaderboardSnapshot.ts';
import type { RankingScope } from '../lib/leaderboardRegion.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import { isSprintDistance, type SprintDistance } from '../lib/sprintDistance.ts';

// A reviewed installation of runner_podium.sql is required. Never probe for it
// on an existing internal server or treat a failed page as an empty season.
export const podiumEnabled = import.meta.env?.VITE_RUNNIT_PODIUM_ENABLED === 'true';
const slots = ['model','face','skin','hair','tint','build','top','legs','shoes','accessory','accent','fabric'] as const;
export function decodePodiumLook(value:unknown): Look|undefined {
  if (value===null) return;
  if (!Array.isArray(value) || value.length!==slots.length) throw Error('Ungültiger Runner.');
  const result={} as Look;
  for (const [i,key] of slots.entries()) {
    const n=value[i];
    if (!Number.isInteger(n) || n<0 || n>=choices[key].length) throw Error('Ungültige Runner-Auswahl.');
    result[key]=n;
  }
  return result;
}
export function encodePodiumLook(look:Look):number[] {
  const values=slots.map(key=>look[key]);
  decodePodiumLook(values);
  return values;
}

export type SprintRegion={p_scope:RankingScope;p_country:string|null;p_city:string|null};
const globalRegion:SprintRegion={p_scope:'global',p_city:null,p_country:null};
const invalid=()=>new Error('Die Rangliste ist unvollständig oder hat sich geändert. Bitte neu laden.');
const size=100;
const maxConcurrentPages=3;

// Each request has its own PostgreSQL snapshot. Only expose the combined board
// when all revisions match, including consent, order and the three public looks.
export function sprintPages(client:Pick<SupabaseClient,'rpc'>,viewer:string|undefined,distance:SprintDistance,
  signal:AbortSignal,region:SprintRegion=globalRegion,session?:AbortSignal):Promise<PublicStandings> {
  return readSprint(client,viewer,distance,signal,region,session,'all');
}

// Verify the same first page, but never let a partial board escape as a
// ranking. A look refresh cannot replace names, times or the viewer's place.
export async function sprintPodiumLooks(client:Pick<SupabaseClient,'rpc'>,distance:SprintDistance,
  signal:AbortSignal,region:SprintRegion=globalRegion,session?:AbortSignal) {
  const {scores}=await readSprint(client,undefined,distance,signal,region,session,'podium');
  return scores.slice(0,3).map(({id,rank,look})=>({id,rank,look}));
}

async function readSprint(client:Pick<SupabaseClient,'rpc'>,viewer:string|undefined,distance:SprintDistance,
  signal:AbortSignal,region:SprintRegion,session:AbortSignal|undefined,mode:'all'|'podium'):Promise<PublicStandings> {
  if(!isSprintDistance(distance))throw invalid();
  if(signal.aborted || session?.aborted)throw Error('Request aborted');
  const read=async (request:AbortSignal):Promise<PublicStandings>=>{
    const scores:PublicStandings['scores']=[];
    const ids=new Set<string>();
    let revision:string|undefined, total=0;
    // A failed page must also retire its peers, without aborting the caller
    // or replacing the validation error with a generic cancellation.
    const pending=new AbortController();
    const stop=()=>pending.abort();
    const page=async (offset:number)=>{
      if(pending.signal.aborted)throw invalid();
      const {data,error}=await client.rpc('list_runnit_sprint_page',{
        p_distance_m:distance,p_offset:offset,p_scope:region.p_scope,p_country:region.p_country,p_city:region.p_city,
      }).abortSignal(pending.signal);
      if (pending.signal.aborted || error || !data || !Array.isArray(data.rows) ||
        !Number.isSafeInteger(data.total) || data.total<0 ||
        typeof data.revision!=='string' || !/^[0-9a-f]{32}$/.test(data.revision) ||
        (revision!==undefined && (data.revision!==revision || data.total!==total)) ||
        data.rows.length!==Math.min(size,data.total-offset)) throw invalid();
      if(offset===0){
        revision=data.revision;
        total=data.total;
      }
      const rows=data.rows;
      assertLeaderboardRows(rows.map((row:{rank_position:number})=>{
        if(!Number.isSafeInteger(row?.rank_position))throw invalid();
        return {...row,rank_position:row.rank_position-offset};
      }),size);
      const entries:PublicStandings['scores']=[];
      for(const row of rows) {
        const {user_id:id,rank_position:rank,username:name,metric_value:ms}=row;
        if(rank!==offset+entries.length+1 || ids.has(id) || !Number.isSafeInteger(ms) || ms<=0 ||
           (entries.length>0 && entries[entries.length-1].ms>ms) || (rank>3 && row.look!==null)) throw invalid();
        const look=decodePodiumLook(row.look);
        ids.add(id);
        entries.push({id,rank,name,ms,...(look?{look}:{})});
      }
      return entries;
    };
    request.addEventListener('abort',stop,{once:true});
    try {
      // Only a verified first page can authorize further offsets. Keep small
      // lists sequential and never start another batch on a conflicting read.
      scores.push(...await page(0));
      const limit=total>3*size ? maxConcurrentPages : 1;
      while(mode==='all' && scores.length<total){
        const count=Math.min(limit,Math.ceil((total-scores.length)/size));
        const pages=await Promise.all(Array.from({length:count},(_,i)=>page(scores.length+i*size)));
        // Promise.all preserves offset order, even when replies arrive in reverse.
        for(const entries of pages){
          if(scores[scores.length-1].ms>entries[0].ms)throw invalid();
          scores.push(...entries);
        }
      }
    } catch(error) {
      stop();
      throw error;
    } finally {
      request.removeEventListener('abort',stop);
    }
    return {scores,total,mine:viewer?scores.find(row=>row.id===viewer):undefined};
  };

  // A new login can retire the session before the screen unmounts. Cancel
  // both the current RPC and the shared deadline, even if transport ignores it.
  const lifetime=new AbortController();
  const cancel=()=>lifetime.abort();
  signal.addEventListener('abort',cancel);
  session?.addEventListener('abort',cancel);
  try {
    const board=await withRequestDeadline(read,15000,lifetime.signal);
    if(lifetime.signal.aborted)throw Error('Request aborted');
    return board;
  } finally {
    signal.removeEventListener('abort',cancel);
    session?.removeEventListener('abort',cancel);
  }
}
