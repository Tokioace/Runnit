// Loopback PostgREST contract only. The JWT key lives for this synthetic
// container and is unrelated to any hosted API. No email, password or user input.
import {checkTrainingReceipts} from './qa-training-http.mjs';
import {checkTrainingProfiles} from './qa-training-profile-http.mjs';
import {isGhostAccelerationColumnMissing} from '../src/lib/ghostSaveResponse.ts';
import {checkRivalInbox} from './qa-rival-inbox-http.mjs';
import {checkReplay} from './qa-replay-http.mjs';
import {checkDuelFinishes,checkWithdrawnHistory} from './qa-duel-finish-http.mjs';
import {checkRouteAdmission} from './qa-route-slot-http.mjs';
import {checkCourses} from './qa-course-http.mjs';
import {fetchDuelClock,duelMonotonicDeadline} from '../src/lib/duelClock.ts';
import {duelStartWindowFor} from '../src/lib/duelStartLatch.ts';
import {createHmac} from 'node:crypto';
import {request} from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';

const socketPath=process.argv[2], secret=process.env.PGRST_JWT_SECRET;
function check(ok,label){if(!ok)throw Error('Isolated PostgREST: '+label);}
check(process.env.GITHUB_ACTIONS==='true' && process.argv.length===3 &&
  /^\/tmp\/runnit-http\.[a-zA-Z0-9]{8}\/socket\/rest\.sock$/.test(socketPath) &&
  /^[a-f0-9]{64}$/.test(secret??''),'private CI fixture required');
const runner=n=>'00000000-0000-4000-8000-0000000000'+n;
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
function syntheticSession(user,session,lifetime=120){
  const payload=encode({role:'authenticated',sub:runner(user),session_id:'10000000-0000-4000-8000-0000000000'+session,
    exp:Math.floor(Date.now()/1000)+lifetime});
  const data=encode({alg:'HS256',typ:'JWT'})+'.'+payload;
  return data+'.'+createHmac('sha256',secret).update(data).digest('base64url');
}
const safeCode=data=>/^[A-Z0-9]{5,10}$/.test(data?.code??'')?data.code:'';
const modern='runnit/sprint-60-v1';
const a=syntheticSession(71,71), b=syntheticSession(72,72), stale=syntheticSession(71,99);
function call(path,token,client,body,parent){
  const rpc=path.startsWith('/rpc/');
  const headers={Accept:'application/json'};
  if(token)headers.Authorization='Bearer '+token;
  if(client)headers['X-Client-Info']=client;
  if(rpc||body)headers['Content-Type']='application/json';
  if(body&&!rpc)headers.Prefer='return=minimal';
  return new Promise((resolve,reject)=>{
    const fail=()=>reject(Error('Isolated PostgREST transport failure'));
    const timeout=AbortSignal.timeout(5000);
    const signal=parent?AbortSignal.any([parent,timeout]):timeout;
    const req=request({socketPath,path,headers,method:(rpc||body)?'POST':'GET',agent:false,signal},res=>{
      let raw='';
      res.setEncoding('utf8');
      res.on('error',fail);
      res.on('data',chunk=>{
        raw+=chunk;
        if(raw.length>8192)res.destroy(Error('Unexpected response size'));
      });
      res.on('end',()=>{
        try{resolve({status:res.statusCode,data:raw===''?null:JSON.parse(raw)});}catch{fail();}
      });
    });
    req.on('error',fail);
    req.end(JSON.stringify(body??(rpc?{}:undefined)));
  });
}
for(const [name,value] of [['sprint',modern],['street','runnit/street-v7'],['replay','runnit/replay-v2']]){
  const path='/rpc/runnit_'+name+'_capability';
  let response=await call(path,undefined,modern);
  for(let n=0;n<10&&response.status===503;n++){
    await delay(400);
    response=await call(path,undefined,modern);
  }
  check(response.status===200&&response.data===value,name+' capability HTTP '+response.status+' '+safeCode(response.data));
}
console.log('[sprint-http] sprint, Street and replay catalog checks passed without a login');
// Same gateway and clock as the lobby. Use distinct monotonic origins
// and deliberately wrong wall clocks on the two simulated phones.
const guestClock=await call('/rpc/duel_server_clock',undefined,modern);
check([401,403].includes(guestClock.status)&&guestClock.data?.code==='42501','guest clock denied');
const clocks=[];
for(const [token,origin,skew] of [[a,5000,120000],[b,90000,-120000]]){
  let replies=0;
  const sample=await fetchDuelClock({rpc(name){
    return {async abortSignal(signal){
      const before=Date.now();
      const {status,data}=await call('/rpc/'+name,token,modern,{},signal);
      // PostgreSQL and this process share the CI host clock.
      if(status!==200||!Number.isFinite(data)||data<before-1||data>Date.now()+1)
        return {data:null,error:true};
      replies++;
      return {data,error:null};
    }};
  }},undefined,()=>performance.now()+origin);
  check(sample&&replies===3,'three authenticated millisecond clock replies');
  clocks.push({sample,origin,skew});
}
const epoch=Date.now()+5000;
const starts=clocks.map(({sample,origin,skew})=>{
  const mono=performance.now()+origin;
  const deadline=duelMonotonicDeadline(sample,epoch,mono);
  const start=duelStartWindowFor().observe('clock-probe',epoch,deadline,Date.now()+skew,mono);
  check(start.eligible&&!start.usesDeviceClock&&start.deadline>mono,'server-calibrated countdown');
  return start.deadline-origin;
});
check(Math.abs(starts[0]-starts[1])<=clocks[0].sample.uncertaintyMs+clocks[1].sample.uncertaintyMs+1,
  'both countdowns agree within request uncertainty');
console.log('[clock-http] both clients calibrated despite opposite two-minute offsets, guest denied');
// Keep HTTP writes distinct from the 951 history and the SQL reconnect probe.
const legacy='supabase-js-web/legacy';
const attempts=[];
const stored=[
  {id:'20000000-0000-4000-8000-000000000075',distance:75,elapsed:12340},
  {id:'20000000-0000-4000-8000-000000000060',distance:60,elapsed:9001}
];
for(const distance of [50,60,100,75]){
  const body={
    id:'21000000-0000-4000-8000-000000000'+String(distance).padStart(3,'0'),
    user_id:runner(71),target_distance_m:distance,run_state:'finished',
    elapsed_ms:distance*160+100,observed_distance_m:distance+0.12,steps_count:distance*0.6,
    gps_accepted:12,gps_rejected:0,motion_samples:100,motion_gaps:0,max_speed_mps:8.123456789012345,
    motion_permission:'granted',interrupted:false,source:'ios-web-beta'
  };
  const client=distance===50?legacy:modern;
  if(distance===100){
    // This restore predates the optional acceleration column. Only a
    // definite rejection may be followed by the same ID without that field.
    const rejected=await call('/ghost_run_sessions',a,client,{...body,max_accel_mps2:4.25});
    check(isGhostAccelerationColumnMissing(rejected.status,rejected.data),
      'optional column rejected before insert, HTTP '+rejected.status+' '+safeCode(rejected.data));
  }
  const {status,data}=await call('/ghost_run_sessions',a,client,body);
  if(distance===75){
    check(status===403&&data?.code==='42501','75 m insert policy, HTTP '+status+' '+safeCode(data));
    continue;
  }
  check(status===201&&data===null,distance+' m training write, HTTP '+status+' '+safeCode(data));
  attempts.push(body);
  stored.push({id:body.id,distance,elapsed:body.elapsed_ms});
}
const history='/ghost_run_sessions?select=id,user_id,target_distance_m,elapsed_ms&user_id=eq.'+runner(71);
async function verifyOwner(client){
  const {status,data}=await call(history,a,client);
  const expected=stored.filter(row=>row.distance!==60||client===modern);
  check(status===200&&Array.isArray(data)&&data.length===expected.length,'owner history size, HTTP '+status);
  for(const {id,distance,elapsed} of expected){
    const row=data.find(r=>r?.id===id);
    check(row?.user_id===runner(71)&&row.target_distance_m===distance&&row.elapsed_ms===elapsed&&
      Object.keys(row).length===4,distance+' m owner readback for '+(client??'headerless'));
  }
}
for(const client of [undefined,modern,legacy]){
  await verifyOwner(client);
  for(const [role,token] of [['peer',b],['guest',undefined],['unknown session',stale]]){
    const {status,data}=await call(history,token,client);
    check((status===200&&Array.isArray(data)&&data.length===0)||
      ([401,403].includes(status)&&data?.code==='42501'),role+' privacy, HTTP '+status);
  }
}
await verifyOwner(modern);
console.log('[sprint-http] 50/60/100 m writes and exact history verified, old 75 m retained, new 75 m denied');
console.log('[sprint-http] current, legacy and headerless clients checked for owner, peer, guest and missing session');

await checkTrainingReceipts({call,check,modern,legacy,a,b,stale,rows:attempts});
console.log('[training-http] full 50/60/100 m receipts confirmed once, legacy column fallback and private reads verified');
await verifyOwner(modern);
await checkCourses({call,check,modern,owner:a,peer:b,ownerId:runner(71),peerId:runner(72),stale});
const sprints=await checkDuelFinishes({call,check,modern,legacy,runner,a,b,stale});
console.log('[duel-http] archived 951 pair and 50/60/100 m finishes verified for both runners, guest and inactive session excluded');
for(const {id,distance,times} of sprints)await checkReplay({call,check,modern,runner,a,b,duelId:id,distance,times});
await checkRivalInbox({call,check,modern,runner,a,b,stale});
const personalRaces=await checkWithdrawnHistory({call,check,modern,runner,a,b,stale,sprints});
await checkTrainingProfiles({call,check,modern,runner,a,b,stale,stored,personalRaces});
console.log('[training-profile-http] 951 optional read fallback, four active trainings for the owner, none for the peer, combined 50/60/100 m history and private cup days verified');
await checkRouteAdmission({call,check,modern,owner:a,refreshed:syntheticSession(71,71,180),userId:runner(71)});
console.log('[route-slot-http] lost claim retired, stale release denied, 60 m duel and training mutually exclusive');
