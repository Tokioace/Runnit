import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {renderToStaticMarkup} from 'react-dom/server'
import {useId} from 'react'
import * as jsx from 'react/jsx-runtime'
import ts from 'typescript'

const source=readFileSync(new URL('../src/components/map/MapWeatherSky.tsx',import.meta.url),'utf8')
const code=ts.transpileModule(source,{fileName:'MapWeatherSky.tsx',compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX
}}).outputText

function fixture(){
  const exports={},window=new EventTarget(),document=new EventTarget()
  let setup,paused,observe
  const node={toggleAttribute(name,value){assert.equal(name,'data-paused');paused=value}}
  const modules={'react/jsx-runtime':jsx,'./mapWeatherSky.css':{},
    react:{useId,useEffect:fn=>{setup=fn},useRef:()=>({current:node})}}
  class IntersectionObserver {
    constructor(cb){observe=cb}
    observe(target){assert.equal(target,node)}
    disconnect(){observe=undefined}
  }
  runInNewContext(code,{exports,require:name=>modules[name],window,document,IntersectionObserver})
  const draw=(kind,wind=16,night=.4)=>renderToStaticMarkup(jsx.jsx(exports.default,{kind,wind,night}))
  return {draw,document,window,start:()=>setup(),paused:()=>paused,visible:v=>observe([{isIntersecting:v}])}
}

test('only storm has a discharge, and only wet conditions animate one or two local tiles',()=>{
  const f=fixture()
  assert.equal(f.draw('clear'),'')
  assert.equal(f.start(),undefined)
  for(const [kind,count] of Object.entries({clouds:0,overcast:0,fog:0,rain:2,drizzle:1,snow:2,storm:2})){
    const markup=f.draw(kind)
    assert.match(markup,/aria-hidden="true"/)
    assert.equal(markup.includes('map-weather-bolt'),kind==='storm')
    assert.equal(markup.includes('<circle'),kind==='snow')
    const ids=[...markup.matchAll(/<pattern id="([^"]+)"/g)].map(m=>m[1])
    assert.equal(new Set(ids).size,count)
    for(const id of ids)assert.ok(markup.includes('url(#'+id+')'))
    assert.doesNotMatch(markup,/https?:|<canvas|<image/)
  }
})

test('wind controls tile speed and drift, bounded even for invalid data',()=>{
  const {draw}=fixture()
  const rain=wind=>draw('rain',wind)
  assert.equal(rain(0),rain(-1))
  assert.equal(rain(0),rain(Infinity))
  assert.equal(rain(75),rain(220))
  assert.doesNotMatch(draw('snow',NaN,NaN),/NaN|Infinity/)
  const drift=w=>Number(rain(w).match(/--drift:(\d+)px/)[1])
  const time=w=>Number(rain(w).match(/animation-duration:([.\d]+)s/)[1])
  assert.ok(drift(60)>drift(5))
  assert.ok(time(60)<time(5))
})

test('native pause, hidden page and offscreen map all suspend the effect independently',()=>{
  const f=fixture()
  f.draw('rain')
  const stop=f.start()
  assert.equal(f.paused(),false)
  f.visible(false)
  assert.ok(f.paused())
  f.document.dispatchEvent(new Event('pause'))
  f.visible(true)
  assert.ok(f.paused())
  f.document.hidden=true
  f.document.dispatchEvent(new Event('resume'))
  assert.ok(f.paused())
  f.document.hidden=false
  f.document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(f.paused(),false)
  f.window.dispatchEvent(new Event('pagehide'))
  assert.ok(f.paused())
  f.window.dispatchEvent(new Event('pageshow'))
  assert.equal(f.paused(),false)
  stop()
  f.document.dispatchEvent(new Event('pause'))
  f.window.dispatchEvent(new Event('pagehide'))
  assert.equal(f.paused(),false)
})
