import assert from 'node:assert/strict'
import {test} from 'node:test'
import {cityRematch,localRead,me,runners} from '../src/street/city/data.ts'
import {cityLooks} from '../src/street/city/looks.ts'
import {replayComparison} from '../src/street/motion/replayComparison.ts'

test('City history pairs four duels and the named Jonas Ghost with their original kits and independent finishes',()=>{
  const {runs}=localRead('summary',{})
  const seen=[]
  for(const row of runs){
    const run=localRead('run.read',{id:row.id})
    if(row.mode==='solo'){
      assert.ok(!('cityReplay' in run))
      continue
    }
    seen.push([row.mode,row.distance,row.rival.name])
    const {ghost,rivalLook}=run.cityReplay
    assert.deepEqual(rivalLook,cityLooks[row.rival.name])
    assert.deepEqual(rivalLook,cityRematch(row.id,row.distance).look)
    assert.equal(ghost.timeMs,row.opponentMs)
    assert.deepEqual(Object.keys(ghost).sort(),['points','timeMs'])
    for(const point of ghost.points)assert.deepEqual(Object.keys(point).sort(),['m','ms'])
    const pair=replayComparison(row.distance,{timeMs:row.ms,points:row.points},ghost)
    assert.ok(pair)
    assert.equal(pair.timeAt('own',row.distance),row.ms)
    assert.equal(pair.timeAt('rival',row.distance),row.opponentMs)
    const wins=row.ms<row.opponentMs
    assert.equal(pair.winner,wins?'own':'rival')
    assert.ok(pair.passMs>0&&pair.passMs<pair.firstFinishMs)
    assert.equal(pair.at(pair.passMs-800).leader,wins?'rival':'own')
    assert.equal(pair.at(pair.passMs).leader,null)
    assert.equal(pair.at(pair.passMs+800).leader,pair.winner)
    assert.ok(pair.at(pair.firstFinishMs).gapM>0)
    assert.equal(pair.at(pair.durationMs).gapM,0)
  }
  assert.deepEqual(seen,[
    ['duel',100,'ElenaR'],['ghost',60,'JonasM'],['duel',50,'ElenaR'],
    ['duel',60,'JonasM'],['duel',100,'TimK'],
  ])
})

test('Only the fictional owner’s history detail carries the comparison, independent of incoming state',()=>{
  const {runs}=localRead('summary',{})
  for(const row of runs){
    assert.ok(!('cityReplay' in row))
    assert.ok(!('cityReplay' in localRead('run.review',{id:row.id})))
  }
  for(const {id} of runners){
    for(const row of localRead('social.profile',{id}).recent)assert.ok(!('cityReplay' in row))
  }
  const id='sprint-1'
  const clean=localRead('run.read',{id})
  const forged=localRead('run.read',{id,opponentMs:1,rival:{id:me},cityReplay:{rivalLook:cityLooks.TimK}})
  assert.deepEqual(forged,clean)
  forged.cityReplay.rivalLook.model=1
  forged.cityReplay.ghost.points[1].m=0
  assert.deepEqual(localRead('run.read',{id}),clean)
  for(const invalid of ['__proto__',me,'sprint-6',{id}]){
    assert.throws(()=>localRead('run.read',{id:invalid}))
  }
})
