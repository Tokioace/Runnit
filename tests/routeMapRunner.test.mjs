import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import * as daylight from '../src/lib/mapDaylight.ts'
import {OWN_GPS_MAX_FIX_AGE_MS} from '../src/lib/mapOwnGpsProximity.ts'
import {MAX_ACCURACY_M} from '../src/lib/sprintGps.ts'
import * as geometry from '../src/street/geometry.ts'
import * as pins from '../src/street/mapPins.ts'

const source=readFileSync(new URL('../src/street/RouteMap.tsx',import.meta.url),'utf8')
const code=ts.transpileModule(source,{fileName:'RouteMap.tsx',compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX
}}).outputText

// Drive RouteMap's real locate button, style callbacks and effects without a
// browser, network or device. Observe the props passed to the shared renderer.
function editor({layers=[],sketch=false}={}){
  const exports={},runner=Symbol(),session=new AbortController(),events={},gps=[],markers=new Set()
  const buttons=new Map(),timers=new Map(),state=[],refs=[],effects=[]
  let live,directions,i,j,k,dirty
  const window=Object.assign(new EventTarget(),{
    setTimeout(fn,delay){timers.set(fn,delay);return fn},clearTimeout:fn=>timers.delete(fn)
  })
  const document=Object.assign(new EventTarget(),{
    visibilityState:'visible',createElement:()=>Object.assign(new EventTarget(),{dataset:{},setAttribute(){}})
  })
  class MapView {
    touchZoomRotate={disableRotation(){}}
    on(name,fn){events[name]=fn}
    off(){} addControl(){} setVerticalFieldOfView(){} fitBounds(){} jumpTo(){} resize(){}
    getContainer(){return {clientWidth:320,clientHeight:250}}
    getPitch(){return 58} getBearing(){return 0}
    project(){return {x:150,y:125}}
    getStyle(){return {layers}}
    addSource(){} getSource(){}
    addLayer(layer,before){
      layers.splice(before?layers.findIndex(l=>l.id===before):layers.length,0,layer)
    }
  }
  class Marker {
    constructor(options){this.options=options}
    setLngLat(point){this.point=point;return this}
    addTo(){markers.add(this);return this}
    remove(){markers.delete(this)}
    on(){}
  }
  function jsx(type,props){
    if(props.className==='rt-surface')props.ref.current={}
    if(type===runner)live=props
    if(type?.name==='MapDirections')directions=props.points
    if(type==='button')buttons.set(props['aria-label']??props.children,props.onClick)
  }
  function effect(start,deps){
    const index=k++,previous=effects[index]
    if(previous?.deps.every((value,n)=>Object.is(value,deps[n])))return
    effects[index]={start,deps,stop:previous?.stop}
  }
  const modules={
    'react/jsx-runtime':{jsx,jsxs:jsx},react:{
      useId:()=>'coords',useRef:current=>refs[i++]??={current},useMemo:fn=>fn(),
      useEffect:effect,useLayoutEffect:effect,
      useState(initial){
        const index=j++
        if(index===state.length)state.push(initial)
        return [state[index],value=>{
          const next=typeof value==='function'?value(state[index]):value
          if(!Object.is(next,state[index])){state[index]=next;dirty=true}
        }]
      }
    },
    'maplibre-gl':{Map:MapView,Marker,ScaleControl:class{},LngLatBounds:class{extend(){}},setWorkerUrl(){}},
    '../lib/mapDaylight':{...daylight,styleDaylight(){}},'../components/map/MapRunner':{default:runner},
    '../lib/mapOwnGpsProximity':{OWN_GPS_MAX_FIX_AGE_MS},'../lib/sprintGps':{MAX_ACCURACY_M},
    './mapPins':pins,'./geometry':geometry,'./position':{readPosition:success=>gps.push(success)}
  }
  runInNewContext(code,{exports,require:name=>modules[name]??{},window,document,navigator:{geolocation:{}},
    AbortController,requestAnimationFrame:fn=>fn(),Date:{now:()=>100000}})
  const props={userId:'owner',sessionSignal:session.signal,requireMapConsent:sketch,
    points:[],stops:[[13,52],[13.001,52],[13.002,52]],change(){assert.fail('unexpected route edit')}}
  function render(){
    let turns=0
    do {
      assert.ok(++turns<10)
      dirty=false;i=j=k=0;live=undefined;directions=undefined
      exports.default(props)
      for(const effect of effects)if(effect.start){
        effect.stop?.()
        effect.stop=effect.start()
        effect.start=undefined
      }
    } while(dirty)
    return live
  }
  function locate(timestamp=100000,accuracy=4){
    buttons.get('Standort zentrieren')()
    gps.at(-1)({coords:{longitude:13.003,latitude:52,accuracy},timestamp})
    return render()
  }
  return {render,locate,events,buttons,timers,markers,gps,session,props,directions:()=>directions}
}

test('only the selected path can mount direction marks, never stops, a pending walk, alternative or runout',()=>{
  const app=editor()
  app.render()
  app.events['style.load']()
  const path=[[13,52],[13.001,52.001],[13.002,52]]
  app.props.alternatives=[path.toReversed()]
  app.render()
  assert.equal(app.directions(),undefined)
  app.props.points=path
  app.render()
  assert.equal(app.directions(),path)
  app.props.points=[]
  app.render()
  assert.equal(app.directions(),undefined)
  app.props.points=path
  app.props.runout=[13.003,52]
  app.render()
  assert.equal(app.directions(),undefined)
})

test('only an explicit fresh fix creates a course runner and all waypoint handles stay draggable',()=>{
  const app=editor()
  assert.equal(app.render(),undefined)
  assert.equal(app.gps.length,0)
  assert.equal(app.locate(100000-OWN_GPS_MAX_FIX_AGE_MS-1),undefined)
  const runner=app.locate(100000,MAX_ACCURACY_M+1)
  assert.equal(runner.accuracyMeters,MAX_ACCURACY_M+1)
  assert.equal(runner.userId,'owner')
  assert.ok(runner.warning)
  assert.ok(!runner.stride && !runner.compass)
  const position=[...app.markers].find(m=>m.options.element===runner.anchor)
  assert.deepEqual([...position.point],[13.003,52])
  assert.deepEqual([runner.location.lng,runner.location.lat],[13.003,52])
  assert.deepEqual([...app.markers].filter(m=>m.options.draggable).map(m=>m.options.element.textContent),['A','1','B'])
  app.events.webglcontextlost()
  assert.equal(app.render(),undefined)
  app.events.webglcontextrestored()
  assert.equal(app.render().anchor,runner.anchor)
  const [expire]=[...app.timers].find(([,delay])=>delay===OWN_GPS_MAX_FIX_AGE_MS)
  expire()
  assert.equal(app.render(),undefined)
  assert.ok(!app.markers.has(position))
  assert.equal(app.gps.length,2)
})

test('local sketch needs no renderer even at a valid GPS point and session end retires it',()=>{
  const app=editor({sketch:true})
  app.render()
  assert.equal(app.locate(100000,4.2),undefined)
  assert.equal(app.markers.size,0)
  app.buttons.get('Karte laden')()
  assert.equal(app.render().warning,false)
  assert.equal(app.render().accuracyMeters,4.2)
  app.session.abort()
  assert.equal(app.render(),undefined)
  assert.equal(app.gps.length,1)
})

test('course and alternatives remain below street labels, with waypoint dots on top even offline',()=>{
  for(const labels of [true,false]){
    const layers=labels?[{id:'skyline',type:'custom'},{id:'street',type:'symbol','source-layer':'transportation_name',
      layout:{'symbol-placement':'line','text-field':'{name}'}}]:[]
    const app=editor({layers})
    app.render()
    app.events['style.load']()
    const strokes=['other-edge','other-line','ambient','shadow','run','glint']
    assert.deepEqual(layers.map(l=>l.id),labels?['skyline',...strokes,'street','waypoints']:[...strokes,'waypoints'])
  }
})
