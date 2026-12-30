import type { SupabaseClient } from '@supabase/supabase-js';
import type { RivalContact } from './rivalContacts.ts';
import { validRivalText, isCurrentRivalMessage, type RivalMessage } from './rivalMessages.ts';
import { createAuthSessionLifetime, matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

export type RivalInboxThread=Readonly<{peer_id:string;version:string;unread:number;plan:boolean}>;
export type RivalInbox=Readonly<{requests:number;plans:number;unread:number;latestUs?:number;preview?:string;threads:readonly RivalInboxThread[]}>;
type Scope={userId:string;session:AbortSignal;signal:AbortSignal};
type Mode='summary'|'list'|'preview';
type Seen={peer:RivalContact;message:RivalMessage};
type Binding={
  userId:string;client:SupabaseClient;auth:ReturnType<typeof createAuthSessionLifetime>;
  identity?:AbortSignal;pending:Partial<Record<Mode|'seen',AbortController>>;
  seen:WeakMap<RivalContact,number>;legacyActivity?:boolean;
};
const sessions=new WeakMap<AbortSignal,Binding>();

export class RivalInboxUnavailable extends Error {
  constructor(){
    super('Der Posteingang ist noch nicht verfügbar.');
    this.name='RivalInboxUnavailable';
  }
}
export class RivalInboxDenied extends Error {
  constructor(){
    super('Zugriff abgelehnt. Bitte prüfe deine Kontakte.');
    this.name='RivalInboxDenied';
  }
}
const failed=()=>new Error('Posteingang nicht bestätigt. Bitte erneut prüfen.');
const uuid=(id:unknown):id is string=>typeof id==='string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
const v4=(id:unknown):id is string=>uuid(id) && id[14]==='4' && '89ab'.includes(id[19]);
const count=(value:unknown):value is number=>typeof value==='number' && Number.isSafeInteger(value) && value>=0;
function fields(value:unknown,keys:string):value is Record<string,unknown>{
  return !!value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).sort().join(',')===keys;
}

function decode(data:unknown,owner:string,mode:Mode,activity=false):RivalInbox {
  if(activity){
    const keys=mode==='preview'?'latest_us,ok,plans,preview,requests,threads,unread':'latest_us,ok,plans,requests,threads,unread';
    if(!fields(data,keys))throw failed();
    const {latest_us,...rest}=data;
    const inbox=decode(rest,owner,mode);
    if(!inbox.unread && latest_us===null)return Object.freeze({...inbox,latestUs:0});
    if(!inbox.unread || !count(latest_us) || latest_us===0)throw failed();
    return Object.freeze({...inbox,latestUs:latest_us});
  }
  if(mode==='preview'){
    // A separate opt-in projection. Neither a thread id nor text is part
    // of the ordinary Home counters. Never accept arbitrary server markup.
    if(!fields(data,'ok,plans,preview,requests,threads,unread'))throw failed();
    const {preview,...rest}=data;
    const counts=decode(rest,owner,'summary');
    if(preview===null)return counts;
    // SQL truncates to 56 code points, then trims only spaces and LF.
    // A non-breaking space before a unit can end up at the cut.
    if(!counts.unread || typeof preview!=='string' || preview.length>112 ||
       [...preview].length>56 || /[ \n]$/u.test(preview))throw failed();
    const snippet=preview.replace(/[\p{Z}\n]+$/u,'');
    if(!validRivalText(snippet))throw failed();
    return Object.freeze({...counts,preview:snippet});
  }
  if(!fields(data,'ok,plans,requests,threads,unread') || data.ok!==true || !Array.isArray(data.threads))throw failed();
  const {requests,plans,unread}=data;
  if(!count(requests) || !count(plans) || !count(unread) || !count(requests+plans+unread) ||
      (mode==='summary' && data.threads.length))throw failed();
  const peers=new Set<string>();
  const threads:RivalInboxThread[]=[];
  let messages=0,invitations=0;
  for(const row of data.threads){
    if(!fields(row,'peer_id,plan,unread,version'))throw failed();
    const {peer_id,version,unread,plan}=row;
    if(!uuid(peer_id) || peer_id===owner || peers.has(peer_id) || !v4(version) ||
        !count(unread) || typeof plan!=='boolean' || (!plan && !unread))throw failed();
    peers.add(peer_id);
    messages+=unread;
    if(plan)invitations++;
    threads.push(Object.freeze({peer_id,version,unread,plan}));
  }
  if(mode==='list' && (messages!==unread || invitations!==plans))throw failed();
  return Object.freeze({requests,plans,unread,threads:Object.freeze(threads)});
}

// Only the latest authenticated chat window can supply a cursor. The RPC
// rechecks the reporting gate, membership, sender and monotonicity across
// devices. No text, send nonce or contact name is sent with an acknowledgement.
async function invoke(client:SupabaseClient,{userId,session,signal}:Scope,command:Mode|Seen,activity=false):Promise<RivalInbox|void>{
  if(!session || session.aborted || !signal || signal.aborted || !uuid(userId))throw failed();
  const binding:Binding=sessions.get(session)??{
    userId,client,auth:createAuthSessionLifetime(),pending:{},seen:new WeakMap(),
  };
  sessions.set(session,binding);
  const action=typeof command==='string'?command:'seen';
  const projection=activity?(action==='preview'?'activity_preview':'activity'):action;
  const seen=typeof command==='string'?undefined:command;
  const {pending}=binding;
  if(binding.client!==client || binding.userId!==userId || binding.identity?.aborted ||
      (pending.seen && !pending.seen.signal.aborted) || (pending[action] && !pending[action].signal.aborted))throw failed();
  const target=seen?.peer?.id??null,version=seen?.peer?.version??null,through=seen?.message?.id??null;
  const scope={userId,session,signal};
  const current=(active?:Parameters<Binding['auth']['update']>[0])=>!seen ||
    (seen.peer.id===target && seen.peer.version===version &&
      isCurrentRivalMessage(client,scope,seen.peer,seen.message,active));
  if(seen){
    if(!uuid(target) || target===userId || !v4(version) || !count(through) ||
        through<=(binding.seen.get(seen.peer)??0) || !current())throw failed();
    // A read begun before this write must not put stale counts back.
    pending.summary?.abort();
    pending.preview?.abort();
    pending.list?.abort();
  }
  const task=new AbortController();
  const cancel=()=>task.abort();
  session.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  pending[action]=task;
  try{
    const result=await withRequestDeadline(async request=>{
      async function bearer(){
        const {data,error}=await client.auth.getSession();
        const active=data.session;
        if(request.aborted || error || active?.user?.id!==userId || typeof active.expires_at!=='number' ||
            !Number.isFinite(active.expires_at) || active.expires_at*1000<=Date.now() || !current(active))throw failed();
        const identity=binding.auth.update(active);
        if(!identity || !matchesRaceSession(session,active) || (binding.identity && binding.identity!==identity))throw failed();
        binding.identity=identity;
        return active.access_token;
      }
      const token=await bearer();
      if(request.aborted)throw failed();
      const verified=await client.auth.getUser(token);
      if(request.aborted || verified.error || verified.data.user?.id!==userId ||
          token!==await bearer() || request.aborted || !current())throw failed();
      const {data,error,status}=await client.rpc('rival_inbox',{
        p_user_id:userId,p_action:projection,p_peer_id:target,p_version:version,p_through:through,
      }).setHeader('Authorization','Bearer '+token).abortSignal(request);
      if(request.aborted || token!==await bearer() || request.aborted || !current())throw failed();
      if(status===404 && data===null && error?.code==='PGRST202' &&
          error.message==='Could not find the function public.rival_inbox(p_action, p_peer_id, p_through, p_user_id, p_version) in the schema cache')
        throw new RivalInboxUnavailable();
      if(status!==200 || error!==null)throw failed();
      if(fields(data,'ok') && data.ok===false)throw new RivalInboxDenied();
      if(action!=='seen')return decode(data,userId,action,activity);
      if(!fields(data,'ok') || data.ok!==true)throw failed();
    },undefined,task.signal);
    if(task.signal.aborted || pending[action]!==task || binding.identity?.aborted || !current())throw failed();
    if(seen)binding.seen.set(seen.peer,seen.message.id);
    return result;
  }catch(error){
    if(!task.signal.aborted && !binding.identity?.aborted && current() &&
        (error instanceof RivalInboxDenied || error instanceof RivalInboxUnavailable))throw error;
    throw failed();
  }finally{
    if(pending[action]===task)delete pending[action];
    session.removeEventListener('abort',cancel);
    signal.removeEventListener('abort',cancel);
  }
}

export async function rivalInbox(client:SupabaseClient,scope:Scope,mode:Mode,watch=false):Promise<RivalInbox>{
  if(mode!=='summary' && mode!=='list' && mode!=='preview')throw failed();
  const activity=watch && mode!=='list' && !sessions.get(scope.session)?.legacyActivity;
  let inbox:RivalInbox|void;
  try{
    inbox=await invoke(client,scope,mode,activity);
  }catch(error){
    // Older versions explicitly reject unknown projections. Never retry
    // malformed replies, transport/auth failures, or an expired request.
    const binding=sessions.get(scope.session);
    if(!activity || !(error instanceof RivalInboxDenied) || !binding || scope.session.aborted || scope.signal.aborted)throw error;
    binding.legacyActivity=true;
    inbox=await invoke(client,scope,mode);
  }
  if(!inbox)throw failed();
  return inbox;
}

export async function markRivalSeen(client:SupabaseClient,scope:Scope,peer:RivalContact,message:RivalMessage):Promise<void>{
  await invoke(client,scope,{peer,message});
}
