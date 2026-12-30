import {test} from 'node:test'
import assert from 'node:assert/strict'
import {followMovement,onCameraOverride} from '../src/lib/mapFollow.ts'
import {approachView,placeStart} from '../src/lib/routeApproachView.ts'
import {flightScene,flightTracks} from '../src/lib/mapAirTraffic.ts'

test('camera ignores GPS drift, wide views, untrustworthy fixes and nearby repeated worlds',()=>{
  const center={lat:48,lng:0}
  const move=(m,accuracyMeters=4,z=17)=>followMovement(center,{...center,lat:48+m/111195,accuracyMeters},z)
  assert.equal(move(1),false)
  assert.equal(move(2),true)
  assert.equal(move(2,10),false)
  assert.equal(move(10,4,10),false)
  assert.equal(move(30,16),false)
  assert.equal(followMovement({lat:30,lng:179.999998},{lat:30,lng:-179.999998},19),false)
})

test('a gesture takes control, a programmatic ease does not and handlers are released',()=>{
  const events=new Map()
  const map={on:(k,f)=>events.set(k,f),off:(k,f)=>{assert.equal(events.get(k),f);events.delete(k)}}
  let count=0
  const off=onCameraOverride(map,()=>count++)
  for(const fire of [...events.values()].slice(1))fire({})
  assert.equal(count,0)
  for(const fire of events.values())fire({originalEvent:{}})
  assert.equal(count,5)
  off()
  assert.equal(events.size,0)
})

test('A and feet share the short dateline arc and the tap target stays beside a near runner',()=>{
  const target=[179.9995,48],runner=[-179.9995,48]
  const {center,project}=approachView(target,runner,300,292)
  assert.ok(Math.abs(center[0]-180)<.00001)
  assert.ok(project(target).x>50 && project(runner).x<250 && project(runner).x>150)
  for(const d of [-.4,0,.4]){
    const pin=placeStart({x:150+d,y:160},{x:150,y:160},300,292)
    assert.equal(pin.x,226)
  }
})

test('the airborne layer follows road curves, has a fixed budget and skips offscreen props',()=>{
  const road={points:[[0,0],[90,0],[90,90]],distances:[0,90,180],length:180,main:true,seed:302}
  const project=([x,y],z)=>({x:x+60,y:120+y-z})
  const first=flightScene([road],0,project,390,844,16)
  assert.ok(first.length>0&&first.every(f=>f.ground.y>f.from.y && (f.ground.y===120||f.ground.x===150)))
  assert.notDeepEqual(flightScene([road],1,project,390,844,16),first)
  assert.deepEqual(flightScene([road],1,()=>undefined,390,844,16),[])
  assert.equal(flightScene(Array(60).fill(road),1,project,390,844,16).length,34)
})

test('flight paths follow physical time across a refresh, split at loops and take the short turn',()=>{
  const project=([x,y],z)=>({x:x+60,y:120+y-z})
  const road={points:[[0,0],[90,0],[90,90]],distances:[0,90,180],length:180,main:true,seed:302}
  const scene=s=>flightScene([road],s,project,390,844,16)
  const first=flightTracks(scene,0),second=flightTracks(scene,6500)
  assert.ok(first.length>2)
  for(const {frames} of first){
    assert.equal(frames[0].offset,0)
    assert.equal(frames.at(-1).offset,1)
    assert.ok(frames.every(({transform})=>!transform.includes('NaN')))
    let previous
    for(const frame of frames){
      const angle=Number(frame.transform.match(/rotate\(([-.\d]+)rad/)[1])
      if(previous!=null)assert.ok(Math.abs(previous-angle)<Math.PI+.001)
      previous=angle
    }
  }
  for(const current of scene(6.5)){
    const old=first.find(t=>t.car.id===current.id)
    const next=second.find(t=>t.car.id===current.id)
    const before=old.frames.find(f=>f.offset===6.5/8).transform
    const after=next.frames[0].transform
    const angle=/rotate\(([-.\d]+)rad\)/
    assert.equal(before.replace(angle,''),after.replace(angle,''))
    assert.ok(Math.cos(Number(before.match(angle)[1])-Number(after.match(angle)[1]))>.9999999)
  }
  assert.equal(flightTracks(s=>Array(60).fill(scene(s)[0]).map((v,id)=>({...v,id})),0).length,56)
})
