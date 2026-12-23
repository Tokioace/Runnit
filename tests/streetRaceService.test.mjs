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
test('a shared outbound and return line cannot switch legs before the turn',()=>{
  const line=[fix(0).point,fix(100).point,fix(0).point]
  const follow=routeTracker(line)
  for(let m=0;m<=200;m+=5){
    const result=follow(fix(100-Math.abs(100-m),m*200))
    assert.ok(Math.abs(result.m-m)<.001,`expected ${m} m but got ${result.m}`)
    assert.equal(result.finished,m===200)
  }
  const short=routeTracker(line)
  for(let m=0;m<=90;m+=5)short(fix(m,m*200))
  assert.throws(()=>short(fix(85,19000)),/Strecke verlassen|Kurve/)
})
test('a possible return cannot borrow GPS accuracy to skip a turn or cover an impossible second step',()=>{
  const line=[0,50,100,0].map(m=>fix(m).point)
  for(const [accuracy,approach,back] of [
    [1,[90,94,94],83], // Reachable in time, but the bend is outside the 5 m corridor.
    [3,[90,93,93],83], // 14 m around the turn in one second.
    [15,[89,89,89],73], // A long wait does not accumulate distance.
    [3,[90,95,95],82], // 10 m around the turn, then 13 m in one second.
  ]){
    const follow=routeTracker(line)
    let ms=0
    for(const m of [0,10,20,30,40,50,60,70,80,...approach]){
      follow(fix(m,ms,accuracy))
      ms+=1000
    }
    assert.throws(()=>follow(fix(back,ms,accuracy)),/Strecke verlassen|Kurve/)
  }
})
test('short steps retrace the line only after reaching each turn, even with multiple overlapping legs',()=>{
  const line=[0,50,45,100].map(m=>fix(m).point)
  const follow=routeTracker(line)
  let ms=0
  function check(position,expected){
    const result=follow(fix(position,ms,15))
    assert.ok(Math.abs(result.m-expected)<.001,`at ${position} m expected ${expected} m but got ${result.m}`)
    ms+=500
  }
  for(let m=0;m<=50;m++)check(m,m)
  check(50,50)
  for(let back=1;back<=4;back++)check(50-back,50+back)
  check(47,54) // Neither the missed turn at 45 nor the final leg can be assumed.
  check(45,55)
  for(let m=46;m<=60;m++)check(m,m+10)
  const early=routeTracker([0,50,0].map(m=>fix(m).point))
  for(let m=0;m<50;m++)early(fix(m,m*500,15))
  assert.ok(Math.abs(early(fix(48,25000,15)).m-49)<.001)
})
test('a later crossing cannot replace a retraced leg and skip an unobserved bend',()=>{
  const p=(x,y)=>[x/111195,y/111195]
  const follow=routeTracker([p(0,0),p(50,0),p(45,5),p(45,-25)])
  for(let m=0;m<=50;m+=5)follow(fix(m,m*200,15))
  const last=follow({point:p(47,3),ms:11000,accuracy:15})
  const crossing=follow({point:p(45,0),ms:12000,accuracy:15})
  assert.equal(crossing.m,last.m)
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
  const evidence={duelId:id,distance,ms,points:Array.from({length:9},(_,i)=>({ms:ms*i/8,m:distance*i/8}))}
  const check=(viewer,complete)=>{
    const rows=run(viewer,'get_duel_results')
    for(const row of rows){
      assert.equal('points' in row || 'trace' in row,false)
      assert.equal('trace_complete' in row,row.user_id===viewer)
      if(row.user_id===viewer)assert.equal(row.trace_complete,complete)
    }
    return rows.map(r=>r.eligible)
  }
  finish('red')
  assert.throws(()=>run('other','get_duel_results'))
  assert.deepEqual(check('red',false),[0])
  assert.throws(()=>attachRun(db,'other',evidence))
  assert.equal(attachRun(db,'red',evidence).complete,true)
  assert.deepEqual(check('red',true),[0])
  assert.deepEqual(check('blue'),[0])
  // Recover a dropped acknowledgment before the other time has arrived.
  finish('red')
  assert.equal(attachRun(db,'red',{...evidence,points:[]}).complete,true)
  assert.deepEqual(check('red',true),[0])
  finish('blue');finish('red')
  assert.deepEqual(check('red',true),[0,0])
  assert.equal(attachRun(db,'blue',{...evidence,points:evidence.points.slice(1)}).complete,false)
  assert.deepEqual(check('blue',false),[0,0])
  assert.equal(attachRun(db,'blue',evidence).complete,true)
  assert.deepEqual(check('blue',true),[1,1])
  assert.deepEqual(check('red',true),[1,1])
})

test('a duplicate Street finish cannot confirm, overwrite or award malformed stored evidence',t=>{
  const db=accounts(t)
  const match={id:'race',host_user_id:'red',challenger_user_id:'blue',target_distance_m:60,status:'completed'}
  db.prepare('INSERT INTO matches VALUES(?,?)').run(match.id,JSON.stringify(match))
  db.exec("INSERT INTO runs(id,user_id,duel_id,mode,ms,distance,eligible) VALUES('run','red','race','duel',8000,60,0)")
  const points=Array.from({length:5},(_,i)=>({ms:i*2000,m:i*15}))
  const evidence={duelId:'race',distance:60,ms:8000,points}
  const receipt=()=>sprintRequest(db,'red',{path:'rpc/get_duel_results',body:{p_duel_id:'race'}})[0].trace_complete
  const damaged=['{broken','[]','[{},{}]',JSON.stringify(points.slice(1)),JSON.stringify(points.slice(0,-1)),
    JSON.stringify(points.with(1,null)),JSON.stringify(points.with(1,{ms:100,m:3})),JSON.stringify(points.with(2,{ms:4000,m:-1}))]
  for(const trace of damaged){
    db.prepare('UPDATE runs SET points=?').run(trace)
    assert.equal(receipt(),false)
    assert.equal(attachRun(db,'red',evidence).complete,false)
    assert.equal(db.prepare('SELECT points FROM runs').get().points,trace)
  }
  db.exec('UPDATE runs SET points=NULL')
  assert.throws(()=>attachRun(db,'red',{...evidence,ms:9000}))
  assert.equal(receipt(),false)
  assert.equal(attachRun(db,'red',evidence).complete,true)
  assert.equal(attachRun(db,'red',{...evidence,points:points.with(1,{ms:2000,m:17})}).complete,true)
  assert.deepEqual(JSON.parse(db.prepare('SELECT points FROM runs').get().points),points)
  assert.equal(receipt(),true)

  db.exec("INSERT INTO runs(id,user_id,duel_id,mode,ms,distance,eligible) VALUES('peer','blue','race','duel',8000,60,0)")
  const eligible=()=>db.prepare('SELECT SUM(eligible) AS n FROM runs').get().n
  for(const trace of damaged){
    db.prepare("UPDATE runs SET points=? WHERE user_id='blue'").run(trace)
    assert.deepEqual(attachRun(db,'red',evidence),{ok:true,complete:true})
    assert.equal(eligible(),0)
  }
  db.exec(`UPDATE runs SET points=NULL WHERE user_id='blue';
    UPDATE matches SET payload=json_set(payload,'$.status','matched')`)
  assert.equal(attachRun(db,'blue',evidence).complete,true)
  assert.equal(eligible(),0)
  db.exec("UPDATE matches SET payload=json_set(payload,'$.status','completed')")
  assert.equal(attachRun(db,'blue',evidence).complete,true)
  assert.equal(eligible(),2)
})

const feed=(db,user,open=[],watch)=>sprintRequest(db,user,{path:'rpc/street_duel_feed',method:'POST',body:{open,watch}})
const emptyKey='4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' // SHA-256 of []
const offer=(db,user)=>sprintRequest(db,user,{path:'duels',method:'POST',
  body:{host_user_id:user,target_distance_m:60,location:'POINT(1 1)'}})[0]
test('street feed retires unseen IDs alike and sends only a participant their watched final state',t=>{
  const db=accounts(t)
  const {id}=offer(db,'red')
  const {offersKey}=feed(db,'other')
  assert.match(offersKey,/^[a-f0-9]{64}$/)
  assert.notEqual(offersKey,emptyKey)
  assert.deepEqual(feed(db,'other',[id],id),{rows:[],retired:[],offersKey})
  assert.equal(feed(db,'red').offersKey,emptyKey)
  sprintRequest(db,'blue',{path:'rpc/join_duel',method:'POST',body:{duel_id:id}})
  const missing={rows:[],retired:[id,'unknown'],offersKey:emptyKey}
  assert.deepEqual(feed(db,'other',[id,id,'unknown'],id),missing)
  const joined=feed(db,'blue',[id])
  assert.deepEqual(joined.retired,[])
  assert.equal(joined.rows[0].status,'matched')
  assert.equal(joined.rows[0].location,null)
  sprintRequest(db,'blue',{path:'rpc/abort_duel',method:'POST',body:{p_duel_id:id}})
  assert.deepEqual(feed(db,'other',[id,'unknown'],id),missing)
  for(const user of ['blue','red']){
    assert.equal(feed(db,user,[],id).rows[0].status,'abandoned')
    assert.deepEqual(feed(db,user),{rows:[],retired:[],offersKey:emptyKey})
  }
  const second=offer(db,'red')
  for(const pair of [['red','blue'],['blue','red']]){
    db.prepare('INSERT INTO sr_blocks VALUES(?,?)').run(...pair)
    assert.deepEqual(feed(db,'blue',[second.id],second.id),{rows:[],retired:[second.id],offersKey:emptyKey})
    assert.deepEqual(sprintRequest(db,'blue',{path:'users',search:'?id=eq.red'}),[])
    db.exec('DELETE FROM sr_blocks')
    assert.notEqual(feed(db,'blue').offersKey,emptyKey)
  }
  const cancelled=sprintRequest(db,'red',{path:'duels',method:'PATCH',
    search:'?id=eq.'+second.id+'&host_user_id=eq.red&status=eq.open&challenger_user_id=is.null',
    body:{status:'cancelled'}})
  assert.deepEqual(feed(db,'red',[],second.id).rows,cancelled)
  assert.deepEqual(feed(db,'other',[second.id]),{rows:[],retired:[second.id],offersKey:emptyKey})
})

test('feed protects own races and signals changes beyond the first 500 offers without listing any of them',t=>{
  const db=accounts(t), mine=offer(db,'red')
  const add=db.prepare('INSERT INTO matches VALUES(?,?)')
  add.run('prior',JSON.stringify({...mine,id:'prior',status:'completed',location:null,challenger_user_id:'blue'}))
  for(let i=0;i<502;i++)add.run('event-'+i,JSON.stringify({...mine,id:'event-'+i,host_user_id:'runner-'+i}))
  const result=feed(db,'red',['event-0','event-501','missing'],'prior')
  assert.deepEqual(result.rows.map(d=>d.id),[mine.id,'prior'])
  assert.deepEqual(result.retired,['missing'])
  assert.deepEqual(feed(db,'red',[],mine.id),{rows:[mine],retired:[],offersKey:result.offersKey})
  db.exec("DELETE FROM matches WHERE id='event-0'")
  const subset=feed(db,'red',['event-0','event-501'])
  assert.notEqual(subset.offersKey,result.offersKey)
  assert.deepEqual(subset.retired,['event-0'])
  add.run('event-0',JSON.stringify({...mine,id:'event-0',host_user_id:'runner-0'}))
  assert.equal(feed(db,'red').offersKey,result.offersKey,'row order does not change the set of offers')
  assert.throws(()=>feed(db,'red',Array(501).fill('unknown')))
  assert.throws(()=>feed(db,'red',[null]))
  assert.throws(()=>feed(db,'red',[],{}))
  assert.throws(()=>feed(db,null))
})

test('only nearby discovery returns foreign offers, wide map pins omit identities and unrestricted reads are private',t=>{
  const db=accounts(t), remote=offer(db,'red')
  const near=sprintRequest(db,'blue',{path:'duels',method:'POST',
    body:{host_user_id:'blue',target_distance_m:100,location:'POINT(0 0)'}})[0]
  const read=(search,path='duels')=>sprintRequest(db,'other',{path,search})
  const nearby=(lat,lng)=>sprintRequest(db,'other',{path:'rpc/get_duels_nearby',method:'POST',body:{lat,lng,radius_km:999}})
  assert.deepEqual(nearby(0,0),[near])
  assert.deepEqual(nearby(1,1),[remote])
  assert.throws(()=>nearby(null,null))
  assert.throws(()=>nearby(91,360))
  assert.deepEqual(read('?id=in.(blue)','users').map(r=>r.username),['blue'])
  assert.deepEqual(read('?id=gt.0','users'),[])
  const region='?select=id%2Clocation%2Cexpires_at&status=eq.open&expires_at=gt.2000-01-01T00:00:00.000Z&limit=500'
  const pin=({id,location,expires_at})=>({id,location,expires_at})
  assert.deepEqual(read(region),[pin(near),pin(remote)])
  for(const query of ['','?status=eq.open','?id=eq.'+remote.id,region+'&host_user_id=eq.red',
    '?select=id,location,expires_at,host_user_id&status=eq.open']){
    assert.deepEqual(read(query),[])
  }
  assert.deepEqual(sprintRequest(db,'red',{path:'duels'}),[remote])
  assert.deepEqual(sprintRequest(db,'blue',{path:'duels',search:'?host_user_id=eq.blue&status=eq.open'}),[near])
  db.prepare('INSERT INTO sr_blocks VALUES(?,?)').run('blue','other')
  assert.deepEqual(read(region),[pin(remote)])
  assert.deepEqual(nearby(0,0),[])
  assert.deepEqual(read('?id=eq.blue','users'),[])
})

test('a narrow poll still expires every stale offer and match without exposing their locations',t=>{
  t.mock.timers.enable({apis:['Date'],now:1700000000000})
  const db=accounts(t), mine=offer(db,'red')
  sprintRequest(db,'blue',{path:'rpc/join_duel',method:'POST',body:{duel_id:mine.id}})
  const theirs=offer(db,'other')
  t.mock.timers.tick(14400000)
  const result=feed(db,'red',[theirs.id],mine.id)
  assert.deepEqual(result.retired,[theirs.id])
  assert.deepEqual(result.rows.map(d=>[d.id,d.status,d.location]),[[mine.id,'abandoned',null]])
  const stored=JSON.parse(db.prepare('SELECT payload FROM matches WHERE id=?').get(theirs.id).payload)
  assert.equal(stored.status,'expired')
  assert.equal(stored.location,null)
  assert.deepEqual(feed(db,'other',[],theirs.id).rows,[stored])
})

test('legacy duel queries retain history, order and scope without loading unrelated players or matches',t=>{
  const db=accounts(t), mine=offer(db,'red')
  const add=db.prepare('INSERT INTO matches VALUES(?,?)')
  for(let i=0;i<600;i++){
    const id='old-'+i
    add.run(id,JSON.stringify({...mine,id,status:'completed',location:null,
      host_user_id:i%2?'red':'other',challenger_user_id:'blue'}))
  }
  const players=db.prepare('INSERT INTO users VALUES(?,?,?)')
  for(let i=0;i<100;i++)players.run('runner-'+i,'runner-'+i,'synthetic')
  // Observe the rows crossing the SQLite boundary. A result-only or timing
  // assertion would not catch reloading and filtering the entire archive.
  let payloads=0,names=0
  const reader={prepare:sql=>({all(...args){
    const rows=db.prepare(sql).all(...args)
    for(const row of rows){
      if('payload' in row)payloads++
      if('username' in row)names++
    }
    return rows
  }})}
  const get=(search,path='duels',user='red')=>sprintRequest(reader,user,{path,search}).map(d=>d.id)
  assert.deepEqual(get('?or=(host_user_id.eq.red,challenger_user_id.eq.red)&status=in.(open,matched)&limit=1'),[mine.id])
  assert.equal(payloads,1)
  assert.deepEqual(get('?id=in.(old-1,old-2,old-3)'),['old-3','old-1'])
  assert.equal(payloads,4)
  assert.deepEqual(get('?id=in.(other,blue,red,runner-1)','users'),['red','blue'])
  assert.deepEqual(get('?id=eq.other','users','blue'),['other'])
  assert.equal(names,3)
  assert.equal(payloads,6)
  assert.deepEqual(get('?status=eq.completed&limit=2'),['old-599','old-597'])
  assert.equal(get('').length,301)
  assert.throws(()=>get('?status=unsupported'))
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

test('route detail and Ghost selection skip missing traces even after a stored run changes',t=>{
  const db=accounts(t)
  const {id}=routes(db,'red','routes.save',{name:'Public route',points:path,public:true})
  const add=db.prepare("INSERT INTO runs(id,user_id,route_id,distance,ms,mode,created,points,eligible) VALUES(?,?,?,110,?,'route',1,?,1)")
  add.run('full','blue',id,12000,'[{"ms":0,"m":0},{"ms":12000,"m":110}]')
  for(const [i,trace] of [null,'','{broken','[]','[{}]'].entries()){
    add.run(String(i),i%2?'red':'blue',id,10500,trace)
    assert.throws(()=>routes(db,'red','routes.detail',{id,ghost:String(i)}),/nicht mehr verfügbar/)
  }
  add.run('zero','red',id,0,'[{},{}]')
  const detail=()=>routes(db,'red','routes.detail',{id}).history
  assert.deepEqual(detail().map(r=>r.id),['full'])
  assert.equal(routes(db,'red','routes.detail',{id,ghost:'full'}).history[0].points.length,2)
  db.prepare("UPDATE runs SET points='[]' WHERE id='full'").run()
  assert.deepEqual(detail(),[])
  assert.throws(()=>routes(db,'blue','routes.detail',{id,ghost:'full'}),/nicht mehr verfügbar/)
})

test('route top 100 breaks ties before adding owner-only history and requested ghosts',t=>{
  const db=accounts(t)
  const {id}=routes(db,'red','routes.save',{name:'Public route',points:path,public:true})
  const addUser=db.prepare('INSERT INTO users VALUES(?,?,?)')
  const insert=db.prepare("INSERT INTO runs(id,user_id,route_id,distance,ms,mode,created,points,eligible) VALUES(?,?,?,110,12000,'route',?,?,1)")
  for(let n=0;n<102;n++){
    const name='mock'+String(n).padStart(3,'0')
    addUser.run(name,name,'synthetic')
    insert.run(name,name,id,102-n,'[{"ms":0,"m":0},{"ms":12000,"m":110}]')
  }
  const expected=Array.from({length:100},(_,i)=>'mock'+String(101-i).padStart(3,'0'))
  for(const [viewer,ghost] of [['blue',undefined],['mock000','mock001']]){
    const {history}=routes(db,viewer,'routes.detail',{id,ghost})
    assert.deepEqual(history.slice(0,100).map(row=>row.id),expected)
    if(ghost)assert.deepEqual(history.slice(100).map(row=>row.id),[ghost,viewer])
  }
})

for(const mode of ['solo','ghost'])test(mode+' recovery confirms only the owned, stored evidence after a lost response',t=>{
  const db=accounts(t)
  const points=Array.from({length:9},(_,i)=>({ms:1000*i,m:50*i/8}))
  function start(id){
    sprintRequest(db,'red',{path:'ghost_run_sessions',method:'POST',
      body:{id,user_id:'red',run_state:'finished',elapsed_ms:8000,target_distance_m:50}})
    return {id,mode,ms:8000,distance:50,points}
  }
  const run=start('valid')
  assert.equal(attachRun(db,'red',run).complete,true)
  assert.equal(attachRun(db,'red',run).complete,true)
  assert.equal(attachRun(db,'red',{...run,points:[]}).complete,true)
  assert.throws(()=>attachRun(db,'blue',run))
  assert.throws(()=>attachRun(db,'red',{...run,ms:8500}))
  assert.throws(()=>attachRun(db,'red',{...run,mode:mode==='solo'?'ghost':'solo'}))
  const partial=start('partial')
  assert.equal(attachRun(db,'red',{...partial,points:[]}).complete,false)
  assert.equal(attachRun(db,'red',partial).complete,false)
  assert.equal(db.prepare('SELECT count(*) AS n FROM runs').get().n,2)
  assert.equal(db.prepare('SELECT points FROM runs WHERE id=?').get('partial').points,'[]')
})

test('saving a web Ghost finish attaches only the owner’s relative trace even when a second lane is displayed',async t=>{
  const {sprintAttachment}=await import('../src/street/sprintAttachment.ts')
  const db=accounts(t)
  const id='training-ghost',mode='ghost',distance=60,ms=8000
  sprintRequest(db,'red',{path:'ghost_run_sessions',method:'POST',
    body:{id,user_id:'red',run_state:'finished',elapsed_ms:ms,target_distance_m:distance}})
  const points=Array.from({length:9},(_,i)=>({ms:1000*i,m:60*i/8}))
  const comparison={timeMs:8100,points:[{ms:0,m:0},{ms:4050,m:27},{ms:8100,m:60}]}
  const run={id,mode,distance,ms,userId:'red',sessionSignal:new AbortController().signal,
    points:points.map(point=>({...point,lat:0,lon:0})),opponentMs:8100,localGhost:comparison,
    cityReplay:{ghost:comparison},rivalLook:{model:1},path:[[0,0],[0,1]]}
  const payload=sprintAttachment(run)
  assert.deepEqual(payload,{id,mode,distance,ms,points})
  assert.deepEqual(attachRun(db,'red',payload),{ok:true,complete:true})
  assert.deepEqual(attachRun(db,'red',sprintAttachment(run)),{ok:true,complete:true})
  const rows=db.prepare('SELECT mode,points FROM runs').all()
  assert.equal(rows.length,1)
  assert.equal(rows[0].mode,'ghost')
  assert.deepEqual(JSON.parse(rows[0].points),points)
})
