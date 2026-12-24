// Called only by qa-sprint-http.mjs on the disposable, upgraded 951 clone.
import {isDeepStrictEqual as same} from 'node:util';
import {lengthOf} from '../src/street/geometry.ts';
import {privateCourseWriter} from '../src/db/privateCourses.ts';
import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts';

const fields='id,user_id,name,points,meters,parent_id,created_at';
const coursePath=(owner,id)=>'/private_courses?select='+fields+'&user_id=eq.'+owner+'&id=eq.'+id;

// Exercise the real writer and session checks. Only Auth and the lost
// replies are simulated. The insert and final lookup go through PostgREST.
async function saveAfterConnectionLoss({call,check,modern,owner,ownerId},name,points){
  const login={user:{id:ownerId},access_token:owner,expires_at:Math.floor(Date.now()/1000)+90};
  const lifetime=createAuthSessionLifetime();
  const session=lifetime.update(login);
  const signal=AbortSignal.timeout(15000);
  const draft={name,points,public:false};
  let writes=0,reads=0,committed;
  const lost={status:503,data:null,error:{message:'Offline'}};
  function authorized(send){
    return {setHeader(key,value){
      check(key==='Authorization'&&value==='Bearer '+owner,'course session binding');
      return {abortSignal:send};
    }};
  }
  const client={
    auth:{
      getSession:async()=>({data:{session:login},error:null}),
      getUser:async token=>({data:{user:token===owner?login.user:null},error:null}),
    },
    rpc(fn,body){
      check(++writes===1&&fn==='save_private_course'&&same(body,{
        p_user_id:ownerId,p_id:body.p_id,p_name:name,p_points:points,p_parent_id:null,
      }),'one private route write');
      return authorized(async s=>{
        const reply=await call('/rpc/'+fn,owner,modern,body,s);
        if(reply.status===200&&reply.data===body.p_id)committed=body.p_id;
        return lost;
      });
    },
    from(table){
      const filters=[];
      return {
        select(columns){check(table==='private_courses'&&columns===fields,'course read fields');return this;},
        eq(key,value){filters.push([key,value]);return this;},
        ...authorized(async s=>{
          check(same(filters,[['user_id',ownerId],['id',committed]]),'course read scope');
          if(++reads===1)return lost;
          const reply=await call(coursePath(ownerId,committed),owner,modern,undefined,s);
          return {...reply,error:reply.status===200?null:reply.data};
        }),
      };
    },
  };
  const writer=privateCourseWriter(client,ownerId,session);
  try{
    const outcome=await writer(draft,signal).then(()=>true,()=>false);
    check(!outcome&&committed&&reads===1,'unconfirmed course after a committed save');
    const id=await writer.confirm(draft,signal);
    check(id===committed&&writes===1&&reads===2,'private course recovery without duplicate write');
    return id;
  }finally{lifetime.close();}
}

export async function checkCourses({call,check,modern,owner,peer,ownerId,stale}){
  // Match the A → B path with an intermediate point in qa-shared-courses.mjs.
  const link='40000000-0000-4000-8000-000000000001';
  const name='Aero Park', points=[[0,10],[0,10.002],[0.002,10.002]];
  const course=await saveAfterConnectionLoss({call,check,modern,owner,ownerId},name,points);
  console.log('[course-http] private course recovered by the app after lost replies with one write');
  const save={p_user_id:ownerId,p_id:course,p_name:name,p_points:points,p_parent_id:null};
  const path=coursePath(ownerId,course);
  const empty={ok:true,items:[]}, denied={ok:false,items:[]};
  const rpc=(token,fn,body)=>call('/rpc/'+fn,token,modern,body);
  async function expect(response,expected,label){
    const {status,data}=await response;
    check(status===200&&same(data,expected),'course '+label+', HTTP '+status);
  }
  function shared(token,action,expected){
    return expect(rpc(token,'shared_courses',{
      p_action:action,p_id:['list','mine'].includes(action)?null:link,
      p_course:action==='publish'?course:null
    }),expected,action);
  }
  // Separately check server idempotence for an explicit retry.
  await expect(rpc(owner,'save_private_course',save),course,'retry');
  const {status,data}=await call(path,owner,modern);
  check(status===200&&Array.isArray(data)&&data.length===1,'private course read');
  const route=data[0];
  check(route.user_id===ownerId&&route.id===course&&route.name===name&&route.parent_id===null&&
    same(route.points,points)&&Number.isFinite(Date.parse(route.created_at))&&Number.isFinite(route.meters)&&
    Math.abs(route.meters-lengthOf(points))<0.00001,'course geometry and app length');
  await expect(call(path,peer,modern),[],'peer before sharing');
  await expect(call(path,stale,modern),[],'unregistered session');
  // Exercise the same composite cursor as the app over the real gateway.
  // Limit to the known test row so the probe needs no extra stored paths.
  function after(createdAt,id){
    const filter=`(created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.gt.${id}))`;
    return path+'&order=created_at.desc,id.asc&limit=100&or='+encodeURIComponent(filter);
  }
  const before=after(route.created_at,'00000000-0000-4000-8000-000000000000');
  await expect(call(before,owner,modern),[route],'same timestamp, later UUID');
  await expect(call(after(route.created_at,course),owner,modern),[],'exclude cursor itself');
  await expect(call(after('2099-01-01T00:00:00.123456+00:00',course),owner,modern),[route],'earlier timestamp');
  await expect(call(before,peer,modern),[],'private directory for peer');
  await expect(call(before,stale,modern),[],'private directory after logout');
  console.log('[course-http] private course cursor, timestamp ties and session isolation verified');
  await shared(peer,'list',empty);
  await shared(peer,'get',denied);
  await shared(owner,'publish',{ok:true,items:[{id:link,course_id:course}]});
  await shared(owner,'mine',{ok:true,items:[{id:link,course_id:course,name}]});
  // Exact keys exclude the owner's identity, private ID and timestamp.
  const visible={ok:true,items:[{id:link,name,points,meters:route.meters}]};
  await shared(peer,'list',visible);
  await shared(peer,'get',visible);
  await expect(call(path,peer,modern),[],'private row while published');
  await shared(peer,'withdraw',denied);
  await shared(owner,'withdraw',empty);
  await shared(peer,'get',denied);
  await shared(peer,'list',empty);
  await shared(owner,'publish',denied);
  await shared(peer,'get',denied);
  await expect(call(path,owner,modern),[route],'source after withdrawal');
  console.log('[course-http] app length, private save and retry, scoped sharing, withdrawal and unchanged source verified');
}
