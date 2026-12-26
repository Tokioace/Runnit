// Final check on the disposable 951 restore only. Leave the synthetic
// lobby open so the reverse admission check sees a real, committed duel.
import {isDeepStrictEqual as same} from 'node:util';
import {acquireRouteTrainingSlot} from '../src/db/routeTrainingSlot.ts';
import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts';
import {withRequestDeadline} from '../src/lib/requestDeadline.ts';
import {toGeographyPoint} from '../src/lib/duelLocation.ts';

export async function checkRouteAdmission({call,check,modern,owner,refreshed,userId}){
  const path='/rpc/route_training_slot';
  const lifetime=createAuthSessionLifetime();
  const login={user:{id:userId},access_token:owner,expires_at:Math.floor(Date.now()/1000)+90};
  const session=lifetime.update(login);
  const controller=new AbortController();
  const actions=[];
  const claims=[];
  const firstCleanup=Promise.withResolvers();
  let releases=0,losses=0;
  check(owner!==refreshed,'distinct training credentials');
  // Simulate Auth and a lost first reply. Both claims, cleanup requests
  // and duel writes reach the same private PostgREST socket as the sprint.
  const client={
    auth:{getSession:async()=>({data:{session:login},error:null})},
    rpc(name,body){
      const action=body.p_action;
      check(name==='route_training_slot'&&body.p_user_id===userId,'training dispatch');
      return {setHeader(key,value){
        const token=login.access_token;
        check(key==='Authorization'&&value==='Bearer '+token,'training login binding');
        return {async abortSignal(signal){
          actions.push(action);
          const reply=await call(path,token,modern,body,signal);
          if(action==='claim'&&reply.status===200&&reply.data?.ok===true){
            claims.push(body);
            if(claims.length===1)return {status:503,data:null,error:{message:'Offline'}};
            login.access_token=refreshed;
          }
          if(action==='release'&&reply.status===200&&reply.data?.ok===true&&
              same(body,{...claims.at(-1),p_action:'release'})){
            releases++;
            firstCleanup.resolve();
          }
          return {...reply,error:reply.status===200?null:reply.data};
        }};
      }};
    },
  };
  const acquire=()=>acquireRouteTrainingSlot(client,userId,session,controller.signal,()=>{losses++;});
  const duel={host_user_id:userId,location:toGeographyPoint({lat:0,lng:0}),
    max_distance_km:1,target_distance_m:60,status:'open'};
  const tryDuel=()=>call('/duels',refreshed,modern,duel);
  try{
    check(await acquire().then(()=>false,()=>true)&&claims.length===1,'unconfirmed training never admitted');
    await withRequestDeadline(()=>firstCleanup.promise,6500);
    const slot=await acquire();
    check(slot.valid()&&claims.length===2&&claims[1].p_generation===claims[0].p_generation+1&&
      claims[0].p_attempt_id!==claims[1].p_attempt_id,'new training attempt after lost reply');
    const delayed=await call(path,owner,modern,{...claims[0],p_action:'release'});
    check(delayed.status===200&&same(delayed.data,{ok:false,generation:null,ttl_ms:0}),'old release denied');
    const blocked=await tryDuel();
    check(blocked.status===403&&blocked.data?.code==='42501'&&slot.valid(),'training still excludes duel');
    controller.abort();
    await slot.release();
    check(!slot.valid()&&!losses&&releases===2&&same(actions,['probe','claim','release','probe','claim','release']),
      'one cleanup per attempt');
    const opened=await tryDuel();
    check(opened.status===201&&opened.data===null,'duel after training release');
    const denied=await call(path,refreshed,modern,{p_action:'probe',p_user_id:userId,p_generation:null,p_attempt_id:null});
    check(denied.status===200&&same(denied.data,{ok:false,generation:null,ttl_ms:0}),'open duel excludes training');
  }finally{controller.abort();lifetime.close();}
}
