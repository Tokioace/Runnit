import type { SupabaseClient } from '@supabase/supabase-js';
import type { RivalContact } from './rivalContacts.ts';
import { createAuthSessionLifetime, matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

export type RivalMessage = Readonly<{
  id:number; sender_id:string; client_id:string; text:string; sent_at:string;
}>;
type Scope = {userId:string; session:AbortSignal; signal:AbortSignal};
type Command = {before:number} | {text:string; clientId:string};
type Page = {messages:RivalMessage[]; more:boolean};

export class RivalMessagesUnavailable extends Error {
  constructor() {
    super('Nachrichten sind noch nicht verfügbar.');
    this.name = 'RivalMessagesUnavailable';
  }
}
export class RivalMessageLimit extends Error {
  constructor() {
    super('Sendelimit erreicht. Bitte warte eine Minute. Dein Entwurf bleibt hier erhalten.');
    this.name = 'RivalMessageLimit';
  }
}
export class RivalMessagesDenied extends Error {
  constructor() {
    super('Aktion abgelehnt. Bitte prüfe deine Kontakte.');
    this.name = 'RivalMessagesDenied';
  }
}
const failed = () => new Error('Nachrichtenstatus nicht bestätigt. Bitte lade den Verlauf erneut.');
const uuid = (id:unknown):id is string => typeof id==='string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
const v4 = (id:unknown):id is string => uuid(id) && id[14]==='4' && '89ab'.includes(id[19]);
const validId = (id:unknown):id is number => typeof id==='number' && Number.isSafeInteger(id) && id>0;

// Match the database's Unicode code-point limit, including supplementary
// characters. A line feed is allowed, directional overrides and lone
// surrogates are not. Never silently transform an idempotent send.
export function validRivalText(value:unknown):value is string {
  return typeof value==='string' && value.length>0 && value.length<=2000 &&
    value.trim()===value && [...value].length<=1000 &&
    !/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e-\u200f\u202a-\u202e\u2066-\u2069\ud800-\udfff\ufeff]/u.test(value);
}

function fields(value:unknown, keys:string):value is Record<string,unknown> {
  return !!value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).sort().join(',')===keys;
}

function parameters(command?:unknown) {
  if (command===undefined) return {p_action:'list',p_before:null,p_text:null,p_client_id:null} as const;
  if (fields(command,'before') && validId(command.before))
    return {p_action:'list',p_before:command.before,p_text:null,p_client_id:null} as const;
  if (fields(command,'clientId,text') && v4(command.clientId) && validRivalText(command.text))
    return {p_action:'send',p_before:null,p_text:command.text,p_client_id:command.clientId} as const;
  throw failed();
}

function decode(data:unknown, owner:string, peer:string, args:ReturnType<typeof parameters>):Page {
  if (args.p_action==='send' && fields(data,'ok,rate_limited') && data.ok===false && data.rate_limited===true)
    throw new RivalMessageLimit();
  if (!fields(data,'messages,more,ok') || !Array.isArray(data.messages) || typeof data.more!=='boolean')
    throw failed();
  const {messages,more,ok} = data;
  if (ok===false && !messages.length && !more) throw new RivalMessagesDenied();
  if (ok!==true || messages.length>30 || (more && messages.length!==30) ||
      (args.p_action==='send' && messages.length!==1)) throw failed();

  const rows:RivalMessage[] = [];
  const keys = new Set<string>();
  let before = args.p_before;
  for (const raw of messages) {
    if (!fields(raw,'client_id,id,sender_id,sent_at,text')) throw failed();
    const {id,sender_id,client_id,text,sent_at} = raw;
    if (!validId(id) || (before!==null && id>=before) || !v4(client_id) ||
        (sender_id!==owner && sender_id!==peer) || !validRivalText(text) ||
        typeof sent_at!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(sent_at) ||
        !Number.isFinite(Date.parse(sent_at)) || new Date(sent_at).toISOString()!==sent_at) throw failed();
    if (args.p_action==='send' &&
        (sender_id!==owner || client_id!==args.p_client_id || text!==args.p_text)) throw failed();
    const key = sender_id+':'+client_id;
    if (keys.has(key)) throw failed();
    keys.add(key);
    before = id;
    rows.push(Object.freeze({id,sender_id,client_id,text,sent_at}));
  }
  return {messages:rows,more};
}

// The RPC checks membership, the accepted pair revision and the live
// session. Correlate successive pages locally without retaining any text,
// participant names, access tokens or message IDs.
type Binding = {
  userId:string; client:SupabaseClient; auth:ReturnType<typeof createAuthSessionLifetime>;
  identity?:AbortSignal; sending:boolean;
  read?:symbol;
  latest?:{peer:string;version:string;rows:WeakSet<RivalMessage>};
};
const sessions = new WeakMap<AbortSignal,Binding>();

// Only a verified object from the latest page may advance the private
// unread counter. A stale tab, an outbound row or a cloned message cannot.
export function isCurrentRivalMessage(client:SupabaseClient,{userId,session,signal}:Scope,
  peer:RivalContact,message:RivalMessage,active?:Parameters<Binding['auth']['update']>[0]):boolean {
  const binding=sessions.get(session);
  if (!binding || session.aborted || !signal || signal.aborted || binding.sending ||
      binding.userId!==userId || binding.client!==client || !binding.identity || binding.identity.aborted ||
      peer?.state!=='accepted' || binding.latest?.peer!==peer.id || binding.latest.version!==peer.version ||
      !binding.latest.rows.has(message) || message.sender_id!==peer.id) return false;
  return active===undefined || binding.auth.update(active)===binding.identity;
}

export async function rivalMessages(
  client:SupabaseClient, {userId,session,signal}:Scope, peer:RivalContact, command?:Command,
):Promise<Page> {
  const peerId=peer?.id, version=peer?.version;
  if (!session || session.aborted || !signal || signal.aborted || !uuid(userId) ||
      !uuid(peerId) || peerId===userId || peer.state!=='accepted' || !v4(version)) throw failed();
  const args=parameters(command);
  const send=args.p_action==='send';
  let binding=sessions.get(session);
  if (!binding) {
    binding={userId,client,auth:createAuthSessionLifetime(),sending:false};
    sessions.set(session,binding);
  }
  if (binding.userId!==userId || binding.client!==client || binding.identity?.aborted ||
      (send && binding.sending)) throw failed();
  const read=Symbol();
  binding.read=read;
  binding.latest=undefined;
  if (send) binding.sending=true;
  const operation=new AbortController();
  const cancel=()=>operation.abort();
  session.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  try {
    const page=await withRequestDeadline(async request=>{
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
      // A late SDK storage change cannot redirect this request to a
      // different account. One POST only, even if its reply is lost.
      const {status,data,error}=await client.rpc('rival_messages',{
        p_user_id:userId,p_peer_id:peerId,p_version:version,...args,
      }).setHeader('Authorization','Bearer '+token).abortSignal(request);
      if (request.aborted || token!==await current()) throw failed();
      if (status===404 && data===null && error?.code==='PGRST202' &&
          error.message==='Could not find the function public.rival_messages(p_action, p_before, p_client_id, p_peer_id, p_text, p_user_id, p_version) in the schema cache')
        throw new RivalMessagesUnavailable();
      if (status!==200 || error!==null) throw failed();
      return decode(data,userId,peerId,args);
    },undefined,operation.signal);
    if (operation.signal.aborted || binding.identity?.aborted) throw failed();
    if (!send && binding.read===read)
      binding.latest={peer:peerId,version,rows:new WeakSet(page.messages)};
    return page;
  } catch (error) {
    if (!operation.signal.aborted && !binding.identity?.aborted &&
        (error instanceof RivalMessagesUnavailable || error instanceof RivalMessagesDenied || error instanceof RivalMessageLimit)) throw error;
    throw failed();
  } finally {
    if (send) binding.sending=false;
    session.removeEventListener('abort',cancel);
    signal.removeEventListener('abort',cancel);
  }
}
