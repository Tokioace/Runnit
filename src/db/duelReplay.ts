import type { SupabaseClient } from '@supabase/supabase-js';
import { matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import { isSprintDistance } from '../lib/sprintDistance.ts';
import { decodeGhost, sameSprintGhost, type SprintGhost } from '../lib/sprintGhost.ts';

export type DuelReplayScope = {
  userId:string; duelId:string; distance:number; ms:number; opponentMs:number;
  session:AbortSignal; signal:AbortSignal; run?:SprintGhost;
};
export type DuelReplayAction = 'status'|'share'|'take'|'revoke';
export type DuelReplayResult = {
  remainingMs?:number;
  state:'available'|'waiting'|'ready'|'closed'|'unavailable'; mine:SprintGhost|null; peer:SprintGhost|null;
};

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const failed=()=>new Error('Gemeinsame Wiedergabe nicht bestätigt.');
const fields=(item:unknown,keys:string):item is Record<string,unknown> =>
  !!item && typeof item==='object' && !Array.isArray(item) && Object.keys(item).sort().join(',')===keys;

function trace(raw:unknown,distance:number,time:number) {
  if (!fields(raw,'points,timeMs') || !Array.isArray(raw.points) || raw.points.length>3002 ||
      !raw.points.every(p=>fields(p,'m,ms'))) throw failed();
  const run=decodeGhost(distance,raw);
  if (!run || run.timeMs!==time || run.points.some(p=>p.m===distance && p.ms!==time)) throw failed();
  return run;
}

export async function duelReplay(client:SupabaseClient, scope:DuelReplayScope, action:DuelReplayAction):Promise<DuelReplayResult> {
  const {userId,duelId,distance,session,signal,ms,opponentMs}=scope;
  if (!session || !signal || session.aborted || signal.aborted || !uuid.test(userId) || !uuid.test(duelId) ||
      !isSprintDistance(distance) || !['share','take','status','revoke'].includes(action)) throw failed();
  const mine=action==='share'||action==='take'?trace(scope.run,distance,ms):null;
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
      const sent=performance.now();
      const {status,error,data}=await client.rpc('duel_replay',{
        p_user_id:userId,p_duel_id:duelId,p_action:action,p_run:action==='share'?mine:null,
      }).setHeader('Authorization','Bearer '+token).abortSignal(request);
      if (request.aborted || token!==await current()) throw failed();
      // A missing status endpoint is neither a withdrawal receipt nor a
      // server-confirmed closure. Only this exact transport response qualifies.
      if (action==='status' && status===404 && data===null && error?.code==='PGRST202' &&
          error.message==='Could not find the function public.duel_replay(p_action, p_duel_id, p_run, p_user_id) in the schema cache')
        return {state:'unavailable',mine:null,peer:null};
      if (status!==200 || error!==null) throw failed();
      if (action==='take' && mine && fields(data,'mine,peer,remainingMs,state') && data.state==='ready') {
        const own=trace(data.mine,distance,ms);
        const peer=trace(data.peer,distance,opponentMs);
        const ttl=data.remainingMs;
        if (!sameSprintGhost(mine,own) || typeof ttl!=='number' || !Number.isSafeInteger(ttl) ||
            ttl<1 || ttl>600000) throw failed();
        // Subtract the entire round trip conservatively. Never restart a
        // full ten-minute window on a late response or foreground resume.
        const remainingMs=ttl-Math.ceil(performance.now()-sent);
        if (remainingMs<=0) return {state:'closed',mine:null,peer:null};
        return {state:'ready',mine:own,peer,remainingMs};
      }
      if (!fields(data,'mine,peer,state')) throw failed();
      const {state}=data;
      if (data.mine!==null || data.peer!==null || (action==='take' && state==='ready') ||
          (state!=='closed' && state!=='waiting' && state!=='available' && state!=='ready') ||
          (action==='revoke' && state!=='closed') || (action==='share' && state==='available')) throw failed();
      return {state,mine:null,peer:null};
    },8000,operation.signal);
    if (operation.signal.aborted) throw failed();
    return result;
  } catch {
    throw failed();
  } finally {
    signal.removeEventListener('abort',cancel);
    session.removeEventListener('abort',cancel);
  }
}
