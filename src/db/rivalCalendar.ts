import type { SupabaseClient } from '@supabase/supabase-js';
import type { RivalContact } from './rivalContacts.ts';
import { decodeRivalDuelPlan, type RivalDuelPlan } from './rivalDuelPlans.ts';
import { createAuthSessionLifetime, matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

export type RivalCalendarEntry=Readonly<{peer:RivalContact;plan:RivalDuelPlan}>;
type Scope={userId:string;session:AbortSignal;signal:AbortSignal};
type Binding={
  userId:string;client:SupabaseClient;auth:ReturnType<typeof createAuthSessionLifetime>;
  identity?:AbortSignal;pending?:AbortController;
};
const sessions=new WeakMap<AbortSignal,Binding>();

export class RivalCalendarUnavailable extends Error {
  constructor(){
    super('Der Duellkalender ist noch nicht verfügbar.');
    this.name='RivalCalendarUnavailable';
  }
}
export class RivalCalendarDenied extends Error {
  constructor(){
    super('Zugriff abgelehnt. Bitte prüfe deine Kontakte.');
    this.name='RivalCalendarDenied';
  }
}
const failed=()=>new Error('Duellkalender nicht bestätigt. Bitte erneut prüfen.');
const uuid=(id:unknown):id is string=>typeof id==='string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
function fields(value:unknown,keys:string):value is Record<string,unknown>{
  return !!value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).sort().join(',')===keys;
}

// Correlate the entire response with the caller's contact list. A removed
// contact or a changed version invalidates the view, including its empty state.
function contactSnapshot(contacts:readonly RivalContact[],owner:string){
  if(!Array.isArray(contacts))throw failed();
  const peers=new Map<string,{peer:RivalContact;version:string}>();
  const ids=new Set<string>();
  const snapshot=contacts.map(peer=>{
    if(!uuid(peer?.id) || peer.id===owner || ids.has(peer.id))throw failed();
    const {id,state,version}=peer;
    ids.add(id);
    if(state==='accepted'){
      if(!uuid(version) || version[14]!=='4' || !'89ab'.includes(version[19]))throw failed();
      peers.set(id,{peer,version});
    }
    return {peer,id,state,version};
  });
  const current=()=>contacts.length===snapshot.length && snapshot.every(({peer,id,state,version},i)=>
    contacts[i]===peer && peer.id===id && peer.state===state && peer.version===version);
  return {peers,current};
}

function decode(data:unknown,owner:string,{peers}:ReturnType<typeof contactSnapshot>):readonly RivalCalendarEntry[]{
  if(fields(data,'ok') && data.ok===false)throw new RivalCalendarDenied();
  if(!fields(data,'entries,ok') || data.ok!==true || !Array.isArray(data.entries) ||
      data.entries.length>peers.size)throw failed();
  const entries:RivalCalendarEntry[]=[];
  for(const row of data.entries){
    if(!fields(row,'peer_id,plan,version') || !uuid(row.peer_id))throw failed();
    const match=peers.get(row.peer_id);
    if(!match || row.version!==match.version)throw failed();
    // The SQL active-plan key is the pair. Plan IDs alone are not global.
    peers.delete(row.peer_id);
    const plan=decodeRivalDuelPlan(row.plan,owner,row.peer_id);
    entries.push(Object.freeze({peer:match.peer,plan}));
  }
  return Object.freeze(entries);
}

// One authenticated read. No calendar object is registered as an actionable
// plan, and no contact identifiers or versions are sent in the request.
export async function rivalCalendar(client:SupabaseClient,{userId,session,signal}:Scope,
  contacts:readonly RivalContact[]):Promise<readonly RivalCalendarEntry[]>{
  if(!session || session.aborted || !signal || signal.aborted || !uuid(userId))throw failed();
  const snapshot=contactSnapshot(contacts,userId);
  const binding:Binding=sessions.get(session)??{userId,client,auth:createAuthSessionLifetime()};
  sessions.set(session,binding);
  if(binding.userId!==userId || binding.client!==client || binding.identity?.aborted ||
      (binding.pending && !binding.pending.signal.aborted))throw failed();
  const task=new AbortController();
  const cancel=()=>task.abort();
  session.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  binding.pending=task;
  try{
    const entries=await withRequestDeadline(async request=>{
      async function bearer(){
        const {data,error}=await client.auth.getSession();
        if(request.aborted || error)throw failed();
        const active=data.session;
        const identity=binding.auth.update(active);
        if(!identity || !matchesRaceSession(session,active) || (binding.identity && binding.identity!==identity) || active?.user?.id!==userId ||
            typeof active.expires_at!=='number' || !Number.isFinite(active.expires_at) ||
            active.expires_at*1000<=Date.now())throw failed();
        binding.identity=identity;
        return active.access_token;
      }
      const token=await bearer();
      if(request.aborted)throw failed();
      const verified=await client.auth.getUser(token);
      if(request.aborted || verified.error || verified.data.user?.id!==userId ||
          token!==await bearer() || request.aborted || !snapshot.current())throw failed();
      const {data,error,status}=await client.rpc('rival_calendar',{p_user_id:userId})
        .setHeader('Authorization','Bearer '+token).abortSignal(request);
      if(request.aborted || token!==await bearer() || request.aborted || !snapshot.current())throw failed();
      if(status===404 && data===null && error?.code==='PGRST202' &&
          error.message==='Could not find the function public.rival_calendar(p_user_id) in the schema cache')
        throw new RivalCalendarUnavailable();
      if(status!==200 || error!==null)throw failed();
      return decode(data,userId,snapshot);
    },undefined,task.signal);
    if(task.signal.aborted || binding.pending!==task || binding.identity?.aborted || !snapshot.current())throw failed();
    return entries;
  }catch(error){
    if(!task.signal.aborted && !binding.identity?.aborted && snapshot.current() &&
        (error instanceof RivalCalendarDenied || error instanceof RivalCalendarUnavailable))throw error;
    throw failed();
  }finally{
    if(binding.pending===task)binding.pending=undefined;
    session.removeEventListener('abort',cancel);
    signal.removeEventListener('abort',cancel);
  }
}
