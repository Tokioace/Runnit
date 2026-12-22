import test from 'node:test'
import assert from 'node:assert/strict'
import {watchTrainingProgress} from '../scripts/qa-training-progress.mjs'

test('a stalled browser call fails from Node at its last training milestone',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const labels=[]
  let advance
  const stuck=watchTrainingProgress(step=>{
    advance=step
    return new Promise(()=>{})
  },line=>labels.push(line))
  t.mock.timers.tick(179999)
  advance('100 m replay')
  t.mock.timers.tick(179999)
  await Promise.resolve()
  const failed=assert.rejects(stuck,/stalled for 180 s at 100 m replay/)
  t.mock.timers.tick(1)
  await failed
  assert.deepEqual(labels,['[training] 100 m Solo to Ghost','[training] 100 m replay'])
  assert.throws(()=>advance('late'),/already stopped/)
})

test('normal completion and existing failures close the timer and preserve the original result',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const quiet=()=>{}
  const original=Error('fixture failure')
  assert.equal(await watchTrainingProgress(async step=>{step('complete');return 2},quiet),2)
  await assert.rejects(watchTrainingProgress(()=>{throw original},quiet),e=>e===original)
  await assert.rejects(watchTrainingProgress(async()=>{throw original},quiet),e=>e===original)
  t.mock.timers.tick(360000)
})
