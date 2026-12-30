import type { SupabaseClient } from '@supabase/supabase-js';
import { matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';
import { isCurrentRivalContact, type RivalContact } from './rivalContacts.ts';
import { isCurrentCrew, type RivalCrew } from './rivalCrews.ts';
import type { RivalMessage } from './rivalMessages.ts';

type Scope={session:AbortSignal;signal:AbortSignal;userId:string};
export type ChatTarget={peer:RivalContact;crew?:never}|{crew:RivalCrew;peer?:never};
export type Receipt=Readonly<{total:number;delivered:number;read:number}>;
export type CrewCount=Readonly<{crew_id:string;revision:string;unread:number;latest_us:number}>;
type Endpoint='rival_chat_receipts'|'rival_crew_inbox';
export class ReceiptServiceUnavailable extends Error {}
const missing=new WeakMap<AbortSignal,Set<Endpoint>>();
const failed=()=>new Error('Nachrichtenstatus nicht verfügbar.');
const positive=(x:unknown):x is number=>Number.isSafeInteger(x) && Number(x)>0;
const uuid=(x:unknown):x is string=>typeof x==='string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
function shape(value:unknown,keys:string):value is Record<string,unknown>{
  return !!value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).sort().join(',')===keys;
}

export function receiptState(r?:Receipt){
  return !r?'sent':r.read===r.total?'read':r.delivered===r.total?'delivered':'sent';
}

export function decodeReceipts(value:unknown,sent:readonly number[],group:boolean){
  if(!shape(value,'ok,statuses') || value.ok!==true || !Array.isArray(value.statuses) ||
     value.statuses.length>sent.length)throw failed();
  const result=new Map<number,Receipt>();
  for(const item of value.statuses){
    if(!shape(item,'delivered,id,read,total'))throw failed();
    const {id,total,delivered,read}=item;
    if(!positive(id) || !sent.includes(id) || result.has(id) || !positive(total) || total>(group?11:1)
      || !(positive(delivered)||delivered===0) || !(positive(read)||read===0) || read>delivered || delivered>total)throw failed();
    result.set(id,{total,delivered,read});
  }
  return result;
}

export function decodeCrewInbox(value:unknown) {
  if(!shape(value,'crews,delivery,ok') || value.ok!==true || !Array.isArray(value.crews) ||
      value.crews.length>8 || !Array.isArray(value.delivery) || value.delivery.length>100 ||
      !value.delivery.every(uuid) || new Set(value.delivery).size!==value.delivery.length)throw failed();
  const counts=new Map<string,CrewCount>();
  for(const item of value.crews){
    if(!shape(item,'crew_id,latest_us,revision,unread'))throw failed();
    const {crew_id,revision,unread,latest_us}=item;
    if(!uuid(crew_id) || counts.has(crew_id) || !uuid(revision) || !positive(unread) || !positive(latest_us))throw failed();
    counts.set(crew_id,{crew_id,revision,unread,latest_us});
  }
  return {counts,delivery:value.delivery as string[]};
}

async function invoke(client:SupabaseClient,scope:Scope,rpc:Endpoint,args:object,target?:ChatTarget) {
  const {session,userId,signal}=scope;
  if(missing.get(session)?.has(rpc))return;
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  if(session.aborted || signal.aborted)throw failed();
  session.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  try{
    return await withRequestDeadline(async request=>{
      async function bearer(){
        const {data,error}=await client.auth.getSession();
        const active=data.session;
        if(request.aborted || error || !active || active.user.id!==userId || !matchesRaceSession(session,active)
          || !Number.isFinite(active.expires_at) || active.expires_at!*1000<=Date.now()
          || (target && !(target.crew ? isCurrentCrew(client,scope,target.crew,active)
            : isCurrentRivalContact(client,scope,target.peer,active))))throw failed();
        return active.access_token;
      }
      const token=await bearer();
      if(request.aborted)throw failed();
      const verified=await client.auth.getUser(token);
      if(request.aborted || verified.error || verified.data.user?.id!==userId ||
         token!==await bearer() || request.aborted)throw failed();
      const response=await client.rpc(rpc,{p_user_id:userId,...args})
        .setHeader('Authorization','Bearer '+token).abortSignal(request);
      if(request.aborted || token!==await bearer() || request.aborted)throw failed();
      if(response.status===404 && response.error?.code==='PGRST202' && response.data===null){
        const flags=missing.get(session)??new Set<Endpoint>();
        missing.set(session,flags.add(rpc));
        return;
      }
      if(rpc==='rival_chat_receipts' && [502,503,504].includes(response.status))throw new ReceiptServiceUnavailable();
      if(response.status!==200 || response.error!==null || !response.data)throw failed();
      return response.data as unknown;
    },undefined,controller.signal);
  }finally{
    session.removeEventListener('abort',cancel);
    signal.removeEventListener('abort',cancel);
  }
}

// A notification envelope can confirm delivery, never reading. Tokens stay
// within this request cycle, with no text, sender, history or local storage.
export async function crewInbox(client:SupabaseClient,scope:Scope){
  const data=await invoke(client,scope,'rival_crew_inbox',{p_action:'list',p_delivery:[]});
  if(data===undefined)return;
  const {counts,delivery}=decodeCrewInbox(data);
  if(delivery.length && !scope.signal.aborted && !scope.session.aborted){
    // A missed confirmation is safe to retry when the next list arrives.
    await invoke(client,scope,'rival_crew_inbox',{p_action:'delivered',p_delivery:delivery}).catch(()=>undefined);
  }
  return counts;
}

export async function chatReceipts(client:SupabaseClient,scope:Scope,target:ChatTarget,
    messages:readonly RivalMessage[],visible:ReadonlySet<number>){
  const all=new Map<number,Receipt>();
  // A retained older page can make the Crew conversation longer than 30.
  for(let i=0;i<messages.length;i+=30){
    const page=messages.slice(i,i+30);
    const sent=page.filter(m=>m.sender_id===scope.userId).map(m=>m.id);
    const received=page.filter(m=>m.sender_id!==scope.userId).map(m=>m.id);
    const data=await invoke(client,scope,'rival_chat_receipts',{
      p_peer_id:target.peer?.id??null,p_crew_id:target.crew?.id??null,
      p_revision:target.crew?.revision??target.peer?.version,
      p_received:received,p_sent:sent,p_read:received.filter(id=>visible.has(id)),
    },target);
    if(data===undefined)return;
    for(const [id,count] of decodeReceipts(data,sent,!!target.crew))all.set(id,count);
  }
  return all;
}
