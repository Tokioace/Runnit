import type { SupabaseClient } from '@supabase/supabase-js';
import { isCurrentRivalContact, type RivalContact } from './rivalContacts.ts';
import type { RivalReportReason } from './rivalReporting.ts';
import { createAuthSessionLifetime, matchesRaceSession } from '../lib/authSessionLifetime.ts';
import { withRequestDeadline } from '../lib/requestDeadline.ts';

type Role='owner'|'invited'|'member';
type Member=Readonly<{id:string;name:string;state:Role}>;
export type RivalCrew=Readonly<{
  id:string;revision:string;title:string;role:Role;members:readonly Member[];can_report?:boolean;
}>;
export type RivalCrewCommand=
  | {action:'create';title:string}
  | {action:'invite';crew:RivalCrew;peer:RivalContact}
  | {action:'remove';crew:RivalCrew;peerId:string}
  | {action:'accept'|'decline'|'leave'|'disband';crew:RivalCrew};
type Scope={userId:string;session:AbortSignal;signal:AbortSignal};
type Report={crew:RivalCrew;reason:RivalReportReason};
const reasons:readonly RivalReportReason[]=['spam','abuse','threat','other'];
type Snapshot={crews:WeakSet<RivalCrew>;ids:Set<string>};
type Binding={
  userId:string;client:SupabaseClient;auth:ReturnType<typeof createAuthSessionLifetime>;
  identity?:AbortSignal;pending?:AbortController;latest?:Snapshot;
};
const sessions=new WeakMap<AbortSignal,Binding>();

export class RivalCrewsUnavailable extends Error {
  constructor(){
    super('Crews sind noch nicht verfügbar.');
    this.name='RivalCrewsUnavailable';
  }
}
export class RivalCrewsDenied extends Error {
  constructor(){
    super('Aktion abgelehnt. Bitte prüfe deine Crew und Kontakte.');
    this.name='RivalCrewsDenied';
  }
}
const failed=()=>new Error('Crew-Status nicht bestätigt. Bitte lade die Liste erneut.');
const uuid=(id:unknown):id is string=>typeof id==='string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
const v4=(id:unknown):id is string=>uuid(id) && id[14]==='4' && '89ab'.includes(id[19]);
const role=(value:unknown):value is Role=>value==='owner' || value==='invited' || value==='member';
function fields(value:unknown,keys:string):value is Record<string,unknown>{
  return !!value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).sort().join(',')===keys;
}

// Match the database's Unicode code-point count. Preserve valid emoji sequences
// and reject malformed UTF-16 before the transport can replace a character.
export function validCrewTitle(value:unknown):value is string {
  return typeof value==='string' && value.length>0 && value.length<=96 &&
    value===value.trim() && [...value].length<=48 &&
    !/[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e-\u200f\u2028-\u202e\u2066-\u2069\ud800-\udfff\ufeff]/u.test(value);
}

function roster(input:unknown,viewer:string,access:Role):readonly Member[]{
  if(!Array.isArray(input) || !input.length || input.length>12 || (access==='invited' && input.length!==1))throw failed();
  const members:Member[]=[];
  const ids=new Set<string>();
  let owner=false;
  for(const row of input){
    if(!fields(row,'id,name,state'))throw failed();
    const {id,name,state}=row;
    if(!uuid(id) || ids.has(id) || !role(state) || (name!==null && typeof name!=='string') ||
        (access!=='owner' && state==='invited') || (id===viewer && state!==access))throw failed();
    if(state==='owner'){
      if(owner)throw failed();
      owner=true;
    }
    ids.add(id);
    const safe=validCrewTitle(name) && [...name].length<=24 && !name.includes('@') ? name : 'Runner';
    members.push(Object.freeze({id,name:safe,state}));
  }
  if(!owner || ids.has(viewer)!==(access!=='invited'))throw failed();
  return Object.freeze(members);
}

function decode(data:unknown,viewer:string):readonly RivalCrew[]{
  if(fields(data,'ok') && data.ok===false)throw new RivalCrewsDenied();
  if(!fields(data,'crews,ok') || data.ok!==true || !Array.isArray(data.crews) || data.crews.length>8)throw failed();
  const crews:RivalCrew[]=[];
  for(const row of data.crews){
    if(!fields(row,row?.role==='member'?'can_report,id,members,revision,role,title':'id,members,revision,role,title'))throw failed();
    const {id,revision,title,role:access}=row;
    if(!v4(id) || !v4(revision) || crews.some(crew=>crew.id===id) || !role(access) || !validCrewTitle(title))throw failed();
    const crew={id,revision,title,role:access,members:roster(row.members,viewer,access)};
    if(access==='member'){
      const allowed=row.can_report;
      if(typeof allowed!=='boolean' || (!allowed && title!=='Private Crew'))throw failed();
      crews.push(Object.freeze({...crew,can_report:allowed}));
    }else{
      if(access==='invited' && title!=='Private Crew')throw failed();
      crews.push(Object.freeze(crew));
    }
  }
  return Object.freeze(crews);
}

function reportParameters(userId:string,latest:Snapshot|undefined,{crew,reason}:Report){
  if(!latest?.crews.has(crew) || crew.role!=='member' || crew.can_report!==true || !reasons.includes(reason))throw failed();
  // The server resolves the owner from this revision, records the title and
  // blocks the owner atomically. Never forward a local title or roster.
  return {p_user_id:userId,p_crew_id:crew.id,p_revision:crew.revision,p_reason:reason};
}

function parameters(userId:string,latest?:Snapshot,command?:RivalCrewCommand){
  const base={p_user_id:userId,p_crew_id:null,p_revision:null,p_title:null,p_peer_id:null,p_version:null};
  if(command===undefined)return {...base,p_action:'list' as const};
  if(!command || !latest)throw failed();
  const {action}=command;
  if(action==='create'){
    if(!fields(command,'action,title') || !validCrewTitle(command.title) || latest.ids.size>=8)throw failed();
    return {...base,p_action:action,p_title:command.title};
  }
  const {crew}=command;
  if(!latest.crews.has(crew))throw failed();
  const target={...base,p_crew_id:crew.id,p_revision:crew.revision};
  if(action==='invite'){
    const {peer}=command;
    if(!fields(command,'action,crew,peer') || crew.role!=='owner' || crew.members.length>=12 ||
        !uuid(peer?.id) || peer.id===userId || !v4(peer.version) || peer.state!=='accepted' ||
        crew.members.some(member=>member.id===peer.id))throw failed();
    return {...target,p_action:action,p_peer_id:peer.id,p_version:peer.version};
  }
  if(action==='remove'){
    const {peerId}=command;
    if(!fields(command,'action,crew,peerId') || crew.role!=='owner' || peerId===userId ||
        !crew.members.some(member=>member.id===peerId))throw failed();
    return {...target,p_action:action,p_peer_id:peerId};
  }
  if(!fields(command,'action,crew'))throw failed();
  if(((action==='accept' || action==='decline') && crew.role==='invited') ||
      (action==='leave' && crew.role==='member') || (action==='disband' && crew.role==='owner'))
    return {...target,p_action:action};
  throw failed();
}

// Validate changes to the addressed crew. Other crews can change independently
// between reads, and a nickname can change without a roster revision.
function confirm(rows:readonly RivalCrew[],args:ReturnType<typeof parameters>,latest?:Snapshot,prior?:RivalCrew){
  if(args.p_action==='list')return;
  if(args.p_action==='create'){
    if(!latest)throw failed();
    const created=rows.filter(row=>!latest.ids.has(row.id) && row.role==='owner' && row.title===args.p_title);
    if(created.length!==1 || created[0].members.length!==1)throw failed();
    return;
  }
  const updated=rows.find(row=>row.id===args.p_crew_id);
  if(args.p_action==='decline' || args.p_action==='leave' || args.p_action==='disband'){
    if(updated)throw failed();
    return;
  }
  if(!prior || !updated || updated.revision===args.p_revision)throw failed();
  if(args.p_action==='accept'){
    if(updated.role!=='member' || !updated.members.some(m=>m.state==='owner' && m.id===prior.members[0].id))throw failed();
    return;
  }
  const invite=args.p_action==='invite';
  if(updated.title!==prior.title || updated.role!=='owner' || updated.members.length!==prior.members.length+(invite?1:-1) ||
      (invite && !updated.members.some(m=>m.id===args.p_peer_id && m.state==='invited')) ||
      prior.members.some(before=>before.id!==args.p_peer_id &&
        !updated.members.some(m=>m.id===before.id && m.state===before.state)))throw failed();
}

async function invoke(client:SupabaseClient,{userId,session,signal}:Scope,
  command?:RivalCrewCommand,report?:Report):Promise<readonly RivalCrew[]|boolean>{
  if(!session || session.aborted || !signal || signal.aborted || !uuid(userId))throw failed();
  const scope={userId,session,signal};
  const binding:Binding=sessions.get(session)??{userId,client,auth:createAuthSessionLifetime()};
  if(!sessions.has(session)){
    sessions.set(session,binding);
    session.addEventListener('abort',()=>sessions.delete(session),{once:true});
  }
  if(binding.userId!==userId || binding.client!==client || binding.identity?.aborted ||
      (binding.pending && !binding.pending.signal.aborted))throw failed();
  const latest=binding.latest;
  const args=report?reportParameters(userId,latest,report):parameters(userId,latest,command);
  const prior=command && command.action!=='create'?command.crew:undefined;
  const peer=command?.action==='invite'?command.peer:undefined;
  const current=(active?:Parameters<typeof binding.auth.update>[0])=>
    !('p_action' in args) || args.p_action!=='invite' || (!!peer && peer.id===args.p_peer_id && peer.version===args.p_version &&
      isCurrentRivalContact(client,scope,peer,active));
  if(!current())throw failed();
  const task=new AbortController();
  const cancel=()=>task.abort();
  session.addEventListener('abort',cancel);
  signal.addEventListener('abort',cancel);
  binding.pending=task;
  // A gateway failure can hide a committed creation or report. Consume the
  // entire snapshot before dispatch. Reports never return a replacement list.
  binding.latest=undefined;
  try{
    const rows=await withRequestDeadline(async request=>{
      async function bearer(){
        const {data,error}=await client.auth.getSession();
        if(request.aborted || error)throw failed();
        const active=data.session;
        const identity=binding.auth.update(active);
        if(!identity || !matchesRaceSession(session,active) || (binding.identity && binding.identity!==identity) || active?.user?.id!==userId ||
            typeof active.expires_at!=='number' || !Number.isFinite(active.expires_at) ||
            active.expires_at*1000<=Date.now() || !current(active))throw failed();
        binding.identity=identity;
        return active.access_token;
      }
      const token=await bearer();
      if(request.aborted)throw failed();
      const verified=await client.auth.getUser(token);
      if(request.aborted || verified.error || verified.data.user?.id!==userId ||
          token!==await bearer() || request.aborted || !current())throw failed();
      const rpc='p_reason' in args ? client.rpc('report_rival_crew',args) : client.rpc('rival_crews',args);
      const {data,error,status}=await rpc.setHeader('Authorization','Bearer '+token).abortSignal(request);
      if(request.aborted || token!==await bearer() || request.aborted || !current())throw failed();
      if('p_reason' in args){
        if(status!==200 || error!==null || typeof data!=='boolean')throw failed();
        return data;
      }
      if(status===404 && data===null && error?.code==='PGRST202' &&
          error.message==='Could not find the function public.rival_crews(p_action, p_crew_id, p_peer_id, p_revision, p_title, p_user_id, p_version) in the schema cache')
        throw new RivalCrewsUnavailable();
      if(status!==200 || error!==null)throw failed();
      const result=decode(data,userId);
      confirm(result,args,latest,prior);
      return result;
    },undefined,task.signal);
    if(task.signal.aborted || binding.pending!==task || binding.identity?.aborted || !current())throw failed();
    if(typeof rows!=='boolean')binding.latest={crews:new WeakSet(rows),ids:new Set(rows.map(row=>row.id))};
    return rows;
  }catch(error){
    if(!task.signal.aborted && !binding.identity?.aborted && current() &&
        (error instanceof RivalCrewsDenied || error instanceof RivalCrewsUnavailable))throw error;
    throw failed();
  }finally{
    if(binding.pending===task)binding.pending=undefined;
    session.removeEventListener('abort',cancel);
    signal.removeEventListener('abort',cancel);
  }
}

export async function rivalCrews(client:SupabaseClient,scope:Scope,
  command?:RivalCrewCommand):Promise<readonly RivalCrew[]>{
  const rows=await invoke(client,scope,command);
  if(typeof rows==='boolean')throw failed();
  return rows;
}

export async function reportRivalCrew(client:SupabaseClient,scope:Scope,
  crew:RivalCrew,reason:RivalReportReason):Promise<boolean>{
  const result=await invoke(client,scope,undefined,{crew,reason});
  if(typeof result!=='boolean')throw failed();
  return result;
}

// Chat must refer to an actual participant from the latest authenticated
// roster, including when a login changes between proof and dispatch.
export function isCurrentCrew(client:SupabaseClient,{userId,session,signal}:Scope,
  crew:RivalCrew,active?:Parameters<Binding['auth']['update']>[0]):boolean {
  const binding=sessions.get(session);
  if(!binding || session.aborted || !signal || signal.aborted || binding.pending ||
      binding.client!==client || binding.userId!==userId || !binding.identity || binding.identity.aborted ||
      !binding.latest?.crews.has(crew) || (crew.role!=='owner' && crew.role!=='member'))return false;
  return active===undefined || binding.auth.update(active)===binding.identity;
}
