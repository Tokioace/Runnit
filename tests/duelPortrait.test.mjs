import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {teamLook} from '../src/street/motion/settings.ts'

// Exercise the production request lifecycle without compiling a GPU shader.
// The two-account browser test separately inspects the actual WebGL draws.
const source=new URL('../src/street/motion/studio/profileStill.ts',import.meta.url)
const hooks=registerHooks({
  resolve(name,context,next){
    if(context.parentURL===source.href){
      if(name==='./athleteView')return {shortCircuit:true,url:'data:text/javascript,export const openAthlete=async canvas=>canvas.athlete'}
      if(name.startsWith('.'))name+='.ts'
    }
    return next(name,context)
  }
})
const {requestStills}=await import(source).finally(()=>hooks.deregister())

function device(t,large){
  const prior=Object.getOwnPropertyDescriptor(globalThis,'document')
  const draws=[],released=[],sizes=[]
  const gl={NO_ERROR:0,isContextLost:()=>false,getError:()=>0,getExtension:()=>null}
  const createElement=()=>{
    const stage={
      getContext:type=>type==='webgl2'?gl:{drawImage(_source,x,y,w,h){sizes.push([w,h])}},
      toDataURL(){
        if(this.width===352&&large)return large()
        return 'data:image/webp;base64,AAAA'
      }
    }
    stage.athlete={
      draw(...args){
        const {frame,width,height,look}=args.at(-1)
        stage.width=width*2
        stage.height=height*2
        draws.push([frame,width,height,look.model])
        return true
      },
      dispose(){released.push(true)}
    }
    return stage
  }
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement}})
  t.after(()=>prior?Object.defineProperty(globalThis,'document',prior):delete globalThis.document)
  return {draws,released,sizes}
}

for(const id of [0,1])test('duel portrait uses a single readback and never replaces a full set for model '+id,async t=>{
  const {draws,released,sizes}=device(t)
  const kit={...teamLook(id,false),top:id?8:6}
  const first=requestStills('owner',kit,true)
  const same=requestStills('owner',{...kit},true)
  const full=requestStills('owner',kit)
  assert.equal(first.images,same.images)
  first.release()
  assert.deepEqual(Object.keys(await same.images),['portrait'])
  assert.deepEqual(Object.keys(await full.images).sort(),['body','head','portrait'])
  assert.deepEqual(draws,[['portrait',160,160,id],['body',176,376,id],['portrait',160,160,id],['head',144,144,id]])
  assert.deepEqual(sizes,[[160,160],[352,752],[160,160],[144,144]])
  assert.equal(released.length,2)
  same.release()
  full.release()
})

test('account change and unmount retire a pending duel portrait without a readback',async t=>{
  const {draws,released}=device(t)
  const kit=teamLook(1,false)
  const original=requestStills('one',kit,true)
  const other=requestStills('two',kit,true)
  assert.notEqual(original.images,other.images)
  original.release()
  other.release()
  assert.deepEqual(await Promise.all([original.images,other.images]),[undefined,undefined])
  assert.equal(draws.length,0)
  assert.equal(released.length,2)
})

for(const [reason,large] of [
  ['oversized export',()=> 'data:image/webp;base64,'+'A'.repeat(300000)],
  ['failed export',()=>{throw Error('unavailable')}],
])test('restored profile retries the body at its original size after '+reason,async t=>{
  const {draws,sizes,released}=device(t,large)
  const task=requestStills('owner',teamLook(0,false))
  const images=await task.images
  task.release()
  assert.equal(images.body,'data:image/webp;base64,AAAA')
  assert.deepEqual(sizes,[[352,752],[176,376],[160,160],[144,144]])
  assert.equal(draws.length,3)
  assert.equal(released.length,1)
})
