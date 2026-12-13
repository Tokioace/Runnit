import {test} from 'node:test'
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
    ['?distance=100&private=1',{plan},'b'],['?distance=60',{plan},'a'],[link,{plan:{...plan,post:0}},'b']]){
    assert.equal(readPlan(search,state,id),undefined)
  }
})
