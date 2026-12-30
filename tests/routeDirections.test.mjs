import assert from 'node:assert/strict'
import test from 'node:test'
import {routeDirections} from '../src/street/routeDirections.ts'

const arrows=(line,boxes=[])=>routeDirections(line.map(([x,y])=>({x,y})),320,200,boxes)

test('rotation, pitch and reversal follow the selected projected path, including dense geometry',()=>{
  for(const [dx,dy] of [[236,0],[0,-146],[137,59],[-76,-113]]){
    const line=Array.from({length:2048},(_,i)=>[160+dx*(i/2047-.5),100+dy*(i/2047-.5)])
    for(const sign of [1,-1]){
      const result=arrows(sign===1?line:line.toReversed())
      assert.equal(result.length,1)
      const [{x,y,angle}]=result
      assert.ok(Math.abs((x-160)*dy-(y-100)*dx)<1e-6)
      const a=angle*Math.PI/180
      assert.ok(Math.abs(Math.cos(a)*dx+Math.sin(a)*dy-sign*Math.hypot(dx,dy))<1e-6)
    }
  }
})

test('a loop gets a few spaced marks along real legs, avoiding bends and overlapping return paths',()=>{
  const loop=[[25,25],[295,25],[295,175],[25,175],[25,25]]
  const result=arrows(loop)
  assert.equal(result.length,3)
  for(const {x,y,angle} of result)
    assert.ok(y===25&&angle===0 || x===295&&angle===90 || y===175&&Math.abs(angle)===180 || x===25&&angle===-90)
  for(const a of result)for(const b of result)
    if(a!==b)assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=112)
  assert.deepEqual(arrows([[25,80],[295,80],[25,80]]),[])
  const crossing=arrows([[40,30],[280,170],[40,170],[280,30]])
  assert.ok(crossing.length && crossing.every(p=>Math.hypot(p.x-160,p.y-100)>11))
})

test('pins, GPS and labels take priority, with no direction on short or invalid lines',()=>{
  const leg=[[40,100],[280,100]]
  const label={left:115,top:94,right:205,bottom:112}
  const free=arrows(leg,[label])
  assert.equal(free.length,1)
  assert.ok(free[0].x<=104 || free[0].x>=216)
  assert.deepEqual(arrows(leg,[label,{...label,left:0,right:111},{...label,left:212,right:320}]),[])
  for(const path of [[],[[20,50]],[[20,50],[20,50]],[[20,50],[70,50]],[[20,50],[NaN,0],[200,50]]])
    assert.deepEqual(arrows(path),[])
  const zoom=arrows([[-100000,100],[100000,100]])
  assert.ok(zoom.length && zoom.length<=3 && zoom.every(p=>p.x>=14 && p.x<=306))
})
