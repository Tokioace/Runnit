import {test} from 'node:test'
import assert from 'node:assert/strict'
import {airways,flightAt} from '../src/lib/mapAirways.ts'

const degree=180/(6371000*Math.PI)
const xy=([x,y])=>[x*degree,y*degree]
const diagonal=([x,y],[a,b])=>Math.hypot(x-a,y-b)/degree
const inlays=['runnit-inlay-road_minor','runnit-inlay-road_primary']
function street(points,properties={},id){
  return {id,source:'openmaptiles',sourceLayer:'transportation',properties:{class:'minor',...properties},
    geometry:{type:'LineString',coordinates:points.map(xy)}}
}
function city(roads){
  const state={zoom:16,center:{lng:0,lat:0},layers:[...inlays,'road_path','runnit-edge-road_minor',
    'runnit-dash-road_primary','runnit-inlay-road_rail','runnit-names-highway-name-minor'],
    queries:[],projects:0,roads}
  return Object.assign(state,{
    getLayersOrder:()=>state.layers,getZoom:()=>state.zoom,getCenter:()=>state.center,getRenderWorldCopies:()=>true,
    getCanvas:()=>({clientWidth:390,clientHeight:844}),
    getPitch:()=>68,
    queryRenderedFeatures:(bounds,query)=>{assert.deepEqual(bounds,[[0,844*.28],[390,844]]);state.queries.push(query);return state.roads},
    project:([lng,lat])=>{
      state.projects++
      return {x:195+(lng-state.center.lng)/degree,y:422-(lat-state.center.lat)/degree}
    }
  })
}

test('one visible inlay query at street zoom only, no rail, path, subsurface or invalid lines',()=>{
  const map=city([street([[-500,0],[500,0]],{class:'primary'}),
    ...[{class:'path'},{class:'rail'},{subclass:'footway'},{railway:'tram'},{class:'pedestrian'},
      {highway:'cycleway'},{class:'service'},{brunnel:'tunnel'},{layer:'-1'},{tunnel:'yes'},{location:'underground'}]
      .map((props,i)=>street([[0,10+i],[120,10+i]],props)),
    street([[0,0],[0,0],[2,2]]),street([[0,0],[NaN,1],[90,90]]),
    street([[800,0],[320,0]]),{properties:{class:'minor'},geometry:{type:'Point',coordinates:[0,0]}}])
  map.zoom=14.999
  assert.deepEqual(airways(map),[])
  assert.deepEqual(map.queries,[])
  map.zoom=15
  const routes=airways(map)
  assert.deepEqual(map.queries,[{layers:inlays}])
  assert.equal(routes.length,1)
  assert.ok(routes[0].main)
  assert.ok(Math.abs(routes[0].length-1000)<.001)
  map.layers=[]
  assert.deepEqual(airways(map),[])
  assert.equal(map.queries.length,1)
})

test('buffered tiles join without a loop, duplicated and reversed roads keep the same movement after panning',()=>{
  const first=street([[-180,0],[12,0]],{},50),last=street([[190,0],[-12,0]],{},50)
  const map=city([last,first,street([[12,0],[-180,0]],{},50)])
  const [route,...extra]=airways(map)
  assert.deepEqual(extra,[])
  assert.ok(Math.abs(route.length-370)<.001)
  assert.ok(!route.main && route.seed>0)
  assert.ok(diagonal(flightAt(route,180),[0,0])<.001)
  map.center.lng+=10*degree
  map.roads.reverse()
  assert.deepEqual(airways(map),[route])
  assert.equal(map.projects,2)
  map.roads=[street([[-180,0],[190,0]],{},50)]
  assert.deepEqual(airways(map),[route])
})

test('a tile entirely inside a longer line cannot truncate or restart the flight',()=>{
  const whole=street([[-310,0],[190,0]],{},50)
  const map=city([whole])
  const expected=airways(map)
  map.roads=[street([[-100,0],[60,0]],{},50),whole]
  assert.deepEqual(airways(map),expected)
})

test('do not connect separated fragments or cut across a junction in a multipart feature',()=>{
  const road=street([],{},1)
  road.geometry={type:'MultiLineString',coordinates:[
    [[-150,0],[-30,0]],[[20,0],[150,0]],[[118,-90],[118,90]],[[900,-10],[900,100]],
  ].map(line=>line.map(xy))}
  const routes=airways(city([road]))
  assert.deepEqual(routes.map(r=>Math.round(r.length)).sort(),[120,130,180])
  assert.equal(new Set(routes.map(route=>route.seed)).size,3)
})

test('interpolation uses cumulative metres, not point indices, and eases a corner only locally',()=>{
  const map=city([street([[0,0],[70,0],[70,0],[70,16],[70,200]])])
  const [route]=airways(map)
  assert.deepEqual(route.distances.map(Math.round),[0,70,86,270])
  assert.deepEqual(flightAt(route,-1),xy([0,0]))
  assert.deepEqual(flightAt(route,280),xy([70,200]))
  for(const [m,point] of [[15,[15,0]],[66,[66,0]],[70,[69,1]],[74,[70,4]],[180,[70,110]]])
    assert.ok(diagonal(flightAt(route,m),xy(point))<.001)
  for(const m of [66,70,74,86])assert.ok(diagonal(flightAt(route,m-.001),flightAt(route,m+.001))<.0021)
  assert.equal(map.queries.length,1)
})

test('whole long lines survive, with a bounded near-road selection independent of feature order',()=>{
  const dense=street(Array.from({length:6001},(_,i)=>[i-3000,1]))
  const main=street([[-450,110],[450,110]],{class:'primary'})
  const far=street([[-200,390],[200,390]])
  const map=city([far,...Array.from({length:36},(_,i)=>street([[-120,12+i*4],[120,12+i*4]])),main,dense])
  const routes=airways(map)
  assert.ok(routes.length>=14 && routes.length<=22)
  assert.ok(routes.some(r=>r.main))
  assert.ok(!routes.some(r=>r.points[0][1]===390*degree))
  const long=routes.find(route=>route.length>5999)
  assert.ok(diagonal(flightAt(long,3100),xy([100,1]))<.001)
  assert.equal(map.projects,map.roads.length)
  map.roads.reverse()
  assert.deepEqual(airways(map),routes)
})

test('a crossing of the date line stays short and uses the visible world copy only',()=>{
  const road=street([])
  road.geometry.coordinates=[[179.999,0],[-179.999,0]]
  const map=city([road])
  map.center.lng=180
  const [east]=airways(map)
  assert.equal(Math.round(east.length),222)
  assert.equal(flightAt(east,east.length/2)[0],180)
  map.center.lng=-180
  const [west]=airways(map)
  assert.equal(flightAt(west,west.length/2)[0],-180)
  assert.equal(west.seed,east.seed)
  map.getRenderWorldCopies=()=>false
  assert.deepEqual(airways(map),[])
  assert.deepEqual(road.geometry.coordinates,[[179.999,0],[-179.999,0]])
})
