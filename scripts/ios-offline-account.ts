// Installed only in the isolated simulator source copy. This is the entire
// transport for the SDK. No route delegates to a network implementation.
const origin = 'https://runnit-preview.invalid';
const publicKey = 'preview-not-a-real-key';
const marker = 'runnit-ios-offline-account-v1';
const owner = '00000000-0000-4000-8000-000000000953';
const user = {id:owner,aud:'authenticated',role:'authenticated',
  user_metadata:{display_name:'AeroPilot'},app_metadata:{provider:'email'}};
const archive = {
  id:'10000000-0000-4000-8000-000000000953',user_id:owner,created_at:'2026-09-10T12:00:00Z',
  target_distance_m:75,run_state:'finished',elapsed_ms:12340,observed_distance_m:75,steps_count:36,
  motion_permission:'granted',motion_samples:300,motion_gaps:0,interrupted:false,max_speed_mps:8,max_accel_mps2:2,
};
const lifetime = 20*60;
const now = ()=>Math.floor(Date.now()/1000);
const encode = (value:unknown)=>btoa(JSON.stringify(value)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
type Ticket = {session_id:string; iat:number};
let active:Ticket|undefined;
let closed = false;
let unexpected = false;
const failure = ()=>new Error('Offline simulator account check failed');

export function assertOfflineAccount():void {
  if(unexpected)throw failure();
}

// The real SDK decodes all three JWT segments. The last is an explicit
// simulator label, not a signature. No production credential is involved.
function token({session_id,iat}:Ticket):string {
  return [
    encode({typ:'JWT',alg:'none'}),
    encode({iss:marker,sub:owner,aud:'authenticated',role:'authenticated',session_id,iat,exp:iat+lifetime}),
    encode([marker,session_id,iat]),
  ].join('.');
}

export function getOfflineSession():{access_token:string;refresh_token:string} {
  if(closed||active)throw failure();
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;
  bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const session_id=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  active={session_id,iat:now()};
  return {access_token:token(active),refresh_token:marker+'-'+session_id};
}

// A new process can reconstruct only the exact fixture shape from the
// restored SDK bearer. Pin the first accepted session for this process.
function authenticated(value:string|null):boolean {
  if(value==='Bearer '+publicKey)return false;
  if(closed||!value?.startsWith('Bearer ')||value.length>1024)throw failure();
  const encoded=value.slice(7);
  const {session_id,iat}=JSON.parse(atob(encoded.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
  if(typeof session_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(session_id)||
     !Number.isSafeInteger(iat)||iat>now()||iat+lifetime<=now()||
     encoded!==token(active??{session_id,iat}))throw failure();
  active??={session_id,iat};
  return true;
}

function matches(query:URLSearchParams, expected:Record<string,string>):boolean {
  return Array.from(query).length===Object.keys(expected).length &&
    Object.entries(expected).every(([name,value])=>query.get(name)===value);
}
function fields(body:unknown,expected:Record<string,unknown>):boolean {
  return !!body && typeof body==='object' && !Array.isArray(body) &&
    Object.keys(body).length===Object.keys(expected).length &&
    Object.entries(expected).every(([k,v])=>(body as Record<string,unknown>)[k]===v);
}
function read(path:string,query:URLSearchParams):Response {
  const user_id='eq.'+owner;
  if(path==='/auth/v1/user' && matches(query,{}))return Response.json(user);
  if(path==='/rest/v1/users' && matches(query,{id:user_id,select:'id,leaderboard_opt_in'}))
    return Response.json([{id:owner,leaderboard_opt_in:false}]);
  if(path==='/rest/v1/private_courses' && matches(query,{user_id,order:'created_at.desc,id.asc',
    limit:'100',select:'id,user_id,name,points,meters,parent_id,created_at'}))
    return Response.json([{id:'20000000-0000-4000-8000-000000000953',user_id:owner,name:'Aero Park',
      points:[[0,0],[0,0.001],[0.001,0.002],[0.002,0.002],[0.002,0.003]],meters:490.83815316580586,
      parent_id:null,created_at:'2026-09-01T12:00:00Z'}]);
  if(path==='/rest/v1/duels' && matches(query,{select:'id',status:'in.(open,matched)',limit:'1',
    or:'(host_user_id.eq.'+owner+',challenger_user_id.eq.'+owner+')'}))return Response.json([]);
  if(path==='/rest/v1/duel_results'){
    const order='created_at.desc,duel_id.desc';
    if(matches(query,{user_id,order,limit:'150',select:'duel_id,user_id,time_ms,steps_count,distance_m,created_at,max_speed_mps,max_accel_mps2,metrics_json'})||
       matches(query,{user_id,order,limit:'200',select:'duel_id,user_id,max_speed_mps,max_accel_mps2,step_length_m_avg,steps_count,time_ms,metrics_json'}))
      return Response.json([]);
  }
  if(path==='/rest/v1/ghost_run_sessions'){
    const order='created_at.desc,id.desc';
    if(matches(query,{user_id,order,limit:'150',select:'id,user_id,created_at,target_distance_m,run_state,elapsed_ms,observed_distance_m,steps_count,motion_permission,motion_samples,max_speed_mps,max_accel_mps2'})||
       matches(query,{user_id,order,limit:'6',select:'id,user_id,created_at,target_distance_m,run_state,elapsed_ms,steps_count,observed_distance_m'})||
       matches(query,{user_id,order,limit:'200',run_state:'eq.finished',select:'id,user_id,max_speed_mps,steps_count,elapsed_ms,observed_distance_m,motion_permission,target_distance_m,motion_samples,motion_gaps,interrupted,max_accel_mps2'})){
      const columns=query.get('select')!.split(',') as (keyof typeof archive)[];
      return Response.json([Object.fromEntries(columns.map(name=>[name,archive[name]]))]);
    }
  }
  throw failure();
}

async function respond(request:Request):Promise<Response> {
  const {headers,method}=request;
  const {origin:host,pathname,searchParams,hash}=new URL(request.url);
  if(host!==origin||hash||headers.get('apikey')!==publicKey||
     ['accept-profile','content-profile'].some(k=>headers.has(k)&&headers.get(k)!=='public'))throw failure();
  const signedIn=authenticated(headers.get('authorization'));
  if(signedIn && method==='GET')return read(pathname,searchParams);
  if(method!=='POST')throw failure();
  if(signedIn && pathname==='/auth/v1/logout' && matches(searchParams,{scope:'local'}) && request.body===null){
    if(!request.signal.aborted)closed=true;
    return new Response(null,{status:204});
  }
  if(!matches(searchParams,{})||headers.get('content-type')!=='application/json')throw failure();
  const body=await request.json();
  if(pathname==='/rest/v1/rpc/list_beta_runnit_records' &&
     [50,60,100].some(p_distance_m=>fields(body,{p_distance_m,p_metric:'times',p_limit:3})))return Response.json([]);
  if(signedIn && pathname==='/rest/v1/rpc/rival_inbox' &&
     ['summary','activity'].some(p_action=>fields(body,{p_user_id:owner,p_action,p_peer_id:null,p_version:null,p_through:null}))){
    return Response.json({code:'PGRST202',
      message:'Could not find the function public.rival_inbox(p_action, p_peer_id, p_through, p_user_id, p_version) in the schema cache'},
      {status:404});
  }
  if(signedIn && pathname==='/rest/v1/rpc/rival_crew_inbox' && Array.isArray(body?.p_delivery) &&
     !body.p_delivery.length && fields(body,{p_user_id:owner,p_action:'list',p_delivery:body.p_delivery})){
    return Response.json({code:'PGRST202',
      message:'Could not find the function public.rival_crew_inbox(p_action, p_delivery, p_user_id) in the schema cache'},
      {status:404});
  }
  throw failure();
}

export const offlineFetch:typeof fetch = async(input,init)=>{
  let request:Request;
  let response:Response;
  try{
    request=new Request(input,init);
    response=await respond(request);
  }catch{
    // SDK callers can recover from an error. Retain the violation until
    // the UI proof checks it, without recording URLs, bodies or headers.
    unexpected=true;
    throw failure();
  }
  if(request.signal.aborted)throw new DOMException('Aborted','AbortError');
  return response;
};
