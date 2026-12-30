import test from 'node:test'
import assert from 'node:assert/strict'
import {MercatorCoordinate} from 'maplibre-gl'
import {mappedBoundaries} from '../src/lib/mapBoundaries.ts'

const origin=MercatorCoordinate.fromLngLat([10.237,48.761]),unit=origin.meterInMercatorCoordinateUnits()
const coord=([x,y])=>new MercatorCoordinate(origin.x+x*unit,origin.y+y*unit).toLngLat().toArray()
const line=(properties,...points)=>({type:'Feature',properties,geometry:{type:'LineString',coordinates:points.map(coord)}})
function scene(layers={},extra=[],opts={}){
  const queried=[],out=[73],vertices=[]
  const map={getZoom:()=>16,querySourceFeatures(source,{sourceLayer}){
    assert.equal(source,'tiles')
    queried.push(sourceLayer)
    return layers[sourceLayer]??[]
  },...opts}
  mappedBoundaries(map,'tiles',origin,out,extra)
  assert.equal(out.shift(),73)
  assert.ok(out.every(Number.isFinite))
  assert.equal(out.length%20,0)
  for(let i=0;i<out.length;i+=20){
    for(const j of [4,8,12])vertices.push(out.slice(i+j,i+j+4))
  }
  return {out,vertices,queried,count:out.length/20}
}

test('zoom threshold avoids queries and leaves injected lines untouched',()=>{
  const f=line({barrier:'fence'},[0,0],[10,0])
  const low=scene({barrier:[f]},[f],{getZoom:()=>15.99})
  assert.deepEqual(low.queried,[])
  assert.equal(low.count,0)
  const close=scene({barrier:[f]})
  assert.deepEqual(close.queried,['barrier','transportation','landuse','landcover','park','natural'])
  assert.ok(close.count>0)
})

test('garden edges, names, openings and untyped ways do not imply barriers',()=>{
  const f=line({barrier:'hedge'},[-5,0],[10,0],[7,4],[-5,0])
  const polygon={...f,geometry:{type:'Polygon',coordinates:[f.geometry.coordinates]}}
  const gate={...f,geometry:{type:'Point',coordinates:coord([1,0])}}
  const roads=[{class:'path',name:'Wall'},{class:'garden'},{natural:'tree_row'},
    {barrier:'gate',subclass:'fence'},{class:'barrier'},{barrier:'no',class:'wall'}]
  assert.equal(scene({park:[polygon],barrier:[gate],transportation:roads.map(properties=>({...f,properties}))}).count,0)
})

test('measured centreline survives rotation, reversal, and duplicate buffered tiles',()=>{
  const f=line({class:'barrier',subclass:'hedge',height:'1.85 m'},[4,6],[12,12])
  const copy=line({barrier:'hedge'},[12,12],[4,6])
  const {vertices,out}=scene({landuse:[f],natural:[copy]})
  assert.deepEqual(out,scene({},[f]).out)
  assert.equal(Math.max(...vertices.map(v=>v[2])),1.85)
  const across=[],along=[]
  for(const [x,y] of vertices){
    across.push((x-4)*.6-(y-6)*.8)
    along.push((x-4)*.8+(y-6)*.6)
  }
  assert.ok(Math.abs(Math.max(...across)-.45)<1e-6&&Math.abs(Math.min(...across)+.45)<1e-6)
  assert.ok(Math.abs(Math.min(...along))<1e-6&&Math.abs(Math.max(...along)-10)<1e-6)
})

test('multipart fences and invalid vertices never bridge gaps',()=>{
  const f=line({barrier:'fence'},[1,7],[20,7])
  f.geometry={type:'MultiLineString',coordinates:[f.geometry.coordinates,
    [coord([23,7]),coord([26,7]),[null,12],coord([32,7]),coord([33,7])]]}
  const {vertices}=scene({transportation:[f]})
  assert.ok(vertices.some(([x])=>x>31))
  assert.ok(vertices.every(([x,y])=>Math.abs(y-7)<.1&&(x<=20.001||x>=22.999&&x<=26.001||x>=31.999)))
})

test('short wall spans follow the measured slope with bounded terrain sampling',()=>{
  let samples=0
  const f=line({class:'wall',height:2.4},[-17,9],[17,9])
  const {vertices}=scene({barrier:[f]},[],{getTerrain:()=>({}),queryTerrainElevation(point){
    samples++
    return 40+(MercatorCoordinate.fromLngLat(point).x-origin.x)/unit*.18
  }})
  assert.equal(samples,4)
  assert.equal(Math.max(...vertices.map(v=>v[2])),2.4)
  assert.ok(vertices.every(([x,,,z])=>Math.abs(z-(40+x*.18))<1e-6))
  const missing=scene({},[f],{getTerrain:()=>({}),queryTerrainElevation:()=>NaN})
  assert.ok(missing.vertices.every(([,,,z])=>z===0))
})

test('the mobile budget is reserved for nearby lines even if a long wall starts beyond the viewport',()=>{
  const many=Array.from({length:500},(_,i)=>line({class:'fence'},[-250,30+i],[250,30+i]))
  const wall=line({barrier:'wall'},[-500,0],[500,0])
  const {count,vertices}=scene({barrier:[...many,wall]})
  assert.ok(count>0&&count<=3600)
  assert.ok(vertices.some(([x,y])=>Math.abs(y)<1&&Math.abs(x)<20))
  assert.ok(vertices.every(([x,y])=>Math.hypot(x,y)<281))
  assert.equal(scene({},[many.at(-1)]).count,0)
})
