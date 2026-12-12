import test from 'node:test'
import assert from 'node:assert/strict'
import { database } from '../server/street.mjs'
import { routes } from '../server/routes.mjs'
import { sprintRequest,attachRun } from '../server/sprints.mjs'
import { atTime,routeTracker,lengthOf } from '../src/street/geometry.ts'

const path=[[0,0],[.001,0]]
const fix=(m,ms,accuracy=3)=>({point:[m/111195,0],ms,accuracy})
const series=Array.from({length:13},(_,i)=>fix(9.27*i,i*1000))
function accounts(t){
  const db=database()
  t.after(()=>db.close())
  for(const name of ['red','blue','other'])db.prepare('INSERT INTO users VALUES(?,?,?)').run(name,name,'synthetic')
  return db
}
test('route projection requires direction, near start, accepted samples and continuous timing',()=>{
  const results=series.map(routeTracker(path))
  assert.equal(results.at(-1).finished,true)
  assert.ok(Math.abs(atTime(results.at(-1).trace,1500)-13.905)<.01)
  assert.throws(()=>routeTracker(path.toReversed())(series[0]))
  for(const bad of [fix(10,3001),fix(20,0),fix(40,1000),fix(10,1000,25),fix(10,1000,NaN),{...fix(1,1000),point:[0,.003]}]){
    const apply=routeTracker(path);apply(series[0]);assert.throws(()=>apply(bad))
  }
  assert.throws(()=>[...series,fix(112,13000)].map(routeTracker(path)))
  assert.throws(()=>series.map(routeTracker([[0,0],[0,.001],[.001,.001],[.001,0]])))
  assert.ok(lengthOf(path)>111)
})
test('loop starts at A even when B is identical and cannot finish by standing still',()=>{
  const follow=routeTracker([...path,path[0]])
  for(let i=0;i<60;i++)assert.equal(follow(fix(0,1000*i)).finished,false)
})
test('private route ticket is single use, scoped, and discards raw observations on finish',t=>{
  const db=accounts(t)
  const call=(action,data,user='red')=>routes(db,user,'routes.'+action,data)
  const {id}=call('save',{name:'Test',public:true,points:path})
  const {id:ticket}=call('start',{id})
  const data={id,ticket,fixes:series,share:false}
  assert.throws(()=>call('finish',data))
  db.prepare('UPDATE starts SET created=created-12000').run()
  assert.throws(()=>call('finish',data,'other'))
  call('finish',data)
  assert.throws(()=>call('finish',data))
  assert.equal(call('detail',{id},'other').history.length,0)
  assert.equal(call('detail',{id}).history[0].points,undefined)
  const {history}=call('detail',{id,ghost:ticket})
  assert.equal(history.length,1)
  assert.deepEqual(Object.keys(history[0].points[0]),['m','ms'])
  const copy=call('save',{name:'Version',parent:id,points:path.toReversed()})
  assert.equal(call('detail',copy).history.length,0)
})
for(const distance of [50,60,100])test('local duel '+distance+' m requires two ready runners and complementary evidence',t=>{
  const db=accounts(t)
  const query=(user,path,body={},method='POST',search='')=>sprintRequest(db,user,{path,method,body,search})
  const host=n=>query('red','duels',{host_user_id:'red',target_distance_m:n,location:'POINT(1 1)'})[0]
  assert.throws(()=>host(75))
  const {id}=host(distance)
  assert.deepEqual(query('blue','users',{},'GET','?id=eq.other'),[])
  assert.throws(()=>host(distance))
  const run=(who,rpc,data={})=>query(who,'rpc/'+rpc,{p_duel_id:id,...data})
  run('blue','join_duel',{duel_id:id})
  assert.throws(()=>run('other','ready_for_duel'))
  assert.equal(run('red','ready_for_duel').start_at,null)
  const start=run('blue','ready_for_duel').start_at
  assert.ok(Date.parse(start)>Date.now())
  const ms=distance*160
  const finish=user=>run(user,'submit_duel_result',{p_time_ms:ms})
  assert.throws(()=>finish('blue'))
  db.prepare("UPDATE matches SET payload=json_set(payload,'$.start_at',?)").run(new Date(Date.now()-ms-1000).toISOString())
  finish('red');finish('blue');finish('red')
  assert.throws(()=>run('other','get_duel_results'))
  const check=()=>run('red','get_duel_results').map(r=>r.eligible)
  assert.deepEqual(check(),[0,0])
  const evidence={duelId:id,distance,ms,points:Array.from({length:9},(_,i)=>({ms:ms*i/8,m:distance*i/8}))}
  assert.throws(()=>attachRun(db,'other',evidence))
  attachRun(db,'red',evidence)
  attachRun(db,'blue',{...evidence,points:evidence.points.slice(1)})
  assert.deepEqual(check(),[0,0])
  attachRun(db,'blue',evidence)
  assert.deepEqual(check(),[1,1])
})

import {lobby} from '../server/routeLobby.mjs'
test('route version, server starts and validated in-memory route finishes', t=>{
  t.mock.timers.enable({apis:['Date'],now:1700000000000})
  const db=accounts(t)
  const points=[[0,0],[0,.00060]]
  const {id}=routes(db,'red','routes.save',{name:'Test',public:true,points})
  const request = lobby(db,'red','lobby.create',{routeId:id})
  const call=(user,action)=>lobby(db,user,'lobby.'+action,{lobby:request.lobby})
  call('blue','join');call('red','ready')
  const b=call('blue','ready'), a=call('red','status')
  t.mock.timers.tick(19000)
  const finish=(user,ticket,lobby,interval)=>routes(db,user,'routes.finish',{id,ticket,lobby,share:false,fixes:Array.from({length:9},(_,i)=>({point:[0,i*.000075],accuracy:1,ms:i*interval}))})
  assert.throws(()=>finish('red',a.ticket,'',1000))
  assert.throws(()=>finish('red',a.ticket,'wrong',1000))
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM runs').get().n,0)
  assert.equal(finish('red',a.ticket,request.lobby,1000).duel.state,'running')
  assert.equal(finish('blue',b.ticket,request.lobby,1100).duel.opponentMs,8000)
  assert.equal(call('red','status').opponentMs,8800)
  assert.equal(call('red','status').state,'completed')
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM starts').get().n,0)
})

import {review} from '../server/review.mjs'
test('result compares prior times, ignores later runs, excludes private rivals and checks caller',t=>{
  const db=accounts(t)
  const add=(id,name,ms,created,eligible)=>db.prepare("INSERT INTO runs(id,user_id,route_id,distance,ms,mode,created,eligible,points) VALUES(?,?,'route',100,?,'route',?,?,'[{},{}]')").run(id,name,ms,created,eligible)
  add('old','red',15300,1,1)
  add('public','blue',14100,2,1)
  add('private','other',12000,3,0)
  add('current','red',13000,4,1)
  add('later','red',12100,5,1)
  assert.deepEqual(review(db,'red',{id:'current'}),{complete:true,pb:15300,previous:2,rank:1})
  assert.throws(()=>review(db,'blue',{id:'current'}))
  assert.deepEqual(review(db,'other',{id:'private'}),{complete:true,pb:null})
})

test('two plausible endpoints cannot skip a hairpin between observations',()=>{
  const apply=routeTracker([[0,0],[.0001,0],[.0001,.00009],[0,.00009],[-.001,.00009]])
  apply(fix(0,0,1))
  assert.throws(()=>apply({point:[0,.00009],accuracy:1,ms:2800}),/Kurve/)
})

test('owners can withdraw a route or their own public ghost without erasing personal results',t=>{
  const db=accounts(t)
  const {id}=routes(db,'red','routes.save',{name:'Public route',points:path,public:true})
  const {id:ticket}=routes(db,'blue','routes.start',{id})
  db.prepare('UPDATE starts SET created=created-12000').run()
  routes(db,'blue','routes.finish',{id,ticket,fixes:series,share:true})
  assert.equal(routes(db,'red','routes.detail',{id,ghost:ticket}).history[0].points.length,series.length)
  assert.throws(()=>routes(db,'red','routes.unshare',{id,run:ticket}))
  routes(db,'blue','routes.unshare',{id,run:ticket})
  assert.throws(()=>routes(db,'red','routes.detail',{id,ghost:ticket}))
  assert.throws(()=>routes(db,'blue','routes.hide',{id}))
  const offer=lobby(db,'blue','lobby.create',{routeId:id})
  routes(db,'red','routes.hide',{id})
  assert.equal(lobby(db,'blue','lobby.status',offer).state,'aborted')
  assert.throws(()=>routes(db,'blue','routes.detail',{id}))
  assert.equal(db.prepare('SELECT user_id FROM runs WHERE id=?').get(ticket).user_id,'blue')
})
