import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setImmediate as flush} from 'node:timers/promises'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import {releaseDetachedCanvas} from '../src/street/motion/replayClock.ts'

// Run the actual Creator layout effect, lazy import and athlete view with
// a controllable device. No synthetic getContext on teardown is allowed.
function compile(fileName){
  const source=readFileSync(new URL('../src/street/motion/studio/'+fileName,import.meta.url),'utf8')
  return ts.transpileModule(source,{fileName,compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX
  }}).outputText
}
const studio=compile('TeamStudio.tsx'),view=compile('athleteView.ts')

function creator(){
  const canvas=Object.assign(new EventTarget(),{isConnected:true})
  const events=[],effects=[]
  const pending=Promise.withResolvers()
  let lost=false,draw
  const gl={
    getUniformLocation(){},
    isContextLost:()=>lost,
    getExtension(name){
      assert.equal(name,'WEBGL_lose_context')
      return {loseContext(){events.push('release');lost=true}}
    }
  }
  function jsx(type,props){if(type==='canvas')props.ref.current=canvas}
  const modules={
    react:{
      forwardRef:f=>f,useRef:current=>({current}),useState:v=>[v,()=>{}],
      useImperativeHandle(){},useLayoutEffect:f=>effects.push(f)
    },
    'react/jsx-runtime':{jsx,jsxs:jsx},
    '../settings':{hasVisor:()=>true},
    './studioView.ts':{studioAngle:()=>0},
    './athleteDevice':{athleteDevice:()=>pending.promise},
    '../replayClock.ts':{releaseDetachedCanvas}
  }
  function load(code){
    const exports={}
    runInNewContext(code,{exports,require:name=>modules[name]??{},AbortController,
      document:new EventTarget(),window:{setTimeout(){},clearTimeout(){}},
      ResizeObserver:class{observe(){}disconnect(){}},
      requestAnimationFrame:f=>{draw=f;return 1},cancelAnimationFrame(){}
    })
    return exports
  }
  modules['./athleteView']=load(view)
  load(studio).default({id:0,look:{},onTeamLoading(){},onAvailable(){}})
  const stop=effects.map(effect=>effect()).filter(Boolean).reverse()
  return {events,canvas,close:()=>stop.forEach(f=>f()),draw:()=>draw(0),
    lose(){lost=true;canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}))},
    open:()=>pending.resolve({gl,dispose:()=>events.push('dispose')})}
}

for(const late of [false,true])test('Creator retires a removed canvas once, device opens '+(late?'after':'before')+' cleanup',async()=>{
  const app=creator()
  if(!late)app.open()
  await flush()
  app.close()
  assert.deepEqual(app.events,late?[]:['dispose'])
  app.canvas.isConnected=false
  if(late)app.open()
  await flush()
  assert.deepEqual(app.events,['dispose','release'])
})

test('Creator leaves a reused canvas available for the next layout effect',async()=>{
  const app=creator()
  app.open()
  await flush()
  app.close()
  await flush()
  assert.deepEqual(app.events,['dispose'])
})

test('Creator releases a failed draw on Retry even after disposing the renderer',async()=>{
  const app=creator()
  app.open()
  await flush()
  // Fail while sizing the first viewport, before any shader work.
  Object.defineProperty(app.canvas,'clientWidth',{get(){throw Error('draw interrupted')}})
  app.draw()
  await flush()
  assert.deepEqual(app.events,['dispose'])
  app.close()
  app.canvas.isConnected=false
  await flush()
  assert.deepEqual(app.events,['dispose','release'])
})

test('Creator never forces loss again on a lost context',async()=>{
  const app=creator()
  app.open()
  await flush()
  app.lose()
  app.close()
  app.canvas.isConnected=false
  await flush()
  assert.deepEqual(app.events,['dispose'])
})
