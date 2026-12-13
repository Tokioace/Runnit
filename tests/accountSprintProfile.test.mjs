import test from 'node:test'
import assert from 'node:assert/strict'
import { accountSprintProfile } from '../src/lib/accountSprintProfile.ts'

const now = Date.parse('2026-03-10T12:00Z')
const day = 86400000
function solo(id,elapsed_ms,daysAgo,target_distance_m=60){
  return {id,created_at:new Date(now-daysAgo*day).toISOString(),target_distance_m,elapsed_ms,run_state:'finished'}
}
const race = {id:'duel',completed:true,outcome:'won',occurredAt:new Date(now).toISOString(),timeMs:8200,distanceM:60}
test('only valid past finishes count towards local Street progress',()=>{
  const data = accountSprintProfile([{...race,archivedPersonal:true},{...race,completed:false},{...race,timeMs:Infinity}],
    [solo('future',5200,-1),solo('broken',0,2),solo('unknown',5000,3,80),{...solo('lost',5000,2),run_state:'aborted'}],now)
  assert.deepEqual(data.recent,[])
  assert.deepEqual(data.records,{})
  assert.equal(data.xp,0)
  assert.equal(data.level,1)
})
test('chronological improvement is distance-specific and archived times stay separate',()=>{
  const previous = [solo('fifty',7200,1,50),solo('historical',11100,3,75),solo('sixty',9300,1)]
  const before = accountSprintProfile([],previous,now)
  assert.deepEqual(before.medals.filter(m=>m.earned).map(m=>m.id),['first-ghost'])
  const after = accountSprintProfile([race],previous,now)
  assert.deepEqual(after.records,{50:7200,60:8200,75:11100})
  assert.deepEqual(after.medals.filter(m=>m.earned).map(m=>m.id),['first-duel','first-win','first-ghost','record','steady'])
  assert.equal(after.xp,325)
  assert.equal(after.recent[0].id,'duel')
  assert.equal(after.speeds[75],undefined)
})
