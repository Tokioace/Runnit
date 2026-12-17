import type { SupabaseClient } from '@supabase/supabase-js';
import type { RivalContact } from './rivalContacts.ts';
import { createAuthSessionLifetime, matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import { isSprintDistance, type SprintDistance } from '../lib/sprintDistance.ts';
import { legacySprint60 } from '../lib/legacySprint60.ts';

export type RivalDuelPlan = Readonly<{
  id:string; revision:string; host_id:string; distance:SprintDistance; slots:readonly number[]; slot:number|null;
}>;
export type RivalPlanCommand =
  | {action:'propose'; id:string; distance:SprintDistance; slots:readonly number[]}
  | {action:'accept'; plan:RivalDuelPlan; slot:number}
  | {action:'decline'|'cancel'; plan:RivalDuelPlan};
type Scope = {userId:string; session:AbortSignal; signal:AbortSignal};
type Snapshot = {peer:string; version:string; plan:WeakSet<RivalDuelPlan>|null};
type Binding = {
  client:SupabaseClient; userId:string; auth:ReturnType<typeof createAuthSessionLifetime>;
  identity?:AbortSignal; pending?:AbortController; latest?:Snapshot;
};
const sessions = new WeakMap<AbortSignal,Binding>();

// A start must use the accepted object from the last successful plan read.
// When Auth has just been reread, correlate its login with that same read.
export function isCurrentRivalPlan(client:SupabaseClient,{userId,session,signal}:Scope,
  peer:RivalContact,plan:RivalDuelPlan,active?:Parameters<Binding['auth']['update']>[0]):boolean {
  const binding=sessions.get(session);
  if (!binding || session.aborted || !signal || signal.aborted || binding.pending ||
      binding.userId!==userId || binding.client!==client || !binding.identity || binding.identity.aborted ||
      peer?.state!=='accepted' || binding.latest?.peer!==peer.id || binding.latest.version!==peer.version ||
      !binding.latest.plan?.has(plan) || plan.slot===null) return false;
  return active===undefined || binding.auth.update(active)===binding.identity;
}

export class RivalPlansUnavailable extends Error {
  constructor() {
    super('Duelltermine sind noch nicht verfügbar.');
    this.name='RivalPlansUnavailable';
  }
}
export class RivalPlanDenied extends Error {
  constructor() {
    super('Aktion abgelehnt. Bitte prüfe den aktuellen Stand.');
    this.name='RivalPlanDenied';
  }
}
const failed=()=>new Error('Termin nicht bestätigt. Bitte lade den aktuellen Stand erneut.');
const uuid=(id:unknown):id is string=>typeof id==='string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
const v4=(id:unknown):id is string=>uuid(id) && id[14]==='4' && '89ab'.includes(id[19]);
const hour=3600000;
const horizon=366*24*hour;
function fields(value:unknown,keys:string):value is Record<string,unknown> {
  return !!value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).sort().join(',')===keys;
}
function times(values:unknown):readonly number[] {
  if (!Array.isArray(values) || !values.length || values.length>4) throw failed();
  const copy:number[]=[];
  for (const value of values) {
    if (!Number.isSafeInteger(value) || value<=(copy[copy.length-1]??0) || value>Date.now()+horizon) throw failed();
    copy.push(value);
  }
  return Object.freeze(copy);
}

function expired(slots:readonly number[],slot:number|null) {
  // Earlier options may have elapsed. Only a confirmed appointment has a grace period.
  return (slot===null ? slots[slots.length-1] : slot+hour)<=Date.now();
}

function decode(data:unknown,owner:string,peer:string):RivalDuelPlan|null {
  if (!fields(data,'ok,plan')) throw failed();
  if (data.ok===false && data.plan===null) throw new RivalPlanDenied();
  if (data.ok!==true) throw failed();
  if (data.plan===null) return null;
  return decodeRivalDuelPlan(data.plan,owner,peer);
}

// Decoding alone grants no action or start capability. Only rivalDuelPlans
// registers the latest result for a verified pair and session.
export function decodeRivalDuelPlan(plan:unknown,owner:string,peer:string):RivalDuelPlan {
  if (!fields(plan,'distance,host_id,id,revision,slot,slots')) throw failed();
  const {id,revision,host_id,distance}=plan;
  const slot=typeof plan.slot==='number'?plan.slot:null;
  const slots=times(plan.slots);
  if (!v4(id) || !v4(revision) || (host_id!==owner && host_id!==peer) || !isSprintDistance(distance) ||
      plan.slot!==slot || (slot!==null && !slots.includes(slot))) throw failed();
  if (expired(slots,slot)) throw failed();
  return Object.freeze({id,revision,host_id,distance,slots,slot});
}

function parameters(owner:string,peer:string,version:string,latest?:Snapshot,command?:RivalPlanCommand) {
  const base={p_user_id:owner,p_peer_id:peer,p_version:version,p_plan_id:null,p_revision:null,
    p_distance:null,p_slots:null,p_slot:null};
  if (command===undefined) return {...base,p_action:'list' as const};
  if (!command || !latest || latest.peer!==peer || latest.version!==version) throw failed();
  const action=command.action;
  if (action==='propose') {
    if (!fields(command,'action,distance,id,slots') || latest.plan!==null ||
        !v4(command.id) || !isSprintDistance(command.distance) || legacySprint60(command.distance)) throw failed();
    const slots=times(command.slots);
    if (slots[0]<=Date.now()) throw failed();
    return {...base,p_action:action,p_plan_id:command.id,p_distance:command.distance,p_slots:slots};
  }
  if (action!=='accept' && action!=='cancel' && action!=='decline') throw failed();
  const plan=command.plan;
  if (!fields(command,action==='accept'?'action,plan,slot':'action,plan') || !latest.plan?.has(plan) ||
      (action==='cancel')!==(owner===plan.host_id)) throw failed();
  const existing={...base,p_plan_id:plan.id,p_revision:plan.revision};
  if (action!=='accept') return {...existing,p_action:action};
  if (legacySprint60(plan.distance) || plan.slot!==null || !plan.slots.includes(command.slot) || command.slot<=Date.now()) throw failed();
  return {...existing,p_action:action,p_slot:command.slot};
}

// Omitting the command reads the current plan. A failed or lost write always
// requires a fresh explicit read. No retries, scheduled sends or duel creation.
export async function rivalDuelPlans(client:SupabaseClient,{userId,session,signal}:Scope,
  peer:RivalContact,command?:RivalPlanCommand):Promise<RivalDuelPlan|null> {
  const target=peer?.id,version=peer?.version;
  if (!session || session.aborted || !signal || signal.aborted || !uuid(userId) ||
      !uuid(target) || target===userId || peer.state!=='accepted' || !v4(version)) throw failed();
  const binding:Binding=sessions.get(session)??{userId,client,auth:createAuthSessionLifetime()};
  sessions.set(session,binding);
  if (binding.userId!==userId || binding.client!==client || binding.identity?.aborted ||
      (binding.pending && !binding.pending.signal.aborted)) throw failed();
  const args=parameters(userId,target,version,binding.latest,command);
  const prior=command && command.action!=='propose'?command.plan:undefined;
  const operation=new AbortController();
  const cancel=()=>operation.abort();
  session.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  binding.pending=operation;
  binding.latest=undefined;
  try {
    const plan=await withRequestDeadline(async request=>{
      async function current() {
        const {data,error}=await client.auth.getSession();
        const active=data.session;
        if (request.aborted || error || active?.user?.id!==userId || typeof active.expires_at!=='number' ||
            !Number.isFinite(active.expires_at) || active.expires_at*1000<=Date.now()) throw failed();
        const identity=binding.auth.update(active);
        if (!identity || !matchesRaceSession(session,active) || (binding.identity && binding.identity!==identity)) throw failed();
        binding.identity=identity;
        return active.access_token;
      }
      const token=await current();
      if (request.aborted) throw failed();
      const verified=await client.auth.getUser(token);
      if (request.aborted || verified.error || verified.data.user?.id!==userId ||
          token!==await current() || request.aborted) throw failed();
      // Recheck after the asynchronous identity proof, before posting any write.
      if ((args.p_action==='propose' && args.p_slots[0]<=Date.now()) ||
          (args.p_action==='accept' && args.p_slot<=Date.now()) ||
          (prior && expired(prior.slots,prior.slot))) throw failed();
      const {data,error,status}=await client.rpc('rival_duel_plans',args)
        .setHeader('Authorization','Bearer '+token).abortSignal(request);
      if (request.aborted || token!==await current()) throw failed();
      if (status===404 && data===null && error?.code==='PGRST202') throw new RivalPlansUnavailable();
      if ((status===401 || status===403) && data===null && error?.code==='42501') throw new RivalPlanDenied();
      if (status!==200 || error!==null) throw failed();
      const result=decode(data,userId,target);
      if (args.p_action==='list') return result;
      if (args.p_action==='cancel' || args.p_action==='decline') {
        if (result!==null) throw failed();
        return null;
      }
      const proposed=args.p_action==='propose';
      const expected=proposed?{distance:args.p_distance,slots:args.p_slots}:prior;
      if (!result || !expected || result.id!==args.p_plan_id || result.revision===args.p_revision ||
          result.host_id!==(proposed?userId:target) || result.slot!==args.p_slot ||
          result.distance!==expected.distance || result.slots.length!==expected.slots.length ||
          result.slots.some((value,i)=>value!==expected.slots[i])) throw failed();
      return result;
    },undefined,operation.signal);
    if (operation.signal.aborted || binding.pending!==operation) throw failed();
    binding.latest={peer:target,version,plan:plan?new WeakSet([plan]):null};
    return plan;
  } catch (error) {
    if (!operation.signal.aborted && (error instanceof RivalPlansUnavailable || error instanceof RivalPlanDenied)) throw error;
    throw failed();
  } finally {
    if (binding.pending===operation) binding.pending=undefined;
    session.removeEventListener('abort',cancel);
    signal.removeEventListener('abort',cancel);
  }
}
