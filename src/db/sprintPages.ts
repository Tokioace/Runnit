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
const initialSize=100;
const expandedSize=1000;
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
  const {scores,total}=await readPages<PublicStandings['scores'][number]>(client,{distance},signal,region,session,mode,
    row=>{
      const {user_id:id,rank_position:rank,username:name,metric_value:ms}=row;
      if(!Number.isSafeInteger(ms) || ms<=0 || (rank>3 && row.look!==null))throw invalid();
      const look=decodePodiumLook(row.look);
      return {id,rank,name,ms,...(look?{look}:{})};
    },(a,b)=>a.ms<=b.ms);
  return {scores,total,mine:viewer?scores.find(row=>row.id===viewer):undefined};
}

export type RecordMetric='wins'|'duels'|'streak'|'speed'|'acceleration';
type PageRow={
  user_id:string;rank_position:number;username:string;races_count:number;wins_count:number;metric_value:number;look?:unknown;
};
export type RankedRecord=Omit<PageRow,'metric_value'|'look'>&{value:number};

// A public sprint outfit is consent for that podium only. Record categories
// carry ranking data, never private images or a copy of the sprint look.
export async function recordPages(client:Pick<SupabaseClient,'rpc'>,metric:RecordMetric,signal:AbortSignal,
  region:SprintRegion=globalRegion,session?:AbortSignal):Promise<RankedRecord[]> {
  const {scores}=await readPages<RankedRecord>(client,{metric},signal,region,session,'all',row=>{
    const {user_id,username,rank_position,metric_value:value,races_count,wins_count}=row;
    if('look' in row || !Number.isFinite(value) || value<0 ||
      (metric==='speed' && (value<=0 || value>15)) ||
      (metric==='acceleration' && (value<=0 || value>60)) ||
      (metric==='wins' && value!==wins_count) || (metric==='duels' && value!==races_count) ||
      (metric==='streak' && (!Number.isSafeInteger(value) || value>wins_count)))throw invalid();
    return {user_id,username,rank_position,value,races_count,wins_count};
  },(a,b)=>a.value>=b.value);
  return scores;
}

async function readPages<T>(client:Pick<SupabaseClient,'rpc'>,board:{distance:SprintDistance}|{metric:RecordMetric},
  signal:AbortSignal,region:SprintRegion,session:AbortSignal|undefined,mode:'all'|'podium',
  decode:(row:PageRow)=>T,ordered:(previous:T,next:T)=>boolean) {
  if(signal.aborted || session?.aborted)throw Error('Request aborted');
  const read=async (request:AbortSignal)=>{
    const scores:T[]=[];
    const ids=new Set<string>();
    let revision:string|undefined, total=0;
    // A failed page must also retire its peers, without aborting the caller
    // or replacing the validation error with a generic cancellation.
    const pending=new AbortController();
    const stop=()=>pending.abort();
    let size=initialSize;
    const page=async (offset:number,limit:number)=>{
      if(pending.signal.aborted)throw invalid();
      const args={p_offset:offset,p_scope:region.p_scope,p_country:region.p_country,p_city:region.p_city,
        ...(limit===expandedSize?{p_limit:expandedSize}:{})};
      const rpc='distance' in board
        ? client.rpc('list_runnit_sprint_page',{...args,p_distance_m:board.distance})
        : client.rpc('list_runnit_record_page',{...args,p_metric:board.metric});
      const {data,error}=await rpc.abortSignal(pending.signal);
      if (pending.signal.aborted || error || !data || !Array.isArray(data.rows) ||
        !Number.isSafeInteger(data.total) || data.total<0 ||
        typeof data.revision!=='string' || !/^[0-9a-f]{32}$/.test(data.revision) ||
        (revision!==undefined && (data.revision!==revision || data.total!==total)) ||
        data.rows.length!==Math.min(limit,data.total-offset)) throw invalid();
      if(offset===0){
        revision=data.revision;
        total=data.total;
        // A server without this capability still takes exactly five arguments.
        // Only a known, bounded size may change the next request.
        if(data.max_page_size===expandedSize && total>initialSize*3)size=expandedSize;
      }
      const rows=data.rows;
      assertLeaderboardRows(rows.map((row:{rank_position:number})=>{
        if(!Number.isSafeInteger(row?.rank_position))throw invalid();
        return {...row,rank_position:row.rank_position-offset};
      }),limit);
      const entries:T[]=[];
      for(const row of rows) {
        if(row.rank_position!==offset+entries.length+1 || ids.has(row.user_id))throw invalid();
        const value=decode(row);
        if(entries.length>0 && !ordered(entries[entries.length-1],value))throw invalid();
        ids.add(row.user_id);
        entries.push(value);
      }
      return entries;
    };
    request.addEventListener('abort',stop,{once:true});
    try {
      // Only a verified first page can authorize further offsets. Keep small
      // lists sequential and never start another batch on a conflicting read.
      scores.push(...await page(0,initialSize));
      const limit=total>3*size ? maxConcurrentPages : 1;
      while(mode==='all' && scores.length<total){
        const count=Math.min(limit,Math.ceil((total-scores.length)/size));
        const pages=await Promise.all(Array.from({length:count},(_,i)=>page(scores.length+i*size,size)));
        // Promise.all preserves offset order, even when replies arrive in reverse.
        for(const entries of pages){
          if(!ordered(scores[scores.length-1],entries[0]))throw invalid();
          scores.push(...entries);
        }
      }
    } catch(error) {
      stop();
      throw error;
    } finally {
      request.removeEventListener('abort',stop);
    }
    return {scores,total};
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
