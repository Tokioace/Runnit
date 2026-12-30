import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {renderToStaticMarkup} from 'react-dom/server'
import {useId} from 'react'
import * as jsx from 'react/jsx-runtime'
import ts from 'typescript'
import {isClosedCourse} from '../src/street/courseShape.ts'
import {routeIssue} from '../src/street/footRoute.ts'

const source=readFileSync(new URL('../src/street/RouteLights.tsx',import.meta.url),'utf8')
const code=ts.transpileModule(source,{fileName:'RouteLights.tsx',compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX
}}).outputText

// Use the production SVG with a synthetic map. A step explicitly consumes
// the single queued layout frame, never a self-rescheduling animation.
function fixture(points=[[0,0],[.002,0]]){
  const exports={},events={},state=[]
  let index,setup,frame,layer,paints=0,projections=0,loaded=true
  const modules={
    react:{useId,useLayoutEffect:fn=>{setup=fn},useState(){
      const i=index++
      return [state[i],value=>{state[i]=value}]
    }},
    'react-dom':{createPortal:(svg,host)=>{assert.equal(host,layer);return svg}},
    'react/jsx-runtime':jsx,'./footRoute':{routeIssue},'./courseShape':{isClosedCourse},
    '../lib/mapSolar':{mapNight:()=>.8},'./routeLights.css':{}
  }
  runInNewContext(code,{exports,require:name=>modules[name],document:{
    createElement:()=>({remove(){layer=undefined},setAttribute(name,value){this[name]=value}})
  },requestAnimationFrame:fn=>{frame=fn;return 1},cancelAnimationFrame:()=>{frame=undefined}})
  const map={
    isMoving:()=>false,getLayer:name=>name==='run',isSourceLoaded:id=>id==='path'&&loaded,
    getCanvas:()=>({clientWidth:320,clientHeight:180,after(node){layer=node}}),
    getCenter:()=>({lng:0}),getRenderWorldCopies:()=>true,
    project:([x,y])=>{projections++;return {x:60+x*100000,y:90+y*100000}},
    queryRenderedFeatures(p,{layers}){paints++;assert.equal(layers.join(','),'run');return [{}]},
    on(name,fn){events[name]=fn},off(name,fn){assert.equal(events[name],fn);delete events[name]}
  }
  function show(approach=false){
    index=0
    const svg=exports.default({map,points,approach})
    return svg?renderToStaticMarkup(svg):''
  }
  show()
  const stop=setup()
  return {show,stop,events,layout:exports.routeLightPath,
    loaded:value=>{loaded=value},
    step(){const fn=frame;frame=undefined;fn?.();assert.equal(frame,undefined)},
    stats:()=>({layer,paints,projections})}
}

test('glass gates follow A and B in course order and defer to the approach button',()=>{
  const f=fixture()
  f.step()
  const svg=f.show()
  assert.match(svg,/rt-gate-start" transform="translate\(60 90\)/)
  assert.match(svg,/rt-gate-finish" transform="translate\(260 90\)/)
  assert.match(svg,/rt-course-flow.*M60\.00 90\.00L260\.00 90\.00/)
  const guide=f.show(true)
  assert.doesNotMatch(guide,/rt-gate-finish/)
  assert.match(guide,/rt-gate-start" transform="translate\(60 90\) scale\(0\.74\)/)
  assert.equal(f.stats().projections,2)
  assert.equal(f.stats().layer['aria-hidden'],'true')
  const reverse=fixture([[.002,0],[0,0]])
  reverse.step()
  assert.match(reverse.show(),/rt-course-flow.*M260\.00 90\.00L60\.00 90\.00/)
  f.stop();reverse.stop()
})

test('pending, too short and invalid paths cannot light provisional waypoints',()=>{
  for(const points of [[],[[0,0]],[[0,0],[.0001,0]],[[0,0],[NaN,0]]]){
    const f=fixture(points)
    f.step()
    assert.equal(f.show(),'')
    assert.deepEqual(f.stats(),{layer:undefined,paints:0,projections:0})
  }
})

test('settling a valid map redraws once and cleanup retires a queued refresh',()=>{
  const f=fixture()
  f.step()
  f.events.movestart()
  assert.equal(f.show(),'')
  f.loaded(false)
  f.events.moveend()
  f.step()
  assert.equal(f.stats().projections,2)
  f.loaded(true)
  f.events.idle()
  f.events.idle()
  f.step()
  assert.equal(f.stats().projections,4)
  f.events.idle()
  f.stop()
  f.step()
  assert.equal(f.stats().layer,undefined)
  assert.equal(f.stats().projections,4)
  assert.deepEqual(f.events,{})
})

test('only visible legs, no invented shortcuts, no opposing chase lights at crossings or on a return',()=>{
  const {layout}=fixture([])
  const light=(rows,loop=false,painted=()=>true)=>layout(rows.map(([x,y])=>({x,y})),320,180,loop,painted)
  assert.equal(light([[-50,50],[-1,80]]),undefined)
  assert.equal(light([[60,90],[80,90]]),undefined)
  assert.equal(light([[60,90],[200,90]],false,()=>false),undefined)
  assert.equal(light([[60,90],[200,90],[600,60]],false,p=>p.x<200),undefined)
  let checks=0
  const crowded=Array.from({length:2048},(_,i)=>[i%2?321:319,90])
  assert.equal(light(crowded,false,()=>{checks++;return true}),undefined)
  assert.equal(checks,12)
  assert.equal(light([[60,90],[Infinity,0]]),undefined)
  const split=light([[60,50],[420,50],[420,140],[60,140]])
  assert.equal(split.path,'M60.00 50.00L320.00 50.00M320.00 140.00L60.00 140.00')
  const across=light([[-200000,90],[200000,90]])
  assert.ok(across.flow&&!across.start&&!across.finish)
  const loop=light([[60,60],[260,60],[260,140],[60,140],[60,60]],true)
  assert.ok(loop.flow&&loop.start&&!loop.finish)
  assert.equal(light([[40,90],[280,90],[40,90]],true).flow,false)
  assert.equal(light([[40,30],[280,150],[40,150],[280,30]]).flow,false)
})

test('only explicit motion preference allows the traveling light and the layer never receives taps',()=>{
  const css=readFileSync(new URL('../src/street/routeLights.css',import.meta.url),'utf8')
  assert.match(css,/\.rt-route-lights\s*\{[^}]*pointer-events:none/)
  assert.match(css,/\.rt-course-flow\s*\{display:none\}[^@]*@media \(prefers-reduced-motion:no-preference\)[^@]*animation:rt-route-light-run/)
})
