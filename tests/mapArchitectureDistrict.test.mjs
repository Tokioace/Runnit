import test from 'node:test'
import assert from 'node:assert/strict'
import {MercatorCoordinate} from 'maplibre-gl'
import {buildingIndex,buildings} from '../src/lib/mapArchitecture.ts'
import {districtPlan,mappedHeight} from '../src/lib/mapArchitectureDistrict.ts'
import {cityLot,blockInstances,stride} from '../src/lib/mapBlocks.ts'
import {skylineLayer} from '../src/lib/mapSkyline.ts'

const origin=MercatorCoordinate.fromLngLat([10.237,48.761]),unit=origin.meterInMercatorCoordinateUnits()
const box=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]].map(([u,v])=>
  new MercatorCoordinate(origin.x+u*unit,origin.y+v*unit).toLngLat().toArray())
const site=(x,y,h)=>({...cityLot([box(x,y,24,24)],origin),sourceHeight:mappedHeight(h)})
const name=lot=>buildings[buildingIndex(Math.fround(lot.design))][0]

test('only mapped heights establish downtown, with the original height cap and unchanged footprints',()=>{
  for(const height of [-1,0,Infinity,NaN,null,undefined,true,'',{},'16m'])assert.equal(mappedHeight(height),undefined)
  const plan=districtPlan(origin)
  const lots=[site(0,0,'48'),site(30,0,60),site(30,30,22),site(0,30,125),site(300,0)]
  assert.ok(plan.apply(lots.slice(0,3)).every(l=>!l.district))
  const selected=plan.apply(lots)
  assert.deepEqual(selected.map(l=>l.height),[48,60,22,78,lots[4].height])
  assert.deepEqual(selected.map(l=>l.district),['centre','centre','centre','centre',undefined])
  assert.equal(selected[4].design,lots[4].design)
  for(const [i,l] of selected.entries()){
    assert.equal(l.rings,lots[i].rings)
    assert.equal(l.centre,lots[i].centre)
    assert.equal(l.seed,lots[i].seed)
    assert.equal(lots[i].district,undefined)
  }
})

test('nearby shore and park edges, including long straight banks, select distinct neighbourhoods',()=>{
  const a=districtPlan(origin),b=districtPlan(origin)
  const shore=box(-50,-400,50,800),park=box(70,-400,50,800)
  a.boundary(shore,true);a.boundary(park,false)
  b.boundary(park,false);b.boundary(shore,true)
  b.boundary([[0,0],[0,0],[Infinity,0],[0,0]],true)
  const sites=[site(5,0,33),site(38,0,23),site(180,0,18)]
  const chosen=a.apply(sites)
  assert.deepEqual(chosen.map(l=>l.district),['harbour','garden',undefined])
  assert.deepEqual(chosen,b.apply(sites))
  assert.deepEqual(chosen,a.apply(sites))
  assert.deepEqual(a.apply(sites.map(l=>({...l,sourceHeight:78}))).map(name),chosen.map(name))
})

test('glass tanks, domes and twin towers fit the parcel and existing instanced roof budget',()=>{
  const lot=site(0,0,48)
  for(const [district,kind,parts] of [['harbour','OBSERVATORY',6],['garden','BIOSPHERE',4],['centre','TWIN',5]]){
    const plan=districtPlan(origin)
    if(district!=='centre')plan.boundary(box(-45,-100,40,200),district==='harbour')
    const selected=plan.apply(Array.from({length:64},(_,seed)=>({...lot,seed})))
    assert.ok(new Set(selected.map(name)).size>=4)
    const l=selected.find(l=>name(l)===kind)
    assert.equal(l.district,district)
    const {walls,roofs,crowns,data}=blockInstances([l])
    assert.ok(crowns>=parts && crowns<=6)
    assert.equal(data.length,(walls+roofs+crowns)*stride)
    for(let i=walls+roofs;i<walls+roofs+crowns;i++){
      const [x,y,height,,cx,cy,shape,,rx,ry,low,high]=data.slice(i*stride,(i+1)*stride)
      const radius=shape===4?Math.hypot(rx,ry):Math.max(rx,ry)
      assert.ok(Math.hypot(cx-x,cy-y)+radius<=12)
      assert.ok(low>=0&&low<high&&high<=1)
      assert.equal(height,48)
    }
  }
})

test('dusk changes one skyline uniform on redraw without re-uploading geometry or scheduling a frame',t=>{
  let time=Date.UTC(2026,5,21,12),uploads=0,repaints=0
  t.mock.method(Date,'now',()=>time)
  const events={},night=[],passes=[]
  const map={
    on:(e,fn)=>{events[e]=fn},off(){},getPitch:()=>58,getZoom:()=>17,getCenter:()=>origin.toLngLat(),
    getCanvas:()=>({clientWidth:390,clientHeight:844}),getLayer:id=>!['park','water'].includes(id),
    queryRenderedFeatures:()=>[{properties:{render_height:36},geometry:{type:'Polygon',coordinates:[box(0,0,25,25)]}}],
    triggerRepaint:()=>repaints++
  }
  const gl=new Proxy({
    drawingBufferHeight:1688,createProgram:()=>({}),createVertexArray:()=>({}),createBuffer:()=>({}),
    createShader:()=>({}),getProgramParameter:()=>true,getUniformLocation:(_,key)=>key,
    uniform1f:(key,value)=>{if(key==='night')night.push(value)},
    uniform1i:(key,value)=>{if(key==='pass')passes.push(value)},
    bufferData:()=>uploads++
  },{get:(gl,key)=>gl[key]??(()=>{})})
  const layer=skylineLayer(map,'footprints')
  const draw=()=>layer.render(gl,{defaultProjectionData:{mainMatrix:new Float32Array(16)}})
  layer.onAdd()
  events.idle()
  draw()
  const daytime=passes.splice(0)
  time+=12*3600*1000
  draw()
  assert.deepEqual(night,[0,1])
  assert.deepEqual(passes,daytime)
  assert.ok(passes.length>=3&&passes.length<=5)
  assert.equal(uploads,1)
  assert.equal(repaints,1)
  layer.onRemove()
})
