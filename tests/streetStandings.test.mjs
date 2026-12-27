import assert from 'node:assert/strict'
import {test} from 'node:test'
import {database} from '../server/street.mjs'
import {social, leaders} from '../server/social.mjs'
import {review} from '../server/review.mjs'

function fixture(t) {
  const db=database()
  t.after(()=>db.close())
  for(const id of ['a','b','c','private']){
    db.prepare('INSERT INTO users VALUES(?,?,?)').run(id,id,'synthetic')
    if(id!=='private')db.prepare("INSERT INTO sr_settings(user,listed,city,country) VALUES(?,1,'Berlin','DE')").run(id)
  }
  const base=Date.now()-60000
  const insert=db.prepare(`INSERT INTO runs(id,user_id,ms,created,duel_id,route_id,mode,eligible,points,distance)
    VALUES(?,?,?,?,?,?,?,1,?,60)`)
  function run(id,user,ms,offset,{duel=null,route=null,points}={}){
    insert.run(id,user,ms,base+offset,duel,route,route?'route':'duel',
      JSON.stringify(points??[{ms:0,m:0},{ms:ms/2,m:30},{ms,m:60}]))
  }
  const call=(action,data)=>social({db,userId:'a',action:'social.'+action,data})
  const notices=async()=>(await call('inbox')).notices.map(n=>n.id)
  return {db,run,call,notices}
}

test('a stale eligibility flag cannot win a board, shift a city score or suppress the real overtake',async t=>{
  const {db,run,call,notices}=fixture(t)
  const pair={duel:'legacy',points:[{ms:0,m:0},{ms:9000,m:60}]}
  run('previous','a',9000,1,pair)
  run('previous-peer','b',9200,1,{duel:'legacy'})
  run('unpaired','c',7000,2,{duel:'missing'})
  run('partial','b',7500,3,{duel:'partial'})
  run('empty','private',9100,3,{duel:'partial',points:[]})
  run('new','b',8300,4,{duel:'current'})
  run('new-peer','private',8800,4,{duel:'current'})
  db.prepare('INSERT INTO matches VALUES(?,?)').run('current',JSON.stringify({id:'current',target_distance_m:60,
    status:'completed',host_user_id:'b',challenger_user_id:'private'}))
  const top=()=>leaders(db,60,'a').map(r=>[r.user_id,r.ms])
  assert.deepEqual(top(),[['b',8300],['a',9000]])
  const board=await call('board',{distance:60,scope:'city'})
  assert.deepEqual(board.scores.map(r=>[r.id,r.ms]),top())
  assert.equal(board.cities[0].ms,8650)
  assert.equal(board.mine.rank,2)
  assert.equal(review(db,'b',{id:'new'}).rank,1)
  assert.deepEqual(await notices(),['new'])
  db.exec("UPDATE matches SET payload=json_set(payload,'$.status','abandoned')")
  assert.deepEqual(top(),[['a',9000],['b',9200]])
  assert.deepEqual(await notices(),[])
  db.exec("INSERT INTO sr_blocks VALUES('b','a')")
  assert.deepEqual(top(),[['a',9000]])
})

test('public times without duel IDs keep legacy traces, route notices ignore incomplete recordings',async t=>{
  const {db,run,notices}=fixture(t)
  run('legacy','a',9000,1,{points:[{ms:0,m:0},{ms:9000,m:60}]})
  run('incomplete','b',8000,2,{points:[{ms:0,m:0}]})
  assert.deepEqual(leaders(db,60,'a').map(r=>r.user_id),['a'])
  db.exec("INSERT INTO routes VALUES('course','a','Synthetic',1,60,'[[0,0],[0,0.00054]]',NULL)")
  run('first','a',11000,3,{route:'course'})
  run('missing-trace','c',8000,4,{route:'course',points:[]})
  assert.deepEqual(await notices(),[])
  run('new-best','b',10000,5,{route:'course'})
  assert.deepEqual(await notices(),['new-best'])
  db.exec("INSERT INTO sr_blocks VALUES('a','b')")
  assert.deepEqual(await notices(),[])
})
