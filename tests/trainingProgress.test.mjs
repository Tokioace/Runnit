import test from 'node:test'
import assert from 'node:assert/strict'
import {captureFinishLayout,watchBrowserProgress,watchTrainingProgress} from '../scripts/qa-training-progress.mjs'

test('only a screenshot timeout rechecks the finish layout and takes one more frame',async()=>{
  const calls=[]
  const prepare=async()=>{calls.push('layout')}
  const retry=()=>calls.push('retry')
  const timeout=Object.assign(new Error('screenshot stalled'),{name:'TimeoutError'})
  const frame=Buffer.from('frame')
  const shot=async()=>{calls.push('shot');if(calls.length===2)throw timeout;return frame}
  assert.equal(await captureFinishLayout(prepare,shot,retry),frame)
  assert.deepEqual(calls,['layout','shot','retry','layout','shot'])
  calls.length=0
  await assert.rejects(captureFinishLayout(prepare,async()=>{calls.push('shot');throw timeout},retry),e=>e===timeout)
  assert.deepEqual(calls,['layout','shot','retry','layout','shot'])
  calls.length=0
  await assert.rejects(captureFinishLayout(async()=>{throw timeout},shot,retry),e=>e===timeout)
  assert.deepEqual(calls,[])
  const error=new Error('wrong viewport')
  await assert.rejects(captureFinishLayout(prepare,async()=>{throw error},retry),e=>e===error)
  assert.deepEqual(calls,['layout'])
})

test('a failed privacy or layout check after a screenshot timeout prevents the second frame',async()=>{
  let checks=0,shots=0
  const timeout=Object.assign(new Error('stalled frame'),{name:'TimeoutError'})
  const prepare=async()=>{if(++checks===2)throw Error('changed view')}
  const capture=async()=>{shots++;throw timeout}
  await assert.rejects(captureFinishLayout(prepare,capture,()=>{}),/changed view/)
  assert.deepEqual([checks,shots],[2,1])
})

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

test('a map stuck in the second layout check reports its view and never takes an unchecked frame',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  let checks=0,frames=0
  const waiting=Promise.withResolvers()
  const stalled=watchBrowserProgress('map','map-retry',step=>captureFinishLayout(async()=>{
    if(++checks===2){
      step('map-retry 844 recheck')
      waiting.resolve()
      await new Promise(()=>{})
    }
  },async()=>{
    frames++
    throw Object.assign(Error('blocked'),{name:'TimeoutError'})
  },()=>{}),()=>{})
  await waiting.promise
  const failed=assert.rejects(stalled,{code:'BROWSER_STALLED',message:/map-retry 844 recheck/})
  t.mock.timers.tick(180000)
  await failed
  assert.deepEqual([checks,frames],[2,1])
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
