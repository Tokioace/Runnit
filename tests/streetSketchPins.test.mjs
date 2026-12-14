import test from 'node:test'
import assert from 'node:assert/strict'
import {routePins} from '../src/street/mapPins.ts'
import {sketchPins} from '../src/street/sketchPins.ts'

function layout(points,editable=false) {
  const {pins}=routePins(points,points,editable)
  return sketchPins(pins,point=>point)
}

test('a nearly closed walking route keeps both projected endpoints and separates A and B',()=>{
  const points=[[91,150],[91,30],[209,30],[91,134]]
  const marks=layout(points,true)
  assert.deepEqual(marks.map(m=>m.label),['A','1','2','B'])
  assert.deepEqual(marks.map(m=>[m.x,m.y]),points)
  assert.deepEqual(marks.map(m=>[m.cx,m.cy]),[[115,150],[91,30],[209,30],[67,134]])
  assert.deepEqual(layout(points),[marks[0],marks[3]])
})

test('close endpoints at every edge keep both badges in the sketch, including reverse direction',()=>{
  for(const x of [28,39,150,261,272])for(const y of [30,39,90,141,150]){
    const pair=[[x,y],[x+(x<150?3:-3),y+(y<90?7:-7)]]
    for(const points of [pair,[...pair].reverse()]){
      const [a,b]=layout(points)
      assert.ok(Math.hypot(a.cx-b.cx,a.cy-b.cy)>=32)
      for(const m of [a,b]){
        assert.ok(m.cx>=16&&m.cx<=284&&m.cy>=16&&m.cy<=164)
        assert.equal(Math.hypot(m.cx-m.x,m.cy-m.y),24)
      }
    }
  }
})

test('a real loop, an ordinary open course and pending stops need no leader lines',()=>{
  assert.deepEqual(layout([]),[])
  for(const points of [[[28,30]],[[28,30],[60,30]],[[28,30],[180,90],[28,30]]]){
    const marks=layout(points)
    for(const m of marks)assert.deepEqual([m.cx,m.cy],[m.x,m.y])
    if(points.length===3)assert.deepEqual(marks.map(m=>m.label),['A/B'])
  }
})
