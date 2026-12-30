import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as flush} from 'node:timers/promises'
import {config} from 'maplibre-gl'
import {validateStyleMin} from '@maplibre/maplibre-gl-style-spec'
import {attachTerrain,isTerrainError,TERRAIN_SOURCE} from '../src/lib/mapTerrain.ts'

// The controller validates the PNG header. MapLibre is responsible for
// decoding the actual image, tested separately in the WebGL preview.
function header(side=256){
  const data=new DataView(new ArrayBuffer(24))
  ;[0x89504e47,0x0d0a1a0a,13,0x49484452,side,side].forEach((value,i)=>data.setUint32(i*4,value))
  return data.buffer
}

function fixture(t,zoom=16){
  const doc=new EventTarget(),events=new Map(),layers=[{id:'roads',type:'line'}],sources=new Map()
  let errors=0,terrain=null,lod
  const steps=[]
  const map={
    on(name,fn){events.set(name,fn)},
    off(name,fn){assert.equal(events.get(name),fn);events.delete(name)},
    getCanvasContainer:()=>({ownerDocument:doc}),
    getZoom:()=>zoom,getTerrain:()=>terrain,
    setTerrain(value){terrain=value;steps.push(value?'terrain':'flat')},
    getSource:id=>sources.get(id),
    addSource(id,source){assert.ok(!sources.has(id));sources.set(id,source)},
    removeSource(id){assert.equal(terrain,null);assert.ok(sources.delete(id));steps.push('source removed')},
    getStyle:()=>({layers}),getLayer:id=>layers.find(l=>l.id===id),
    addLayer(layer,before){assert.equal(before,'roads');layers.unshift(layer)},
    removeLayer(id){assert.equal(layers.shift().id,id);steps.push('shade removed')},
    setSourceTileLodParams(...params){lod=params},
  }
  const scheme=()=>sources.get(TERRAIN_SOURCE)?.tiles[0].split(':')[0]
  const request=(key='13/202/176.png',controller=new AbortController())=>{
    const protocol=scheme()
    return config.REGISTERED_PROTOCOLS[protocol]({url:protocol+'://'+key,type:'image'},controller)
  }
  const start=()=>{
    const stop=attachTerrain(map,()=>{errors++})
    t.after(stop)
    return stop
  }
  return {map,events,doc,steps,sources,layers,start,scheme,request,errors:()=>errors,lod:()=>lod,
    fire:(name,event)=>events.get(name)?.(event),
    zoom(value){zoom=value;events.get('zoomend')?.()},
  }
}

test('one credited 1:1 Terrarium source serves mesh and shading below streets only at local zoom',t=>{
  const f=fixture(t,5)
  const stop=f.start()
  assert.equal(f.sources.size,0)
  f.zoom(8)
  const source=f.sources.get(TERRAIN_SOURCE)
  assert.equal(f.sources.size,1)
  assert.equal(source.type,'raster-dem')
  assert.equal(source.tileSize,256)
  assert.equal(source.maxzoom,13)
  assert.equal(source.encoding,'terrarium')
  assert.match(source.attribution,/Mapzen Terrain/)
  assert.match(source.attribution,/joerd\/blob\/master\/docs\/attribution.md/)
  assert.deepEqual(f.lod(),[4,1.5,TERRAIN_SOURCE])
  assert.deepEqual(f.map.getTerrain(),{source:TERRAIN_SOURCE,exaggeration:1})
  const shade=f.layers[0]
  assert.equal(shade.type,'hillshade')
  assert.equal(shade.source,TERRAIN_SOURCE)
  const errors=validateStyleMin({version:8,sources:{[TERRAIN_SOURCE]:source},layers:[shade],terrain:f.map.getTerrain()})
  assert.deepEqual(errors.map(e=>e.message),[])
  const protocol=f.scheme()
  f.zoom(17)
  assert.equal(f.scheme(),protocol)
  f.zoom(7)
  assert.deepEqual(f.steps,['terrain','flat','shade removed','source removed'])
  assert.equal(config.REGISTERED_PROTOCOLS[protocol],undefined)
  f.zoom(10)
  assert.notEqual(f.scheme(),protocol)
  stop()
  stop()
  assert.equal(f.errors(),0)
  assert.equal(f.events.size,0)
  assert.equal(f.sources.size,0)
})

test('the signed-out map retires its own loader without disabling another active map',async t=>{
  const fetcher=t.mock.method(globalThis,'fetch',async()=>new Response(header()))
  const a=fixture(t),b=fixture(t)
  const stop=a.start()
  b.start()
  const protocol=a.scheme()
  assert.notEqual(protocol,b.scheme())
  const queued=a.request()
  stop()
  await assert.rejects(queued)
  assert.equal(config.REGISTERED_PROTOCOLS[protocol],undefined)
  const {data}=await b.request()
  assert.deepEqual(data,header())
  assert.equal(fetcher.mock.callCount(),1)
  const [url,{signal,...options}]=fetcher.mock.calls[0].arguments
  assert.equal(url,'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/202/176.png')
  assert.deepEqual(options,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'})
  assert.ok(signal instanceof AbortSignal)
  assert.equal(a.errors()+b.errors(),0)
})

test('unknown tiles, out-of-range indices and extra coordinates never leave the device',async t=>{
  const fetcher=t.mock.method(globalThis,'fetch',async()=>new Response(header()))
  for(const key of ['4/1/1.png','14/0/0.png','13/8192/1.png','8/2/256.png','8/-5/0.png',
    '13/22/23.png?lat=12','https://invalid.example/ignored','../../../x']){
    const f=fixture(t)
    const stop=f.start()
    await assert.rejects(f.request(key),{message:'Terrain unavailable'})
    stop()
  }
  assert.equal(fetcher.mock.callCount(),0)
})

test('a failed optional tile cancels the source once without erasing any of the street style',async t=>{
  let response
  t.mock.method(globalThis,'fetch',async()=>response)
  for(response of [new Response(null,{status:404}),new Response(null,{status:204}),
    new Response('invalid'),new Response(header(512)),new Response(new Uint8Array(513*1024))]){
    const f=fixture(t)
    f.start()
    const protocol=f.scheme()
    assert.ok(!isTerrainError(undefined))
    f.fire('error',{sourceId:'openmaptiles'})
    assert.equal(f.errors(),0)
    await assert.rejects(f.request(),{message:'Terrain unavailable'})
    const event={sourceId:TERRAIN_SOURCE,error:new Error('bad tile')}
    assert.ok(isTerrainError(event))
    f.fire('error',event)
    f.fire('error',event)
    f.zoom(14)
    assert.equal(f.errors(),1)
    assert.equal(f.map.getTerrain(),null)
    assert.equal(f.sources.size,0)
    assert.deepEqual(f.layers,[{id:'roads',type:'line'}])
    assert.equal(config.REGISTERED_PROTOCOLS[protocol],undefined)
  }
})

test('limit simultaneous loads and abort both active and waiting requests on pause or removal',async t=>{
  const pending=Promise.withResolvers()
  const fetcher=t.mock.method(globalThis,'fetch',()=>pending.promise)
  const f=fixture(t)
  f.start()
  const work=Array.from({length:11},(_,n)=>assert.rejects(f.request('10/1/'+n+'.png')))
  await flush()
  assert.equal(fetcher.mock.callCount(),4)
  f.doc.dispatchEvent(new Event('pause'))
  await Promise.all(work)
  assert.equal(fetcher.mock.callCount(),4)
  assert.ok(fetcher.mock.calls.every(c=>c.arguments[1].signal.aborted))
  f.zoom(13)
  assert.equal(f.sources.size,0)
  f.doc.hidden=true
  f.doc.dispatchEvent(new Event('resume'))
  assert.equal(f.sources.size,0)
  f.doc.hidden=false
  f.doc.dispatchEvent(new Event('visibilitychange'))
  const scheme=f.scheme()
  assert.ok(scheme)
  const req=assert.rejects(f.request())
  await flush()
  f.fire('remove')
  await req
  assert.equal(config.REGISTERED_PROTOCOLS[scheme],undefined)
  assert.equal(f.errors(),0)
  assert.equal(f.events.size,0)
})

test('a cancelled pan can still request the next tile and a stalled response times out',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const fetcher=t.mock.method(globalThis,'fetch',()=>new Promise(()=>{}))
  const f=fixture(t)
  f.start()
  const controller=new AbortController()
  const cancelled=assert.rejects(f.request(undefined,controller))
  await flush()
  controller.abort()
  await cancelled
  assert.equal(f.errors(),0)
  const stalled=assert.rejects(f.request())
  await flush()
  t.mock.timers.tick(10000)
  await stalled
  assert.equal(fetcher.mock.callCount(),2)
  assert.ok(fetcher.mock.calls.every(c=>c.arguments[1].signal.aborted))
})

test('a setup failure unwinds the partial style and keeps other sources intact',t=>{
  const f=fixture(t)
  f.map.addLayer=()=>{throw Error('GPU unavailable')}
  f.start()
  assert.equal(f.errors(),1)
  assert.equal(f.sources.size,0)
  assert.equal(f.map.getTerrain(),null)
  assert.equal(f.events.size,0)
})

test('a replaced style closes the old loader and stale disposers leave the replacement alone',t=>{
  const f=fixture(t)
  const first=f.start()
  const initial=f.scheme()
  const second=f.start()
  const current=f.scheme()
  first()
  assert.notEqual(current,initial)
  assert.equal(config.REGISTERED_PROTOCOLS[initial],undefined)
  assert.ok(config.REGISTERED_PROTOCOLS[current])
  f.layers.shift()
  f.sources.clear()
  f.map.setTerrain(null)
  f.fire('style.load')
  f.zoom(16)
  assert.equal(config.REGISTERED_PROTOCOLS[current],undefined)
  assert.equal(f.sources.size,0)
  assert.equal(f.errors(),0)
  second()
})
