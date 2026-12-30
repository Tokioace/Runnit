import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setImmediate as flush} from 'node:timers/promises'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import {teamLook} from '../src/street/motion/settings.ts'

const source=readFileSync(new URL('../src/components/map/MapRunner.tsx',import.meta.url),'utf8')
const code=ts.transpileModule(source,{fileName:'MapRunner.tsx',compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX
}}).outputText

// Keep the real device effect and portal on one canvas across outfit changes.
// With reduced motion no idle animation can mask an incorrect fallback.
function marker(){
  const exports={},canvas=new EventTarget(),opens=[],frames=new Map()
  const surface=new EventTarget(),document=new EventTarget()
  let night=0
  const state=[],refs=[],effects=[]
  let saved,live,i,j,k,sequence=0
  function jsx(type,props){
    if(type==='canvas')props.ref.current=canvas
    if(props.className==='map-athlete')live=!!props['data-live']
  }
  const modules={
    'react/jsx-runtime':{jsx,jsxs:jsx},'react-dom':{createPortal:node=>node},
    react:{
      useRef:current=>refs[i++]??={current},
      useState(initial){
        const index=j++
        if(index===state.length)state.push(initial)
        return [state[index],value=>{state[index]=value}]
      },
      useEffect(start,deps){
        const index=k++,previous=effects[index]
        if(previous?.deps.every((value,n)=>Object.is(value,deps[n])))return
        previous?.stop?.()
        effects[index]={start,deps}
      }
    },
    '../../lib/mapSkyline':{attachSkylineRunner(){}},
    '../../lib/mapSolar':{mapNight:()=>night},
    '../../lib/mapRunnerMotion':{runnerYaw:()=>0},
    '../../street/motion/Runner':{useSavedOutfit:()=>({saved})},
    './mapAthlete':{openMapAthlete(node,look,signal){
      const request=Promise.withResolvers()
      opens.push({node,look,signal,...request})
      return request.promise
    }}
  }
  runInNewContext(code,{exports,require:name=>modules[name]??{},AbortController,
    document,window:{clearTimeout},matchMedia:()=>Object.assign(new EventTarget(),{matches:true}),
    requestAnimationFrame:fn=>{frames.set(++sequence,fn);return sequence},cancelAnimationFrame:id=>frames.delete(id)
  })
  const props={userId:'owner',location:{lat:1,lng:1},anchor:{},map:{on(){},off(){},getBearing:()=>0,getPitch:()=>0,getCanvasContainer:()=>surface}}
  function render(look=saved){
    saved=look
    i=j=k=0
    exports.default(props)
    for(const effect of effects)if(effect.start){
      effect.stop=effect.start()
      effect.start=undefined
    }
    return live
  }
  return {render,opens,frames,document,relight(value){
    night=value
    surface.dispatchEvent(new Event('runnit:twilight'))
  },draw(){
    assert.equal(frames.size,1)
    const [id,frame]=frames.entries().next().value
    frames.delete(id)
    frame(16)
  },close:()=>effects.forEach(effect=>effect.stop?.())}
}

test('the idle reduced-motion athlete relights once per update and sleeps while paused or hidden',async()=>{
  const app=marker(),levels=[]
  app.render(teamLook(0,false))
  await flush()
  app.opens[0].resolve({draw:(...args)=>levels.push(args[6]),close(){}})
  await flush()
  app.draw()
  assert.equal(app.frames.size,0)
  app.relight(.2)
  app.relight(.45)
  app.draw()
  assert.equal(app.frames.size,0)
  app.document.dispatchEvent(new Event('pause'))
  app.relight(.8)
  assert.equal(app.frames.size,0)
  app.document.dispatchEvent(new Event('resume'))
  app.draw()
  app.document.hidden=true
  app.relight(1)
  assert.equal(app.frames.size,0)
  app.document.hidden=false
  app.document.dispatchEvent(new Event('visibilitychange'))
  app.draw()
  assert.deepEqual(levels,[0,.45,.8,1])
  assert.equal(app.opens.length,1)
  app.close()
  app.relight(0)
  assert.equal(app.frames.size,0)
})

for(const late of ['reject','resolve'])test('a replaced map load cannot hide the new model on late '+late,async()=>{
  const app=marker(),events=[]
  const old=teamLook(0,false),current={...teamLook(1,false),face:6,hair:9}
  app.render(old)
  await flush()
  app.render(current)
  await flush()
  const [first,second]=app.opens
  assert.equal(first.node,second.node)
  assert.ok(first.signal.aborted)
  assert.equal(second.look,current)
  second.resolve({draw:()=>events.push('draw'),close:()=>events.push('close')})
  await flush()
  app.draw()
  assert.ok(app.render())
  if(late==='reject')first.reject(new Error('late fetch failure'))
  else first.resolve({close:()=>events.push('retired')})
  await flush()
  assert.ok(app.render(),'the replacement must remain visible without another frame')
  assert.ok(!second.signal.aborted)
  assert.deepEqual(events,late==='reject'?['draw']:['draw','retired'])
  app.close()
  assert.equal(events.at(-1),'close')
})

test('a live night runner disappears in the first render after a different saved look is discovered on return',async()=>{
  const app=marker(),levels=[]
  const first=teamLook(0,false),newLook={...teamLook(1,false),face:6,hair:9}
  app.relight(1)
  app.render(first)
  await flush()
  app.opens[0].resolve({draw:(...args)=>levels.push(args[6]),close(){}})
  await flush()
  app.draw()
  assert.ok(app.render())
  app.document.dispatchEvent(new Event('pause'))
  app.document.dispatchEvent(new Event('resume'))
  // The replacement render commits before passive effect cleanup. A slow
  // load must not expose the last frame of the previous model, even once.
  assert.equal(app.render(newLook),false)
  await flush()
  assert.ok(app.opens[0].signal.aborted)
  assert.equal(app.opens[1].look,newLook)
  app.relight(.55)
  app.opens[1].resolve({draw:(...args)=>levels.push(args[6]),close(){}})
  await flush()
  assert.equal(app.render(),false)
  app.draw()
  assert.ok(app.render())
  assert.deepEqual(levels,[1,.55])
  app.close()
})

test('a current map load failure still releases its request and leaves the fallback',async()=>{
  const app=marker()
  app.render(teamLook(0,false))
  await flush()
  app.opens[0].reject(new Error('fetch failure'))
  await flush()
  assert.ok(app.opens[0].signal.aborted)
  assert.equal(app.render(),false)
  app.close()
})
