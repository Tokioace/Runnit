import test from 'node:test'
import assert from 'node:assert/strict'
import {MercatorCoordinate} from 'maplibre-gl'
import {mapStride,runnerYaw} from '../src/lib/mapRunnerMotion.ts'
import {SKYLINE_ID,skylineLayer,attachSkylineRunner,skylineView} from '../src/lib/mapSkyline.ts'
import {cityLot,blockInstances,stride,gardenEdge} from '../src/lib/mapBlocks.ts'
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

// Synthetic parcels in local metres. Keep expected areas independent of
// the triangulator and the instance-generation code.
const origin=MercatorCoordinate.fromLngLat([9,47])
const unit=origin.meterInMercatorCoordinateUnits()
const ring=points=>points.map(([x,y])=>new MercatorCoordinate(origin.x+x*unit,origin.y+y*unit).toLngLat().toArray())
const box=(x,y,w,h)=>ring([[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]])
const rows=(data,start,count)=>Array.from({length:count},(_,i)=>
  Array.from(data.subarray((start+i)*stride,(start+i+1)*stride)))

test('adjacent buildings share exact ground vertices, and every wall meets the next wall',()=>{
  const lots=[1,21].map(x=>cityLot([box(x,2,20,19)],origin))
  assert.ok(lots.every(lot=>lot.convex))
  const edges=lots.map(lot=>{
    const {data,walls,roofs}=blockInstances([lot])
    assert.ok(walls>4 && roofs>0)
    assert.equal(data.length,(walls+roofs)*stride)
    assert.ok(data.every(Number.isFinite))
    const segments=rows(data,0,walls)
    for(const [i,row] of segments.entries()){
      assert.equal(row[7],0)
      assert.deepEqual(row.slice(10,12),segments[(i+1)%walls].slice(8,10))
    }
    return segments.filter(r=>r[8]===21 && r[10]===21).map(r=>r.slice(8,12))
  })
  assert.ok(edges[0].length>1)
  assert.deepEqual(edges[0],edges[1].reverse().map(([x,y,u,v])=>[u,v,x,y]))
  assert.equal(edges[0][0][1],2)
  assert.equal(edges[0].at(-1)[3],21)
})

test('roofs preserve the entire L-shaped notch and courtyard in either winding',()=>{
  const notch=ring([[1,1],[31,1],[31,11],[11,11],[11,31],[1,31],[1,1]])
  for(const [polygon,expectedArea,edges] of [
    [[notch],30*30-20*20,6],
    [[box(1,1,30,30),box(8,8,12,16).reverse()],30*30-12*16,8],
  ])for(const shape of [polygon,polygon.map(r=>r.toReversed())]){
    const lot=cityLot(shape,origin)
    assert.equal(lot.convex,false)
    const {data,walls,roofs}=blockInstances([lot])
    assert.equal(walls,edges)
    let area=0
    for(const row of rows(data,walls,roofs)){
      assert.equal(row[6],0)
      assert.equal(row[7],1)
      const [x,y,a,b,u,v]=row.slice(8,14)
      area+=Math.abs((a-x)*(v-y)-(b-y)*(u-x))/2
    }
    assert.ok(Math.abs(area-expectedArea)<.001, 'Unexpected roof area '+area)
  }
})

test('open, degenerate, malformed and oversized footprints do not enter the instance data',()=>{
  const shape=box(1,1,8,8)
  for(const polygon of [[],[[]],[shape.slice(0,-1)],[[shape[0],shape[0],shape[1],shape[0]]],
    [box(1,1,.1,9)],[box(1,1,1800,3)],Array(33).fill(shape),[Array(1025).fill(shape[0])],
    ...[[NaN,0],[0,Infinity],[181,0],[0,89]].map(p=>[[shape[0],p,...shape.slice(2)]])])
    assert.equal(cityLot(polygon,origin),undefined)
  assert.equal(blockInstances([]).data.length,0)
})

test('park trees stay inside, riverbank trees outside, and garden instances stay bounded',()=>{
  const park=box(5,5,60,60)
  for(const water of [false,true])for(const shape of [park,park.toReversed()]){
    const out=[]
    gardenEdge(shape,origin,water,out)
    const {data,walls,roofs,trees}=blockInstances([cityLot([box(1,1,3,3)],origin)],out)
    assert.ok(trees>0)
    assert.equal(data.length,(walls+roofs+trees)*stride)
    for(const [x,y,r] of rows(data,walls+roofs,trees)){
      assert.ok(r>0)
      // An evenly spaced tree can land exactly on the adjoining edge.
      assert.equal(x>=5 && x<=65 && y>=5 && y<=65,!water)
    }
  }
  const out=[]
  for(const invalid of [[],[[NaN,0],...park.slice(1)],box(5,5,1,1),box(500,500,60,60)])
    gardenEdge(invalid,origin,false,out)
  assert.equal(out.length,0)
  for(let i=0;i<30;i++)gardenEdge(park,origin,false,out)
  assert.equal(out.length,360*stride)
})

test('equal village footprints have a repeatable skyline independent of the camera',()=>{
  const origin=MercatorCoordinate.fromLngLat([9,47])
  const panned=MercatorCoordinate.fromLngLat([9.01,47.02])
  const heights=new Set(), shapes=new Set()
  for(let i=0;i<80;i++){
    const ring=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([x,y])=>[9+i*.0004+x*.00009,47+y*.00006])
    const site=cityLot([ring],origin)
    const again=cityLot([ring],panned)
    assert.equal(site.design,again.design)
    assert.ok(Math.abs(site.height-again.height)<.1)
    heights.add(Math.round(site.height))
    shapes.add([.20,.41,.60,.81,1].findIndex(t=>site.design<t))
  }
  assert.equal(shapes.size,5)
  assert.ok(heights.size>15)
})

test('tilt and style teardown stop skyline work, repeated idle does not start a render loop',()=>{
  const listeners=new Map()
  let pitch=0,render=0, owner={}
  const map={
    on:(e,f)=>listeners.set(e,f),
    off:(e,f)=>{assert.equal(listeners.get(e),f);listeners.delete(e)},
    getZoom:()=>16,getPitch:()=>pitch,getCenter:()=>[9,47],
    getCanvas:()=>({clientWidth:390,clientHeight:844}),
    getLayer:id=>id===SKYLINE_ID?owner:['footprints','park','water'].includes(id)?{id}:undefined,
    queryRenderedFeatures(bounds,{layers}){
      assert.deepEqual(bounds,[[0,pitch>60?844*.28:0],[390,844]])
      assert.deepEqual(layers,layers[0]==='footprints'?['footprints']:['park','water'])
      return layers.map(id=>({layer:{id},geometry:{type:'Polygon',coordinates:[box(5,5,20,20)]}}))
    },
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
  pitch=0
  listeners.get('moveend')()
  listeners.get('idle')()
  // With a populated skyline, going flat must return before touching WebGL.
  layer.render(null,{})
  assert.equal(render,1)
  pitch=68
  listeners.get('sourcedata')({sourceId:'openmaptiles'})
  listeners.get('idle')()
  assert.equal(render,2)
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

test('building clearance follows the actual projected fix and the current model size, independently per map',()=>{
  let renders=0
  const camera={x:156,y:381}
  const coords=[10.237,48.761]
  const map={
    getCanvas:()=>({clientWidth:390,clientHeight:844}),
    project:point=>{assert.deepEqual(point,coords);return camera},
    triggerRepaint:()=>renders++,
  }
  const node={clientWidth:142}
  const idle=skylineView(map)
  assert.ok(idle.x<-390)
  const release=attachSkylineRunner(map,coords,node)
  assert.deepEqual(skylineView(map),{x:-39,y:41,width:390,height:844,scale:142})
  assert.deepEqual(skylineView({...map}),idle)
  camera.x=314
  camera.y=505
  node.clientWidth=86
  assert.deepEqual(skylineView(map),{x:119,y:-83,width:390,height:844,scale:86})
  const detach=attachSkylineRunner(map,coords,node)
  release()
  assert.equal(skylineView(map).x,119)
  camera.x=NaN
  assert.ok(skylineView(map).x<-390)
  camera.x=195
  detach()
  assert.deepEqual(skylineView(map),idle)
  assert.equal(renders,3)
})
