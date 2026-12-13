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
