// Loopback PostgREST contract only. The JWT key lives for this synthetic
// container and is unrelated to any hosted API. No email, password or user input.
import {checkReplay} from './qa-replay-http.mjs';
import {checkCourses} from './qa-course-http.mjs';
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
function syntheticSession(user,session){
  const payload=encode({role:'authenticated',sub:runner(user),session_id:'10000000-0000-4000-8000-0000000000'+session,
    exp:Math.floor(Date.now()/1000)+120});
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
for(const [name,value] of [['sprint',modern],['street','runnit/street-v2']]){
  const path='/rpc/runnit_'+name+'_capability';
  let response=await call(path,undefined,modern);
  for(let n=0;n<10&&response.status===503;n++){
    await delay(400);
    response=await call(path,undefined,modern);
  }
  check(response.status===200&&response.data===value,name+' capability HTTP '+response.status+' '+safeCode(response.data));
}
console.log('[sprint-http] both anonymous capability RPCs returned the expected values');
for(const distance of [50,100]){
  const body={
    id:'20000000-0000-4000-8000-000000000'+String(distance).padStart(3,'0'),
    user_id:runner(71),target_distance_m:distance,run_state:'finished',
    elapsed_ms:distance*160+100,observed_distance_m:distance,steps_count:distance*0.6,
    gps_accepted:12,gps_rejected:0,motion_samples:100,motion_gaps:0,max_speed_mps:8,
    motion_permission:'granted',interrupted:false,source:'ios-web-beta'
  };
  const client=distance===50?'supabase-js-web/legacy':modern;
  const {status,data}=await call('/ghost_run_sessions',a,client,body);
  check(status===201&&data===null,distance+' m training write, HTTP '+status+' '+safeCode(data));
}
console.log('[sprint-http] legacy 50 m and current 100 m training writes accepted');
const history='/ghost_run_sessions?select=user_id,target_distance_m&user_id=eq.'+runner(71)+'&limit=1&target_distance_m=';
for(const client of [undefined,modern,'supabase-js-web/legacy']){
  for(const distance of [50,60,100]){
    const {status,data}=await call(history+'eq.'+distance,a,client);
    const hidden=distance===60 && client!==modern;
    check(status===200&&Array.isArray(data)&&data.length===(hidden?0:1)&&
      (hidden||(data[0]?.user_id===runner(71)&&data[0].target_distance_m===distance&&Object.keys(data[0]).length===2)),
      distance+' m owner read, HTTP '+status);
  }
}
for(const [role,token] of [['peer',b],['guest',undefined],['unknown session',stale]]){
  const {status,data}=await call(history+'in.(50,60,100)',token,modern);
  check((status===200&&Array.isArray(data)&&data.length===0)||
    ([401,403].includes(status)&&data?.code==='42501'),role+' privacy, HTTP '+status);
}
const final=await call(history+'eq.60',a,modern);
check(final.status===200&&Array.isArray(final.data)&&final.data.length===1&&
  final.data[0]?.user_id===runner(71)&&final.data[0].target_distance_m===60,'owner after negative controls');
console.log('[sprint-http] 50/60/100 m visibility, client switching, peer, guest and missing session checked');

await checkCourses({call,check,modern,owner:a,peer:b,ownerId:runner(71),stale});
await checkReplay({call,check,modern,runner,a,b});
