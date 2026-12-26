import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {athleteSource} from '../src/street/motion/studio/athleteSource.ts'
import {teamBindings} from '../src/street/motion/studio/teamStride.ts'

const body=id=>id?'zoe':'zak'
const bytes=id=>Uint8Array.from(readFileSync(new URL('../public/street/athletes/'+body(id)+'-comic.bin',import.meta.url))).buffer
const offsets=(id,name)=>readFileSync(new URL('../src/street/motion/studio/'+body(id)+'-'+name+'.bin',import.meta.url))
function source(t){
  const calls=[],bound=[]
  t.mock.method(globalThis,'fetch',(url,{signal})=>{
    const gate=Promise.withResolvers()
    calls.push({url,signal,finish:data=>gate.resolve({ok:true,arrayBuffer:async()=>data})})
    return gate.promise
  })
  const bind=(vertices,id)=>{
    bound.push(id)
    return teamBindings(vertices,id,offsets(id,'support'),offsets(id,'run'))
  }
  const pair=new Map()
  function start(id=0,group=pair){
    const reader=new AbortController()
    return {read:athleteSource(id,reader.signal,bind,group),cancel:()=>reader.abort()}
  }
  return {calls,bound,pair,start}
}

for(const id of [0,1])test(body(id)+' is decoded and bound once per simultaneous pair',async t=>{
  const {start,calls,bound,pair}=source(t)
  const a=start(id),b=start(id)
  assert.deepEqual(calls.map(c=>c.url),['/street/athletes/'+body(id)+'-comic.bin'])
  calls[0].finish(bytes(id))
  const [first,second]=await Promise.all([a.read,b.read])
  assert.deepEqual(bound,[id])
  assert.equal(first,second)
  assert.equal(first.bindings.length,first.vertices.length/14*15)
  assert.equal(pair.size,0)
  const retry=start(id)
  calls[1].finish(bytes(id))
  assert.notEqual(await retry.read,first)
  assert.equal(pair.size,0)
})

test('losing one context leaves the other reader and its mesh intact',async t=>{
  const {start,calls,bound}=source(t)
  const a=start(),b=start()
  a.cancel()
  assert.equal(await a.read,undefined)
  assert.equal(calls[0].signal.aborted,false)
  calls[0].finish(bytes(0))
  assert.ok(await b.read)
  assert.deepEqual(bound,[0])
})

test('last cancellation retires the fetch even when the response arrives after re-opening',async t=>{
  const {start,calls,bound,pair}=source(t)
  const a=start(),b=start()
  a.cancel()
  b.cancel()
  assert.equal(pair.size,0)
  assert.ok(calls[0].signal.aborted)
  const retry=start()
  calls[0].finish(bytes(0))
  await new Promise(resolve=>setImmediate(resolve))
  const joined=start()
  assert.equal(calls.length,2)
  calls[1].finish(bytes(0))
  assert.equal(await retry.read,await joined.read)
  assert.deepEqual(bound,[0])
  assert.equal(pair.size,0)
})

test('a corrupt asset cannot poison a retry or the other athlete',async t=>{
  const {start,calls,pair}=source(t)
  const a=start(),b=start(),other=start(1)
  calls[0].finish(bytes(1))
  calls[1].finish(bytes(1))
  await Promise.all([assert.rejects(a.read,/revision/),assert.rejects(b.read,/revision/)])
  assert.ok(await other.read)
  const retry=start()
  calls[2].finish(bytes(0))
  assert.ok(await retry.read)
  assert.equal(pair.size,0)
})

test('different dialogs and standalone views never share in-flight data',async t=>{
  const {start,calls}=source(t)
  const a=start(),b=start(0,new Map())
  const separate=athleteSource(0,new AbortController().signal)
  assert.equal(calls.length,3)
  for(const c of calls)c.finish(bytes(0))
  assert.notEqual(await a.read,await b.read)
  assert.equal((await separate).bindings,undefined)
})
