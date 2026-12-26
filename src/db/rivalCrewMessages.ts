import type { SupabaseClient } from '@supabase/supabase-js';
import { isCurrentCrew, type RivalCrew } from './rivalCrews.ts';
import {
  RivalMessageLimit, RivalMessagesDenied, RivalMessagesUnavailable, validRivalText, type RivalMessage,
} from './rivalMessages.ts';
import type { RivalReportReason } from './rivalReporting.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

export { RivalMessageLimit, RivalMessagesDenied, RivalMessagesUnavailable, validRivalText, type RivalMessage };

type Scope={userId:string;session:AbortSignal;signal:AbortSignal};
type Command={before:number}|{text:string;clientId:string};
type Page={messages:RivalMessage[];more:boolean};
type Report={message:RivalMessage;reason:RivalReportReason};
type Binding={pending?:AbortController;pages:WeakMap<RivalCrew,WeakSet<RivalMessage>>};
const sessions=new WeakMap<AbortSignal,Binding>();
const reasons:readonly RivalReportReason[]=['spam','abuse','threat','other'];
const failed=()=>new Error('Nachrichtenstatus nicht bestätigt. Bitte lade den Verlauf erneut.');
const v4=(id:unknown):id is string=>typeof id==='string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
const validId=(id:unknown):id is number=>typeof id==='number' && Number.isSafeInteger(id) && id>0;
function fields(value:unknown,keys:string):value is Record<string,unknown>{
  return !!value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).sort().join(',')===keys;
}

function parameters(command?:unknown){
  if(command===undefined)return {p_action:'list',p_before:null,p_text:null,p_client_id:null} as const;
  if(fields(command,'before') && validId(command.before))
    return {p_action:'list',p_before:command.before,p_text:null,p_client_id:null} as const;
  if(fields(command,'clientId,text') && v4(command.clientId) && validRivalText(command.text))
    return {p_action:'send',p_before:null,p_text:command.text,p_client_id:command.clientId} as const;
  throw failed();
}
type Args=ReturnType<typeof parameters>;

function decode(data:unknown,viewer:string,crew:RivalCrew,args:Args):Page{
  if(args.p_action==='send' && fields(data,'ok,rate_limited') && data.ok===false && data.rate_limited===true)
    throw new RivalMessageLimit();
  if(!fields(data,'messages,more,ok') || !Array.isArray(data.messages) || typeof data.more!=='boolean')throw failed();
  const {ok,messages,more}=data;
  if(ok===false && !messages.length && !more)throw new RivalMessagesDenied();
  if(ok!==true || messages.length>30 || (more && messages.length!==30) ||
      (args.p_action==='send' && messages.length!==1))throw failed();

  const rows:RivalMessage[]=[];
  const keys=new Set<string>();
  let before=args.p_before;
  for(const raw of messages){
    if(!fields(raw,'client_id,id,sender_id,sent_at,text'))throw failed();
    const {id,sender_id,client_id,text,sent_at}=raw;
    if(!validId(id) || (before!==null && id>=before) || !v4(client_id) || !validRivalText(text) ||
        typeof sender_id!=='string' || !crew.members.some(m=>m.id===sender_id && m.state!=='invited') ||
        typeof sent_at!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(sent_at) ||
        !Number.isFinite(Date.parse(sent_at)) || new Date(sent_at).toISOString()!==sent_at)throw failed();
    if(args.p_action==='send' &&
        (sender_id!==viewer || client_id!==args.p_client_id || text!==args.p_text))throw failed();
    const key=sender_id+':'+client_id;
    if(keys.has(key))throw failed();
    keys.add(key);
    before=id;
    rows.push(Object.freeze({id,sender_id,client_id,text,sent_at}));
  }
  return {messages:rows,more};
}

// The session and current owner/member object are verified by the roster
// adapter. The server checks the separate chat policy and roster revision.
async function invoke(client:SupabaseClient,{userId,session,signal}:Scope,crew:RivalCrew,
  operation:Args|Report):Promise<Page|boolean>{
  const scope={userId,session,signal};
  const current=(active?:Parameters<typeof isCurrentCrew>[3])=>isCurrentCrew(client,scope,crew,active);
  if(!current())throw failed();
  const binding:Binding=sessions.get(session)??{pages:new WeakMap()};
  if(binding.pending && !binding.pending.signal.aborted)throw failed();
  sessions.set(session,binding);
  const prior=binding.pages.get(crew);
  const report='message' in operation;
  if(report && (!prior?.has(operation.message) || operation.message.sender_id===userId ||
      !reasons.includes(operation.reason)))throw failed();

  const base={p_user_id:userId,p_crew_id:crew.id,p_revision:crew.revision};
  const task=new AbortController();
  const cancel=()=>task.abort();
  session.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  binding.pending=task;
  // A report consumes its evidence even on a lost response. Older pages
  // append weak references only until the latest page is requested again.
  if(report || (operation.p_action==='list' && operation.p_before===null))binding.pages.delete(crew);
  try{
    const result=await withRequestDeadline(async request=>{
      async function bearer(){
        const {data,error}=await client.auth.getSession();
        if(request.aborted || error)throw failed();
        const active=data.session;
        if(!current(active??null) || active?.user?.id!==userId || typeof active.expires_at!=='number' ||
            !Number.isFinite(active.expires_at) || active.expires_at*1000<=Date.now())throw failed();
        return active.access_token;
      }
      const token=await bearer();
      if(request.aborted)throw failed();
      const verified=await client.auth.getUser(token);
      if(request.aborted || verified.error || verified.data.user?.id!==userId ||
          token!==await bearer() || request.aborted || !current())throw failed();
      const rpc=report ? client.rpc('report_rival_crew_message',{...base,
        p_sender_id:operation.message.sender_id,p_message_id:operation.message.client_id,p_reason:operation.reason,
      }) : client.rpc('rival_crew_messages',{...base,...operation});
      const {data,error,status}=await rpc.setHeader('Authorization','Bearer '+token).abortSignal(request);
      if(request.aborted || token!==await bearer() || request.aborted || !current())throw failed();
      if(report){
        if(status!==200 || error!==null || typeof data!=='boolean')throw failed();
        return data;
      }
      if(status===404 && data===null && error?.code==='PGRST202' &&
          error.message==='Could not find the function public.rival_crew_messages(p_action, p_before, p_client_id, p_crew_id, p_revision, p_text, p_user_id) in the schema cache')
        throw new RivalMessagesUnavailable();
      if(status!==200 || error!==null)throw failed();
      return decode(data,userId,crew,operation);
    },undefined,task.signal);
    if(task.signal.aborted || binding.pending!==task || !current())throw failed();
    if(!report && operation.p_action==='list' && typeof result!=='boolean'){
      const receipts=operation.p_before!==null && prior ? prior : new WeakSet<RivalMessage>();
      for(const message of result.messages)if(message.sender_id!==userId)receipts.add(message);
      binding.pages.set(crew,receipts);
    }
    return result;
  }catch(error){
    if(binding.pending===task && !(error instanceof RivalMessageLimit))binding.pages.delete(crew);
    if(!report && !task.signal.aborted && current() &&
        (error instanceof RivalMessagesUnavailable || error instanceof RivalMessagesDenied || error instanceof RivalMessageLimit))
      throw error;
    throw failed();
  }finally{
    if(binding.pending===task)binding.pending=undefined;
    session.removeEventListener('abort',cancel);
    signal.removeEventListener('abort',cancel);
  }
}

export async function rivalCrewMessages(client:SupabaseClient,scope:Scope,crew:RivalCrew,command?:Command):Promise<Page>{
  const page=await invoke(client,scope,crew,parameters(command));
  if(typeof page==='boolean')throw failed();
  return page;
}

export async function reportCrewMessage(client:SupabaseClient,scope:Scope,crew:RivalCrew,
  message:RivalMessage,reason:RivalReportReason):Promise<boolean>{
  const result=await invoke(client,scope,crew,{message,reason});
  if(typeof result!=='boolean')throw failed();
  return result;
}
