import test from 'node:test'
import assert from 'node:assert/strict'
import {landmarkMesh} from '../src/lib/mapLandmarkMesh.ts'
import {sportsModel} from '../src/lib/mapSportsModels.ts'

function model(kind,width,depth,height){
  let peak=0
  const lights=[],data=[],aisleLights=[],fieldLines=[],crests=[]
  sportsModel(kind,landmarkMesh({x:0,y:0,width,depth,height,seed:42,angle:0},data))
  assert.equal(data.length%20,0)
  for(let i=0;i<data.length;i+=20){
    const glow=data[i+3]
    const [a,b,c]=[4,8,12].map(j=>data.slice(i+j,i+j+3))
    for(const [x,y,z] of [a,b,c]){
      assert.ok(Math.abs(x)<=width/2+1e-8 && Math.abs(y)<=depth/2+1e-8 && z>=0 && z<=height+1e-8)
      peak=Math.max(peak,z)
      if(z>height*.982)crests.push([x,y])
    }
    const [u,v,w]=b.map((n,i)=>n-a[i]),[x,y,z]=c.map((n,i)=>n-a[i])
    assert.ok(Math.hypot(v*z-w*y,w*x-u*z,u*y-v*x)>1e-9)
    assert.ok(glow>=0&&glow<=1)
    if(glow===1)lights.push(a)
    if(glow>.9 && [a,b,c].every(v=>v[2]>height*.1&&v[2]<height*.55))aisleLights.push(a)
    if(glow>.5 && [a,b,c].some(([x,y])=>Math.abs(x)<width*.13&&Math.abs(y)<depth*.19))fieldLines.push(a)
  }
  return {triangles:data.length/20,peak,lights,aisleLights,fieldLines,crests}
}

for(const [kind,height] of [['stadium',20],['track',1.5],['pitch',1.5],['soccer',1.5],['tennis',1.5],['pool',1.5],['sports_hall',10]]){
  test(kind+' geometry stays inside its site and within the mobile triangle budget',()=>{
    for(const [w,d] of [[212,143],[39,39],[62,21]]){
      const {triangles,peak}=model(kind,w,d,height)
      assert.ok(triangles>0 && triangles<=(kind==='stadium'?3500:1200))
      if(kind==='track'||kind==='pitch')assert.ok(peak>0&&peak<.5)
      else assert.ok(peak>height*.5)
    }
  })
}

test('only the stadium has elevated seating and floodlights over all four corners',()=>{
  const stadium=model('stadium',200,140,32)
  const track=model('track',200,140,1.5)
  assert.equal(new Set(stadium.lights.map(([x,y])=>[Math.sign(x),Math.sign(y)].join())).size,4)
  assert.ok(stadium.lights.every(([, ,z])=>z>27))
  assert.ok(stadium.aisleLights.some(([, ,z])=>z<32*.28))
  assert.ok(stadium.aisleLights.some(([, ,z])=>z>32*.34))
  assert.equal(track.lights.length,0)
})

test('paired stadium arches clear the pitch and the hall wings peak at opposite ends',()=>{
  const stadium=model('stadium',200,140,32)
  const hall=model('sports_hall',76,45,14)
  for(const side of [-1,1]){
    assert.ok(stadium.crests.some(([x,y])=>Math.abs(x)<1 && side*y>59))
    assert.ok(hall.crests.some(([x,y])=>side*x>10 && side*y>17))
  }
  assert.ok(stadium.crests.every(([,y])=>Math.abs(y)>55))
})

test('a running oval and an unspecified pitch keep their centres clear of football markings and posts',()=>{
  for(const kind of ['pitch','track']){
    const surface=model(kind,110,66,1.5)
    assert.equal(surface.fieldLines.length,0)
    assert.ok(surface.peak<.5)
  }
  const soccer=model('soccer',110,66,1.5)
  const tennis=model('tennis',32,16,1.5)
  assert.ok(soccer.fieldLines.length>=40) // centre circle
  assert.ok(tennis.fieldLines.length<soccer.fieldLines.length)
  assert.ok(tennis.peak>1 && soccer.peak>1)
})
