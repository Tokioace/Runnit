import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mapSun,mapCanvasSize } from '../src/components/map/mapSun.ts'
import { teamLook } from '../src/street/motion/settings.ts'

const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' vs '+expected)

test('the map light and projected shade follow the same world axes at each bearing',()=>{
  for(const [bearing,right,forward,castX,castZ] of [
    [0,-.57,-.44,.23,.18],[90,-.44,.57,.18,-.23],
    [180,.57,.44,-.23,-.18],[-90,.44,-.57,-.18,.23],[360,-.57,-.44,.23,.18],
  ])for(const pitch of [0,45,68,76]){
    const {up,depth,sunlight:[x,y,z],shadow:[dx,dz]}=mapSun(bearing,pitch)
    near(x,right)
    near(y*up+z*depth,.72)
    near(-y*depth+z*up,forward)
    near(dx,castX)
    near(dz,castZ)
    assert.ok(x*dx+forward*dz<0)
  }
})

test('padding and camera tilt preserve the original projected height and GPS origin',()=>{
  near(mapSun(0,68).depth,Math.sin(22*Math.PI/180))
  near(mapSun(0,0).depth,Math.sin(32*Math.PI/180))
  for(let pitch=0;pitch<=85;pitch+=5)for(let bearing=0;bearing<360;bearing+=10){
    const {span,ground,up,depth,shadow:[dx,dz]}=mapSun(bearing,pitch)
    const y=(height,z)=>(1-ground)*mapCanvasSize/2-(height*up-z*depth)*mapCanvasSize/span
    near(y(0,0),256)
    near(y(0,0)-y(1.75,0),256*1.75/2.04)
    assert.ok(y(0,dz*1.9)<mapCanvasSize)
    assert.ok(Math.abs(dx*1.9)<span/2)
    assert.ok(y(1.85,-.17)>0)
  }
})

test('one live pose and index range feed the shadow first and the athlete second',async t=>{
  const module=new URL('../src/components/map/mapAthlete.ts',import.meta.url)
  const hooks=registerHooks({
    resolve(id,context,next){
      if(context.parentURL!==module.href)return next(id,context)
      const stub=source=>({shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(source)})
      if(id.endsWith('/athleteDevice'))return stub('export const athleteDevice=(...args)=>globalThis.mapSunDevice(...args)')
      if(id.endsWith('/teamReplay'))return stub('export const bindTeam=()=>{}')
      if(id.endsWith('/replayClock'))return stub('export const releaseDetachedCanvas=()=>{}')
      return next(id+'.ts',context)
    },
  })
  t.after(()=>{hooks.deregister();delete globalThis.mapSunDevice})
  const {openMapAthlete}=await import(module)
  const calls=[],lighting=[]
  const gl={TRIANGLES:4,UNSIGNED_INT:5125,NO_ERROR:0,getError:()=>0,isContextLost:()=>false,
    getUniformLocation:(_,name)=>name,viewport(){},uniform1f(name,val){if(name==='mapNight')lighting.push(val)},clear(){},
    uniform2f(){},uniform3f(){},uniform4fv:(_,pose)=>calls.push(pose.slice()),
    uniform1i:(name,pass)=>calls.push([name,pass]),drawElements:(...args)=>calls.push(args)}
  globalThis.mapSunDevice=(_canvas,_id,_signal,_bind,_pair,stadium,mapView)=>{
    assert.equal(stadium,false)
    assert.equal(mapView,true)
    return {gl,bones:{},firstIndex:()=>3,indexCount:45,palette(){},dispose(){}}
  }
  const device=await openMapAthlete({},teamLook(0,false),new AbortController().signal)
  for(const [speed,night] of [[0,undefined],[1.5,.4],[4,1]]){
    calls.length=0
    device.draw(.45,.22,speed,0,85,68,night)
    assert.ok(calls[0] instanceof Float32Array && calls[0].every(Number.isFinite))
    assert.deepEqual(calls.slice(1),[
      ['mapShadow',1],[4,42,5125,12],['mapShadow',0],[4,42,5125,12],
    ])
  }
  assert.deepEqual(lighting,[0,.4,1])
  device.close()
})
