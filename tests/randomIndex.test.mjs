import test from 'node:test'
import assert from 'node:assert/strict'
import {randomIndex} from '../src/lib/randomIndex.ts'

test('outfits and practice delays reject the incomplete bucket before drawing a value',t=>{
  const draws=[]
  t.mock.method(crypto,'getRandomValues',buffer=>{
    assert.equal(buffer.length,1)
    assert.ok(draws.length)
    buffer[0]=draws.shift()
    return buffer
  })
  for(const count of [3,6,9,490,999,2450]){
    const width=Math.floor(2**32/count)
    draws.push(count*width,2**32-1,0,width-1,width,count*width-1)
    assert.deepEqual(Array.from({length:4},()=>randomIndex(count)),[0,0,1,count-1])
    assert.equal(draws.length,0)
  }
  draws.push(2**32-1,2**32-1)
  assert.equal(randomIndex(1),0)
  assert.equal(randomIndex(2**32),2**32-1)
})

test('an empty or invalid choice cannot block the UI in a redraw loop',()=>{
  for(const count of [0,-1,1.5,NaN,Infinity,2**32+1])assert.throws(()=>randomIndex(count),RangeError)
})
