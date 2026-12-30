import test from 'node:test'
import assert from 'node:assert/strict'
import {featureFilter,validateStyleMin} from '@maplibre/maplibre-gl-style-spec'
import {mapNight,solarNight} from '../src/lib/mapSolar.ts'
import {styleDaylight} from '../src/lib/mapDaylight.ts'

const utc=(hour,minute=0)=>Date.UTC(2026,2,20,hour,minute)
test('UTC equinox noon and midnight follow longitude, including copies across the date line',()=>{
  assert.equal(solarNight(0,0,utc(12)),0)
  assert.equal(solarNight(0,0,utc(0)),1)
  for(const lng of [-540,-180,180,540]){
    assert.equal(solarNight(0,lng,utc(12)),1)
    assert.equal(solarNight(0,lng,utc(0)),0)
  }
  assert.equal(solarNight(0,90,utc(6)),0)
  assert.equal(solarNight(0,-90,utc(6)),1)
  assert.equal(solarNight(0,90,utc(18)),1)
  assert.equal(solarNight(0,-90,utc(18)),0)
  assert.equal(solarNight(NaN,0,utc(0)),0)
  assert.equal(solarNight(91,0,utc(0)),0)
  assert.equal(solarNight(0,Infinity,utc(0)),0)
  assert.equal(solarNight(0,0,NaN),0)
})

test('twilight is intermediate and smooth on both sides of the equator and follows solar time',()=>{
  for(const lat of [-15,0,15]){
    const dusk=[0,5,10,15,20,25,30,35].map(t=>solarNight(lat,0,utc(18,t)))
    assert.ok(dusk.every((n,i)=>n>0 && n<1 && (!i || (n>dusk[i-1] && n-dusk[i-1]<.18))))
    assert.ok(Math.abs(dusk[3]-.5)<.05)
    assert.ok(solarNight(lat,0,utc(5,48))>solarNight(lat,0,utc(6,4)))
  }
})

test('polar summers and winters need no artificial sunrise, and reverse across hemispheres',()=>{
  for(const lat of [80,90])for(const hour of [0,6,12,18]){
    const june=Date.UTC(2026,5,21,hour),december=Date.UTC(2026,11,21,hour)
    assert.equal(solarNight(lat,10,june),0)
    assert.equal(solarNight(lat,10,december),1)
    assert.equal(solarNight(-lat,10,june),1)
    assert.equal(solarNight(-lat,10,december),0)
  }
})

function city(t){
  const win=new EventTarget(),doc=new EventTarget(),events=new EventTarget(),timers=new Set()
  win.setInterval=(cb,ms)=>{assert.equal(ms,30000);timers.add(cb);return cb}
  win.clearInterval=cb=>timers.delete(cb)
  doc.defaultView=win
  const attrs=new Set(),images=new Map()
  const surface=Object.assign(new EventTarget(),{ownerDocument:doc,toggleAttribute(k,v){if(v)attrs.add(k);else attrs.delete(k)},removeAttribute:k=>attrs.delete(k)})
  const layers=[
    {type:'background',id:'land'},
    {type:'fill',id:'landuse_residential'},
    {type:'fill',id:'park'},
    {type:'fill',id:'water'},
    ...['path','minor','main'].map((role,i)=>({type:'line',id:'road-'+role,
      source:'openmaptiles','source-layer':'transportation',paint:{'line-width':2+i*2}})),
    {type:'symbol',id:'place-label'},
    {type:'line',id:'runnit-route',paint:{'line-color':'#eeff33'}},
  ]
  let now=utc(12)
  t.mock.method(Date,'now',()=>now)
  const layer=id=>layers.find(l=>l.id===id)
  const map={
    center:{lat:0,lng:0},paints:0,writes:0,sky:null,
    getCenter(){return this.center},getStyle:()=>({layers:layers.slice()}),
    getLayer:layer,getSource:()=>({}),getPitch:()=>46,
    hasImage:id=>images.has(id),addImage(id,data){assert.ok(!images.has(id));images.set(id,data)},getCanvasContainer:()=>surface,
    getPaintProperty:(id,key)=>layer(id)?.paint?.[key],
    setPaintProperty(id,key,value){this.writes++;(layer(id).paint??={})[key]=value},
    addLayer(item,before){assert.equal(layer(item.id),undefined);layers.splice(layers.indexOf(layer(before)),0,item)},
    setLight(){},setSky(sky){this.sky=sky},triggerRepaint(){this.paints++},
    on:(name,fn)=>events.addEventListener(name,fn),off:(name,fn)=>events.removeEventListener(name,fn),
  }
  return {map,attrs,images,layer,timers,setTime:next=>now=next,doc,
    fire:name=>events.dispatchEvent(new Event(name)),poll:()=>timers.forEach(cb=>cb())}
}

test('city and editor share night paint, update at move end or resume, and restore the exact daylight ramps',t=>{
  const {map,layer,timers,attrs,fire,doc,setTime,poll}=city(t)
  let repaints=0
  map.getCanvasContainer().addEventListener('runnit:twilight',()=>repaints++)
  styleDaylight(map,true)
  styleDaylight(map,true)
  assert.equal(timers.size,1)
  const skyline=layer('runnit-skyline')
  const paint=id=>layer(id).paint
  const day=structuredClone([map.sky,paint('land'),paint('road-main'),paint('park'),paint('water')])
  const writes=map.writes
  fire('moveend')
  poll()
  assert.equal(map.writes,writes)
  map.center.lng=180
  fire('moveend')
  assert.equal(mapNight(map),1)
  assert.equal(map.paints,1)
  assert.ok(attrs.has('data-city-night'))
  assert.equal(map.sky['sky-color'],'#030b33')
  assert.equal(paint('land')['background-color'].at(-1),'#071e46')
  assert.equal(paint('park')['fill-color'],'#008268')
  assert.equal(paint('water')['fill-color'].at(-1),'#052575')
  assert.equal(paint('runnit-detail-water')['fill-opacity'].at(-1),.22)
  assert.equal(paint('runnit-inlay-road-main')['line-color'],'#54e7ff')
  assert.equal(paint('place-label')['text-color'].at(-1),'#efffff')
  assert.equal(paint('runnit-route')['line-color'],'#eeff33')
  assert.equal(paint('runnit-tower-sites')['fill-opacity'],0)
  doc.dispatchEvent(new Event('pause'))
  map.center.lng=0
  fire('moveend')
  poll()
  assert.equal(map.paints,1)
  doc.dispatchEvent(new Event('resume'))
  assert.equal(map.paints,2)
  assert.deepEqual([map.sky,paint('land'),paint('road-main'),paint('park'),paint('water')],day)
  assert.ok(!attrs.size)
  setTime(utc(18,15))
  poll()
  const dusk=paint('park')['fill-color']
  assert.notEqual(dusk,day[3]['fill-color'])
  assert.notEqual(dusk,'#008268')
  setTime(utc(23))
  doc.hidden=true
  poll()
  assert.equal(map.paints,3)
  doc.hidden=false
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(map.paints,4)
  assert.equal(layer('runnit-skyline'),skyline)
  fire('remove')
  assert.equal(timers.size,0)
  assert.ok(!attrs.size)
  setTime(utc(12))
  doc.dispatchEvent(new Event('resume'))
  fire('moveend')
  assert.equal(map.paints,4)
  assert.equal(repaints,4)
})

test('static lamps sit below roads with no new source, exempt paths and restore the original shore at dawn',t=>{
  const {map,layer,images,fire}=city(t)
  styleDaylight(map,true)
  const base=map.getStyle().layers.length,textureCount=images.size
  const paint=id=>layer(id).paint
  const coast=structuredClone(paint('runnit-lagoon'))
  const night=on=>{map.center.lng=on?180:0;fire('moveend')}
  night(true)
  const layers=map.getStyle().layers
  assert.equal(layers.length,base+2)
  assert.equal(images.size,textureCount+2)
  const lamps=[layer('runnit-boulevard-lights'),layer('runnit-street-lights')]
  const errors=validateStyleMin({version:8,sources:{openmaptiles:{type:'vector',tiles:[]}},layers:lamps})
  assert.deepEqual(errors.map(e=>e.message),[])
  for(const light of lamps){
    assert.ok(layers.indexOf(light)<layers.indexOf(layer('road-path')))
    assert.equal(light.source,'openmaptiles')
    assert.equal(light['source-layer'],'transportation')
    assert.equal(light.minzoom,15)
    assert.ok(light.paint['line-opacity']>0)
    const {data}=images.get(light.paint['line-pattern'])
    assert.ok(data.byteLength<=40*1024)
    assert.ok(data.some((c,i)=>i%4===3&&c===255))
    assert.ok(data.some((c,i)=>i%4===3&&c<10))
  }
  const filters=lamps.map((item,i)=>featureFilter(item.filter,`layers[${i}].filter`).filter)
  const category=(kind,props={},type=2)=>filters.map(fn=>fn({zoom:16},{type,properties:{class:kind,...props}}))
  assert.deepEqual(category('primary'),[true,false])
  assert.deepEqual(category('minor'),[false,true])
  for(const kind of ['path','track','footway','pedestrian','cycleway','rail','construction'])
    assert.deepEqual(category(kind),[false,false])
  for(const props of [{brunnel:'bridge'},{brunnel:'tunnel'},{ramp:1}])
    assert.deepEqual(category('primary',props),[false,false])
  assert.deepEqual(category('primary',{},3),[false,false])
  assert.ok(paint('runnit-lagoon')['line-width'].at(-1)>coast['line-width'].at(-1))
  assert.notEqual(paint('road-path')['line-color'].at(-1),paint('road-minor')['line-color'].at(-1))
  assert.notEqual(paint('runnit-inlay-road-minor')['line-color'],paint('runnit-inlay-road-main')['line-color'])
  night(false)
  assert.deepEqual(paint('runnit-lagoon'),coast)
  assert.ok(lamps.every(layer=>layer.paint['line-opacity']===0))
  night(true)
  assert.equal(images.size,textureCount+2)
  assert.equal(map.getStyle().layers.length,base+2)
})
