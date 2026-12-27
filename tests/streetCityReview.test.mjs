import assert from 'node:assert/strict'
import {test} from 'node:test'
import {localRead,board} from '../src/street/city/data.ts'

test('City reviews retain private training times without assigning a leaderboard rank',()=>{
  const {runs}=localRead('summary',{})
  assert.deepEqual(new Set(runs.map(r=>r.mode)),new Set(['duel','ghost','solo']))
  assert.equal(board(60).mine.ms,7300)
  assert.equal(localRead('run.read',{id:'sprint-1'}).ms,7210)
  for(const {id,mode,eligible,distance,created,ms} of runs){
    const detail=localRead('run.read',{id})
    const review=localRead('run.review',{id})
    assert.deepEqual(detail.review,review)
    const prior=runs.filter(row=>row.distance===distance&&row.created<created)
    assert.equal(review.complete,true)
    assert.equal(review.pb,prior.length?Math.min(...prior.map(row=>row.ms)):null)
    if(mode==='duel'){
      assert.ok(eligible)
      assert.equal(review.rank,1+board(distance).scores.filter(p=>p.id!==board(distance).mine.id&&p.ms<ms).length)
    }else{
      assert.equal(eligible,false)
      assert.equal('rank' in review,false)
    }
  }
})

test('City challenges use the selected period, roster reaction and eligible distance only',async()=>{
  const {cityChallenge,me}=await import('../src/street/city/data.ts')
  const {parseLook}=await import('../src/street/motion/settings.ts')
  const {duelFrame}=await import('../src/street/ui/ghostTrial.ts')
  for(const distance of [50,60,100])for(const season of [true,false]){
    for(const {id,name,ms} of board(distance,'global',season).scores){
      if(id===me)continue
      const {target,runMs,ghost,look}=cityChallenge({id,scope:'global',season,target:0,ms:0},distance)
      assert.ok(look)
      assert.deepEqual(look,parseLook(look))
      assert.equal(target,ms)
      assert.equal(ghost.name,name)
      assert.equal(ghost.ms,localRead('social.profile',{id,distance}).comparison.current.reaction)
      assert.equal(runMs+ghost.ms,target)
      assert.equal(duelFrame(target,runMs,ghost.ms,ghost.ms).result,'draw')
      assert.equal(cityChallenge({id},distance).target,localRead('social.profile',{id,distance}).records[distance])
    }
  }
  for(const id of [null,me,{},'external','__proto__'])assert.equal(cityChallenge({id},100),undefined)
  assert.equal(cityChallenge({id:'elena'},75),undefined)
  assert.equal(cityChallenge({id:'mai',scope:'city'},100),undefined)
})

test('City season times and closest opponent agree across individual and combined standings',()=>{
  for (const distance of [50,60,100]) for (const monthly of [false,true]) {
    const {mine,similar,scores,cities,teams}=board(distance,'global',monthly)
    const gap=s=>Math.abs(s.ms-mine.ms)
    assert.equal(gap(similar),Math.min(...scores.filter(s=>s.id!==mine.id).map(gap)))
    for(const scope of ['country','city'])for(const score of board(distance,scope,monthly).scores){
      assert.equal(score.ms,scores.find(s=>s.id===score.id).ms)
    }
    for (const city of cities) {
      const members=scores.filter(s=>s.city===city.label)
      assert.equal(city.ms,Math.round(members.reduce((n,m)=>n+m.ms,0)/members.length))
    }
    assert.ok(teams.every((t,i)=>!i||t.ms>=teams[i-1].ms))
  }
})

test('City rematches keep the historic time and outfit and reject unrelated navigation state',async()=>{
  const {cityRematch}=await import('../src/street/city/data.ts')
  const {cityLooks}=await import('../src/street/city/looks.ts')
  const {runs}=localRead('summary',{})
  for(const row of runs){
    const game=cityRematch(row.id,row.distance)
    if(row.mode==='solo'){
      assert.equal(game,undefined)
      continue
    }
    assert.equal(game.ghost.name,row.rival.name)
    assert.equal(game.look,cityLooks[row.rival.name])
    assert.equal(game.target,row.opponentMs)
    assert.equal(game.previous,row.ms)
    assert.deepEqual(cityRematch({previous:row.ms,target:row.opponentMs},row.distance),game)
    assert.equal(cityRematch({previous:row.ms,target:row.opponentMs-1},row.distance),undefined)
    assert.equal(game.ghost.ms+game.runMs,row.opponentMs)
    const best=localRead('social.profile',{id:row.rival.id,distance:row.distance}).records[row.distance]
    assert.ok(row.opponentMs>=best)
    assert.equal(cityRematch(row.id,75),undefined)
  }
  assert.equal(cityRematch('sprint-0',60),undefined)
  assert.equal(cityRematch({id:'sprint-0',previous:5000,target:5100},100),undefined)
  assert.equal(cityRematch('__proto__',100),undefined)
})
