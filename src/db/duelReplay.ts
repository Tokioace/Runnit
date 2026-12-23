import type { SupabaseClient } from '@supabase/supabase-js';
import { matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import { choices, type Look } from '../street/motion/settings.ts';
import { isSprintDistance } from '../lib/sprintDistance.ts';
import { decodeGhost, sameSprintGhost, type SprintGhost } from '../lib/sprintGhost.ts';

export const replayRequestMs=8000;

// A sleeping WebView can pause performance.now() and defer lifecycle events.
// Charge the longer interval each time and retire the grant if either clock
// goes backwards. A poll must never recover time lost during suspension.
export function replayElapsedClock(){
  let wall=Date.now(), mono=performance.now(), elapsed=0;
  return ()=>{
    const nextWall=Date.now(), nextMono=performance.now();
    const wallStep=nextWall-wall, monoStep=nextMono-mono;
    wall=nextWall;
    mono=nextMono;
    elapsed+=wallStep>=0 && monoStep>=0 ? Math.max(wallStep,monoStep) : Infinity;
    return elapsed;
  };
}

export type DuelReplayScope = {
  userId:string; duelId:string; distance:number; ms:number; opponentMs:number;
  session:AbortSignal; signal:AbortSignal; run?:SprintGhost; look?:Look;
};
export type DuelReplayAction = 'status'|'share'|'take'|'revoke'|'look_support'|'share_look'|'take_look';
export type DuelReplayResult = {
  remainingMs?:number; rivalLook?:Look;
  state:'available'|'waiting'|'ready'|'closed'|'unavailable'; mine:SprintGhost|null; peer:SprintGhost|null;
};

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const failed=()=>new Error('Gemeinsame Wiedergabe nicht bestätigt.');
const fields=(item:unknown,keys:string):item is Record<string,unknown> =>
  !!item && typeof item==='object' && !Array.isArray(item) && Object.keys(item).sort().join(',')===keys;

// Fixed wire order, independent of object key order. Never serialize the
// preference object, a thumbnail, account metadata or a client-supplied URL.
const lookKeys = ['model','face','skin','hair','tint','build','top','legs','shoes','accessory','accent','fabric'] as const;
function checkedIndex(key:keyof Look,value:unknown):number {
  if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>=choices[key].length)throw failed();
  return value;
}
function encodeLook(look:Look|undefined) {
  if(!look||!fields(look,[...lookKeys].sort().join(',')))throw failed();
  return lookKeys.map(key=>checkedIndex(key,look[key]));
}
function received(raw:unknown,distance:number,time:number,allowLook:boolean) {
  if(!allowLook||!fields(raw,'look,points,timeMs'))return {run:trace(raw,distance,time)};
  const values=raw.look;
  if(!Array.isArray(values)||values.length!==lookKeys.length||Object.keys(values).length!==lookKeys.length)
    throw failed();
  const look={} as Look;
  lookKeys.forEach((key,index)=>{look[key]=checkedIndex(key,values[index]);});
  return {run:trace({points:raw.points,timeMs:raw.timeMs},distance,time),look};
}

function trace(raw:unknown,distance:number,time:number) {
  if (!fields(raw,'points,timeMs') || !Array.isArray(raw.points) || raw.points.length>3002 ||
      !raw.points.every(p=>fields(p,'m,ms'))) throw failed();
  const run=decodeGhost(distance,raw);
  if (!run || run.timeMs!==time || run.points.some(p=>p.m===distance && p.ms!==time)) throw failed();
  return run;
}

type WithdrawalScope=Pick<DuelReplayScope,'userId'|'duelId'|'distance'|'session'|'signal'>;
export function duelReplay(client:SupabaseClient,scope:WithdrawalScope,action:'revoke'):Promise<DuelReplayResult>;
export function duelReplay(client:SupabaseClient,scope:DuelReplayScope,action:DuelReplayAction):Promise<DuelReplayResult>;
export async function duelReplay(client:SupabaseClient, scope:DuelReplayScope|WithdrawalScope, action:DuelReplayAction):Promise<DuelReplayResult> {
  const {userId,duelId,distance,session,signal}=scope;
  const race='ms' in scope?scope:undefined;
  if(!race && action!=='revoke')throw failed();
  if (!session || !signal || session.aborted || signal.aborted || !uuid.test(userId) || !uuid.test(duelId) ||
      !isSprintDistance(distance) || !['share','take','status','revoke','look_support','share_look','take_look'].includes(action)) throw failed();
  const sharing=action==='share'||action==='share_look';
  const taking=action==='take'||action==='take_look';
  const mine=race && (sharing||taking)?trace(race.run,distance,race.ms):null;
  const upload=action==='share_look'?{...mine,look:encodeLook(race?.look)}:sharing?mine:null;
  const operation=new AbortController();
  const cancel=()=>operation.abort();
  session.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  try {
    const result=await withRequestDeadline<DuelReplayResult>(async request=>{
      const current=async()=>{
        if (request.aborted) throw failed();
        const {data,error}=await client.auth.getSession();
        const active=data.session;
        if (request.aborted || error || active?.user?.id!==userId || !Number.isFinite(active.expires_at) ||
            !active.expires_at || active.expires_at*1000<=Date.now()) throw failed();
        if (!matchesRaceSession(session,active)) throw failed();
        return active.access_token;
      };
      const token=await current();
      const verified=await client.auth.getUser(token);
      if (request.aborted || verified.error || verified.data.user?.id!==userId || token!==await current()) throw failed();
      if (request.aborted) throw failed();
      const elapsed=replayElapsedClock();
      const {status,error,data}=await client.rpc('duel_replay',{
        p_user_id:userId,p_duel_id:duelId,p_action:action,p_run:upload,
      }).setHeader('Authorization','Bearer '+token).abortSignal(request);
      if (request.aborted || token!==await current()) throw failed();
      // A missing status endpoint is neither a withdrawal receipt nor a
      // server-confirmed closure. Only this exact transport response qualifies.
      if (action==='status' && status===404 && data===null && error?.code==='PGRST202' &&
          error.message==='Could not find the function public.duel_replay(p_action, p_duel_id, p_run, p_user_id) in the schema cache')
        return {state:'unavailable',mine:null,peer:null};
      if (status!==200 || error!==null) throw failed();
      if (taking && mine && race && fields(data,'mine,peer,remainingMs,state') && data.state==='ready') {
        const {run:own}=received(data.mine,distance,race.ms,action==='take_look');
        const {run:peer,look:rivalLook}=received(data.peer,distance,race.opponentMs,action==='take_look');
        const ttl=data.remainingMs;
        if (!sameSprintGhost(mine,own) || typeof ttl!=='number' || !Number.isSafeInteger(ttl) ||
            ttl<1 || ttl>600000) throw failed();
        // Subtract the entire round trip conservatively. Never restart a
        // full ten-minute window on a late response or foreground resume.
        const remainingMs=ttl-Math.ceil(elapsed());
        if (remainingMs<=0) return {state:'closed',mine:null,peer:null};
        return {state:'ready',mine:own,peer,remainingMs,...(rivalLook?{rivalLook}:{})};
      }
      if (!fields(data,'mine,peer,state')) throw failed();
      const {state}=data;
      if (data.mine!==null || data.peer!==null || (taking && state==='ready')
          || (action==='look_support' && state!=='available' && state!=='closed') ||
          (state!=='closed' && state!=='waiting' && state!=='available' && state!=='ready') ||
          (action==='revoke' && state!=='closed') || (sharing && state==='available')) throw failed();
      return {state,mine:null,peer:null};
    },replayRequestMs,operation.signal);
    if (operation.signal.aborted) throw failed();
    return result;
  } catch {
    throw failed();
  } finally {
    signal.removeEventListener('abort',cancel);
    session.removeEventListener('abort',cancel);
  }
}
