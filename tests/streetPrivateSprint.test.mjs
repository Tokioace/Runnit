import {test} from 'node:test'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {database} from '../server/street.mjs'
import {social} from '../server/social.mjs'
import {sprintRequest} from '../server/sprints.mjs'

async function direct(t,{crew=false,mode='duel',delay=120000}={}){
  const db=database()
  t.after(()=>db.close())
  for(const name of ['red','blue','other'])db.prepare('INSERT INTO users VALUES(?,?,?)').run(name,name,'synthetic')
  const call=(userId,action,data)=>social({db,userId,action:'social.'+action,data})
  const {id:room}=await call('red','create',crew?{title:'Team'}:{peer:'blue'})
  if(crew)await call('red','invite',{room,id:'blue'})
  await call('blue','accept',{room})
  const slot=Date.now()+delay
  const {id:post}=await call('red','send',{room,nonce:'challenge',kind:'plan',times:[slot,slot+30000],mode,distance:60})
  const plan={room,post,slot,peer:'blue'}
  const vote=(choice,user='blue')=>call(user,'vote',{room,post,choice})
  const query=(user,path,body={},method='POST',search='')=>sprintRequest(db,user,{path,method,body,search})
  const create=(extra={},user='red',path='rpc/street_private_duel')=>query(user,path,
    {host_user_id:user,target_distance_m:60,location:'POINT(1 1)',plan,...extra})
  const nearby=user=>query(user,'rpc/get_duels_nearby',{lng:1,lat:1})
  const join=(id,user='blue')=>query(user,'rpc/join_duel',{duel_id:id})
  return {db,query,call,plan,vote,create,join,nearby}
}

test('direct duel reminders use the same agreed slot for both runners, including a host without a vote',async t=>{
  const {call,plan,vote}=await direct(t)
  const inbox=id=>call(id,'inbox',{})
  assert.equal((await inbox('red')).next,undefined)
  await vote(1)
  for(const id of ['red','blue']){
    const {events,next}=await inbox(id)
    assert.equal(next?.time,plan.slot+30000)
    assert.equal(next.id,plan.post)
    assert.equal(next.privateDuel,true)
    assert.equal(next.agreed,true)
    assert.equal(next.voted,id==='blue')
    assert.deepEqual(events,[next])
  }
  assert.equal((await inbox('other')).events.length,0)
  await vote(0,'red')
  for(const id of ['red','blue'])assert.equal((await inbox(id)).next,undefined)
  await vote(0)
  assert.equal((await inbox('red')).next.time,plan.slot)
  await vote(-1)
  for(const id of ['red','blue'])assert.equal((await inbox(id)).events.length,0)
})

test('an agreed appointment stays reachable on the selected minute and until the exact private start cutoff',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {plan,call,vote,create}=await direct(t)
  await vote(1)
  const selected=plan.slot+30000
  t.mock.timers.setTime(selected)
  for(const user of ['red','blue']){
    const {events,next}=await call(user,'inbox')
    assert.equal(next?.id,plan.post)
    assert.equal(next.time,selected)
    assert.equal(next.startUntil,selected+3600000)
    assert.deepEqual(events,[next])
  }
  assert.deepEqual((await call('other','inbox')).events,[])
  await call('red','mute',{room:plan.room,muted:true})
  t.mock.timers.setTime(selected+3599999)
  assert.equal((await call('red','inbox')).next,undefined)
  assert.equal((await call('blue','inbox')).next.id,plan.post)
  t.mock.timers.setTime(selected+3600000)
  assert.deepEqual((await call('blue','inbox')).events,[])
  assert.throws(()=>create({plan:{...plan,slot:selected}}))
})

test('upcoming votes remain first, with the most recent past agreement as fallback',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {plan,call,vote}=await direct(t)
  await vote(0)
  const add=async offset=>{
    const {id:post}=await call('red','send',{room:plan.room,nonce:randomUUID(),kind:'plan',
      times:[plan.slot+offset],mode:'duel',distance:60})
    await call('blue','vote',{room:plan.room,post,choice:0})
    return post
  }
  const later=await add(60000)
  const future=await add(1800000)
  t.mock.timers.setTime(plan.slot+61000)
  const {events,next}=await call('blue','inbox')
  assert.equal(next.id,future)
  assert.deepEqual(events.map(e=>e.id),[future,later,plan.post])
  await call('red','cancel',{post:future,room:plan.room})
  assert.equal((await call('red','inbox')).next.id,later)
  await call('blue','vote',{room:plan.room,post:later,choice:-1})
  assert.equal((await call('red','inbox')).next.id,plan.post)
})

test('only agreed private appointments may remain after the scheduled time',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  for(const options of [{crew:true},{mode:'solo'},{}]){
    const {call,plan,vote}=await direct(t,options)
    if(options.crew||options.mode)await vote(0)
    t.mock.timers.setTime(plan.slot+30001)
    for(const id of ['red','blue'])assert.deepEqual((await call(id,'inbox')).events,[])
  }
})

test('a muted invitation stays in the schedule but does not resurface as the next private duel',async t=>{
  const {call,plan,vote}=await direct(t)
  await vote(0,'red')
  assert.equal((await call('red','inbox')).next,undefined)
  await vote(0)
  await call('red','mute',{room:plan.room,muted:true})
  const {events,next}=await call('red','inbox')
  assert.equal(next,undefined)
  assert.equal(events[0].agreed,true)
  assert.equal((await call('blue','inbox')).next.id,plan.post)
  await call('red','cancel',{post:plan.post,room:plan.room})
  assert.equal((await call('blue','inbox')).events.length,0)
})

test('crew and solo polls keep individual reminder choices',async t=>{
  for(const options of [{crew:true},{mode:'solo'}]){
    const {call,plan,vote}=await direct(t,options)
    await vote(1)
    const {next}=await call('blue','inbox')
    assert.equal(next.time,plan.slot+30000)
    assert.equal(next.privateDuel,undefined)
    assert.equal((await call('red','inbox')).next,undefined)
  }
})

test('a legacy direct plan with no stored mode cannot advertise a private reservation',async t=>{
  const {db,plan,vote,call,create}=await direct(t)
  db.prepare("UPDATE sr_posts SET body=json_remove(body,'$.mode') WHERE id=?").run(plan.post)
  await vote(0)
  assert.throws(()=>create())
  for(const id of ['red','blue']){
    const {events,next}=await call(id,'inbox')
    assert.equal(next,undefined)
    assert.equal(events.length,0)
    assert.equal((await call(id,'thread',{room:plan.room})).posts[0].id,plan.post)
  }
})

test('direct invitations require the exact author, peer, time, agreement and distance and fail closed',async t=>{
  const {create,vote,plan}=await direct(t)
  assert.throws(()=>create())
  await vote(0)
  assert.throws(()=>create({},'blue'))
  assert.throws(()=>create({},'other'))
  assert.throws(()=>create({},'red','duels'))
  for(const bad of [null,undefined,{...plan,room:'gone'},{...plan,post:0},{...plan,peer:'other'},{...plan,slot:plan.slot+1}]){
    assert.throws(()=>create({plan:bad}))
  }
  assert.throws(()=>create({target_distance_m:100}))
  await vote(1,'red')
  assert.throws(()=>create())
  await vote(0,'red')
  assert.equal(create().status,'open')
  assert.throws(()=>create())
})

test('only the invited runner can discover or accept a reserved sprint',async t=>{
  const {query,vote,create,nearby,join}=await direct(t)
  await vote(0)
  const {id}=create()
  assert.deepEqual(nearby('other'),[])
  assert.deepEqual(query('other','duels',{},'GET','?status=eq.open&select=id,location,expires_at'),[])
  assert.deepEqual(query('other','users',{},'GET','?id=eq.red'),[])
  assert.deepEqual(query('other','rpc/street_duel_feed',{open:[id],watch:id}).retired,[id])
  assert.throws(()=>join(id,'other'))
  assert.equal(nearby('blue')[0].id,id)
  const joined=join(id)
  assert.equal(joined.location,null)
  assert.equal(joined.status,'matched')
  assert.equal(joined.start_at,null)
  assert.equal(query('red','rpc/ready_for_duel',{p_duel_id:id}).start_at,null)
  assert.ok(query('blue','rpc/ready_for_duel',{p_duel_id:id}).start_at)
})

for(const reason of ['withdraw','reschedule','cancel','block','leave'])test('open private pin is erased on '+reason,async t=>{
  const {query,vote,call,create,plan,nearby,join,db}=await direct(t)
  await vote(0)
  const {id}=create()
  if(reason==='withdraw')await vote(-1)
  if(reason==='reschedule')await vote(1)
  if(reason==='cancel')await call('red','cancel',plan)
  if(reason==='block')await call('red','block',{id:'blue'})
  if(reason==='leave')await call('blue','leave',plan)
  const row=JSON.parse(db.prepare('SELECT payload FROM matches WHERE id=?').get(id).payload)
  assert.equal(row.location,null)
  assert.equal(row.status,'cancelled')
  assert.deepEqual(nearby('blue'),[])
  assert.throws(()=>join(id))
  assert.equal(query('red','rpc/street_duel_feed',{open:[],watch:id}).rows[0].status,'cancelled')
})

for(const opts of [{crew:true},{mode:'solo'},{delay:7200000}])test('no private sprint from '+JSON.stringify(opts),async t=>{
  const {create,vote}=await direct(t,opts)
  await vote(0)
  assert.throws(()=>create())
})

test('repeating a choice keeps the pin, changing it after a match leaves race abort with the runners',async t=>{
  const {vote,call,plan,create,join,nearby,query}=await direct(t)
  const {room,post}=plan
  await vote(0)
  const {id}=create()
  await vote(0)
  await vote(0,'red')
  assert.equal(nearby('blue')[0].id,id)
  assert.equal(join(id).invitation,undefined)
  await call('red','cancel',{room,post})
  assert.equal(query('red','rpc/abort_duel',{p_duel_id:id}).status,'abandoned')
})

test('private map navigation is scoped to the current pair and never encodes the room or post in the link',async()=>{
  const {readPlan}=await import('../src/street/privatePlan.ts')
  const link='?distance=60&private=1'
  const plan={room:'room',host:'a',peer:'b',name:'A',post:315,slot:Date.now(),distance:60}
  assert.equal(readPlan(link,{plan},'b'),plan)
  for(const [search,state,id] of [[link,null,'a'],[link,{plan},'c'],[link,{plan},''],
    [link+'&distance=75',{plan},'b'],[link+'&distance=60',{plan},'b'],[link+'&private=1',{plan},'b'],
    ['?distance=100&private=1',{plan},'b'],['?distance=60',{plan},'a'],[link,{plan:{...plan,post:0}},'b']]){
    assert.equal(readPlan(search,state,id),undefined)
  }
})
