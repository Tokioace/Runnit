import test from 'node:test'
import assert from 'node:assert/strict'
import {catalogueTarget} from '../src/street/motion/studio/catalogueTarget.ts'

function fixture(t,offline=false){
  const frames=new Map(),calls=[]
  const mock=(name,value)=>{
    const old=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name])
  }
  let frame=0
  mock('requestAnimationFrame',cb=>{frames.set(++frame,cb);return frame})
  mock('cancelAnimationFrame',id=>frames.delete(id))
  const context={
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:()=>calls.push('copy')
  }
  mock('document',{createElement:()=>({getContext:()=>context,toDataURL:()=> 'data:image/webp;base64,test'})})
  const gl=new Proxy({
    NO_ERROR:0,getError:()=>0,
    drawingBufferWidth:390,drawingBufferHeight:844,FRAMEBUFFER_COMPLETE:1,TIMEOUT_EXPIRED:2,WAIT_FAILED:3,
    checkFramebufferStatus:()=>1,clientWaitSync:()=>1,isContextLost:()=>false,
    createFramebuffer:()=>({}),createRenderbuffer:()=>({}),createBuffer:()=>({}),fenceSync:()=>({}),
    bindFramebuffer:(_,target)=>calls.push(target?'bind':'release'),
    viewport:(x,y,w,h)=>calls.push([w,h]),
    getBufferSubData:(_,offset,bytes)=>calls.push(bytes.length),
    deleteSync:()=>calls.push('deleteSync')
  },{get:(obj,key)=>obj[key]??(()=>{})})
  const target=catalogueTarget(gl,offline)
  calls.length=0
  return {gl,target,calls,frames,mock,tick(){
    const [i,cb]=frames.entries().next().value
    frames.delete(i)
    cb()
  }}
}

for(const offline of [false,true]){
  test((offline?'export':'live')+' tile releases the viewport before async readback',async t=>{
    const {gl,target,calls,tick}=fixture(t,offline)
    const w=offline?192:112,h=offline?240:140
    const pending=target.take((width,height)=>calls.push([width,height]))
    assert.deepEqual(calls,['bind',[w,h],'release',[390,844]])
    gl.clientWaitSync=()=>gl.TIMEOUT_EXPIRED
    tick()
    assert.equal(calls.length,4)
    gl.clientWaitSync=()=>1
    tick()
    assert.deepEqual(calls.slice(4),[w*h*4,'copy','deleteSync'])
    assert.equal(await pending,'data:image/webp;base64,test')
    target.dispose()
  })
}

test('a failed draw or an interrupted thumbnail never leaves a pending transfer',async t=>{
  const {gl,target,calls,tick,frames}=fixture(t)
  assert.throws(()=>target.take(()=>{throw Error('capture failed')}),/capture failed/)
  assert.deepEqual(calls,['bind','release',[390,844]])
  const old=target.take(()=>{})
  const next=target.take(()=>{})
  assert.equal(await old,undefined)
  gl.isContextLost=()=>true
  tick()
  assert.equal(await next,undefined)
  const last=target.take(()=>{})
  target.dispose()
  assert.equal(await last,undefined)
  assert.equal(frames.size,0)
  assert.equal(calls.filter(c=>c==='deleteSync').length,3)
  assert.ok(!calls.includes('copy'))
})

test('WebGL copy failure leaves packaged art visible and never reuses a previous tile',async t=>{
  const {gl,target,calls,tick,frames}=fixture(t)
  const previous=target.take(()=>{})
  tick()
  assert.ok(await previous)
  let error=0
  gl.getError=()=>{const current=error;error=0;return current}
  gl.getBufferSubData=()=>{error=0x0502}
  const bad=target.take(()=>{})
  tick()
  assert.equal(await bad,undefined)
  assert.equal(error,0)
  gl.readPixels=()=>{error=0x0505}
  assert.equal(target.take(()=>{}),undefined)
  assert.equal(error,0)
  assert.equal(frames.size,0)
  assert.equal(calls.filter(c=>c==='copy').length,1)
  assert.equal(calls.filter(c=>c==='deleteSync').length,3)
  target.dispose()
})

test('late animation frames keep completed tiles but stop polling a stalled fence',async t=>{
  const {gl,target,calls,tick,frames,mock}=fixture(t)
  let now=0
  mock('performance',{now:()=>now})
  const delayed=target.take(()=>{})
  now+=1600
  tick()
  assert.equal(await delayed,'data:image/webp;base64,test')
  gl.clientWaitSync=()=>gl.TIMEOUT_EXPIRED
  const stuck=target.take(()=>{})
  now+=1600
  tick()
  assert.equal(await stuck,undefined)
  assert.equal(frames.size,0)
  assert.equal(calls.filter(c=>c==='copy').length,1)
  assert.equal(calls.filter(c=>c==='deleteSync').length,2)
  target.dispose()
})
