import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setImmediate as settle} from 'node:timers/promises'
import ts from 'typescript'
import {subscribeContactRefresh} from '../src/lib/contactRefresh.ts'
import {rivalLogin} from './helpers/rivalLogin.mjs'
import {crewInbox,decodeCrewInbox,decodeReceipts,receiptState} from '../src/db/chatReceipts.ts'
import {dismissChat,isChatDismissed,newCrewArrival} from '../src/lib/chatEntry.ts'
const uuid=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0')
const group={crew_id:uuid(4),revision:uuid(5),latest_us:1798560000000000,unread:2}
const packet={ok:true,crews:[group],delivery:[uuid(9)]}
const ok=data=>({status:200,data,error:null})
function login(n){
  const payload=Buffer.from(JSON.stringify({sub:uuid(1),session_id:uuid(n)})).toString('base64url')
  return {user:{id:uuid(1)},access_token:'test.'+payload+'.sig',expires_at:Math.floor(Date.now()/1000)+3600}
}
function fixture(){
  const active=login(2)
  const account=rivalLogin(active)
  const ctx={session:account.signal,userId:uuid(1),signal:new AbortController().signal}
  const f={calls:[],active,ctx,account,answer:ok(packet)}
  f.client={auth:{
    getSession:async()=>({data:{session:f.active},error:null}),
    getUser:async token=>{
      assert.equal(token,active.access_token)
      return {data:{user:active.user},error:null}
    },
  },rpc(name,args){
    assert.equal(name,'rival_crew_inbox')
    return {setHeader(key,bearer){
      assert.equal(key,'Authorization')
      assert.equal(bearer,'Bearer '+active.access_token)
      return {abortSignal(signal){
        f.calls.push({args,signal})
        return args.p_action==='list'?f.answer:ok({ok:true})
      }}
    }}
  }}
  return f
}

test('one recipient and original Crew audience have the same all-or-nothing transitions',()=>{
  assert.equal(receiptState(),'sent')
  for(let total=1;total<=11;total++){
    for(let delivered=0;delivered<=total;delivered++){
      for(let read=0;read<=delivered;read++){
        const row={id:11,total,delivered,read}
        const decoded=decodeReceipts({ok:true,statuses:[row]},[11],total>1)
        assert.equal(receiptState(decoded.get(11)),read===total?'read':delivered===total?'delivered':'sent')
      }
    }
  }
})
test('unverified counts, unrelated IDs, duplicate rows and identities are never shown',()=>{
  const row={id:11,total:2,delivered:1,read:0}
  const decode=(statuses,group=true)=>decodeReceipts({ok:true,statuses},[11,12],group)
  for(const bad of [{total:12},{total:0},{read:2},{id:19},{read:-1},{delivered:1.5},{delivered:3},
     {delivered:true},{read:'1'},{recipient:uuid(8)},{seen_at:12}]){
    assert.throws(()=>decode([{...row,...bad}]))
  }
  assert.throws(()=>decode([row,row]))
  assert.throws(()=>decode([row],false))
  assert.equal(decode([]).size,0)
})
test('opening the lobby confirms only opaque delivery tokens, never message text, IDs or reads',async()=>{
  const f=fixture()
  const counts=await crewInbox(f.client,f.ctx)
  assert.deepEqual(counts.get(group.crew_id),group)
  assert.deepEqual(f.calls.map(c=>c.args),[
    {p_user_id:uuid(1),p_action:'list',p_delivery:[]},
    {p_user_id:uuid(1),p_action:'delivered',p_delivery:[uuid(9)]},
  ])
  f.account.abort()
})
test('a late delivery challenge dies with the login even after signing into the same user',async()=>{
  const f=fixture()
  const hold=Promise.withResolvers()
  f.answer=hold.promise
  const result=crewInbox(f.client,f.ctx)
  await new Promise(resolve=>setImmediate(resolve))
  f.active=login(3)
  hold.resolve(ok(packet))
  await assert.rejects(result)
  assert.equal(f.calls.length,1)
  f.account.abort()
})
test('a server without the optional endpoint stays compatible without repeated probes',async()=>{
  const f=fixture()
  f.answer={status:404,data:null,error:{code:'PGRST202'}}
  assert.equal(await crewInbox(f.client,f.ctx),undefined)
  assert.equal(await crewInbox(f.client,f.ctx),undefined)
  assert.equal(f.calls.length,1)
  f.account.abort()
})

test('a missing Crew endpoint after a successful poll retires the old lobby and orb badge',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const f=fixture(),exports={}
  const window=Object.assign(new EventTarget(),{navigator:{onLine:true},setTimeout})
  const document=Object.assign(new EventTarget(),{visibilityState:'visible'})
  let snapshot
  const deps={
    react:{useState:()=>[undefined,next=>{snapshot=next}],useEffect:start=>t.after(start())},
    '../db/chatReceipts.ts':{crewInbox},'../lib/contactRefresh.ts':{subscribeContactRefresh},
    '../lib/supabaseClient.ts':{supabase:f.client},
  }
  const source=readFileSync(new URL('../src/hooks/useChatReceipts.ts',import.meta.url),'utf8')
  const load=new Function('exports','require','window','document',ts.transpileModule(source,{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
  }).outputText)
  load(exports,name=>deps[name],window,document)
  f.answer=ok({...packet,delivery:[]})
  exports.useCrewInbox(f.ctx.userId,f.ctx.session)
  await settle()
  assert.equal(snapshot.counts.get(group.crew_id).unread,2)
  f.answer={status:404,data:null,error:{code:'PGRST202'}}
  t.mock.timers.tick(12000)
  await settle()
  assert.equal(f.calls.length,2)
  assert.equal(snapshot,undefined)
  t.mock.timers.tick(60000)
  await settle()
  assert.equal(f.calls.length,2)
  f.account.abort()
})
test('tampered delivery tokens or crew counts cannot create an acknowledgement',async()=>{
  for(const bad of [{delivery:[uuid(3),uuid(3)]},{delivery:['secret']},{delivery:Array.from({length:101},(_,i)=>uuid(i))},
    {crews:[group,group]},{crews:[{...group,unread:-1}]},{crews:[{...group,text:'hidden'}]},{sender:uuid(2)}]){
    const f=fixture()
    f.answer=ok({...packet,...bad})
    assert.throws(()=>decodeCrewInbox(f.answer.data))
    await assert.rejects(crewInbox(f.client,f.ctx))
    assert.equal(f.calls.length,1)
    f.account.abort()
  }
})
test('unchanged Crew counts can wake a dismissed orb only for a newer message in the same login',()=>{
  const controller=new AbortController(),s=controller.signal
  assert.equal(newCrewArrival(s,100),false)
  dismissChat(s)
  for(const older of [undefined,0,45,100])assert.equal(newCrewArrival(s,older),false)
  assert.ok(isChatDismissed(s))
  assert.equal(newCrewArrival(s,101),true)
  assert.equal(isChatDismissed(s),false)
  assert.equal(newCrewArrival(new AbortController().signal,200),false)
  controller.abort()
  assert.equal(newCrewArrival(s,201),false)
})
