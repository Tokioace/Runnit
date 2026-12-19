import test from 'node:test'
import assert from 'node:assert/strict'
import { accountSprintProfile } from '../src/lib/accountSprintProfile.ts'

const now = Date.parse('2026-03-10T12:00Z')
const day = 86400000
function solo(id,elapsed_ms,daysAgo,target_distance_m=60){
  return {id,created_at:new Date(now-daysAgo*day).toISOString(),target_distance_m,elapsed_ms,run_state:'finished'}
}
const race = {id:'duel',completed:true,outcome:'won',occurredAt:new Date(now).toISOString(),timeMs:8200,distanceM:60}
test('active balances and DNA count only matching completed sprints',()=>{
  const data = accountSprintProfile([
    race, {...race,id:'draw',outcome:'tie'}, {...race,id:'loss',distanceM:50,outcome:'lost'},
    {...race,id:'historical',distanceM:75}, {...race,id:'pending',completed:false},
    {...race,id:'personal',archivedPersonal:true}, {...race,id:'future',occurredAt:new Date(now+1).toISOString()},
  ],[solo('training',13700,1,100)],now)
  assert.deepEqual(data.duelsByDistance,{
    50:{wins:0,duels:1},60:{wins:1,duels:2},100:{wins:0,duels:0},
  })
  assert.equal(data.dna.wins,1)
  assert.equal(data.dna.duels,3)
  assert.equal(data.records[75],undefined)
})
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
  assert.deepEqual(after.records,{50:7200,60:8200})
  assert.deepEqual(after.medals.filter(m=>m.earned).map(m=>m.id),['first-duel','first-win','first-ghost','record'])
  assert.equal(after.xp,250)
  const thirdDay=accountSprintProfile([race],[...previous,solo('older',9700,3,60)],now)
  assert.ok(thirdDay.medals.find(m=>m.id==='steady').earned)
  assert.equal(thirdDay.xp,325)
  assert.equal(after.recent[0].id,'duel')
  assert.equal(after.speeds[75],undefined)
})
test('the 100 m profile reports measured acceleration only, with the same bounds as DNA',()=>{
  const data = accountSprintProfile([{...race,distanceM:100,maxAccelMps2:4.7}],
    [{...solo('other',8200,1),max_accel_mps2:8},{...solo('bad',11000,2,100),max_accel_mps2:16}],now)
  assert.equal(data.dna.acceleration,4.7)
  assert.equal(data.dna.speed,null)
  assert.equal(accountSprintProfile([race],[],now).dna.acceleration,null)
})
test('the most recent active finish selects a discipline and keeps its records and sensors together',()=>{
  const past={...solo('older',13800,6,100),max_speed_mps:11,max_accel_mps2:6}
  const fifty={...solo('newest',7210,2,50),max_speed_mps:7.8,max_accel_mps2:3}
  const best={...solo('record',6860,4,50),max_speed_mps:8.1,max_accel_mps2:2}
  const archive={...solo('archive',11800,1,75),max_speed_mps:12,max_accel_mps2:9}
  const afterTraining=accountSprintProfile([],[archive,past,fifty,best],now)
  assert.equal(afterTraining.distance,50)
  assert.equal(afterTraining.records[afterTraining.distance],6860)
  assert.equal(afterTraining.recent[0].distance,50)
  assert.equal(afterTraining.dna.speed,8.1)
  assert.equal(afterTraining.dna.acceleration,3)
  assert.deepEqual(afterTraining.speeds,{50:8.1,60:null,100:11})
  const afterDuel=accountSprintProfile([{...race,maxSpeedMps:9.4}],[past,fifty,archive],now)
  assert.equal(afterDuel.distance,60)
  assert.equal(afterDuel.dna.speed,9.4)
  assert.equal(afterDuel.dna.acceleration,null)
  assert.equal(afterDuel.records[60],8200)
})
test('archive-only, incomplete and future runs never select a new discipline',()=>{
  const unfinished={...solo('aborted',8410,2),run_state:'aborted'}
  const data=accountSprintProfile([{...race,archivedPersonal:true}],
    [solo('archive',12340,1,75),solo('future',7250,-1,50),unfinished],now)
  assert.equal(data.distance,100)
  assert.deepEqual(data.records,{})
  assert.equal(data.dna.speed,null)
  assert.equal(accountSprintProfile([],[],now).distance,100)
})
test('equal timestamps keep the same source order as the history ledger',()=>{
  const rows=[solo('first',8200,1),solo('second',7900,1),solo('third',6900,1,50)]
  const profile=accountSprintProfile([],rows,now)
  assert.equal(profile.distance,60)
  assert.deepEqual(profile.recent.map(r=>r.id),['first','second','third'])
  assert.equal(profile.records[60],7900)
  assert.equal(profile.medals.find(m=>m.id==='record').earned,false)
})

test('retired personal times leave the active snapshot unchanged and original evidence intact',()=>{
  const old=Object.freeze({...race,distanceM:75,maxSpeedMps:12,maxAccelMps2:9})
  const archive=Object.freeze({...solo('archive',12340,1,75),max_speed_mps:12,max_accel_mps2:9})
  const rows=Object.freeze([archive,solo('older',12600,2,75)])
  assert.deepEqual(accountSprintProfile([old],rows,now),accountSprintProfile([],[],now))
  assert.equal(accountSprintProfile([old],rows,now,undefined,75).distance,100)
  assert.equal(archive.target_distance_m,75)
  assert.equal(old.distanceM,75)
})
