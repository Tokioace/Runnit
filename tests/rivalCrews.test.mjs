import test from 'node:test';
import { rivalLogin } from './helpers/rivalLogin.mjs';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { isCurrentRivalContact, rivalContacts } from '../src/db/rivalContacts.ts';
import { rivalCrews, reportRivalCrew, RivalCrewsDenied, RivalCrewsUnavailable, validCrewTitle } from '../src/db/rivalCrews.ts';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const userId=id(1),peerId=id(2),other=id(3);
const peer={id:peerId,name:'Runner',state:'accepted',version:id(4)};
const person=(id,state)=>({id,name:'Runner',state});
const me=person(userId,'owner'),host=person(other,'owner'),guest=person(peerId,'invited');
const owned={id:id(5),title:'Street 🌃',revision:id(6),role:'owner',members:[me]};
const pending={...owned,revision:id(7),members:[me,guest]};
const received={...owned,id:id(8),revision:id(9),title:'Private Crew',role:'invited',members:[host]};
const joined={...received,revision:id(10),title:'Street 🌃',role:'member',members:[host,person(userId,'member')],can_report:true};
const hidden={...joined,can_report:false,title:'Private Crew'};
const create={action:'create',title:owned.title};
const reply=data=>({status:200,error:null,data});
const list=(...crews)=>reply({ok:true,crews});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const generic=error=>error.name==='Error' && !error.message.includes('private');
function login(session_id=id(11),sub=userId,rotation=0){
  const claims=Buffer.from(JSON.stringify({sub,session_id})).toString('base64url');
  return {user:{id:sub},access_token:'fixture.'+claims+'.'+rotation,refresh_token:'fixture',
    expires_at:Math.floor(Date.now()/1000)+3600};
}

function fixture(...crews){
  const auth=rivalLogin(login()),screen=new AbortController();
  const scope={userId,session:auth.signal,signal:screen.signal};
  const f={active:login(),auth,screen,scope,calls:[],answer:list(...crews),contacts:[peer]};
  f.client={
    auth:{
      getSession:async()=>({data:{session:f.active},error:null}),
      getUser:async token=>{
        assert.equal(token,f.active.access_token);
        return {data:{user:{id:userId}},error:null};
      },
    },
    rpc(name,args){
      return {setHeader(key,value){
        assert.equal(key,'Authorization');
        assert.equal(value,'Bearer '+f.active.access_token);
        return {abortSignal(signal){
          assert.ok(!signal.aborted);
          if(name==='rival_contacts')return reply({ok:true,contacts:f.contacts});
          assert.ok(name==='rival_crews' || name==='report_rival_crew');
          f.calls.push({name,args,signal});
          return f.answer;
        }};
      }};
    },
  };
  f.read=command=>rivalCrews(f.client,scope,command);
  f.report=(crew,reason)=>reportRivalCrew(f.client,scope,crew,reason);
  f.contact=async()=>(await rivalContacts(f.client,scope))[0];
  return f;
}

test('titles count Unicode code points, preserve emoji sequences and reject controls, bidi and outer whitespace',()=>{
  for(const good of ['A','Runnit 🏃🏾‍♀️','🌉'.repeat(48),'A'.repeat(48)])assert.equal(validCrewTitle(good),true);
  for(const bad of [null,1,{},'',' ','\tA','A ','\u00a0A','🌉'.repeat(49),'A'.repeat(49),
    ...[0,9,10,13,31,127,133,159,0x61c,0x200b,0x200e,0x200f,0x2028,0x2029,0x202e,0x2066,0x2069,
      0xd800,0xdfff,0xfeff].map(code=>'A'+String.fromCodePoint(code)+'B')])assert.equal(validCrewTitle(bad),false);
});

test('real SDK verifies each bearer and sends exactly seven fields for every action',async()=>{
  const {active,scope}=fixture(),calls=[],proofs=[];
  let response=list();
  const fetch=async(url,init)=>{
    const target=new URL(url);
    assert.equal(target.search,'');
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+active.access_token);
    if(init.method==='GET'){
      assert.equal(target.pathname,'/auth/v1/user');
      proofs.push('proof');
      return Response.json(active.user);
    }
    proofs.push('rpc');
    assert.equal(init.method,'POST');
    if(target.pathname==='/rest/v1/rpc/rival_contacts')return Response.json({ok:true,contacts:[peer]});
    assert.equal(target.pathname,'/rest/v1/rpc/rival_crews');
    calls.push(JSON.parse(init.body));
    return Response.json(response.data);
  };
  const client=createClient('https://crews.invalid','fixture',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(active),setItem:()=>{},removeItem:()=>{}}},
    global:{fetch},
  });
  const read=async(command,...rows)=>{
    response=list(...rows);
    const result=await rivalCrews(client,scope,command);
    assert.deepEqual(result,rows);
    assert.ok(Object.isFrozen(result) && result.every(row=>
      Object.isFrozen(row) && Object.isFrozen(row.members) && row.members.every(Object.isFrozen)));
    return result[0];
  };
  const [contact]=await rivalContacts(client,scope);
  await read();
  const input={...create};
  const creation=read(input,owned);
  input.title='private';
  let crew=await creation;
  crew=await read({action:'invite',crew,peer:contact},pending);
  const removed={...owned,revision:id(12)};
  crew=await read({action:'remove',crew,peerId},removed);
  await read({action:'disband',crew});
  crew=await read(undefined,received);
  await read({action:'decline',crew});
  const again={...received,revision:id(13)};
  crew=await read(undefined,again);
  crew=await read({action:'accept',crew},joined);
  await read({action:'leave',crew});
  const args=(p_action,crew,extra={})=>({p_user_id:userId,p_action,p_crew_id:crew?.id??null,
    p_revision:crew?.revision??null,p_title:null,p_peer_id:null,p_version:null,...extra});
  assert.deepEqual(calls,[args('list'),args('create',null,{p_title:owned.title}),
    args('invite',owned,{p_peer_id:peerId,p_version:peer.version}),args('remove',pending,{p_peer_id:peerId}),
    args('disband',removed),args('list'),args('decline',received),args('list'),args('accept',again),args('leave',joined)]);
  assert.deepEqual(proofs,Array(calls.length+1).fill(['proof','rpc']).flat());
});

test('only owners see pending invitations and every accepted view identifies the viewer and exactly one owner',async()=>{
  const f=fixture();
  for(const bad of [
    {...received,title:'Leaked name'},{...received,members:[host,guest]},{...received,members:[me]},{...received,members:[person(other,'member')]},
    {...joined,members:[...joined.members,guest]},{...joined,members:[host]},{...joined,members:[me]},
    {...joined,members:[host,person(userId,'invited')]},{...joined,members:[host,person(other,'member')]},
    {...owned,members:[host]},{...owned,members:[me,host]},{...owned,members:[me,me]},
    {...owned,members:[person(userId,'member')]},{...owned,members:[]},{...owned,members:null},
    {...owned,members:[me,{...guest,state:'admin'}]},{...owned,members:[me,{...guest,id:'bad'}]},
    {...owned,members:[me,{...guest,location:'private'}]},{...owned,members:[me,{...guest,name:42}]},
    {...owned,role:'admin'},{...owned,title:' private'},{...owned,location:'private'},
    {...owned,id:id(1).replace('4000','3000')},{...owned,revision:id(2).replace('8000','7000')},null,
  ]){
    f.answer=list({...received,id:id(81)},bad);
    await assert.rejects(f.read(),generic);
  }
  f.answer=list(owned,pending);
  await assert.rejects(f.read(),generic);
  f.answer=list({...owned,members:[me,...[null,'','bad@name',' Runner','X\u202eY','a'.repeat(25)]
    .map((name,i)=>({id:id(80+i),state:'member',name}))]});
  assert.ok((await f.read())[0].members.every(m=>m.name==='Runner'));
});

test('only members receive a mandatory boolean reporting decision and hidden titles must be exact',async()=>{
  const f=fixture(owned,hidden,{...received,id:id(14)});
  const rows=await f.read();
  assert.deepEqual(rows,[owned,hidden,{...received,id:id(14)}]);
  assert.ok(!('can_report' in rows[0]) && !('can_report' in rows[2]));
  assert.equal(rows[1].can_report,false);
  assert.ok(Object.isFrozen(rows[1]));
  const legacy={...joined};
  delete legacy.can_report;
  for(const bad of [legacy,{...legacy,title:'Private Crew'},{...joined,can_report:false},
    {...hidden,title:'Private crew'},{...hidden,can_report:null},{...hidden,can_report:0},
    {...joined,can_report:'true'},{...joined,can_report:1},{...joined,extra:'private'},
    ...[owned,received].flatMap(row=>[true,false,null].map(can_report=>({...row,can_report})))]){
    f.answer=list({...owned,id:id(16)},bad);
    await assert.rejects(f.read(),generic);
  }
  f.answer=list(received);
  const [invitation]=await f.read();
  f.answer=list(hidden);
  const [member]=await f.read({action:'accept',crew:invitation});
  assert.deepEqual(member,hidden);
  await assert.rejects(f.report(member,'spam'),generic);
  f.answer=list();
  assert.deepEqual(await f.read({action:'leave',crew:member}),[]);
});

test('real SDK reports exactly one current crew revision and reason without title, roster or separate block',async()=>{
  const {active,scope}=fixture(),calls=[];
  const fetch=async(url,init)=>{
    const target=new URL(url);
    assert.equal(target.search,'');
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+active.access_token);
    calls.push([init.method,target.pathname]);
    if(init.method==='GET')return Response.json(active.user);
    if(target.pathname==='/rest/v1/rpc/rival_crews')return Response.json(list(joined).data);
    assert.deepEqual(JSON.parse(init.body),{p_user_id:userId,p_crew_id:joined.id,
      p_revision:joined.revision,p_reason:'threat'});
    return Response.json(true);
  };
  const client=createClient('https://crews.invalid','fixture',{
    auth:{detectSessionInUrl:false,autoRefreshToken:false,persistSession:true,
      storage:{getItem:()=>JSON.stringify(active),setItem:()=>{},removeItem:()=>{}}},
    global:{fetch},
  });
  const [crew]=await rivalCrews(client,scope);
  assert.equal(await reportRivalCrew(client,scope,crew,'threat'),true);
  await assert.rejects(reportRivalCrew(client,scope,crew,'threat'),generic);
  assert.deepEqual(calls,[['GET','/auth/v1/user'],['POST','/rest/v1/rpc/rival_crews'],
    ['GET','/auth/v1/user'],['POST','/rest/v1/rpc/report_rival_crew']]);
});

test('an invitation, owner, hidden title, copied or stale member cannot authorize a report',async()=>{
  const f=fixture(joined,owned,{...received,id:id(19)},{...hidden,id:id(20)});
  const [stale]=await f.read();
  const [crew,owner,invitation,masked]=await f.read();
  for(const bad of [undefined,null,joined,stale,{...crew},owner,invitation,masked,{...masked,can_report:true}])
    await assert.rejects(f.report(bad,'spam'),generic);
  for(const reason of [undefined,null,'','Spam','spam ','private','constructor',{},['threat']])
    await assert.rejects(f.report(crew,reason),generic);
  await assert.rejects(f.read({action:'report',crew,reason:'abuse'}),generic);
  await assert.rejects(reportRivalCrew({...f.client},f.scope,crew,'abuse'),generic);
  await assert.rejects(reportRivalCrew(f.client,fixture().scope,crew,'abuse'),generic);
  await assert.rejects(reportRivalCrew(f.client,{...f.scope,userId:other},crew,'abuse'),generic);
  assert.equal(f.calls.length,2);
  f.answer=reply(false);
  assert.equal(await f.report(crew,'other'),false);
  await assert.rejects(f.report(crew,'other'),generic);
  await assert.rejects(f.read({action:'disband',crew:owner}),generic);
  await assert.rejects(f.read(create),generic);
  assert.deepEqual(f.calls.map(c=>c.name),['rival_crews','rival_crews','report_rival_crew']);
  f.answer=list({...joined,title:'Private Crew'});
  const [literal]=await f.read();
  f.answer=reply(true);
  assert.equal(await f.report(literal,'abuse'),true);
});

test('malformed or lost reports consume the snapshot and cannot be replayed',async()=>{
  for(const answer of [reply(null),reply(1),reply('true'),reply({ok:true}),reply([false]),
    {...reply(true),status:201},{...reply(false),error:{message:'private'}},
    {status:502,data:null,error:{message:'private'}},{status:404,data:null,error:{code:'PGRST202'}}]){
    const f=fixture(joined),[crew]=await f.read();
    f.answer=answer;
    await assert.rejects(f.report(crew,'spam'),generic);
    await assert.rejects(f.report(crew,'spam'),generic);
    await assert.rejects(f.read({action:'leave',crew}),generic);
    f.answer=list(joined);
    await f.read();
    await assert.rejects(f.report(crew,'spam'),generic);
    assert.deepEqual(f.calls.map(c=>c.name),['rival_crews','report_rival_crew','rival_crews']);
  }
});

test('reports reject login changes before dispatch and suppress late or simultaneous operations',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const event of ['login','proof','screen','auth','account','rotation','lost','timeout']){
    const f=fixture(joined),[crew]=await f.read(),late=Promise.withResolvers();
    if(event==='login')f.active=login(id(23));
    if(event==='proof')f.client.auth.getUser=async()=>({data:{user:{id:other}},error:null});
    f.answer=late.promise;
    const result=assert.rejects(f.report(crew,'abuse'),generic);
    await flush();
    if(event==='login' || event==='proof'){
      await result;
      assert.equal(f.calls.length,1);
      continue;
    }
    await assert.rejects(f.read(),generic);
    await assert.rejects(f.report(crew,'threat'),generic);
    await assert.rejects(f.read({action:'leave',crew}),generic);
    if(event==='auth' || event==='screen'){
      f[event].abort();
      assert.ok(f.calls[1].signal.aborted);
    }
    if(event==='account')f.active=login(id(24),other);
    if(event==='rotation')f.active=login(id(11),userId,1);
    if(event==='timeout'){
      t.mock.timers.tick(15001);
      await result;
      assert.ok(f.calls[1].signal.aborted);
    }
    if(event==='lost')late.reject(new Error('private'));
    else late.resolve(reply(true));
    await result;
    await flush();
    f.active=login();
    f.scope.signal=new AbortController().signal;
    await assert.rejects(f.report(crew,'abuse'),generic);
    assert.deepEqual(f.calls.map(c=>c.name),['rival_crews','report_rival_crew']);
  }
});

test('limits include pending invitations and the owner, but a full roster can still remove a member',async()=>{
  const full={...owned,members:[me,...Array.from({length:11},(_,i)=>person(id(20+i),i?'member':'invited'))]};
  const eight=Array.from({length:8},(_,i)=>({...received,id:id(50+i)}));
  const f=fixture(...eight);
  const rows=await f.read();
  assert.equal(rows.length,8);
  await assert.rejects(f.read(create),generic);
  f.answer=list(...eight,owned);
  await assert.rejects(f.read(),generic);
  f.answer=list({...full,members:[...full.members,guest]});
  await assert.rejects(f.read(),generic);
  f.answer=list(full);
  const [crew]=await f.read();
  await assert.rejects(f.read({action:'invite',crew,peer:await f.contact()}),generic);
  f.answer=list({...full,revision:id(60),members:full.members.slice(0,-1)});
  await f.read({action:'remove',crew,peerId:id(30)});
  assert.deepEqual(f.calls.map(c=>c.args.p_action),['list','list','list','list','remove']);
});

test('role violations, extra fields, self-removal, cloned and obsolete snapshots never dispatch',async()=>{
  const f=fixture(pending,received,{...joined,id:id(22)});
  await assert.rejects(f.read(create));
  const [old]=await f.read();
  const [crew,invitation,member]=await f.read();
  const contact=await f.contact();
  for(const command of [null,{}, {action:'list'}, {...create,title:' '},{...create,peerId},
    {action:'invite',crew,peer:contact},{action:'invite',crew:member,peer:contact},
    {action:'remove',crew,peerId:userId},{action:'remove',crew,peerId:other},
    {action:'remove',crew,peerId,version:peer.version},{action:'remove',crew:member,peerId:other},
    {action:'accept',crew},{action:'decline',crew:member},{action:'leave',crew:invitation},
    {action:'disband',crew:member},{action:'leave',crew},{action:'accept',crew:invitation,peerId},
    {action:'disband',crew:{...crew}},{action:'disband',crew:old},{action:'disband',crew:pending},
    {action:'unknown',crew}])await assert.rejects(f.read(command),generic);
  await assert.rejects(rivalCrews({...f.client},f.scope));
  await assert.rejects(rivalCrews(f.client,{...f.scope,userId:other}));
  await assert.rejects(rivalCrews(f.client,fixture().scope,{action:'disband',crew}));
  assert.equal(f.calls.length,2);
});

test('invitations require the exact latest accepted contact from the same client, session and login',async()=>{
  const f=fixture(owned),[crew]=await f.read();
  const invite=peer=>f.read({action:'invite',crew,peer});
  const old=await f.contact(),contact=await f.contact();
  const otherScope=fixture().scope;
  assert.equal(isCurrentRivalContact(f.client,f.scope,contact,f.active),true);
  assert.equal(isCurrentRivalContact(f.client,otherScope,contact),false);
  assert.equal(isCurrentRivalContact({...f.client},f.scope,contact),false);
  for(const invalid of [old,peer,{...contact},await fixture().contact(),(await rivalContacts(f.client,otherScope))[0]])
    await assert.rejects(invite(invalid),generic);
  for(const state of ['available','incoming','outgoing','blocked']){
    f.contacts=[{...peer,state}];
    const invalid=await f.contact();
    assert.equal(isCurrentRivalContact(f.client,f.scope,invalid),false);
    await assert.rejects(invite(invalid),generic);
  }
  f.contacts=[peer];
  const current=await f.contact();
  assert.equal(isCurrentRivalContact(f.client,f.scope,current,login(id(62))),false);
  assert.equal(isCurrentRivalContact(f.client,f.scope,current,f.active),false);
  await assert.rejects(invite(current),generic);
  assert.equal(f.calls.length,1);
});

test('a changed contact during verification or while the response is in flight retires the invitation',async()=>{
  for(const stage of ['proof','rpc']){
    const f=fixture(owned),[crew]=await f.read(),contact=await f.contact();
    const late=Promise.withResolvers(),proof=f.client.auth.getUser;
    if(stage==='proof')f.client.auth.getUser=()=>late.promise;
    else f.answer=late.promise;
    const command={action:'invite',crew,peer:contact};
    const operation=assert.rejects(f.read(command),generic);
    await flush();
    f.client.auth.getUser=proof;
    await f.contact();
    late.resolve(stage==='proof'?{data:{user:{id:userId}},error:null}:list(pending));
    await operation;
    await assert.rejects(f.read({...command,peer:await f.contact()}),generic);
    assert.equal(f.calls.length,stage==='proof'?1:2);
  }
});

test('a write needs a matching state transition, including a changed revision and an unchanged owner',async()=>{
  for(const [before,action,after] of [
    [owned,'create',owned],[received,'create',{...owned,title:'Other'}],[received,'create',pending],
    [pending,'remove',pending],[pending,'remove',{...owned,revision:pending.revision}],
    [owned,'invite',{...pending,revision:owned.revision}],[owned,'invite',{...pending,members:[me,person(peerId,'member')]}],
    [owned,'invite',{...pending,members:[me,person(other,'invited')]}],
    [received,'accept',{...joined,members:[person(peerId,'owner'),person(userId,'member')]}],
    [received,'accept',{...joined,revision:received.revision}],[received,'accept',received],
    [joined,'leave',joined],[received,'decline',received],[owned,'disband',owned],
  ]){
    const f=fixture(before),[crew]=await f.read();
    const command=action==='invite'?{action,crew,peer:await f.contact()}:
      action==='remove'?{action,crew,peerId}:action==='create'?create:{action,crew};
    f.answer=list(after);
    await assert.rejects(f.read(command),generic);
    await assert.rejects(f.read(command),generic);
    assert.equal(f.calls.length,2);
  }
});

test('only an exact denial or missing RPC is classified, all ambiguous responses are redacted',async()=>{
  const f=fixture();
  f.answer=reply({ok:false});
  await assert.rejects(f.read(),RivalCrewsDenied);
  const missing={status:404,data:null,error:{code:'PGRST202',
    message:'Could not find the function public.rival_crews(p_action, p_crew_id, p_peer_id, p_revision, p_title, p_user_id, p_version) in the schema cache'}};
  f.answer=missing;
  await assert.rejects(f.read(),RivalCrewsUnavailable);
  for(const data of [null,[],{},true,{ok:1,crews:[]},{ok:true},{ok:false,crews:[]},
    {ok:true,crews:{}},{ok:true,crews:[],extra:'private'}]){
    f.answer=reply(data);
    await assert.rejects(f.read(),generic);
  }
  for(const bad of [{...missing,status:401},{...missing,error:{code:'PGRST202',message:'private'}},
    {...list(),status:206},{...list(),error:{message:'private'}}]){
    f.answer=bad;
    await assert.rejects(f.read(),generic);
  }
});

test('expired, mismatched, unverified and rotated bearers cannot dispatch an unverified command',async()=>{
  for(const active of [null,login(id(23)),login(id(11),other),{...login(),expires_at:0},{...login(),access_token:'private'}]){
    const f=fixture();
    f.active=active;
    await assert.rejects(f.read(),generic);
    assert.equal(f.calls.length,0);
  }
  for(const event of ['user','token','error']){
    const f=fixture();
    await f.read();
    f.client.auth.getUser=async()=>{
      if(event==='token')f.active=login(id(11),userId,1);
      return {data:{user:{id:event==='user'?other:userId}},error:event==='error'?{message:'private'}:null};
    };
    await assert.rejects(f.read(create),generic);
    assert.equal(f.calls.length,1);
  }
  const f=fixture();
  await f.read();
  f.active=login(id(11),userId,1);
  f.answer=list(owned);
  assert.deepEqual(await f.read(create),[owned]);
});

test('retired screens, replaced accounts and delayed results cannot confirm or repeat a creation',async()=>{
  for(const event of ['screen','auth','login','account','token','gateway']){
    const f=fixture(),late=Promise.withResolvers();
    await f.read();
    f.answer=late.promise;
    const result=assert.rejects(f.read(create),generic);
    await flush();
    await assert.rejects(f.read(),generic);
    if(event==='login')f.active=login(id(20));
    if(event==='account')f.active=login(id(21),other);
    if(event==='token')f.active=login(id(11),userId,1);
    if(event==='auth' || event==='screen'){
      f[event].abort();
      assert.ok(f.calls[1].signal.aborted);
    }
    late.resolve(event==='gateway'?{status:502,data:null,error:{message:'private'}}:list(owned));
    await result;
    f.active=login();
    f.scope.signal=new AbortController().signal;
    await assert.rejects(f.read(create),generic);
    if(['auth','login','account'].includes(event))await assert.rejects(f.read(),generic);
    assert.equal(f.calls.length,2);
  }
});

test('a stalled identity proof or write times out without replay, even if the transport ignores abort',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const stage of ['proof','rpc']){
    const f=fixture(),late=Promise.withResolvers();
    await f.read();
    const proof=f.client.auth.getUser;
    if(stage==='proof')f.client.auth.getUser=()=>late.promise;
    else f.answer=late.promise;
    const operation=assert.rejects(f.read(create),generic);
    await flush();
    t.mock.timers.tick(15001);
    await operation;
    if(stage==='rpc')assert.ok(f.calls[1].signal.aborted);
    await assert.rejects(f.read(create),generic);
    f.client.auth.getUser=proof;
    f.answer=list();
    await f.read();
    late.resolve(stage==='proof'?{data:{user:{id:userId}},error:null}:list(owned));
    await flush();
    assert.deepEqual(f.calls.map(c=>c.args.p_action),stage==='proof'?['list','list']:['list','create','list']);
  }
});
