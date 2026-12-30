import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {setImmediate as flush} from 'node:timers/promises'
import ts from 'typescript'
import {teamLook,profileBody} from '../src/street/motion/settings.ts'
import {compactSheet} from '../src/street/motion/compactStride.ts'

const source=readFileSync(new URL('../src/street/motion/ReplayRunner.tsx',import.meta.url),'utf8')
const code=ts.transpileModule(source,{fileName:'ReplayRunner.tsx',compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX
}}).outputText

// Keep the real compact 3D lane, observer and layout cleanup on the same
// canvas when the saved kit switches. No browser, mesh or WebGL required.
function lane(){
  const exports={},effects=[],refs=[],observers=[],draws=[]
  const node=Object.assign(new EventTarget(),{dataset:{},getContext:()=>null})
  const props={compact:true,pair:new Map(),model:{},canvas:{current:node},distance:60,ready:1}
  let i,j
  const jsx=(type,props)=>typeof type==='function'?type(props):null
  const modules={
    'react/jsx-runtime':{jsx,jsxs:jsx},'./settings':{profileBody},'./compactStride':{compactSheet},
    react:{memo:fn=>fn,useMemo:fn=>fn(),useRef:current=>refs[i++]??={current},
      useLayoutEffect(start,deps){
        const k=j++,old=effects[k]
        if(old?.deps.every((v,n)=>Object.is(v,deps[n])))return
        old?.stop?.()
        effects[k]={deps,start}
      }
    },
    './studio/teamReplay':{openTeamReplay:async(_canvas,look)=>({
      paint(m){draws.push([look,m]);return []},close(){}
    })}
  }
  class IntersectionObserver {
    constructor(callback){observers.push((...states)=>callback(states.map(isIntersecting=>({target:node,isIntersecting}))))}
    observe(){}
    disconnect(){}
  }
  runInNewContext(code,{exports,IntersectionObserver,AbortController,document:new EventTarget(),
    window:Object.assign(new EventTarget(),{setTimeout,clearTimeout}),require:name=>modules[name]??{}})
  return {node,draws,observers,render(look,m=3){
    i=j=0
    exports.default({...props,look,m})
    for(const effect of effects)if(effect.start){
      effect.stop=effect.start()
      effect.start=undefined
    }
  },close:()=>effects.forEach(effect=>effect.stop?.())}
}

const old={...teamLook(0,false),top:8},saved={...teamLook(1,false),face:6,hair:9}
for(const queued of [false,true])test(queued?'retired visibility callback cannot hide or freeze a newly fitted Ghost':
  'return to the private Ghost uses the latest visibility in a batch after a model change',async t=>{
  const app=lane()
  t.after(app.close)
  app.render(old)
  app.observers[0](true)
  await flush()
  assert.equal(app.node.dataset.team,'Zak')
  app.render(saved)
  assert.equal(app.node.dataset.live,undefined)
  if(queued)app.observers[1](true)
  else app.observers[1](false,true)
  await flush()
  if(queued)app.observers[0](false)
  assert.equal(app.node.dataset.team,'Zoe')
  assert.equal(app.node.dataset.live,'true')
  app.render(saved,8)
  assert.deepEqual(app.draws,[[old,3],[saved,3],[saved,8]])
})
