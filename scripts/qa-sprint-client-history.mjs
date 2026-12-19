// No network. Read only the four synthetic JSON lines emitted by the isolated SQL job.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import * as current from '../src/lib/runnerHistory.ts'
import {accountHistory} from '../src/lib/accountHistory.ts'

const archived = new URL('../source-951/src/lib/', import.meta.url)
for(const [file,pin] of [
  ['runnerHistory.ts','528cb4eaf7e16fd10c25fb87cd0e178217606c5998d21f5915ac711e8e11ccb7'],
  ['raceTimeDisplay.ts','644d89669fe1f6b30cfb25666db6c089ef6532a0107d18e081297ffd5b3b8f63'],
]){
  assert.equal(createHash('sha256').update(readFileSync(new URL(file,archived))).digest('hex'),pin)
}
const legacy=await import(new URL('runnerHistory.ts',archived))
const views=new Set()
const host='00000000-0000-4000-8000-000000000071'
const guest='00000000-0000-4000-8000-000000000072'
for(const line of readFileSync(0,'utf8').trim().split('\n')){
  const {client,id,results,duels,pairs,ghosts,asOf}=JSON.parse(line)
  assert.ok([host,guest].includes(id)&&['legacy','current'].includes(client))
  assert.ok(!views.has(client+id))
  views.add(client+id)
  const modern=client==='current', decoder=modern?current:legacy
  const won=id===host, ms=won?9001:9002, old=won?12581:12582
  const count=won?(modern?2:1):0
  assert.equal(ghosts.length,count)
  assert.ok(decoder.hasUniqueOwnedHistoryRows(ghosts,'id',id))
  assert.ok(decoder.hasValidGhostHistoryMeasurements(ghosts))
  if(won&&modern)assert.equal(legacy.hasValidGhostHistoryMeasurements(ghosts),false)
  assert.ok(decoder.hasUniqueOwnedHistoryRows(results,'duel_id',id))
  assert.ok(decoder.hasRequestedDuelMetadata(duels,results.map(r=>r.duel_id),id))
  const races=decoder.raceHistoryFromServer(id,results,duels,new Map(Object.entries(pairs)))
  assert.deepEqual(races.map(r=>[r.distanceM,r.measuredDistanceM,r.timeMs,r.opponentTimeMs]),[
    [60,won?61.4:60.3,ms,won?9002:9001],
    [75,won?75.25:75.5,old,won?12582:12581],
  ])
  assert.ok(races.every(r=>r.completed&&r.outcome===(won?'won':'lost')&&r.opponentUserId===(won?guest:host)))
  const totals=decoder.calculateActivityTotals(races,ghosts,asOf-86400000,asOf)
  // The archived client keeps its original contract. The new app can read
  // both rows for recovery but never includes retired events in any total.
  const duelsCount=modern?1:2
  assert.deepEqual([totals.completedDuels,totals.wins,totals.losses,totals.ties],
    [duelsCount,won?duelsCount:0,won?0:duelsCount,0])
  if(modern){
    assert.equal(totals.recordedSessions,won?2:1)
    assert.deepEqual([totals.best50Ms,totals.best60Ms,totals.best100Ms],[null,ms,null])
    assert.equal('best75Ms' in totals,false)
    assert.deepEqual(totals.ghostBestTimes,{50:null,60:won?9001:null,100:null})
    const rows=accountHistory(races,ghosts,asOf)
    assert.equal(rows.length,won?2:1)
    assert.deepEqual(rows.filter(r=>r.mode==='duel').map(r=>[r.distance,r.ms]),[[60,ms]])
    assert.deepEqual(rows.filter(r=>r.mode==='ghost').map(r=>[r.distance,r.ms]),won?[[60,9001]]:[])
  }else{
    assert.equal(totals.recordedSessions,2+count)
    assert.deepEqual([totals.best50Ms,totals.best60Ms,totals.best75Ms,totals.best100Ms],[null,undefined,old,null])
    assert.equal(totals.ghostBestTimes[75],won?12340:null)
  }
}
assert.equal(views.size,4)
console.log('[sprint-client] pinned 951 and current TypeScript decoded both SQL histories, outcomes and best times')
