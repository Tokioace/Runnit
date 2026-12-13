import test from 'node:test'
import assert from 'node:assert/strict'
import {footURL, pedestrianChoices, routeIssue,planWalk} from '../src/street/footRoute.ts'
import {lengthOf} from '../src/street/geometry.ts'
import {draftOwner,practiceCourses,keepPractice,keepPracticeTime,deletePractice} from '../src/street/deviceCourses.ts'

const stops=[[9.4294,48.9460],[9.4310,48.9480]]
const corner=[9.4294,48.9480]
const primary=[stops[0],corner,stops[1]]
const leg=(points,duration)=>({geometry:{type:'LineString',coordinates:points},distance:lengthOf(points),duration})
test('routing requests the pedestrian instance with ordered stops, no credentials or other runner information',()=>{
  const url=footURL(stops)
  assert.equal(url.host,'routing.openstreetmap.de')
  assert.match(url.pathname,/^\/routed-foot\/route\/v1\/driving\/9\.429400,48\.946000;9\.431000,48\.948000$/)
  assert.equal(url.searchParams.get('overview'),'full')
  assert.equal(url.searchParams.get('alternatives'),'true')
  assert.throws(()=>footURL([stops[0],stops[0]]))
  assert.throws(()=>footURL([[181,45],stops[1]]))
  assert.throws(()=>footURL([stops[0],...Array(20).fill(stops[1])]))
})
test('fastest walking time wins even over shorter proposals and bends remain',()=>{
  const short=[stops[0],[9.430,48.947],stops[1]]
  const routes=pedestrianChoices(stops,{code:'Ok',routes:[leg(short,260),leg(primary,220)]})
  assert.equal(routes.length,2)
  assert.ok(routes[0].distance>routes[1].distance)
  assert.deepEqual(routes[0].points,primary)
  assert.equal(routes[0].seconds,220)
  assert.equal(routeIssue(primary),'')
})
test('unreachable, disconnected, wrong order, artificial shortcut, or distant routes are rejected',()=>{
  for(const candidate of [leg(primary.slice().reverse(),240),{...leg(primary,300),distance:53},leg(primary,-10),leg([corner,stops[1]],280),{geometry:null}]){
    assert.throws(()=>pedestrianChoices(stops,{code:'Ok',routes:[candidate]}))
  }
  assert.throws(()=>pedestrianChoices(primary,{code:'Ok',routes:[leg(stops,300)]}))
  assert.throws(()=>pedestrianChoices(stops,{code:'NoRoute'}))
  assert.match(routeIssue([[0,0],[0,.0001]]),/50 m/)
})
test('long densely sampled route keeps exact endpoints and bends',()=>{
  const points=Array.from({length:500},(_,i)=>[9.4294,48.946+.002*i/500]).concat([corner,stops[1]])
  const [route]=pedestrianChoices(stops,{code:'Ok',routes:[leg(points,200)]})
  assert.deepEqual(route.points,primary)
})
test('provider failure does not silently substitute the straight line',async t=>{
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(init.credentials,'omit')
    throw new Error('offline')
  })
  await assert.rejects(planWalk(stops,new AbortController().signal),/nicht erreichbar/)
})
test('tab training is isolated by account and removable, keeps only progress for the replay',()=>{
  const storage=new Map()
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}})
  const {id}=keepPractice(undefined,'Privat',primary)
  assert.equal(practiceCourses('another').length,0)
  assert.equal(practiceCourses()[0].public,0)
  keepPracticeTime(undefined,id,[{m:0,ms:0},{m:123,ms:60000}],60000)
  assert.equal(practiceCourses()[0].history[0].eligible,0)
  assert.equal(practiceCourses()[0].history[0].ms,60000)
  assert.throws(()=>keepPracticeTime('another',id,[],10000))
  deletePractice(undefined,id)
  assert.deepEqual(practiceCourses(),[])
})

test('drafts isolate backend and runner, recompute length and reject malformed stored links',()=>{
  const storage=new Map()
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}})
  const owner=draftOwner('https://one.invalid','runner')
  keepPractice(owner,'Loop',primary)
  for(const other of ['runner',draftOwner('https://two.invalid','runner'),draftOwner('https://one.invalid','peer')]){
    assert.deepEqual(practiceCourses(other),[])
  }
  const [key]=storage.keys()
  const [valid]=practiceCourses(owner)
  storage.set(key,JSON.stringify([{...valid,id:'local-not-an-id'},{...valid,meters:1}]))
  assert.deepEqual(practiceCourses(owner),[valid])
})
