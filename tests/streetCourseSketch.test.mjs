import assert from 'node:assert/strict'
import test from 'node:test'
import {courseSketch} from '../src/street/courseSketch.ts'

test('course card preserves direction and keeps the finish pennant inside the frame',()=>{
  const north=courseSketch([[9,48],[9,48.01]])
  assert.deepEqual(north,{first:'45,45',last:'45,15',line:'45,45 45,15'})
  const east=courseSketch([[9,48],[9.1,48]])
  assert.equal(east.line,'13,30 77,30')
  const reverse=courseSketch([[9.1,48],[9,48]])
  assert.equal(reverse.first,east.last)
  assert.equal(reverse.last,east.first)
})
test('sketch compression keeps a closed loop and does not change the stored route',()=>{
  const original=[[9,48],[9.001,48.0011],[9.001000001,48.001100001],[9.009,48.008],[9,48]]
  const points=original.map(point=>Object.freeze([...point]))
  const sketch=courseSketch(Object.freeze(points))
  assert.equal(sketch.first,sketch.last)
  assert.equal(sketch.line.split(' ').length,4)
  assert.deepEqual(points,original)
  for(const token of sketch.line.split(' ')){
    const [x,y]=token.split(',').map(Number)
    assert.ok(x>=13&&x<=77&&y>=15&&y<=45)
  }
})
