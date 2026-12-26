import test from 'node:test'
import assert from 'node:assert/strict'
import {footURL, pedestrianChoices, routeIssue,planWalk} from '../src/street/footRoute.ts'
import {lengthOf} from '../src/street/geometry.ts'
import {closeCourse,courseSummary,isClosedCourse} from '../src/street/courseShape.ts'
import {routePins} from '../src/street/mapPins.ts'
import {practiceCourses,keepPractice,keepPracticeTime,deletePractice} from '../src/street/deviceCourses.ts'

const stops=[[9.4294,48.9460],[9.4310,48.9480]]
const corner=[9.4294,48.9480]
const primary=[stops[0],corner,stops[1]]
const leg=(points,duration)=>({geometry:{type:'LineString',coordinates:points},distance:lengthOf(points),duration})
const xy=(x,y)=>[x/111195,y/111195]
const bent=[xy(0,0),xy(60,0),xy(60,80)]
const loop=[...bent,xy(0,0)]
const offset=[...bent,xy(0,30)]
test('the selected footway controls the name, length and pins even if a requested loop ends 30 m away',()=>{
  const [open,closed]=pedestrianChoices(loop,{code:'Ok',routes:[leg(offset,160),leg(loop,180)]})
  assert.deepEqual(courseSummary(open.points,loop),{
    distance:'218 m',defaultName:'Street Run · 218 m',loop:false,requestedLoop:true,
  })
  const {pins,loop:linkedStops}=routePins(open.points,loop,true)
  assert.deepEqual(pins.map(p=>p.label),['A','1','2','B'])
  assert.deepEqual(pins.at(-1).point,offset.at(-1))
  assert.equal(linkedStops,true)
  assert.deepEqual(courseSummary(closed.points,loop),{
    distance:'240 m',defaultName:'Rundkurs · 240 m',loop:true,requestedLoop:true,
  })
})
test('a footway that joins A and B leaves the original editable stops independent',()=>{
  const [{points}]=pedestrianChoices(offset,{code:'Ok',routes:[leg(loop,180)]})
  assert.deepEqual(courseSummary(points,offset),{
    distance:'240 m',defaultName:'Rundkurs · 240 m',loop:true,requestedLoop:false,
  })
  assert.equal(routePins(points,offset,true).loop,false)
  assert.deepEqual(routePins(points,offset,true).pins.map(p=>p.label),['A/B','1','2'])
})
test('A to B counts both legs and closing the course preserves its waypoints',()=>{
  const [{points}]=pedestrianChoices(bent,{code:'Ok',routes:[leg(bent,100)]})
  assert.deepEqual(courseSummary(points,bent),{
    distance:'140 m',defaultName:'Street Run · 140 m',loop:false,requestedLoop:false,
  })
  assert.deepEqual(closeCourse(points),loop)
  assert.deepEqual(points,bent)
})
test('distinct endpoints one metre apart stay open until explicitly joined without adding a short leg',()=>{
  const near=[...bent,xy(0,1)]
  assert.equal(isClosedCourse(near),false)
  assert.deepEqual(routePins(near,near,false).pins.map(p=>p.label),['A','B'])
  const closed=closeCourse(near)
  assert.deepEqual(closed,loop)
  assert.equal(routeIssue(closed),'')
  assert.equal(isClosedCourse(closed),true)
  assert.deepEqual(near.at(-1),xy(0,1))
})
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
test('identical simplified walks keep the fastest valid time and its own snap in either order',()=>{
  const [start,via,end]=[0,60,120].map(x=>xy(x,0))
  const stops=[start,via,end]
  const sparse=leg(stops,110)
  const dense=leg([0,30,55,90,120].map(x=>xy(x,0)),85)
  const invalid={...dense,duration:30,distance:60}
  const bend=[start,xy(60,12),end]
  for(const pair of [[sparse,dense],[dense,sparse]]){
    const [first,second]=pair
    const walks=pedestrianChoices(stops,{code:'Ok',routes:[invalid,first,leg(bend,100),second]})
    assert.deepEqual(walks.map(w=>w.seconds),[85,100])
    assert.deepEqual(walks[0].points,[start,end])
    assert.equal(Math.round(walks[0].snap),5)
    assert.deepEqual(walks[1].points,bend)
  }
})
test('a different bend survives even if coordinates and distance round to the same display values',()=>{
  const near=[bent[0],xy(60.001,0),bent[2]]
  const walks=pedestrianChoices(bent,{code:'Ok',routes:[leg(bent,90),leg(near,90)]})
  assert.deepEqual(walks.map(w=>w.points),[bent,near])
})
test('loop direction and additional laps remain distinct',()=>{
  const a=xy(0,0), b=xy(80,20), c=xy(80,-20)
  const stops=[a,xy(80,0),a]
  const forward=[a,b,c,a], back=[a,c,b,a], twice=[...forward,b,c,a]
  const walks=pedestrianChoices(stops,{code:'Ok',routes:[
    leg(forward,180),leg(back,185),leg(twice,360),leg(structuredClone(forward),190),
  ]})
  assert.deepEqual(walks.map(w=>w.points),[forward,back,twice])
})
test('provider failure does not silently substitute the straight line',async t=>{
  const send=t.mock.method(globalThis,'fetch',async()=>{throw new Error('offline')})
  const {signal}=new AbortController()
  await assert.rejects(planWalk(stops,signal),/nicht erreichbar/)
  // Assert outside the mock. planWalk translates all transport errors.
  assert.equal(send.mock.calls.length,1)
  const [url,init]=send.mock.calls[0].arguments
  assert.equal(url.href,footURL(stops).href)
  assert.deepEqual(init,{signal,credentials:'omit',cache:'no-store',redirect:'error',
    referrerPolicy:'strict-origin-when-cross-origin'})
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

test('a near finish cannot be snapped across another stop within two metres of the start',()=>{
  const path=[xy(0,0),xy(100,0),xy(1.2,0),xy(-1.2,0)]
  assert.equal(routeIssue(path),'')
  assert.equal(closeCourse(path),path)
  assert.equal(isClosedCourse(path),false)
})

test('a later crossing of the same street must not hide an earlier valid via point',()=>{
  const start=xy(0,0), crossing=xy(100,0), park=xy(100,100), finish=xy(200,0)
  // The first passage passes 4 m from the requested point. The return trip
  // passes exactly through it, but selecting that one skips the park.
  const path=[start,xy(100,4),park,crossing,finish]
  const stops=[start,crossing,park,finish]
  const [route]=pedestrianChoices(stops,{code:'Ok',routes:[leg(path,280)]})
  assert.equal(Math.round(route.snap),4)
  assert.ok(route.points.some(p=>p===park))
  assert.throws(()=>pedestrianChoices(stops,{code:'Ok',routes:[leg([start,park,crossing,finish],205)]}))
})

test('an over-detailed proposal does not mask a valid alternative in either order',()=>{
  const turns=Array.from({length:2101},(_,i)=>xy(i*6,(i%2?1:-1)*(4+(i*379%37)*.1)))
  const endpoints=[turns[0],turns.at(-1)]
  const overflow=leg(turns,7500), valid=leg(endpoints,8000)
  for(const routes of [[overflow,valid],[valid,overflow]]){
    const walks=pedestrianChoices(endpoints,{code:'Ok',routes})
    assert.deepEqual(walks.map(w=>w.points),[endpoints])
  }
  assert.throws(()=>pedestrianChoices(endpoints,{code:'Ok',routes:[overflow]}),/Zu viele Kurven/)
})

test('two via points cannot silently collapse onto one crossing or switch places',()=>{
  const [start,first,second,end]=[0,50,56,150].map(x=>xy(x,0))
  const stops=[start,first,second,end]
  for(const skipped of [[start,first,end],[start,first,xy(102,0),end]]){
    assert.throws(()=>pedestrianChoices(stops,{code:'Ok',routes:[leg(skipped,90)]}))
  }
  const [walk]=pedestrianChoices(stops,{code:'Ok',routes:[leg(stops,95)]})
  assert.equal(walk.snap,0)
})

test('repeating a vertex cannot supply an extra stop at a crossing, start or finish',()=>{
  const line=xs=>xs.map(x=>xy(x,0))
  for(const [requested,duplicate] of [
    [[0,50,56,150],[0,50,50,50,150]],
    [[0,6,150],[0,0,150]],
    [[0,144,150],[0,150,150]],
  ]){
    const stops=line(requested)
    const skipped=leg(line(duplicate),80), valid=leg(stops,100)
    assert.throws(()=>pedestrianChoices(stops,{code:'Ok',routes:[skipped]}),/Reihenfolge/)
    for(const routes of [[skipped,valid],[valid,skipped]]){
      const [walk]=pedestrianChoices(stops,{code:'Ok',routes})
      assert.equal(walk.seconds,100)
      assert.equal(walk.snap,0)
    }
  }
})

test('repeated samples cannot understate the offset to a distinct second stop',()=>{
  const stops=[0,50,56,150].map(x=>xy(x,0))
  const path=[0,50,50,80,150].map(x=>xy(x,0))
  const [walk]=pedestrianChoices(stops,{code:'Ok',routes:[leg(path,105)]})
  assert.equal(Math.round(walk.snap),24)
})

test('returning to a crossing after a detour still counts as a separate visit',()=>{
  const start=xy(0,0), crossing=xy(80,0), turn=xy(80,60), end=xy(160,0)
  const stops=[start,crossing,turn,crossing,end]
  const path=[start,crossing,[...crossing],turn,[...crossing],end]
  const [walk]=pedestrianChoices(stops,{code:'Ok',routes:[leg(path,180)]})
  assert.deepEqual(walk.points,stops)
  assert.equal(walk.snap,0)
})
