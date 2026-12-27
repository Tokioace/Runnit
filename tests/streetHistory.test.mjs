import assert from 'node:assert/strict'
import {test} from 'node:test'
import {database, handler} from '../server/street.mjs'

// Exercise the actual request dispatcher without an external port or account.
async function fixture(t) {
  const db=database()
  t.after(()=>db.close())
  const dispatch=handler(db)
  const guest={id:'guest'}
  async function ask(account,action,data={},status=200) {
    const req=[Buffer.from(JSON.stringify({action,data}))]
    req.method='POST'
    req.url='/api/street'
    req.headers={'content-type':'application/json','x-runner':account.id,cookie:account.cookie}
    const res={
      setHeader(key,value){if(key==='set-cookie')this.cookie=value.split(';')[0]},
      end(value){this.body=JSON.parse(value)},
    }
    await dispatch(req,res)
    assert.equal(res.statusCode,status,action+': '+JSON.stringify(res.body))
    return action==='register'?{...res.body,cookie:res.cookie}:res.body
  }
  const register=name=>ask(guest,'register',{name,password:'Synthetic Test Only'})
  const a=await register('QA First'), b=await register('QA Second')
  const insert=db.prepare('INSERT INTO runs(id,user_id,mode,ms,distance,created,route_id,duel_id,eligible,points) VALUES(?,?,?,?,?,?,?,?,?,?)')
  function run(id,{who=a,mode='solo',ms=9000,distance=60,created=100,route=null,duel=null,eligible=0,points}={}) {
    insert.run(id,who.id,mode,ms,distance,created,route,duel,eligible,JSON.stringify(points??[
      {ms:0,m:0},{ms:2500,m:distance/4},{ms:5000,m:distance/2},{ms:7500,m:distance*.75},{ms,m:distance},
    ]))
  }
  return {a,b,ask,guest,run,db}
}

test('history returns own all-time best rows beyond the 200 entries without exposing any traces',async t=>{
  const {a,b,ask,guest,run}=await fixture(t)
  run('older',{ms:8100})
  run('equal',{ms:8100,created:110})
  run('archive',{mode:'ghost',distance:75,ms:10000,created:1000})
  run('mine',{mode:'duel',duel:'pair',distance:100,eligible:1,ms:12000})
  run('peer',{who:b,mode:'duel',duel:'pair',distance:100,eligible:1,ms:11600})
  run('other',{who:b,ms:7900})
  run('pending',{mode:'duel',duel:'open',ms:7800})
  run('unpaired',{mode:'duel',duel:'partial',eligible:1,ms:7700})
  run('incomplete',{ms:7600,points:[]})
  run('future',{ms:7500,created:Date.now()+60000})
  run('track',{mode:'route',route:'road',distance:50})
  for(let i=0;i<201;i++)run('recent'+i,{created:200+i})
  run('latest',{distance:50,created:900})
  const q={historyOnly:true}
  const {runs,recordRuns}=await ask(a,'summary',q)
  assert.equal(runs.length,200)
  assert.ok(!runs.some(r=>r.id==='equal'))
  assert.deepEqual(Object.keys(recordRuns).sort(),['100','50','60'])
  assert.deepEqual(recordRuns[50],runs[0])
  assert.equal(recordRuns[60].id,'equal')
  assert.ok(!runs.some(row=>row.distance===75))
  assert.equal(recordRuns[100].id,'mine')
  assert.equal((await ask(a,'run.read',{id:'equal'})).review.pb,8100)
  assert.deepEqual((await ask(a,'run.read',{id:'unpaired'})).review,{complete:false})
  const profile=await ask(a,'social.profile')
  for(const row of Object.values(recordRuns)){
    assert.equal(row.user_id,a.id)
    assert.equal(row.ms,profile.records[row.distance])
    assert.equal(row.complete,1)
    assert.deepEqual(Object.keys(row).sort(),Object.keys(runs[0]).sort())
    assert.ok(!('points' in row || 'rival' in row || 'opponentMs' in row))
    await ask(b,'run.read',{id:row.id},404)
    assert.equal((await ask(a,'run.read',{id:row.id})).id,row.id)
  }
  assert.equal((await ask(b,'summary',q)).recordRuns[60].id,'other')
  assert.deepEqual(await ask(guest,'summary',q),{runs:[],recordRuns:{}})
  assert.ok(!('recordRuns' in await ask(a,'summary')))
})

test('withdrawing a course retains the personal result, only the owner can still open the map',async t=>{
  const {a,b,ask,run}=await fixture(t)
  const points=[[0,0],[.001,0]]
  const {id}=await ask(b,'routes.save',{name:'Archive',points,public:true})
  run('visitor',{mode:'route',route:id,distance:111,eligible:1})
  run('owner',{who:b,mode:'route',route:id,distance:111,eligible:1})
  await ask(a,'social.settings',{listed:true,accepts:false,notices:false,city:'',country:''})
  async function check(who,runId,routeId,shareable) {
    const p=await ask(who,'social.profile')
    assert.equal(p.recent[0].routeId,routeId)
    assert.equal(p.recent[0].shareable,shareable)
    assert.equal(p.dna.endurance,111)
    const detail=await ask(who,'run.read',{id:runId})
    assert.equal(detail.route_id,routeId)
    assert.deepEqual(detail.path,routeId?points:undefined)
    assert.equal(detail.mode,'route')
    assert.ok(detail.points.length)
    for(const request of [{},{historyOnly:true}]){
      const summary=await ask(who,'summary',request)
      assert.equal(summary.runs[0].route_id,routeId)
      assert.equal(summary.runs[0].mode,'route')
    }
  }
  await check(a,'visitor',id,true)
  await check(b,'owner',id,true)
  assert.equal((await ask(b,'social.profile',{id:a.id})).recent[0].routeId,id)
  await ask(a,'routes.unshare',{id,run:'visitor'})
  await check(a,'visitor',id,true)
  assert.deepEqual((await ask(b,'social.profile',{id:a.id})).recent,[])
  await ask(b,'routes.hide',{id})
  await check(a,'visitor',null,false)
  await check(b,'owner',id,false)
  await ask(a,'routes.detail',{id},400)
  await ask(a,'run.read',{id:'owner'},404)
})

test('duel evidence is consistent across the feed, PB, profile form and review even with stale flags',async t=>{
  const {a,b,ask,run,db}=await fixture(t)
  const start=Date.now()-100000
  const race=(id,duel,ms,created,details={})=>run(id,{mode:'duel',eligible:1,duel,ms,created:start+created,...details})
  race('orphan','solo-row',8000,1)
  race('partial','missing',8040,2)
  race('incomplete','missing',9000,2,{who:b,points:[]})
  race('mixed','distances',8100,3)
  race('wrong','distances',11000,3,{who:b,distance:100})
  // Legacy pairs can lack a match. Keep their times and awards without
  // creating a contact grant or exposing a direct comparison.
  const legacy=[{ms:0,m:0},{ms:8500,m:60}]
  race('legacy','old',8500,4,{points:legacy})
  race('previous','old',9000,4,{who:b})
  race('new','current',8300,5)
  race('other','current',9000,5,{who:b})
  const match={id:'current',host_user_id:a.id,challenger_user_id:b.id,status:'completed',target_distance_m:60}
  db.prepare('INSERT INTO matches VALUES(?,?)').run(match.id,JSON.stringify(match))
  const q={historyOnly:true}
  const {runs,recordRuns}=await ask(a,'summary',q)
  for(const id of ['orphan','partial','mixed']){
    assert.equal(runs.find(r=>r.id===id).eligible,0)
    const detail=await ask(a,'run.read',{id})
    assert.equal(detail.eligible,0)
    assert.deepEqual(detail.review,{complete:false})
    assert.deepEqual(await ask(a,'run.review',{id}),{complete:false})
  }
  assert.equal(recordRuns[60].id,'new')
  assert.equal(runs.find(r=>r.id==='legacy').eligible,1)
  assert.deepEqual(await ask(a,'run.review',{id:'legacy'}),{complete:true,pb:null})
  assert.deepEqual((await ask(a,'social.profile')).form,[8500,8300])
  assert.deepEqual(await ask(a,'run.review',{id:'new'}),{complete:true,pb:8500,opponentMs:9000})
  await ask(a,'social.block',{id:b.id})
  assert.deepEqual(await ask(a,'run.review',{id:'new'}),{complete:true,pb:8500})
  assert.equal((await ask(a,'summary',q)).recordRuns[60].id,'new')
  db.exec("UPDATE matches SET payload=json_set(payload,'$.status','abandoned')")
  assert.deepEqual((await ask(a,'run.read',{id:'new'})).review,{complete:false})
  assert.equal((await ask(a,'summary',q)).recordRuns[60].id,'legacy')
})

test('one-sample training neither earns nor displaces a PB, including on later reviews',async t=>{
  const {a,ask,run}=await fixture(t)
  const legacy=ms=>[{ms:0,m:0},{ms,m:100}]
  run('first',{distance:100,ms:11000,created:1,points:legacy(11000)})
  run('short-solo',{distance:100,ms:10000,created:2,points:[{ms:0,m:0}]})
  run('short-ghost',{mode:'ghost',distance:100,ms:9900,created:3,points:[{ms:9900,m:100}]})
  run('after',{mode:'ghost',distance:100,ms:10500,created:4,points:legacy(10500)})
  const {runs,recordRuns}=await ask(a,'summary',{historyOnly:true})
  for(const id of ['short-solo','short-ghost']){
    assert.equal(runs.find(r=>r.id===id).complete,0)
    assert.deepEqual((await ask(a,'run.read',{id})).review,{complete:false})
    assert.deepEqual(await ask(a,'run.review',{id}),{complete:false})
  }
  assert.equal(recordRuns[100].id,'after')
  assert.equal((await ask(a,'social.profile')).records[100],10500)
  assert.deepEqual(await ask(a,'run.review',{id:'first'}),{complete:true,pb:null})
  assert.deepEqual((await ask(a,'run.read',{id:'after'})).review,{complete:true,pb:11000})
})

test('incomplete route traces are absent from reviewed personal times and placement',async t=>{
  const {a,b,ask,run}=await fixture(t)
  const {id:route}=await ask(a,'routes.save',{name:'Only traces',points:[[0,0],[.001,0]],public:true})
  const base={mode:'route',route,distance:111,eligible:1}
  run('mine-short',{...base,ms:10000,created:1,points:[{ms:0,m:0}]})
  run('peer-short',{...base,who:b,ms:11000,created:2,points:[{ms:0,m:0}]})
  run('mine-full',{...base,ms:14000,created:3})
  assert.deepEqual(await ask(a,'run.review',{id:'mine-short'}),{complete:false})
  assert.deepEqual(await ask(a,'run.review',{id:'mine-full'}),{complete:true,pb:null,rank:1,previous:null})
})

test('retired sprint IDs grant no replay or review, but a free route of equal length remains accessible',async t=>{
  const {db,a,b,ask,run}=await fixture(t)
  const path=[[0,0],[.000675,0]]
  const {id}=await ask(a,'routes.save',{name:'Riverside',points:path,public:true})
  run('route',{mode:'route',distance:75,route:id,ms:14000})
  run('old',{distance:75,mode:'solo'})
  run('old-a',{distance:75,mode:'duel',duel:'past',eligible:1})
  run('old-b',{distance:75,who:b,mode:'duel',duel:'past',eligible:1})
  for(const key of ['old','old-a']){
    await ask(a,'run.read',{id:key},404)
    await ask(a,'run.review',{id:key},400)
  }
  await ask(a,'run.review',{duelId:'past'},400)
  for(const historyOnly of [true,false]){
    const summary=await ask(a,'summary',{historyOnly})
    assert.deepEqual(summary.runs.map(r=>r.id),['route'])
    if(historyOnly)assert.deepEqual(summary.recordRuns,{})
  }
  const route=await ask(a,'run.read',{id:'route'})
  assert.equal(route.distance,75)
  assert.deepEqual(route.path,path)
  assert.equal(route.review.complete,true)
  assert.equal((await ask(a,'run.review',{id:'route'})).complete,true)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM runs WHERE distance=75').get().n,4)
})

test('old sprint sessions and matches stay stored but cannot be resumed or attached',async t=>{
  const {db,a,b,ask}=await fixture(t)
  const ghost={id:'old',target_distance_m:75,run_state:'finished',elapsed_ms:10000,user_id:a.id}
  const match={id:'past',target_distance_m:75,status:'open',host_user_id:a.id,
    location:'POINT(1 1)',expires_at:new Date(Date.now()+60000).toISOString()}
  db.prepare('INSERT INTO ghosts VALUES(?,?,?)').run(ghost.id,a.id,JSON.stringify(ghost))
  db.prepare('INSERT INTO matches VALUES(?,?)').run(match.id,JSON.stringify(match))
  assert.deepEqual(await ask(a,'sprint',{path:'ghost_run_sessions'}),[])
  assert.deepEqual(await ask(a,'sprint',{path:'duels'}),[])
  assert.deepEqual(await ask(b,'sprint',{path:'rpc/get_duels_nearby',body:{lat:1,lng:1}}),[])
  await ask(a,'sprint',{path:'rpc/get_duel_results',body:{p_duel_id:match.id}},400)
  await ask(a,'run.save',{id:ghost.id,mode:'solo',distance:75,ms:10000,
    points:[{ms:0,m:0},{ms:5000,m:37},{ms:10000,m:75}]},400)
  assert.equal(db.prepare('SELECT payload FROM ghosts').get().payload,JSON.stringify(ghost))
  assert.equal(db.prepare('SELECT payload FROM matches').get().payload,JSON.stringify(match))
})
