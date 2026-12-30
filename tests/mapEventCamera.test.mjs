import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {Point} from 'maplibre-gl'
import {followMovement} from '../src/lib/mapFollow.ts'
import {createEventCamera} from '../src/lib/eventCamera.ts'

const src=readFileSync(new URL('../src/components/map/ArcadeMapLibreView.tsx',import.meta.url),'utf8')

function locationScene(zoom=17,street=false){
  const start=src.indexOf('  const pin = userCoords ?? displayPin;')
  const end=src.indexOf('\n  useEffect(',src.indexOf('const requested = previousRecenter.current',start))
  assert.ok(start>=0&&end>start)
  const render=new Function('useEffect','mapRef','ready','previousRecenter','recenterDeadline',
    'userCoords','displayPin','ipCoords','recenterTick','eventCameraRef','activeRunPopupRef',
    'finiteCoords','firstGPS','firstIP','tilted','cityPitch','releaseCamera','followRunner','hostPopupRef',
    'aiming','view','streetMap','pinWarning','hotspotDemoEnabled','followMovement',src.slice(start,end))
  const moves=[]
  const mapRef={current:{getZoom:()=>zoom,getCenter:()=>({lng:9,lat:48}),isMoving:()=>false,easeTo:options=>moves.push(options.center)}}
  const previous={current:0},deadline={current:0},firstGPS={current:false}
  const camera={current:{flying:true,cancel(){this.flying=false}}}
  const popup={current:null}
  const follow={current:true},release=()=>{deadline.current=0;follow.current=false}
  const update=(gps,tick)=>render(fn=>fn(),mapRef,true,previous,deadline,gps,null,null,
    tick,camera,popup,Boolean,firstGPS,{current:false},true,68,release,follow,{},{},'map',street,false,false,followMovement)
  return {update,moves,mapRef,camera,popup,deadline,release}
}

test('only an explicit locate leaves the event and follows a delayed GPS fix once',()=>{
  const {update,moves,camera,popup}=locationScene()
  update({lng:9,lat:48},0)
  camera.current.flying=false
  popup.current={remove(){popup.current=null}}
  update({lng:9,lat:48.0001},0)
  assert.deepEqual(moves,[])
  assert.ok(popup.current)
  update({lng:9,lat:48.0001},1)
  update({lng:9,lat:48.0002},1)
  update({lng:9,lat:48.0003},1)
  assert.deepEqual(moves,[[9,48.0001],[9,48.0002]])
  assert.equal(popup.current,null)
})

test('opening a group supersedes the pending locate even when the next GPS fix arrives mid-zoom',()=>{
  const target=[9.0004,48.0005]
  for(const groupedPin of [true,false]){
    const {update,moves,mapRef,camera,deadline,release}=locationScene(groupedPin?16.65:10)
    camera.current.flying=false
    update({lng:9,lat:48},1)
    assert.ok(deadline.current>performance.now())
    if(groupedPin){
      const start=src.indexOf('const groupCount = Number(el.dataset.groupCount')
      const end=src.indexOf("if (el.classList.contains('is-approaching')",start)
      assert.ok(start>=0&&end>start)
      const open=new Function('el','map','closePopup','releaseCamera','originalRun','eventPopupLngLat',src.slice(start,end))
      open({dataset:{groupCount:'3'}},mapRef.current,()=>{},release,{},()=>target)
    }else{
      const start=src.indexOf('const onCommunityClusterClick =')
      const end=src.indexOf("map.on('style.load'",start)
      assert.ok(start>=0&&end>start)
      const open=new Function('map','mapRef','latestViewRef','hotspotClickRevision','releaseCamera',
        stripTypeScriptTypes(src.slice(start,end))+'\nreturn onCommunityClusterClick;')
      open(mapRef.current,mapRef,{current:'map'},{current:0},release)({features:[{geometry:{type:'Point',coordinates:target}}]})
    }
    update({lng:9,lat:48.00001},1)
    assert.deepEqual(moves,[[9,48],target])
    update({lng:9,lat:48.00002},2)
    assert.deepEqual(moves.at(-1),[9,48.00002])
  }
})

test('street camera follows beyond the first two fixes, pauses before or after a fix and resumes on locate',()=>{
  const {update,moves,camera,release}=locationScene(17,true)
  camera.current.flying=false
  const send=(n,tick=1)=>update({lng:9,lat:48+n/10000},tick)
  release()
  send(1,0)
  assert.deepEqual(moves,[])
  send(2);send(3);send(4)
  assert.equal(moves.length,3)
  release()
  send(5)
  assert.equal(moves.length,3)
  send(6,2)
  assert.deepEqual(moves.at(-1),[9,48.0006])
})

function scene(t,{compact=true,landscape=false,instant=false,tilt=68}={}){
  const doc=Object.assign(new EventTarget(),{hidden:false,querySelector:()=>null})
  t.after(()=>{delete globalThis.document;delete globalThis.window})
  globalThis.document=doc
  globalThis.window=Object.assign(new EventTarget(),{matchMedia:query=>({matches:query.includes('landscape')?landscape:compact})})
  const classes=new Set()
  const button={classList:{add:name=>classes.add(name),remove:name=>classes.delete(name)}}
  const flights=[],listeners=new Set(),resizes=new Set()
  const events={moveend:listeners,resize:resizes}
  const start={lng:10.237,lat:48.761}
  const container={clientWidth:landscape?(compact?568:844):(compact?390:980),
    clientHeight:landscape?330:800,getBoundingClientRect:()=>({top:0})}
  let zoom=16.65,pitch=tilt,here={x:325,y:330},stops=0,center=start,bearing=-13
  const fire=()=>{for(const listener of [...listeners])listener()}
  const land=()=>{
    const f=flights.at(-1)
    zoom=f.zoom
    pitch=f.pitch
    center=f.offset?{lng:f.center[0],lat:f.center[1]-.0001}:f.center
    here=f.offset?{x:container.clientWidth/2+f.offset[0],y:container.clientHeight/2+f.offset[1]}:{x:325,y:330}
    fire()
  }
  const map={
    stop(){stops++;fire()},
    getCenter:()=>center,getZoom:()=>zoom,getPitch:()=>pitch,getBearing:()=>bearing,
    getMaxZoom:()=>22,getContainer:()=>container,
    resize(){for(const listener of [...resizes])listener()},
    on(name,listener){events[name].add(listener)},
    off(name,listener){events[name].delete(listener)},
    project:p=>Array.isArray(p)?new Point(here.x,here.y):new Point(
      container.clientWidth/2+(p.lng-center.lng)*1e5,container.clientHeight/2+(center.lat-p.lat)*1e5),
    flyTo(opts){
      flights.push(opts)
      assert.ok(!opts.essential)
      if(instant)land()
    },
    isMoving:()=>false
  }
  const camera=createEventCamera(map)
  const arrivals=[]
  const visit=(point=[10.24,48.76])=>camera.visit(point,button,back=>arrivals.push(back))
  return {camera,visit,flights,arrivals,classes,listeners,resizes,start,land,interrupt:fire,doc,get stops(){return stops},
    pan(){here.x+=50;center={...center,lng:center.lng-.0005}},
    turn(){bearing+=42},
    resize(width,height,viewportFirst=false){
      here.x+=(width-container.clientWidth)/2
      here.y+=(height-container.clientHeight)/2
      container.clientWidth=width
      container.clientHeight=height
      landscape=width>height && height<=490
      compact=width<=650
      // MapLibre sends only resize if an animation is in progress.
      if(viewportFirst)window.dispatchEvent(new Event('resize'))
      else map.resize()
      if(!camera.flying)fire()
    }}
}

test('a rotation during an event flight retargets the same beacon and keeps the original return point',t=>{
  const s=scene(t)
  s.visit()
  const [delayed]=s.listeners
  s.resize(844,310)
  assert.equal(s.flights.length,2)
  assert.deepEqual(s.flights[1].center,s.flights[0].center)
  assert.equal(s.flights[1].zoom,s.flights[0].zoom)
  assert.ok(Math.abs(s.flights[1].offset[0]-844*.13)<.1)
  assert.ok(s.flights[1].duration<=s.flights[0].duration)
  assert.ok(s.classes.has('is-approaching'))
  delayed()
  assert.equal(s.arrivals.length,0)
  s.resize(844,310)
  assert.equal(s.flights.length,2)
  s.land()
  assert.equal(s.resizes.size,0)
  assert.equal(s.arrivals.length,1)
  s.arrivals[0]()
  s.resize(390,800)
  assert.equal(s.flights.length,4)
  assert.equal(s.flights.at(-1).center,s.start)
  assert.equal(s.flights.at(-1).offset,undefined)
  s.land()
  assert.equal(s.resizes.size,0)
  assert.equal(s.listeners.size,0)
  assert.equal(s.arrivals.length,1)
})

test('the viewport resize may precede the last animation frame and the map resize observer',t=>{
  const s=scene(t)
  s.visit()
  s.resize(844,310,true)
  assert.equal(s.flights.length,2)
  const [offset]=s.flights[1].offset
  assert.ok(Math.abs(offset-844*.13)<.1)
  s.land()
  s.resize(390,800,true)
  assert.equal(s.flights.length,2)
  assert.equal(s.arrivals.length,1)
})

test('pause during a resized approach prevents late arrival and camera restarts',t=>{
  const s=scene(t,{landscape:true})
  s.visit()
  s.resize(390,800)
  assert.equal(s.flights.at(-1).offset[0],0)
  s.doc.dispatchEvent(new Event('pause'))
  s.resize(844,310)
  s.land()
  assert.equal(s.flights.length,2)
  assert.equal(s.arrivals.length,0)
  assert.equal(s.resizes.size,0)
  assert.equal(s.classes.size,0)
})

test('closing after a phone rotation returns to the runner unless the user moved the camera',t=>{
  for(const action of ['resize','turn','pan']){
    const s=scene(t)
    s.visit()
    s.land()
    s[action](844,390)
    s.arrivals[0]()
    if(action==='resize')assert.equal(s.flights[1]?.center,s.start)
    else assert.equal(s.flights.length,1)
  }
})

test('the event opens after landing, closing it restores the original camera',t=>{
  const s=scene(t)
  s.visit()
  assert.equal(s.camera.flying,true)
  assert.ok(s.classes.has('is-approaching'))
  assert.equal(s.arrivals.length,0)
  assert.deepEqual(s.flights[0].center,[10.24,48.76])
  assert.ok(s.flights[0].offset[1]<0)
  s.land()
  assert.equal(s.arrivals.length,1)
  assert.equal(s.camera.flying,false)
  assert.equal(s.classes.size,0)
  assert.equal(s.listeners.size,0)
  s.arrivals[0]()
  assert.deepEqual(s.flights[1],{center:s.start,zoom:16.65,pitch:68,bearing:-13,duration:720})
  assert.equal(s.camera.flying,true)
  assert.equal(s.classes.size,0)
  s.land()
  assert.equal(s.camera.flying,false)
  assert.equal(s.listeners.size,0)
  assert.equal(s.arrivals.length,1)
})

test('switching to the list or pausing the app stops a return trip without reopening the event',t=>{
  const s=scene(t)
  for(const stop of [s.camera.cancel,()=>s.doc.dispatchEvent(new Event('pause')),
    ()=>s.doc.dispatchEvent(new Event('visibilitychange'))]){
    s.visit()
    s.land()
    const count=s.arrivals.length
    s.arrivals.at(-1)()
    const before=s.stops
    stop()
    assert.equal(s.stops,before+1)
    assert.equal(s.camera.flying,false)
    assert.equal(s.listeners.size,0)
    assert.equal(s.arrivals.length,count)
  }
})

test('instant return releases the camera immediately',t=>{
  const s=scene(t,{instant:true})
  s.visit()
  s.arrivals[0]()
  assert.equal(s.flights.length,2)
  assert.equal(s.camera.flying,false)
  assert.equal(s.listeners.size,0)
  assert.equal(s.arrivals.length,1)
})

test('instant landing stays flat and leaves space above a desktop event',t=>{
  const s=scene(t,{compact:false,instant:true,tilt:0})
  s.visit()
  assert.ok(s.flights[0].offset[1]>0)
  assert.equal(s.flights[0].pitch,0)
  assert.equal(s.arrivals.length,1)
  s.pan()
  s.arrivals[0]()
  assert.equal(s.flights.length,1)
})

test('landscape keeps the beacon beside the card on both sides of the phone breakpoint',t=>{
  for(const compact of [false,true]){
    const s=scene(t,{compact,landscape:true})
    s.visit()
    const [dx,dy]=s.flights[0].offset
    assert.ok(dx>60 && dy>=0 && dy<60)
    s.land()
    assert.equal(s.arrivals.length,1)
    s.arrivals[0]()
    assert.equal(s.flights[1].center,s.start)
  }
})

test('an interrupted flight cannot reveal a card or keep old listeners',t=>{
  const s=scene(t)
  for(const stop of [s.interrupt,s.camera.cancel,()=>s.doc.dispatchEvent(new Event('pause')),
    ()=>s.doc.dispatchEvent(new Event('visibilitychange'))]){
    s.visit()
    stop()
    assert.equal(s.camera.flying,false)
    assert.equal(s.listeners.size,0)
    assert.equal(s.classes.size,0)
    assert.equal(s.arrivals.length,0)
  }
  s.visit()
  const [delayed]=s.listeners
  s.visit([10.25,48.75])
  delayed()
  assert.equal(s.arrivals.length,0)
  assert.equal(s.camera.flying,true)
  s.land()
  assert.equal(s.arrivals.length,1)
})
