import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {initialLook,choices} from '../src/street/motion/settings.ts'

// Run the actual hook across commits. Defer the GPU result while the
// runner changes selection and report each attempted sample.
const hook=new URL('../src/street/motion/studio/useCatalogue.ts',import.meta.url)
const shim=registerHooks({
  resolve(id,ctx,next){
    if(ctx.parentURL===hook.href){
      if(id==='../settings')return next(id+'.ts',ctx)
      if(id==='react')return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(
        'export const useRef=v=>qaShelf.ref(v),useState=()=>[0,()=>{}],useEffect=(f,d)=>qaShelf.effect(f,d),useLayoutEffect=useEffect')}
    }
    return next(id,ctx)
  }
})
const {useCatalogue}=await import(hook)
shim.deregister()

function fixture(t){
  const slots=[],timers=new Map(),reads=[]
  let index=0,sequence=0
  t.after(()=>slots.forEach(s=>s.dispose?.()))
  const mock=(name,value)=>{
    const prior=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    t.after(()=>prior?Object.defineProperty(globalThis,name,prior):delete globalThis[name])
  }
  mock('qaShelf',{
    ref(value){return slots[index++]??={current:value}},
    effect(fn,deps){
      const i=index++,old=slots[i]
      if(old&&deps?.every((d,k)=>Object.is(d,old.deps[k])))return
      old?.dispose?.()
      slots[i]={deps,dispose:fn()}
    }
  })
  mock('document',Object.assign(new EventTarget(),{hidden:false}))
  mock('window',{setTimeout(fn){timers.set(++sequence,fn);return sequence}})
  mock('clearTimeout',key=>timers.delete(key))
  mock('IntersectionObserver',class {
    constructor(cb){this.cb=cb}
    observe(){this.cb([{isIntersecting:true}])}
    disconnect(){}
  })
  mock('ResizeObserver',class {observe(){} disconnect(){}})
  const rail=Object.assign(new EventTarget(),{scrollTop:0,clientHeight:100})
  const strip={current:rail},studio={current:{ready:()=>true,sample(part,look){
    const read=Promise.withResolvers()
    reads.push({part,look,finish:read.resolve})
    return read.promise
  }}}
  function render(look,part='top',active=true,covered=false){
    index=0
    rail.children=choices[part].map((_,i)=>({offsetTop:i*50,offsetHeight:50}))
    return useCatalogue(part,look,active,strip,studio,covered)
  }
  function tick(){
    assert.equal(timers.size,1)
    const [key,fn]=timers.entries().next().value
    timers.delete(key)
    fn()
  }
  return {render,tick,reads,timers,rail,mock}
}

test('fast variant changes finish a useful tile, then prioritize the latest pick',async t=>{
  const {render,tick,reads,timers}=fixture(t)
  const jersey={...initialLook,top:8}
  render(initialLook)
  tick()
  render({...initialLook,top:3})
  render(jersey)
  assert.equal(timers.size,0,'do not replace a pending GPU read')
  reads[0].finish('jacket')
  await Promise.resolve()
  assert.equal(render(jersey)[0],'jacket')
  tick()
  assert.deepEqual(reads[1].look,jersey)
  reads[1].finish('jersey')
  await Promise.resolve()
  assert.equal(render(jersey)[8],'jersey')
  tick()
  assert.deepEqual(reads.map(r=>r.look.top),[0,8,1])
})

test('an unchanged visible strip wakes for a newly selected offscreen item',async t=>{
  const {render,tick,reads,timers}=fixture(t)
  render(initialLook)
  for(const name of ['jacket','singlet']){
    tick()
    reads.at(-1).finish(name)
    await Promise.resolve()
  }
  tick()
  assert.equal(timers.size,0)
  render({...initialLook,top:7})
  tick()
  assert.equal(reads.at(-1).look.top,7)
})

test('a late sample cannot cross another kit, category, overlay or context loss',async t=>{
  const {render,tick,reads}=fixture(t)
  for(const change of [[{...initialLook,accent:2}],[initialLook,'legs'],[initialLook,'top',true,true],[initialLook,'top',false]]){
    render(initialLook)
    tick()
    render(...change)
    reads.at(-1).finish('stale')
    await Promise.resolve()
    assert.ok(render(initialLook).every(value=>value===undefined))
  }
})

test('a single failed transfer retries once for each selection and then sleeps',async t=>{
  const {render,tick,reads,timers,rail}=fixture(t)
  rail.clientHeight=50
  for(const top of [1,8]){
    rail.scrollTop=50*top
    render({...initialLook,top})
    for(let i=0;i<2;++i){
      tick()
      assert.equal(reads.at(-1).look.top,top)
      reads.at(-1).finish(undefined)
      await Promise.resolve()
    }
    assert.equal(timers.size,0)
  }
  assert.equal(reads.length,4)
})

test('two failed shirt transfers let the neighbour render before retrying the original',async t=>{
  const {render,tick,reads,timers}=fixture(t)
  render(initialLook)
  for(const image of [undefined,undefined,'singlet','jacket']){
    tick()
    reads.at(-1).finish(image)
    await Promise.resolve()
  }
  tick()
  assert.equal(timers.size,0)
  assert.deepEqual(reads.map(r=>r.look.top),[0,0,1,0])
  assert.deepEqual(render(initialLook).slice(0,2),['jacket','singlet'])
})

test('a stalled strip sleeps after probing one neighbour and wakes on user scroll',async t=>{
  const {render,tick,reads,timers,rail}=fixture(t)
  render(initialLook)
  for(let i=0;i<3;i++){
    tick()
    reads.at(-1).finish(undefined)
    await Promise.resolve()
  }
  assert.deepEqual(reads.map(r=>r.look.top),[0,0,1])
  assert.equal(timers.size,0)
  rail.scrollTop=100
  rail.dispatchEvent(new Event('scroll'))
  tick()
  assert.equal(reads.at(-1).look.top,0,'selected item retains priority')
  reads.at(-1).finish('jacket')
  await Promise.resolve()
  tick()
  assert.equal(reads.at(-1).look.top,2,'hidden neighbour stays asleep')
})

test('short idle windows cannot starve the three visible face tiles after one lost transfer',async t=>{
  const {render,tick,reads,timers,rail,mock}=fixture(t)
  rail.clientHeight=150
  let now=0,callbacks=0
  mock('performance',{now:()=>now})
  mock('requestIdleCallback',fn=>{
    queueMicrotask(()=>fn({didTimeout:false,timeRemaining:()=>1}))
    return ++callbacks
  })
  const look={...initialLook,face:0}
  render(look,'face')
  for(const image of [undefined,'face0','face1','face2']){
    const count=reads.length
    for(let i=0;i<=6 && reads.length===count;i++){
      now+=90
      tick()
      await Promise.resolve()
      if(i<5)assert.equal(reads.length,count,'do not draw immediately on a busy frame')
    }
    assert.equal(reads.length,count+1,'one transfer should start within a bounded idle wait')
    assert.equal(timers.size,0)
    reads.at(-1).finish(image)
    await Promise.resolve()
  }
  assert.deepEqual(reads.map(r=>r.look.face),[0,0,1,2])
  const railImages=render(look,'face')
  assert.equal(railImages.length,choices.face.length)
  assert.deepEqual(railImages.slice(0,3),['face0','face1','face2'])
  assert.ok(railImages.slice(3).every(photo=>photo===undefined),'keep hidden tiles asleep')
})
