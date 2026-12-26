import type { SupabaseClient } from '@supabase/supabase-js';
import type { RivalContact } from './rivalContacts.ts';
import { isCurrentRivalPlan, type RivalDuelPlan } from './rivalDuelPlans.ts';
import { inspectDuelStart } from '../lib/pendingDuelFinish.ts';
import { duelClockDiscontinuous } from '../lib/duelClock.ts';
import { legacySprint60 } from '../lib/legacySprint60.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

type Scope={userId:string;session:AbortSignal;signal:AbortSignal};
export type RivalStartCommand={action:'arrive'|'leave';attemptId:string;generation:number};
export type RivalStartResult=Readonly<
  {state:'idle';generation:number;ttl_ms:0;duel_id:null} |
  {state:'waiting';generation:number;ttl_ms:number;duel_id:null} |
  {state:'matched';generation:null;ttl_ms:0;duel_id:string}
>;
export class RivalStartUnavailable extends Error {
  constructor(){
    super('Der private Duellstart ist noch nicht verfügbar.');
    this.name='RivalStartUnavailable';
  }
}
export class RivalStartDenied extends Error {
  constructor(){
    super('Duellstart abgelehnt. Bitte prüfe den Termin.');
    this.name='RivalStartDenied';
  }
}
const failed=()=>new Error('Startstatus nicht bestätigt. Bitte prüfe den aktuellen Stand.');
const deadline=10000;
const hour=3600000;
const generationOk=(n:unknown):n is number=>typeof n==='number' && Number.isInteger(n) && n>0 && n<=2147483647;
const uuid=(id:unknown):id is string=>typeof id==='string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);

type Attempt={key:string;generation:number;nonce?:string;idle:boolean};
type Binding={pending?:AbortController;attempts:Map<string,Attempt>};
const sessions=new WeakMap<AbortSignal,Binding>();

const planKey=(peer:RivalContact,plan:RivalDuelPlan)=>JSON.stringify([peer.id,peer.version,plan.id,plan.revision]);

// At most one volatile receipt per contact in this login. Navigating between
// appointments must not prevent an explicit retry or withdrawal.
export function rivalAttemptId(session:AbortSignal,peer:RivalContact,plan:RivalDuelPlan,generation:number|null) {
  const attempt=sessions.get(session)?.attempts.get(peer.id);
  if (!session.aborted && attempt?.key===planKey(peer,plan) && attempt.generation===generation)
    return attempt.nonce;
}

// A lost ARRIVE may still land even if a later probe is denied. Only the
// locally sent attempt can be withdrawn. Sending it still requires an explicit
// action and all of rivalDuelStart's identity and command checks.
export function rivalWithdrawal(client:SupabaseClient,{userId,session}:Pick<Scope,'userId'|'session'>,
  peer:RivalContact,plan:RivalDuelPlan) {
  if (!isCurrentRivalPlan(client,{userId,session,signal:session},peer,plan)) return;
  const attempt=sessions.get(session)?.attempts.get(peer.id);
  if (!attempt?.nonce || attempt.key!==planKey(peer,plan)) return;
  return Object.freeze({action:'leave' as const,attemptId:attempt.nonce,generation:attempt.generation});
}

function decode(data:unknown,command:RivalStartCommand|undefined,elapsed:number,slot:number):RivalStartResult {
  if (!data || typeof data!=='object' || Array.isArray(data) ||
      Object.keys(data).sort().join(',')!=='duel_id,generation,ok,state,ttl_ms') throw failed();
  const {ok,state,generation,ttl_ms,duel_id}=data as Record<string,unknown>;
  if (ok===false && state==='denied' && generation===null && ttl_ms===0 && duel_id===null)
    throw new RivalStartDenied();
  if (ok!==true) throw failed();
  if (state==='matched' && generation===null && ttl_ms===0 && uuid(duel_id))
    return Object.freeze({state,generation:null,ttl_ms:0,duel_id});
  if (!generationOk(generation) || duel_id!==null) throw failed();
  if (state==='idle' && ttl_ms===0 && (!command ||
      (command.action==='leave' && generation===command.generation+1)))
    return Object.freeze({state,generation,ttl_ms:0,duel_id:null});
  if (state!=='waiting' || typeof ttl_ms!=='number' || !Number.isInteger(ttl_ms) ||
      ttl_ms<1 || ttl_ms>90000 || (command && (command.action!=='arrive' ||
      generation!==command.generation))) throw failed();
  // Treat the full round-trip as elapsed. A local countdown never authorizes
  // a start or extends the server's lease.
  const remaining=Math.floor(Math.min(ttl_ms-elapsed,slot+hour-Date.now()));
  if (remaining<1) throw failed();
  return Object.freeze({state,generation,ttl_ms:remaining,duel_id:null});
}

/** One explicit RPC. No command means probe only. A lost arrival can be
 * checked by probing, or fenced by leaving with that exact local attempt. */
export async function rivalDuelStart(client:SupabaseClient,{userId,session,signal}:Scope,
  peer:RivalContact,plan:RivalDuelPlan,command?:RivalStartCommand):Promise<RivalStartResult> {
  const scope={userId,session,signal};
  const current=()=>isCurrentRivalPlan(client,scope,peer,plan);
  if (!current() || plan.slot===null) throw failed();
  const slot=plan.slot;
  const key=planKey(peer,plan);
  const binding:Binding=sessions.get(session)??{attempts:new Map()};
  sessions.set(session,binding);
  if (binding.pending && !binding.pending.signal.aborted) throw failed();
  const previous=binding.attempts.get(peer.id);
  const last=previous?.key===key?previous:undefined;
  let write:RivalStartCommand|undefined;
  if (command!==undefined) {
    if (!command || Object.keys(command).sort().join(',')!=='action,attemptId,generation') throw failed();
    const {action,attemptId,generation}=command;
    if ((action!=='arrive' && action!=='leave') || !uuid(attemptId) || attemptId[14]!=='4' ||
        !generationOk(generation) || last?.generation!==generation ||
        (last.nonce && last.nonce!==attemptId) || (action==='arrive' && !last.idle) ||
        (action==='leave' && !last.nonce)) throw failed();
    write={action,attemptId,generation};
  }
  const checkArrival=()=>{
    if (write?.action==='arrive' && (legacySprint60(plan.distance) || Math.abs(slot-Date.now())>=hour ||
        inspectDuelStart(userId)!=='free')) throw failed();
  };
  checkArrival();
  const task=new AbortController();
  const cancel=()=>task.abort();
  session.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  binding.pending=task;
  if (last) last.idle=false;
  const start=performance.now(), epoch=Date.now()-start;
  function elapsed() {
    const mono=performance.now();
    if (mono<start || mono-start>=deadline || duelClockDiscontinuous(epoch,Date.now(),mono)) throw failed();
    return mono-start;
  }
  try {
    const data=await withRequestDeadline(async request=>{
      async function bearer(){
        const {data,error}=await client.auth.getSession();
        const active=data.session;
        if (request.aborted || error || active?.user?.id!==userId || typeof active.expires_at!=='number' ||
            !Number.isFinite(active.expires_at) || active.expires_at*1000<=Date.now() ||
            !isCurrentRivalPlan(client,scope,peer,plan,active)) throw failed();
        return active.access_token;
      }
      const token=await bearer();
      if (request.aborted || !current()) throw failed();
      const verified=await client.auth.getUser(token);
      if (request.aborted || verified.error || verified.data.user?.id!==userId ||
          token!==await bearer() || request.aborted || !current()) throw failed();
      checkArrival();
      elapsed();
      if (write) binding.attempts.set(peer.id,{key,generation:write.generation,nonce:write.attemptId,idle:false});
      const rpc=client.rpc('rival_duel_start',{
        p_user_id:userId,p_action:write?.action??'probe',p_peer_id:peer.id,p_version:peer.version,
        p_plan_id:plan.id,p_revision:plan.revision,p_attempt_id:write?.attemptId??null,p_generation:write?.generation??null
      }).setHeader('Authorization','Bearer '+token);
      if (plan.distance===60) rpc.setHeader('X-Client-Info','runnit/sprint-60-v1');
      const {data,error,status}=await rpc.abortSignal(request);
      if (request.aborted || token!==await bearer() || !current()) throw failed();
      if (status===404 && data===null && error?.code==='PGRST202') throw new RivalStartUnavailable();
      if ((status===401 || status===403) && data===null && error?.code==='42501') throw new RivalStartDenied();
      if (status!==200 || error!==null) throw failed();
      return data;
    },deadline,task.signal);
    if (task.signal.aborted || binding.pending!==task || !current()) throw failed();
    const result=decode(data,write,elapsed(),slot);
    if (result.state==='matched') binding.attempts.delete(peer.id);
    else {
      const nonce=rivalAttemptId(session,peer,plan,result.generation);
      binding.attempts.set(peer.id,{key,generation:result.generation,idle:result.state==='idle',nonce});
    }
    return result;
  } catch(error){
    if (!task.signal.aborted && current() &&
        (error instanceof RivalStartUnavailable || error instanceof RivalStartDenied)) throw error;
    throw failed();
  } finally {
    if (binding.pending===task) binding.pending=undefined;
    session.removeEventListener('abort',cancel);
    signal.removeEventListener('abort',cancel);
  }
}
