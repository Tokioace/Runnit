import test from 'node:test'
import assert from 'node:assert/strict'
import {finishCaption,routePins} from '../src/street/mapPins.ts'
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

test('the 60 m finish caption clears the raised start pin on a narrow pitched track',()=>{
  const start={x:91,y:76},end={x:111,y:30},tail={x:120,y:9}
  assert.equal(finishCaption(start,end,tail,282,136),'right')
  // Reverse the projected track across the map area outside the 55 px tools.
  const mirror=({x,y})=>({x:227-x,y})
  assert.equal(finishCaption(mirror(start),mirror(end),mirror(tail),282,136),'left')
  assert.deepEqual(end,{x:111,y:30})
})

test('finish captions preserve a clear preferred side and avoid the runout and controls',()=>{
  const point=(x,y)=>({x,y})
  const side=(a,b,c)=>finishCaption(a,b,c,300,150)
  assert.equal(side(point(55,70),point(130,70),point(165,70)),'above')
  assert.equal(side(point(55,12),point(130,12),point(165,12)),'left')
  assert.equal(side(point(65,118),point(65,50),point(65,15)),'right')
  assert.equal(side(point(218,118),point(218,50),point(218,15)),'left')
  assert.equal(side(point(140,126),point(110,62),point(87,38)),'right')
})
