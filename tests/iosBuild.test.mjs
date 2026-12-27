import test from 'node:test'
import assert from 'node:assert/strict'
import {readIosBuild} from '../src/lib/iosBuild.ts'

const receipt={version:'1.1',build:'1234',commit:'a1b2c3d4'.repeat(5)}
const app='capacitor://localhost/profile?classic=1#private'
const {signal}=new AbortController()

test('direct iOS package read carries no profile address or session',async()=>{
  for(const href of [app,'capacitor://localhost/login']){
    const result=await readIosBuild(href,signal,async(url,options)=>{
      assert.equal(url,'capacitor://localhost/runnit-ios-build.json')
      assert.deepEqual(options,{signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'})
      return Response.json(receipt)
    })
    assert.deepEqual(result,receipt)
  }
})

test('web views outside the bundle and retired requests never fetch an iOS identity',async()=>{
  let count=0
  const visit=async()=>{ count++; return Response.json(receipt) }
  for(const href of ['https://localhost/profile','http://localhost:5173','capacitor://other/login',
    'capacitor://localhost:8080','capacitor://name@localhost/profile','invalid']){
    assert.equal(await readIosBuild(href,signal,visit),null)
  }
  assert.equal(await readIosBuild(app,AbortSignal.abort(),visit),null)
  assert.equal(count,0)
})

test('missing package receipt or incomplete identity leaves both views unmarked',async()=>{
  for(const bad of [{version:'1.1 beta'},{build:1234},{build:'0'},{commit:'a'.repeat(39)},
    {commit:'A'.repeat(40)},{commit:null},{extra:true}]){
    assert.equal(await readIosBuild(app,signal,async()=>Response.json({...receipt,...bad})),null)
  }
  for(const response of [new Response('<html>fallback</html>'),Response.json(null),
    Response.json(receipt,{status:404}),{redirected:true,ok:true,json:async()=>receipt}]){
    assert.equal(await readIosBuild(app,signal,async()=>response),null)
  }
  assert.equal(await readIosBuild(app,signal,async()=>{throw Error('offline')}),null)
})

test('closing the view while reading the body suppresses a late result',async()=>{
  const controller=new AbortController()
  const response={ok:true,json:async()=>{controller.abort(); return receipt}}
  assert.equal(await readIosBuild(app,controller.signal,async()=>response),null)
})
