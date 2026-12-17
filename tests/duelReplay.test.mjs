import test from 'node:test'
import assert from 'node:assert/strict'
import {duelReplay} from '../src/db/duelReplay.ts'

import {createAuthSessionLifetime} from '../src/lib/authSessionLifetime.ts'

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const userId=uuid(1),duelId=uuid(2)
const snapshot=n=>({
  user:{id:userId},expires_at:Date.now()/1000+600,
  access_token:'test.'+Buffer.from(JSON.stringify({sub:userId,session_id:uuid(n)})).toString('base64url')+'.fixture'
})
const run=(timeMs,m=42)=>({timeMs,points:[{ms:0,m:0},{ms:2000,m:16},{ms:4600,m},{ms:timeMs,m:60}]})
const result=state=>({state,mine:null,peer:null})
const ready=()=>({state:'ready',mine:run(6800),peer:run(7300),remainingMs:580000})
function fixture(){
  const lifetime=createAuthSessionLifetime(),view=new AbortController()
  const login={signal:lifetime.update(snapshot(10)),abort:()=>lifetime.close()}
  const scope={session:login.signal,signal:view.signal,userId,duelId,distance:60,ms:6800,opponentMs:7300,run:run(6800)}
  const calls=[]
  const mock={session:snapshot(10),reply:result('available'),calls,login,view,scope}
  mock.client={
    auth:{
      async getSession(){return {data:{session:mock.session},error:null}},
      async getUser(token){assert.equal(token,mock.session.access_token);return {data:{user:mock.session.user},error:null}},
    },
    rpc(name,body){
      assert.equal(name,'duel_replay')
      calls.push(body)
      return {setHeader(key,value){
        assert.equal(key,'Authorization')
        assert.equal(value,'Bearer '+mock.session.access_token)
        return {async abortSignal(signal){
          mock.onSend?.(signal)
          return mock.transport??{data:await mock.reply,status:200,error:null}
        }}
      }}
    },
  }
  mock.call=action=>duelReplay(mock.client,scope,action)
  return mock
}

test('only a deliberate share sends the runner’s allowlisted progress',async()=>{
  const f=fixture()
  for(const [action,state] of [['status','available'],['share','waiting'],['status','ready'],['take','ready'],['revoke','closed']]){
    f.reply=action==='take'?ready():result(state)
    const response=await f.call(action)
    if(action==='take'){
      assert.ok(response.remainingMs>0&&response.remainingMs<=f.reply.remainingMs)
      assert.deepEqual({...response,remainingMs:f.reply.remainingMs},f.reply)
    }else assert.deepEqual(response,f.reply)
    assert.deepEqual(f.calls.at(-1),{p_duel_id:duelId,p_user_id:userId,p_action:action,p_run:action==='share'?f.scope.run:null})
    if(action==='take')assert.notEqual(response.peer.points,f.reply.peer.points)
  }
})

test('invalid local traces and unrelated metadata never reach a share request',async()=>{
  for(const change of [
    s=>s.distance=75,s=>s.run.timeMs++,s=>s.run.points[1].m=60,
    s=>s.run.points[1].latitude=12,s=>s.run.name='extra',s=>s.run.points[2].ms=5100,
    s=>s.run=null,s=>s.duelId='',s=>s.userId=uuid(3),
  ]){
    const f=fixture()
    change(f.scope)
    await assert.rejects(f.call('share'))
    assert.equal(f.calls.length,0)
  }
})

test('a take must agree with the local intermediate points and both confirmed times',async()=>{
  for(const change of [
    r=>r.mine=run(6800,41),r=>r.peer=run(7301),r=>r.peer.points[2].m=60,
    r=>r.mine=null,r=>r.peer.points[2].longitude=42,r=>r.state='waiting',r=>r.extra=true,
  ]){
    const f=fixture()
    f.reply=ready()
    change(f.reply)
    await assert.rejects(f.call('take'))
  }
  for(const action of ['status','share','revoke']){
    const f=fixture()
    f.reply=ready()
    await assert.rejects(f.call(action))
  }
})

test('same account under another login cannot reuse an open comparison',async()=>{
  const f=fixture()
  await f.call('status')
  f.session=snapshot(11)
  await assert.rejects(f.call('share'))
  assert.equal(f.calls.length,1)
  const g=fixture()
  g.reply=ready()
  g.onSend=()=>{g.session=snapshot(12)}
  await assert.rejects(g.call('take'))
})

test('view or login cancellation retires even a transport ignoring abort',async()=>{
  for(const key of ['login','view']){
    const f=fixture()
    f.reply=new Promise(()=>{})
    f.onSend=signal=>{
      f[key].abort()
      assert.ok(signal.aborted)
    }
    await assert.rejects(f.call('take'))
    await assert.rejects(f.call('status'))
    assert.equal(f.calls.length,1)
  }
})

test('the first share cannot attach to a replacement session while Auth notifications are pending',async()=>{
  for(const key of ['session','signal']){
    const f=fixture()
    if(key==='session')f.session=snapshot(22)
    else f.scope.session=new AbortController().signal
    f.reply=result('waiting')
    await assert.rejects(f.call('share'))
    assert.equal(f.calls.length,0)
  }
})

test('only a bounded server lifetime can release the second lane',async()=>{
  for(const ttl of [0,600001,1.5,'10000',null,undefined]){
    const f=fixture()
    f.reply=ready()
    if(ttl===undefined)delete f.reply.remainingMs
    else f.reply.remainingMs=ttl
    await assert.rejects(f.call('take'))
  }
})

test('round trip time counts against the remaining display time',async t=>{
  let now=1000
  t.mock.method(performance,'now',()=>now)
  for(const elapsed of [84.5,300,340]){
    const f=fixture()
    f.reply={...ready(),remainingMs:300}
    f.onSend=()=>{now+=elapsed}
    const response=await f.call('take')
    if(elapsed>=300)assert.deepEqual(response,result('closed'))
    else assert.equal(response.remainingMs,215)
  }
})

test('only an exact missing replay status RPC is unavailable, never a successful withdrawal',async()=>{
  const error={code:'PGRST202',message:'Could not find the function public.duel_replay(p_action, p_duel_id, p_run, p_user_id) in the schema cache'}
  const f=fixture()
  f.transport={status:404,error,data:null}
  assert.deepEqual(await f.call('status'),result('unavailable'))
  assert.equal(f.calls[0].p_run,null)
  for(const action of ['share','take','revoke'])await assert.rejects(f.call(action))
  for(const transport of [
    {status:500,error,data:null},{status:404,error:{...error,code:'PGRST203'},data:null},
    {status:404,error:{...error,message:error.message.replace('duel_replay','other')},data:null},
    {status:404,error,data:result('closed')},{status:200,error:null,data:result('unavailable')},
  ]){
    f.transport=transport
    await assert.rejects(f.call('status'))
  }
})
