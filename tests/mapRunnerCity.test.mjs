import test from 'node:test'
import assert from 'node:assert/strict'
import {MercatorCoordinate} from 'maplibre-gl'
import {mapStride,runnerYaw} from '../src/lib/mapRunnerMotion.ts'
import {SKYLINE_ID,skylineLayer,attachSkylineRunner,skylineView,rememberSkyline} from '../src/lib/mapSkyline.ts'
import {cityLot,blockInstances,stride} from '../src/lib/mapBlocks.ts'
import {readTree,writeTrees} from '../src/lib/mapVegetation.ts'
import {paintDetails,DETAIL_SOURCE} from '../src/lib/mapDetailLayers.ts'
import {buildings,buildingIndex} from '../src/lib/mapArchitecture.ts'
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

test('a change of direction uses the most recent reliable leg, including on a rotated map',()=>{
  const turn=[sample(5),sample(10,1000),sample(0,2000)]
  const west=mapStride(turn,empty,now)
  assert.equal(west.course,270)
  assert.ok(Math.abs(west.speed-5)<.01)
  assert.equal(runnerYaw(west.course,90),0)
  assert.equal(runnerYaw(west.course,-90),-Math.PI)
  assert.deepEqual(mapStride(turn,{speed:2,heading:null},now),
    {speed:2,course:270,expires:now+MAX_LIVE_FIX_AGE_MS})
  assert.equal(mapStride(turn,{speed:2,heading:175},now).course,175)
})

test('a repeated position stops inferred motion, but small moving steps can still accumulate',()=>{
  const stopped=[sample(8),sample(8,1000),sample(0,2000)]
  assert.equal(mapStride(stopped,empty,now),undefined)
  assert.deepEqual(mapStride(stopped,{speed:1.5,heading:null},now),
    {speed:1.5,course:null,expires:now+MAX_LIVE_FIX_AGE_MS})
  const walking=[sample(6),sample(3,1000),sample(0,2000)]
  const east=mapStride(walking,empty,now)
  assert.equal(east.course,90)
  assert.ok(Math.abs(east.speed-3)<.01)
  assert.equal(mapStride(walking,empty,now+1100),undefined)
})

test('a quick identical fix stops an old inferred stride without discarding real short steps',()=>{
  for(const gap of [250,499,500]){
    const paused=[sample(8),sample(8,gap),sample(0,2000)]
    assert.equal(mapStride(paused,empty,now),undefined)
    assert.deepEqual(mapStride(paused,{speed:1.5,heading:null},now),
      {speed:1.5,course:null,expires:now+MAX_LIVE_FIX_AGE_MS})
    const moving=[sample(4,0,1),sample(4-gap*.002,gap,1),sample(0,2000,1)]
    const step=mapStride(moving,empty,now)
    assert.equal(step.course,90)
    assert.ok(Math.abs(step.speed-2)<.01)
  }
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
    const {data,walls,roofs,crowns}=blockInstances([lot])
    assert.ok(walls>4 && roofs>0)
    assert.equal(data.length,(walls+roofs+crowns)*stride)
    assert.ok(data.every(Number.isFinite))
    const segments=rows(data,0,walls)
    for(const [i,row] of segments.entries()){
      assert.ok(row[7]>=.1 && row[7]<=1)
      assert.deepEqual(row.slice(10,12),segments[(i+1)%walls].slice(8,10))
    }
    return segments.filter(r=>r[8]===21 && r[10]===21).map(r=>r.slice(8,12))
  })
  assert.ok(edges[0].length>1)
  assert.deepEqual(edges[0],edges[1].reverse().map(([x,y,u,v])=>[u,v,x,y]))
  assert.equal(edges[0][0][1],2)
  assert.equal(edges[0].at(-1)[3],21)
})

const notch=ring([[1,1],[31,1],[31,11],[11,11],[11,31],[1,31],[1,1]])
const courtyard=[box(1,1,30,30),box(8,8,12,16).reverse()]
const windings=polygon=>[polygon,polygon.map(r=>r.toReversed())]

test('long roofs keep a common metre scale along the block even after rotation and reversed winding',()=>{
  for(const length of [20,115]){
    const footprint=ring([[0,0],[length,0],[length,8],[0,8],[0,0]].map(([x,y])=>[.8*x-.6*y,.6*x+.8*y]))
    for(const shape of windings([footprint])){
      const {data,walls,roofs}=blockInstances([cityLot(shape,origin)])
      assert.ok(roofs>1)
      for(const row of rows(data,walls,roofs)){
        const [c,s]=row.slice(14,16)
        assert.ok(Math.abs(c-.8)<1e-5 && Math.abs(s-.6)<1e-5)
        assert.ok(Math.abs(Math.hypot(c,s)-1)<1e-6)
      }
    }
  }
})

test('roofs preserve the entire L-shaped notch and courtyard in either winding',()=>{
  for(const [polygon,expectedArea,edges] of [
    [[notch],30*30-20*20,6],
    [courtyard,30*30-12*16,8],
  ])for(const shape of windings(polygon)){
    const lot=cityLot(shape,origin)
    assert.equal(lot.convex,false)
    const {data,walls,roofs}=blockInstances([lot])
    assert.equal(walls,edges)
    let area=0
    for(const row of rows(data,walls,roofs)){
      assert.equal(row[6],0)
      assert.equal(row[7],data[7])
      const [x,y,a,b,u,v]=row.slice(8,14)
      area+=Math.abs((a-x)*(v-y)-(b-y)*(u-x))/2
    }
    assert.ok(Math.abs(area-expectedArea)<.001, 'Unexpected roof area '+area)
  }
})

// Independently intersect each edge with the rotated footprint, padded by
// one centimetre. Testing a circle of radius max(rx,ry) would reject narrow
// tilted domes, while using an ellipse for a fin would miss its corners.
function checkClearance(lot,part){
  const [,,,,x,y,shape,,rx,ry,,,c,s]=part
  const project=([u,v])=>[(u-x)*c+(v-y)*s,(v-y)*c-(u-x)*s]
  const w=rx+.01,h=ry+.01
  for(const [index,boundary] of lot.rings.entries()){
    let inside=false
    for(let i=0;i<boundary.length;i++){
      const a=boundary[i],b=boundary[(i+1)%boundary.length]
      if((a[1]>y)!==(b[1]>y) && x<a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]))inside=!inside
      const [u,v]=project(a),[p,q]=project(b)
      if(shape===4){
        // Separating axes of the fin's rectangle and the boundary segment.
        const alongX=Math.min(u,p)>w || Math.max(u,p)<-w
        const alongY=Math.min(v,q)>h || Math.max(v,q)<-h
        const cross=Math.abs(u*q-v*p)
        assert.ok(alongX || alongY || cross>w*Math.abs(q-v)+h*Math.abs(p-u),'fin reaches boundary')
      }else{
        // Scale the ellipse to a unit circle, then use the closest point
        // on the finite segment, including both endpoints of a concave edge.
        const ax=u/w,ay=v/h,dx=(p-u)/w,dy=(q-v)/h
        const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy)))
        assert.ok(Math.hypot(ax+t*dx,ay+t*dy)>1,'roof detail reaches boundary')
      }
    }
    assert.equal(inside,index===0,'detail centre must be on the roof and outside each courtyard')
  }
}

const seeds=[0,1,0x7fffffff,0x80000000,0xda761e9b,0xffffffff]

test('long blocks have distinct raised silhouettes fitted between alleys, setbacks and courtyard edges',()=>{
  const design=(buildings.findIndex(([name])=>name==='LAGOON')+.5)/buildings.length
  for(const polygon of [[box(1,1,65,13)],[box(1,1,77,28),box(8,10,52,10).reverse()],
    [ring([[1,1],[72,1],[72,9],[39,9],[39,16],[1,16],[1,1]])]]){
    for(const shape of windings(polygon)){
      const silhouettes=new Set()
      for(let seed=0;seed<5;seed++){
        const lot={...cityLot(shape,origin),design,seed}
        const {data,walls,roofs,crowns}=blockInstances([lot])
        assert.ok(crowns>=3 && crowns<=8)
        const roof=rows(data,walls,roofs)
        const [x,y,width]=roof[0].slice(4,7)
        const depth=roof[0][16]
        assert.ok(width>=13 && depth>=3.6)
        for(const row of roof){
          assert.deepEqual(row.slice(4,8),[x,y,width,data[7]])
          assert.deepEqual(row.slice(14,17),[roof[0][14],roof[0][15],depth])
          assert.equal(row[18]>>15,seed+1)
        }
        const parts=rows(data,walls+roofs,crowns)
        for(const part of parts){
          checkClearance(lot,part)
          assert.ok(part[10]>=0 && part[10]<part[11] && part[11]<=1)
        }
        assert.ok(parts.some(p=>p[10]<=data[7] && p[11]>data[7]))
        for(const [,,height,,u,v,,,,,,top] of parts){
          const dx=u-x,dy=v-y
          assert.ok(Math.abs(dx*roof[0][14]+dy*roof[0][15])<width/2)
          assert.ok(Math.abs(dx*roof[0][15]-dy*roof[0][14])<depth/2)
          assert.ok(height*top<=Math.fround(lot.height))
        }
        silhouettes.add(parts.map(p=>p[6]).join(','))
      }
      assert.equal(silhouettes.size,5)
    }
  }
})

test('all twelve families keep seeded geometry stable and every crown on its parcel',()=>{
  assert.equal(stride,20)
  assert.deepEqual(buildings.map(([name])=>name),[
    'SAIL','BIOSPHERE','TERRACES','OBSERVATORY','MARINA','TWIN',
    'ATRIUM','GARDEN','ARCADE','CRYSTAL','LAGOON','ORBIT',
  ])
  assert.equal(buildingIndex(1),11)
  const greenery=[]
  writeTrees([readTree({},box(40,40,9,9)[0],origin)],greenery)
  assert.ok(greenery.length>0)
  const treeData=new Float32Array(greenery)
  for(const polygon of [[box(1,1,23,17)],[notch],courtyard])for(const shape of windings(polygon)){
    const site=cityLot(shape,origin)
    for(const [i,[name,multiplier]] of buildings.entries()){
      assert.ok(multiplier>0)
      assert.equal(buildingIndex(i/12),i)
      assert.equal(buildingIndex((i+1)/12-1e-7),i)
      const variants=Array.from({length:4},()=>new Set())
      for(const seed of seeds){
        const lot={...site,design:(i+.5)/12,seed}
        const packed=blockInstances([lot],greenery)
        assert.deepEqual(packed,blockInstances([lot],greenery))
        const {data,walls,roofs,trees,crowns}=packed
        assert.ok(data.every(Number.isFinite))
        assert.ok(Number.isInteger(crowns) && crowns>=0 && crowns<=8)
        assert.equal(data.length,(walls+roofs+trees+crowns)*stride)
        assert.deepEqual(data.slice((walls+roofs)*stride,(walls+roofs+trees)*stride),treeData)
        const deck=data[7],profile=data.slice(16,20)
        assert.ok(deck>=.1 && deck<=1)
        if(name==='SAIL' || name==='CRYSTAL'){
          assert.equal(crowns,0)
          assert.ok(deck>=.9)
        }
        profile.forEach((value,k)=>variants[k].add(value))
        for(let j=0;j<walls+roofs;j++){
          assert.equal(data[j*stride+7],deck)
          assert.deepEqual(data.subarray(j*stride+16,j*stride+20),profile)
        }
        for(const part of rows(data,walls+roofs+trees,crowns)){
          const [,,,,,,kind,finish,rx,ry,low,high,c,s]=part
          assert.deepEqual(part.slice(0,4),[...lot.centre,lot.height,lot.design].map(Math.fround))
          assert.deepEqual(part.slice(16),Array.from(profile))
          assert.ok(Number.isInteger(kind) && kind>=0 && kind<6)
          assert.ok(Number.isInteger(finish) && finish>=0 && finish<8)
          assert.ok(rx>0 && ry>0 && low>=0 && low<high && high<=1)
          assert.ok(Math.abs(Math.hypot(c,s)-1)<1e-6)
          checkClearance(lot,part)
        }
      }
      assert.ok(variants.every(values=>values.size>1),name+' must vary all four shader traits')
    }
  }
})

test('changing only the seed varies the building and ornament geometry within families',()=>{
  const lot=cityLot([box(1,1,24,24)],origin)
  // Compare only samples from one family at a time. Varying the family
  // while keeping twelve fixed templates would otherwise pass this check.
  const features={
    deck:({data})=>data[7],
    count:({crowns})=>crowns,
    heights:(_,part)=>part.slice(10,12),
    radii:(_,part)=>part.slice(8,10),
    position:(_,part)=>part.slice(4,6),
    material:(_,part)=>part[7],
  }
  const varied=new Set()
  for(const i of buildings.keys()){
    const seen=new Map(Object.keys(features).map(name=>[name,new Set()]))
    for(let n=0;n<32;n++){
      const seed=Math.imul(n+1,0x9e3779b9)>>>0
      const packed=blockInstances([{...lot,design:(i+.5)/12,seed}])
      const {data,walls,roofs,crowns}=packed
      if(!crowns)continue
      const first=data.subarray((walls+roofs)*stride)
      for(const [name,value] of Object.entries(features)){
        const samples=seen.get(name)
        samples.add(String(value(packed,first)))
        if(samples.size>1)varied.add(name)
      }
    }
  }
  assert.deepEqual(varied,new Set(Object.keys(features)))
})

test('small lots still get walls and a roof, without overhanging ornaments',()=>{
  const tiny=cityLot([box(1,1,3,3)],origin)
  for(const i of buildings.keys())for(const seed of seeds){
    const {walls,roofs,crowns}=blockInstances([{...tiny,design:(i+.5)/12,seed}])
    assert.ok(walls>0 && roofs>0)
    assert.equal(crowns,0)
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

test('mapped tree instances retain the exact fix, skip invalid coordinates and stay bounded',()=>{
  const points=box(5,5,60,60)
  const out=[]
  writeTrees(points.map(p=>readTree({},p,origin)),out)
  const {data,walls,roofs,trees,crowns}=blockInstances([cityLot([box(1,1,3,3)],origin)],out)
  assert.equal(trees,4)
  assert.equal(data.length,(walls+roofs+trees+crowns)*stride)
  for(const [x,y,r] of rows(data,walls+roofs,trees)){
    assert.ok(r>0)
    assert.ok([5,65].includes(x)&&[5,65].includes(y))
  }
  for(const invalid of [[],[NaN,0],[89,97],box(500,500,60,60)[0]])
    assert.equal(readTree({},invalid,origin),undefined)
  const dense=[]
  writeTrees(Array.from({length:700},(_,i)=>({at:[i/4,0],tone:.2,radius:1})),dense)
  assert.equal(dense.length,600*stride)
})

test('equal village footprints have a repeatable skyline independent of the camera',()=>{
  const origin=MercatorCoordinate.fromLngLat([9,47])
  const panned=MercatorCoordinate.fromLngLat([9.01,47.02])
  const heights=new Set(), shapes=new Set()
  for(let i=0;i<80;i++){
    const ring=[[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([x,y])=>[9+i*.0004+x*.00009,47+y*.00006])
    const site=cityLot([ring],origin)
    const again=cityLot([ring],panned)
    assert.ok(Number.isInteger(site.seed) && site.seed>=0 && site.seed<=0xffffffff)
    assert.equal(site.seed,again.seed)
    assert.equal(site.design,again.design)
    assert.ok(Math.abs(site.height-again.height)<.1)
    heights.add(Math.round(site.height))
    assert.ok(site.design>=0 && site.design<1 && site.height>0 && site.height<=78)
    assert.equal(buildingIndex(site.design),buildingIndex(Math.fround(site.design)))
    shapes.add(buildingIndex(site.design))
  }
  assert.equal(shapes.size,12)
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
  assert.equal(rememberSkyline(map),undefined)
  listeners.get('idle')()
  assert.equal(render,0)
  pitch=46
  listeners.get('moveend')()
  listeners.get('idle')()
  listeners.get('idle')()
  listeners.get('sourcedata')({sourceId:'runnit-gps-radar'})
  listeners.get('idle')()
  assert.equal(render,1)
  const restore=rememberSkyline(map)
  assert.equal(typeof restore,'function')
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
  restore()
  restore()
  assert.equal(render,3,'the return reuses the departure neighbourhood before idle')
  listeners.get('idle')()
  assert.equal(render,4)
  listeners.get('style.load')()
  assert.ok(listeners.size)
  owner={}
  listeners.get('style.load')()
  assert.equal(rememberSkyline(map),undefined)
  restore()
  assert.equal(render,4,'a retired layer cannot overwrite the new view')
  assert.equal(listeners.size,0)
  layer.onRemove()
  layer.onAdd()
  listeners.get('remove')()
  assert.equal(listeners.size,0)
})

test('returning from an event cannot restore neighbourhood details after opting out',()=>{
  const listeners=new Map()
  let paints=0
  const owner={}
  const map={
    on:(e,f)=>listeners.set(e,f),off:e=>listeners.delete(e),
    getZoom:()=>17,getPitch:()=>46,getCenter:()=>[9,47],
    getCanvas:()=>({clientWidth:390,clientHeight:844}),
    getLayer:id=>id===SKYLINE_ID||id==='footprints'?owner:undefined,
    getSource:()=>({setData(){listeners.get('sourcedata')({sourceId:DETAIL_SOURCE})}}),
    queryRenderedFeatures:()=>[{properties:{},geometry:{type:'Polygon',coordinates:[box(5,5,20,20)]}}],
    triggerRepaint:()=>paints++
  }
  const layer=skylineLayer(map,'footprints')
  layer.onAdd()
  paintDetails(map,[{properties:{natural:'shrub'},geometry:{type:'Point',coordinates:[9,47]}}])
  listeners.get('idle')()
  const restore=rememberSkyline(map)
  paintDetails(map,[])
  listeners.get('idle')()
  assert.equal(paints,2)
  restore()
  assert.equal(paints,2)
  layer.onRemove()
})

test('tracking fixes while flat, zoomed out or without a skyline never requests a city frame',()=>{
  let pitch=0,zoom=16,present=true
  const map={
    getLayer:id=>present && id===SKYLINE_ID,
    getPitch:()=>pitch,getZoom:()=>zoom,
    getRenderWorldCopies:()=>false,
    getCanvas:()=>({clientWidth:320,clientHeight:568}),
    project:()=>({x:100,y:284}),
    triggerRepaint(){assert.fail('unnecessary city frame')},
  }
  const track=()=>attachSkylineRunner(map,[9,47],{clientWidth:100})
  const release=track()
  pitch=46
  assert.equal(skylineView(map).x,-60)
  zoom=12
  release()
  track()()
  zoom=16
  present=false
  track()()
})

test('building clearance follows the actual projected fix and the current model size, independently per map',()=>{
  let renders=0
  const camera={x:156,y:381}
  const coords=[10.237,48.761]
  const map={
    getCanvas:()=>({clientWidth:390,clientHeight:844}),
    getLayer:id=>id===SKYLINE_ID,getPitch:()=>46,getZoom:()=>16,
    getRenderWorldCopies:()=>true,getCenter:()=>({lng:10.237}),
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

for(const direction of [1,-1])test('building clearance follows the nearest world across '+direction*180+'° without moving GPS',()=>{
  const fix=Object.freeze([direction*179.9999,48.761])
  let center=-fix[0], copies=true
  const world=512*2**16
  const map={
    getCanvas:()=>({clientWidth:390,clientHeight:844}),
    getLayer:id=>id===SKYLINE_ID,getPitch:()=>46,getZoom:()=>16,triggerRepaint(){},
    getRenderWorldCopies:()=>copies,getCenter:()=>({lng:center}),
    project(point){
      assert.equal(point[1],fix[1])
      const x=MercatorCoordinate.fromLngLat(point).x-MercatorCoordinate.fromLngLat([center,fix[1]]).x
      return {x:195+x*world,y:422}
    }
  }
  const release=attachSkylineRunner(map,fix,{clientWidth:142})
  const offset=direction*.0002/360*world
  assert.ok(Math.abs(skylineView(map).x+offset)<1e-6,'Clearance missed the displayed marker')
  copies=false
  assert.ok(Math.abs(skylineView(map).x-(direction*world-offset))<1e-6,'Single-world map wrapped the fix')
  copies=true
  center=fix[0]
  assert.equal(skylineView(map).x,0,'Camera return should use the original fix')
  release()
})
