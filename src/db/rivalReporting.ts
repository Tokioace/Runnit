import type { SupabaseClient } from '@supabase/supabase-js';
import type { RivalContact } from './rivalContacts.ts';
import type { RivalMessage } from './rivalMessages.ts';
import { createAuthSessionLifetime, matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

const reasons = ['spam','abuse','threat','other'] as const;
export type RivalReportReason = typeof reasons[number];
type Scope = {userId:string; session:AbortSignal; signal:AbortSignal};
type Report = {p_rival_id:string; p_revision:string; p_message_id:string; p_reason:RivalReportReason};
type Binding = {
  userId:string; client:SupabaseClient; auth:ReturnType<typeof createAuthSessionLifetime>;
  identity?:AbortSignal; pending?:AbortSignal; available:boolean;
};

// Hold only the capability for the live login. Never persist the chosen
// message, the reason, or the bearer. The RPC rechecks the operator gate,
// contact revision and foreign sender at the time of the report.
const sessions = new WeakMap<AbortSignal,Binding>();
const failed = () => new Error('Meldestatus nicht bestätigt.');
const uuid = (id:unknown):id is string => typeof id==='string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
const v4 = (id:unknown):id is string => uuid(id) && id[14]==='4' && '89ab'.includes(id[19]);

async function invoke(client:SupabaseClient, {userId,session,signal}:Scope, report?:Report):Promise<boolean> {
  if (!session || session.aborted || !signal || signal.aborted || !uuid(userId)) throw failed();
  let binding=sessions.get(session);
  if (!binding) {
    binding={userId,client,auth:createAuthSessionLifetime(),available:false};
    sessions.set(session,binding);
  }
  if (binding.userId!==userId || binding.client!==client || binding.identity?.aborted ||
      (binding.pending && !binding.pending.aborted) || (report && !binding.available)) throw failed();

  const operation=new AbortController();
  const cancel=()=>operation.abort();
  session.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  binding.pending=operation.signal;
  if (!report) binding.available=false;
  try {
    const result=await withRequestDeadline(async request=>{
      async function current() {
        const {data,error}=await client.auth.getSession();
        const active=data.session;
        if (request.aborted || error || active?.user?.id!==userId ||
            typeof active.expires_at!=='number' || !Number.isFinite(active.expires_at) ||
            active.expires_at*1000<=Date.now()) throw failed();
        const identity=binding.auth.update(active);
        if (!identity || !matchesRaceSession(session,active) || (binding.identity && binding.identity!==identity)) throw failed();
        binding.identity=identity;
        return active.access_token;
      }
      const token=await current();
      if (request.aborted) throw failed();
      const verified=await client.auth.getUser(token);
      if (request.aborted || verified.error || verified.data.user?.id!==userId) throw failed();
      if (token!==await current() || request.aborted) throw failed();

      const rpc=report ? client.rpc('report_rival_message',report) : client.rpc('rival_reporting_available',{});
      const {status,data,error}=await rpc.setHeader('Authorization','Bearer '+token).abortSignal(request);
      if (request.aborted || token!==await current()) throw failed();
      if (!report && status===404 && data===null && error?.code==='PGRST202') return false;
      if (status!==200 || error!==null || typeof data!=='boolean') throw failed();
      return data;
    },undefined,operation.signal);
    if (operation.signal.aborted || binding.pending!==operation.signal || binding.identity?.aborted) throw failed();
    if (!report) binding.available=result;
    return result;
  } catch {
    throw failed();
  } finally {
    if (binding.pending===operation.signal) binding.pending=undefined;
    session.removeEventListener('abort',cancel);
    signal.removeEventListener('abort',cancel);
  }
}

export function rivalReportingAvailable(client:SupabaseClient, scope:Scope):Promise<boolean> {
  return invoke(client,scope);
}

export async function reportRivalMessage(
  client:SupabaseClient, scope:Scope, peer:RivalContact, message:Pick<RivalMessage,'sender_id'|'client_id'>, reason:RivalReportReason,
):Promise<boolean> {
  // client_id is unique only within a sender and a contact revision.
  // Numeric timeline IDs and local copies of text never leave the device.
  const rival=peer?.id, revision=peer?.version, nonce=message?.client_id;
  if (!uuid(rival) || rival===scope.userId || peer.state!=='accepted' || !v4(revision) ||
      message?.sender_id!==rival || !v4(nonce) || !reasons.includes(reason)) throw failed();
  return invoke(client,scope,{p_rival_id:rival,p_revision:revision,p_message_id:nonce,p_reason:reason});
}
