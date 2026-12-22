// Called only by qa-sprint-http.mjs on the disposable, upgraded 951 clone.
import {isDeepStrictEqual as same} from 'node:util';
import {lengthOf} from '../src/street/geometry.ts';

export async function checkCourses({call,check,modern,owner,peer,ownerId,stale}){
  // Match the A → B path with an intermediate point in qa-shared-courses.mjs.
  const course='30000000-0000-4000-8000-000000000001';
  const link='40000000-0000-4000-8000-000000000001';
  const name='Aero Park', points=[[0,10],[0,10.002],[0.002,10.002]];
  const save={p_user_id:ownerId,p_id:course,p_name:name,p_points:points,p_parent_id:null};
  const fields='id,user_id,name,points,meters,parent_id,created_at';
  const path='/private_courses?select='+fields+'&user_id=eq.'+ownerId+'&id=eq.'+course;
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
  await expect(rpc(owner,'save_private_course',save),course,'save');
  await expect(rpc(owner,'save_private_course',save),course,'retry');
  const {status,data}=await call(path,owner,modern);
  check(status===200&&Array.isArray(data)&&data.length===1,'private course read');
  const route=data[0];
  check(route.user_id===ownerId&&route.id===course&&route.name===name&&route.parent_id===null&&
    same(route.points,points)&&Number.isFinite(Date.parse(route.created_at))&&Number.isFinite(route.meters)&&
    Math.abs(route.meters-lengthOf(points))<0.00001,'course geometry and app length');
  await expect(call(path,peer,modern),[],'peer before sharing');
  await expect(call(path,stale,modern),[],'unregistered session');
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
