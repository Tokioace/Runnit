import assert from 'node:assert/strict'
import {test} from 'node:test'
import {closestTimeGap,courseTime} from '../src/street/resultPrecision.ts'

test('a close personal best sets precision even with a distant or tied opponent',()=>{
  assert.equal(closestTimeGap([10001,undefined,10002]),1)
  assert.equal(closestTimeGap([10002,11000,10001]),1)
  assert.equal(closestTimeGap([10001,10001,10002]),1)
  assert.equal(closestTimeGap([10001,10001,null]),0)
})

test('route records, ties and history use one precision without changing their order',()=>{
  const times=[60001,59999,59999,67000]
  const gap=closestTimeGap(times)
  assert.deepEqual(times.map(ms=>courseTime(ms,gap)),['1:00,001','0:59,999','0:59,999','1:07,000'])
  assert.equal(courseTime(59999,closestTimeGap([59999,60009])),'1:00,00')
  assert.equal(courseTime(59999,closestTimeGap([59999,59999])),'1:00,00')
  assert.equal(courseTime(NaN,gap),'—')
})
