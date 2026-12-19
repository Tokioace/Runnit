import assert from 'node:assert/strict'
import {test} from 'node:test'
import {database} from '../server/street.mjs'
import {lobby} from '../server/routeLobby.mjs'
import {routes} from '../server/routes.mjs'

function race(t){
  t.mock.timers.enable({apis:['Date'],now:1700000000000})
  const db=database()
  t.after(()=>db.close())
  for(const name of ['host','guest','spectator'])db.prepare('INSERT INTO users VALUES(?,?,?)').run(name,name,'synthetic')
  const {id}=routes(db,'host','routes.save',{name:'Test',public:true,points:[[0,0],[0,.00060]]})
  const key=lobby(db,'host','lobby.create',{routeId:id}).lobby
  const call=(user,action)=>lobby(db,user,'lobby.'+action,{lobby:key})
  call('guest','join')
  call('host','ready')
  const tickets={guest:call('guest','ready').ticket,host:call('host','status').ticket}
  t.mock.timers.tick(19000)
  const finish=(user,interval)=>routes(db,user,'routes.finish',{id,ticket:tickets[user],lobby:key,share:false,
    fixes:Array.from({length:9},(_,i)=>({point:[0,i*.000075],accuracy:1,ms:i*interval}))})
  const runs=()=>db.prepare('SELECT user_id FROM runs ORDER BY created,rowid').all().map(row=>row.user_id)
  return {db,call,finish,runs,tickets}
}

for(const [first,second] of [['host','guest'],['guest','host']]){
  test('lost '+first+' finish acknowledgement does not cancel the other ticket or expose private times',t=>{
    const {call,finish,runs,db,tickets}=race(t)
    finish(first,1000) // committed, response lost
    assert.throws(()=>call('spectator','abort'))
    assert.throws(()=>call('spectator','status'))
    assert.equal(call(first,'status').finished,true)
    assert.equal('finished' in call(second,'status'),false)
    for(const [i,{finished,...result}] of [call(first,'abort'),call(first,'abort'),call(second,'status')].entries()){
      assert.equal(finished,i<2?true:undefined)
      assert.equal(result.state,'running')
      assert.deepEqual(Object.keys(result).sort(),['lobby','opponent','opponentReady','ready','routeId','serverNow','state'])
    }
    assert.deepEqual(db.prepare('SELECT id FROM starts').all().map(row=>row.id),[tickets[second]])
    assert.throws(()=>finish(first,1000))
    assert.deepEqual(runs(),[first])
    const {duel}=finish(second,1100)
    assert.equal(duel.state,'completed')
    assert.equal(duel.opponentMs,8000)
    assert.equal(call(first,'status').opponentMs,8800)
    assert.deepEqual(runs(),[first,second])
    assert.throws(()=>call('spectator','status'))
  })

  test('unfinished '+second+' can still cancel after the other time is saved',t=>{
    const {call,finish,runs,db}=race(t)
    finish(first,1000)
    assert.equal(call(second,'abort').state,'aborted')
    assert.equal(call(first,'status').state,'aborted')
    assert.equal(db.prepare('SELECT count(*) AS n FROM starts').get().n,0)
    assert.throws(()=>finish(second,1100))
    assert.deepEqual(runs(),[first])
  })
}

for(const reason of ['blocked','expired']){
  test('a late abort cannot keep the '+reason+' race alive',t=>{
    const {call,finish,db}=race(t)
    finish('host',1000)
    if(reason==='blocked')db.exec("INSERT INTO sr_blocks VALUES('guest','host')")
    else t.mock.timers.tick(30001)
    const result=call('host','abort')
    assert.equal(result.state,'aborted')
    assert.ok(!('opponentMs' in result))
    if(reason==='blocked')assert.ok(!('opponent' in result))
    assert.throws(()=>finish('guest',1100))
  })
}
