import test from 'node:test'
import assert from 'node:assert/strict'
import {MercatorCoordinate} from 'maplibre-gl'
import {blockInstances,cityLot,stride} from '../src/lib/mapBlocks.ts'
import {groundInstances} from '../src/lib/mapArchitectureGround.ts'
import {rememberSkyline,skylineLayer} from '../src/lib/mapSkyline.ts'

const origin=MercatorCoordinate.fromLngLat([10.237,48.761]),unit=origin.meterInMercatorCoordinateUnits()
const box=(x,y,w)=>[[x,y],[x+w,y],[x+w,y+w],[x,y+w],[x,y]].map(([u,v])=>
  new MercatorCoordinate(origin.x+u*unit,origin.y+v*unit).toLngLat().toArray())

test('slopes follow each wall endpoint while roofs and crowns share the upper foundation, including below sea level',()=>{
  const lot={...cityLot([box(0,0,24)],origin),design:.45}
  const below={...cityLot([box(-70,0,24),box(-66,5,7).reverse()],origin),design:.45}
  const blocks=blockInstances([lot,below],[40,10,2,.7,...Array(stride-4).fill(0)])
  const {walls,roofs,crowns}=blocks
  assert.ok(crowns>0)
  let queries=0
  const ground=groundInstances(blocks,origin,{queryTerrainElevation(point){
    queries++
    const p=MercatorCoordinate.fromLngLat(point)
    return ((p.x-origin.x)+.5*(p.y-origin.y))/unit
  }})
  assert.equal(queries,walls+3,'one sample per unique ring vertex, centre and tree')
  assert.deepEqual(ground.data.subarray(0,blocks.data.length),blocks.data)
  const levels=ground.data.subarray(blocks.data.length)
  const top=i=>blocks.data[i*stride]<0?-34:36
  for(let i=0;i<walls+roofs+1+crowns;i++){
    assert.ok(Math.abs(levels[3*i]-(i===walls+roofs?45:top(i)))<.001)
    if(i>=walls)continue
    for(let j=0;j<2;j++){
      const offset=i*stride+8+2*j
      assert.ok(Math.abs(levels[3*i+1+j]-blocks.data[offset]-.5*blocks.data[offset+1])<.001)
    }
  }
})

test('a terrain change retires stale views, batches DEM events at idle and restores flat GPU data on removal',()=>{
  let terrain=null,elevation=0,queries=0
  const events={},uploads=[],relief=[],passes=[],groundOffsets=[]
  const map={
    on:(e,fn)=>{events[e]=fn},off:e=>delete events[e],getPitch:()=>58,getZoom:()=>17,getCenter:()=>origin.toLngLat(),
    getCanvas:()=>({clientWidth:390,clientHeight:844}),getLayer:id=>!['park','water'].includes(id),
    queryRenderedFeatures:()=>[{properties:{},geometry:{type:'Polygon',coordinates:[box(0,0,24)]}}],
    getTerrain:()=>terrain,queryTerrainElevation(){queries++;return elevation},triggerRepaint(){}
  }
  const gl=new Proxy({
    drawingBufferHeight:1688,createProgram:()=>({}),createVertexArray:()=>({}),createBuffer:()=>({}),
    createShader:()=>({}),getProgramParameter:()=>true,getUniformLocation:(_,key)=>key,
    uniform1i:(key,value)=>{if(key==='relief')relief.push(value);if(key==='pass')passes.push(value)},
    vertexAttribPointer:(i,n,type,norm,step,offset)=>{if(i===5)groundOffsets.push(offset)},
    bufferData:(_,data)=>uploads.push(data)
  },{get:(gl,key)=>gl[key]??(()=>{})})
  const layer=skylineLayer(map,'footprints')
  const draw=()=>layer.render(gl,{defaultProjectionData:{mainMatrix:new Float32Array(16)}})
  layer.onAdd()
  events.idle()
  draw()
  assert.equal(queries,0)
  const flat=uploads[0],restore=rememberSkyline(map)
  const flatPasses=passes.splice(0)
  terrain={source:'relief',exaggeration:2}
  events.terrain()
  draw()
  assert.deepEqual(relief,[0])
  events.idle()
  draw()
  const samples=queries
  assert.ok(samples>0)
  assert.equal(uploads[1][flat.length],0)
  assert.ok(groundOffsets.includes(flat.byteLength))
  assert.deepEqual(passes,flatPasses.filter(pass=>pass!==2))
  elevation=602
  events.sourcedata({sourceId:'relief'})
  events.sourcedata({sourceId:'relief'})
  events.idle()
  restore()
  draw()
  assert.equal(uploads[2][flat.length],602,'map elevation already includes exaggeration')
  events.sourcedata({sourceId:'gps'})
  events.idle()
  draw()
  assert.equal(queries,2*samples)
  assert.equal(uploads.length,3)
  terrain=null
  events.terrain()
  events.idle()
  draw()
  assert.deepEqual(relief,[0,1,1,1,0])
  assert.deepEqual(uploads[3],flat)
  assert.equal(queries,2*samples)
  layer.onRemove()
  assert.deepEqual(events,{})
})
