import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {initialLook,teamLook} from '../src/street/motion/settings.ts'
import {creatorOptions} from '../src/street/motion/creatorChoices.ts'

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
    rail.children=creatorOptions(look.model,part).map((_,i)=>({offsetTop:i*50,offsetHeight:50}))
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

test('model switches discard pending previews and map each visible hair tile to its stored ID',async t=>{
  const {render,tick,reads,rail}=fixture(t)
  rail.clientHeight=260
  render({...initialLook,hair:8},'hair')
  tick()
  assert.equal(reads[0].look.hair,8)
  const next=teamLook(1,false)
  render(next,'hair')
  reads[0].finish('stale')
  await Promise.resolve()
  for(let i=0;i<5;i++){
    tick()
    const read=reads.at(-1)
    assert.equal(read.look.model,1)
    read.finish('hair'+read.look.hair)
    await Promise.resolve()
  }
  assert.equal(reads[1].look.hair,5)
  assert.deepEqual(render(next,'hair'),['hair2','hair5','hair6','hair7','hair9'])
  assert.ok(render(initialLook,'hair').every(photo=>photo===undefined))
})

test('a returning hair strip uses the last visibility and the new model’s colours',async t=>{
  const {render,tick,reads,mock}=fixture(t)
  const old={...teamLook(0,false),hair:8,tint:3,accent:4}
  const next={...teamLook(1,false),hair:9,tint:5,accent:2}
  render(old,'hair')
  tick()
  mock('IntersectionObserver',class {
    constructor(cb){this.cb=cb}
    observe(target){this.cb([false,true].map(isIntersecting=>({target,isIntersecting})))}
    disconnect(){}
  })
  render(next,'hair')
  reads[0].finish('old')
  await Promise.resolve()
  tick()
  assert.deepEqual(reads[1].look,next)
  reads[1].finish('current')
  await Promise.resolve()
  assert.equal(render(next,'hair')[4],'current')
  assert.ok(render(old,'hair').every(photo=>photo===undefined))
})

test('an iOS resume without a visibility change can retry a stalled personal shirt preview',async t=>{
  const {render,tick,reads,timers}=fixture(t)
  const look={...teamLook(1,false),top:7,accent:3,fabric:5}
  render(look)
  for(let i=0;i<3;i++){
    tick()
    reads.at(-1).finish(undefined)
    await Promise.resolve()
  }
  assert.equal(timers.size,0)
  document.dispatchEvent(new Event('resume'))
  tick()
  assert.deepEqual(reads.at(-1).look,look)
  reads.at(-1).finish('restored')
  await Promise.resolve()
  assert.equal(render(look)[7],'restored')
})

test('an old mixed choice never becomes a preview for another option',async t=>{
  const {render,tick,reads}=fixture(t)
  const prior={...teamLook(1,false),face:8,hair:4}
  render(prior,'face')
  tick()
  assert.deepEqual(reads[0].look,{...prior,face:1,accessory:1})
  reads[0].finish('oval')
  await Promise.resolve()
  assert.deepEqual(render(prior,'face'),['oval',undefined,undefined,undefined])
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
  for(const image of [undefined,'face0','face2','face5']){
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
  assert.deepEqual(reads.map(r=>r.look.face),[0,0,2,5])
  const railImages=render(look,'face')
  assert.equal(railImages.length,5)
  assert.deepEqual(railImages.slice(0,3),['face0','face2','face5'])
  assert.ok(railImages.slice(3).every(photo=>photo===undefined),'keep hidden tiles asleep')
})
