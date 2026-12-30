import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import * as settings from '../src/street/motion/settings.ts'

// The map can keep Runner mounted as its read-only fallback while WebGL
// is unavailable. Reuse the same hook state and exactly the same outfit.
const source=readFileSync(new URL('../src/street/motion/Runner.tsx',import.meta.url),'utf8')
const code=ts.transpileModule(source,{compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX
}}).outputText

for(const transition of ['resume','visibilitychange'])test('map fallback recovers a matching Creator capture on '+transition,()=>{
  const document=Object.assign(new EventTarget(),{hidden:false})
  const look={...settings.teamLook(1,false),face:6,hair:9}
  const body='data:image/webp;base64,AAAA'
  const exports={},memo=[],state=[],cleanup=[]
  let art,i,j,updates=0
  const react={
    useContext(){},useSyncExternalStore:(_,read)=>read(),
    useEffect:run=>cleanup.push(run()),
    useState(initial){
      const n=i++
      if(n===state.length)state.push(initial)
      return [state[n],v=>{updates++;state[n]=typeof v==='function'?v(state[n]):v}]
    },
    useMemo(fn,deps){
      const n=j++
      if(!memo[n]?.deps.every((v,k)=>Object.is(v,deps[k])))memo[n]={value:fn(),deps}
      return memo[n].value
    }
  }
  const modules={
    react,'react/jsx-runtime':{jsx:(type,props)=>({type,props})},
    './savedOutfit.ts':{useSavedOutfit:()=>({saved:look,change:0})},
    './settings':{...settings,readPref(owner,key){
      assert.equal(owner,'owner')
      return JSON.stringify(key==='runner'?look:art)
    }}
  }
  runInNewContext(code,{exports,document,require:name=>modules[name]??{}})
  function render(){
    cleanup.splice(0).forEach(stop=>stop?.())
    i=j=0
    return exports.default({userId:'owner',renderMissing:false}).props
  }
  assert.equal(render()['data-unavailable'],'true')
  // The Creator in another tab restored an image while this page was
  // suspended. Neither a storage event nor pageshow reached the WebView.
  document.hidden=true
  art={look:{...look,model:0},body,...settings.runnerArtVersion}
  document.dispatchEvent(new Event(transition))
  assert.equal(updates,0)
  document.hidden=false
  document.dispatchEvent(new Event(transition))
  assert.equal(render()['data-unavailable'],'true')
  art={...art,look}
  document.dispatchEvent(new Event(transition))
  assert.equal(render().children?.props.href,body)
  const done=updates
  document.dispatchEvent(new Event(transition))
  assert.equal(updates,done)
})
