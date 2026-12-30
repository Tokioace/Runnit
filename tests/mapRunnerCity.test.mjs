import test from 'node:test'
import assert from 'node:assert/strict'
import {MercatorCoordinate} from 'maplibre-gl'
import {mapStride,runnerYaw} from '../src/lib/mapRunnerMotion.ts'
import {towerSite,skylineLayer} from '../src/lib/mapSkyline.ts'
import {mapRunnerPose} from '../src/components/map/mapRunnerPose.ts'
import {teamPaletteSize} from '../src/street/motion/studio/teamStride.ts'
import {screenHeading} from '../src/lib/routeStartGuide.ts'
import {MAX_LIVE_FIX_AGE_MS} from '../src/lib/sprintGps.ts'

const now=20_000
const sample=(east,age=0,accuracy=2)=>({lat:0,lng:east/111195,sampledAtMs:now-age,accuracyMeters:accuracy})
const empty={speed:null,heading:null}

test('GPS animation ignores invalid fixes, reported standstill, jitter and implausible jumps',()=>{
  const moving={speed:1.55,heading:80}
  for(const fix of [sample(0,-1),sample(0,MAX_LIVE_FIX_AGE_MS+1),sample(0,0,20),
    sample(0,0,NaN),{...sample(0),lat:91},{...sample(0),sampledAtMs:NaN}])
    assert.equal(mapStride([fix],moving,now),undefined)
  const pair=[sample(8),sample(0,2000)]
  for(const speed of [0,.28,-1,50,NaN])
    assert.equal(mapStride(pair,{speed,heading:90},now),undefined)
  for(const fixes of [[],[sample(0)],[sample(2),sample(0,1500)],[sample(30),sample(0,1000)],
    [sample(7,1100),sample(0)],[sample(7),sample(0,1000,25)],[sample(8),sample(0,3500)]])
    assert.equal(mapStride(fixes,empty,now),undefined)
})

test('only a valid course or separated fixes face the moving Runner, with an acquisition deadline',()=>{
  const pair=[sample(8),sample(0,2000)]
  const before=structuredClone(pair)
  assert.deepEqual(mapStride(pair,{speed:1.55,heading:0},now+1200),
    {speed:1.55,course:0,expires:now+MAX_LIVE_FIX_AGE_MS})
  assert.equal(mapStride([sample(0)],{speed:1.55,heading:NaN},now).course,null)
  const step=mapStride(pair,empty,now)
  assert.ok(Math.abs(step.speed-4)<.01)
  assert.equal(step.course,90)
  assert.deepEqual(before,pair)
  assert.equal(runnerYaw(90,0),Math.PI/2)
  assert.equal(runnerYaw(270,0),-Math.PI/2)
  assert.equal(runnerYaw(180,0),0)
  assert.equal(runnerYaw(90,90),Math.PI)
  assert.equal(runnerYaw(null,180),runnerYaw(null,0))
  assert.equal(screenHeading({type:'deviceorientation',alpha:50,absolute:false},0),null)
  assert.equal(screenHeading({webkitCompassHeading:270,webkitCompassAccuracy:32},0),null)
  assert.equal(screenHeading({webkitCompassHeading:270,webkitCompassAccuracy:5},90),0)
})

test('Creator pose is finite for both rigs, breath leaves planted feet still and walking loops',()=>{
  for(const id of [0,1]){
    const pose=new Float32Array(teamPaletteSize)
    const evaluate=(speed,t,breath=0)=>{
      const result=mapRunnerPose(id,pose,t,speed,breath)
      assert.ok(Number.isFinite(result.rise)&&Number.isFinite(result.grip)&&pose.every(Number.isFinite))
      for(let j=0;j<pose.length;j+=8)
        assert.ok(Math.abs(Math.hypot(...pose.slice(j,j+4))-1)<1e-5)
      return pose.slice()
    }
    const a=evaluate(0,0,-1),b=evaluate(0,0,1)
    assert.notEqual(a[5],b[5])
    for(const ankle of [5,10])assert.deepEqual(a.slice(ankle*8,ankle*8+8),b.slice(ankle*8,ankle*8+8))
    const start=evaluate(1.4,0)
    assert.notDeepEqual(start,evaluate(1.4,.5))
    const end=evaluate(1.4,1)
    assert.ok(start.every((v,i)=>Math.abs(end[i]-v)<1e-6))
    for(let i=0;i<32;i++)for(const speed of [1.4,4])evaluate(speed,i/32)
  }
})

test('only genuine footprint interiors get a skyline, excluding courtyards and gaps',()=>{
  const origin=MercatorCoordinate.fromLngLat([0,0])
  const box=(r)=>[[-r,-r],[r,-r],[r,r],[-r,r],[-r,-r]]
  const footprint=box(.00008)
  const site=towerSite([footprint],origin)
  assert.ok(site.radius>8&&site.radius<=8.91&&site.height>site.radius*2)
  assert.deepEqual(site,towerSite([footprint],origin))
  assert.equal(towerSite([],origin),undefined)
  assert.equal(towerSite([box(.00001)],origin),undefined)
  assert.equal(towerSite([footprint,box(.00004)],origin),undefined)
  assert.equal(towerSite([[[-2,-2],[2,-2],[2,-1],[-1,-1],[-1,2],[-2,2],[-2,-2]]
    .map(v=>v.map(n=>n*.0001))],origin),undefined)
})

test('equal village footprints have a repeatable skyline independent of the camera',()=>{
  const origin=MercatorCoordinate.fromLngLat([9,47])
  const panned=MercatorCoordinate.fromLngLat([9.01,47.02])
  const heights=new Set(), shapes=new Set()
  for(let i=0;i<80;i++){
    const ring=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([x,y])=>[9+i*.0004+x*.00009,47+y*.00006])
    const site=towerSite([ring],origin)
    const again=towerSite([ring],panned)
    assert.equal(site.design,again.design)
    assert.ok(Math.abs(site.height-again.height)<.1)
    heights.add(Math.round(site.height))
    shapes.add([.26,.53,.75,1].findIndex(t=>site.design<t))
  }
  assert.equal(shapes.size,4)
  assert.ok(heights.size>15)
})

test('tilt and style teardown stop skyline work, repeated idle does not start a render loop',()=>{
  const listeners=new Map()
  let pitch=0,render=0, owner={}
  const map={
    on:(e,f)=>listeners.set(e,f),
    off:(e,f)=>{assert.equal(listeners.get(e),f);listeners.delete(e)},
    getZoom:()=>16,getPitch:()=>pitch,getCenter:()=>[0,0],getLayer:()=>owner,
    queryRenderedFeatures:({layers})=>{assert.deepEqual(layers,['footprints']);return []},
    triggerRepaint:()=>render++
  }
  const layer=skylineLayer(map,'footprints')
  layer.onAdd()
  listeners.get('idle')()
  assert.equal(render,0)
  pitch=46
  listeners.get('moveend')()
  listeners.get('idle')()
  listeners.get('idle')()
  listeners.get('sourcedata')({sourceId:'runnit-gps-radar'})
  listeners.get('idle')()
  assert.equal(render,1)
  listeners.get('style.load')()
  assert.ok(listeners.size)
  owner={}
  listeners.get('style.load')()
  assert.equal(listeners.size,0)
  layer.onRemove()
  layer.onAdd()
  listeners.get('remove')()
  assert.equal(listeners.size,0)
})
