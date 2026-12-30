import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import {releaseDetachedCanvas} from '../src/street/motion/replayClock.ts'
import {parseLook,profileBody,visorStyle} from '../src/street/motion/settings.ts'

// Hold the handoff between device creation and the replay's first paint.
// The lane cannot release a context it has not received yet.
const source=readFileSync(new URL('../src/street/motion/studio/teamReplay.ts',import.meta.url),'utf8')
const code=ts.transpileModule(source,{compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS
}}).outputText

function replay(canvas={isConnected:true},saved={model:1,face:0,hair:0}){
  const events=[],pending=Promise.withResolvers()
  const gl={
    isContextLost:()=>false,
    getExtension(name){
      assert.equal(name,'WEBGL_lose_context')
      return {loseContext:()=>events.push('release')}
    },
    uniform1f(){},viewport(){}
  }
  const modules={
    './athleteDevice':{athleteDevice:(node,id)=>{
      assert.equal(node,canvas)
      events.push(id)
      return pending.promise
    }},
    './comicModel':{hideShield:()=>false},
    './teamStride':{teamPaletteSize:1},
    '../settings':{visorStyle},
    '../replayClock':{releaseDetachedCanvas}
  }
  const exports={}
  runInNewContext(code,{exports,require:name=>modules[name]??{}})
  const request=new AbortController()
  const look=parseLook(saved)
  const opening=exports.openTeamReplay(canvas,look,profileBody(look),request.signal,null)
  return {events,canvas,request,opening,ready:()=>pending.resolve({
    gl,bones:{},firstIndex:()=>0,dispose:()=>events.push('dispose'),
    palette:kit=>events.push([kit.model,kit.face,kit.hair])
  })}
}

for(const connected of [false,true])test('late replay cancellation '+(connected?'keeps a reused canvas':'releases a removed canvas'),async()=>{
  const app=replay()
  app.ready()
  app.request.abort()
  app.canvas.isConnected=connected
  assert.equal(await app.opening,undefined)
  await Promise.resolve()
  assert.deepEqual(app.events,connected?[1,'dispose']:[1,'dispose','release'])
})

test('a reopened legacy runner keeps both explicit zero IDs and releases even before first paint',async()=>{
  const previous=replay({isConnected:true},{model:0,face:6,hair:7})
  previous.ready()
  const old=await previous.opening
  old.close()
  const app=replay(previous.canvas)
  app.ready()
  const scene=await app.opening
  assert.deepEqual(previous.events,[0,[0,6,7],'dispose'])
  scene.close()
  app.canvas.isConnected=false
  await Promise.resolve()
  assert.deepEqual(app.events,[1,[1,0,0],'dispose','release'])
})
