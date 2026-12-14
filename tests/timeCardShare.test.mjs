import test from 'node:test'
import assert from 'node:assert/strict'
import {crc32,deflateSync} from 'node:zlib'
import {isTimeCardLocation,timeCardPath,shareDuelCard,shareTrainingCard} from '../src/lib/timeCardShare.ts'

function chunk(name,data){
  const result=Buffer.alloc(data.length+12)
  result.writeUInt32BE(data.length)
  result.write(name,4)
  data.copy(result,8)
  result.writeUInt32BE(crc32(result.subarray(4,-4)),result.length-4)
  return result
}
function image(){
  const header=Buffer.alloc(13)
  header.writeUInt32BE(1080,0)
  header.writeUInt32BE(1080,4)
  header[8]=8
  const raw=Buffer.alloc(1081*1080)
  for(let i=0;i<raw.length;i++)if(i%1081!==0)raw[i]=(i*17)%256
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(raw,{level:0})),chunk('IEND',Buffer.alloc(0))])
}
const bytes=image()
const card=(data=bytes,name='RUNNIT.png',type='image/png')=>new File([data],name,{type})
const open=()=>true
function host(){
  const calls=[]
  return {calls,location:{href:'capacitor://localhost/ghost-run'},document:{visibilityState:'visible'},
    Capacitor:{getPlatform:()=>'ios',isNativePlatform:()=>true,
      nativePromise:async(...args)=>{calls.push(args);return {completed:true}}}}
}

test('native sharing receives only the exact bytes of the selected square card',async()=>{
  const win=host()
  assert.equal(await shareTrainingCard(win,card(),open),true)
  assert.equal(win.calls.length,1)
  const [plugin,method,data]=win.calls[0]
  assert.deepEqual([plugin,method,Object.keys(data)],['RunnitTimeCard','share',['png']])
  assert.ok(Buffer.from(data.png,'base64').equals(bytes))
  assert.equal(data.png===bytes.toString('base64'),true)
})
test('1v1 sends only the image, never the duel, map parameters or mode',async()=>{
  const win=host()
  win.location.href='capacitor://localhost/map?duel=synthetic&lat=0#finish'
  assert.equal(await shareDuelCard(win,card(),open),true)
  const [plugin,method,data]=win.calls[0]
  assert.deepEqual([plugin,method,Object.keys(data)],['RunnitTimeCard','share',['png']])
  assert.ok(Buffer.from(data.png,'base64').equals(bytes))
})

for(const [mode,path,other,share] of [
  ['training','/ghost-run','/map',shareTrainingCard],
  ['duel','/map','/ghost-run',shareDuelCard]
]){
  test(mode+' on the exact stats page uses the dedicated method with PNG bytes only',async()=>{
    const win=host()
    win.location.href='capacitor://localhost/stats?distance=75&record=synthetic#history'
    assert.equal(timeCardPath(win.location.href,mode),'/stats')
    assert.equal(isTimeCardLocation(win.location.href,'unknown'),false)
    assert.equal(await share(win,card(),open),true)
    assert.deepEqual(win.calls,[['RunnitTimeCard','shareStats',{png:bytes.toString('base64')}]])
    win.Capacitor.nativePromise=async()=>({completed:false})
    assert.equal(await share(win,card(),open),false)
  })

  test(mode+' cannot switch between the stats and finish paths while reading or sharing',async()=>{
    for(const [from,to] of [[path,'/stats'],['/stats',path]]){
      const win=host()
      const select=route=>{win.location.href='capacitor://localhost'+route}
      select(from)
      const preparing=share(win,card(),open)
      select(to)
      await assert.rejects(preparing)
      assert.equal(win.calls.length,0)
      select(from)
      const sheet=Promise.withResolvers()
      const shown=Promise.withResolvers()
      win.Capacitor.nativePromise=async(plugin,method)=>{
        shown.resolve(method)
        return sheet.promise
      }
      const sending=share(win,card(),open)
      assert.equal(await shown.promise,from==='/stats'?'shareStats':'share')
      select(to)
      sheet.resolve({completed:true})
      await assert.rejects(sending)
    }
  })

  test(mode+' rejects the other mode, remote origins and non-exact paths',async()=>{
    const win=host()
    for(const href of [
      'https://localhost'+path,'capacitor://other.test'+path,'capacitor://localhost:8080'+path,
      'capacitor://test@localhost'+path,'capacitor://localhost'+other,
      'capacitor://localhost'+path+'/','capacitor://localhost'+path+'/finish',
      'capacitor://localhost'+path.toUpperCase(),'capacitor://localhost'+path+'%2F',
      'capacitor://localhost/'+(mode==='training'?'%67host-run':'%6dap'),
      'capacitor://localhost/stats/','capacitor://localhost/stats/finish','capacitor://localhost/%73tats',
      'capacitor://localhost/STATS','capacitor://localhost/stats%2F','capacitor://localhost//stats',
      'capacitor://localhost/path/../stats','capacitor://localhost/%2e/stats','capacitor://other.test/stats?x=1',
      'capacitor://localhost:8080/stats','capacitor://test@localhost/stats','https://localhost/stats'
    ]){
      win.location.href=href
      assert.equal(isTimeCardLocation(href,mode),false)
      await assert.rejects(share(win,card(),open))
    }
    assert.equal(win.calls.length,0)
  })

  test(mode+' rechecks the same route before presenting and after the sheet returns',async()=>{
    const win=host()
    const select=route=>{win.location.href='capacitor://localhost'+route}
    select(path)
    const preparing=share(win,card(),open)
    select(other)
    await assert.rejects(preparing)
    assert.equal(win.calls.length,0)
    for(const change of ['route','hidden','retired','bridge']){
      const bridge=win.Capacitor
      select(path)
      let current=true
      bridge.nativePromise=async()=>{
        if(change==='route')select(other)
        if(change==='hidden')win.document.visibilityState='hidden'
        if(change==='retired')current=false
        if(change==='bridge')win.Capacitor=host().Capacitor
        return {completed:true}
      }
      await assert.rejects(share(win,card(),()=>current))
      win.document.visibilityState='visible'
    }
    assert.equal(await share(win,card(),open),true)
  })
}
test('no handoff from a remote site, stale preview, hidden tab, or mismatched native platform',async()=>{
  for(const change of [
    win=>win.location.href='https://localhost/', win=>win.location.href='capacitor://attacker.test/',
    win=>win.location.href='capacitor://localhost/login', win=>win.document.visibilityState='hidden', win=>win.Capacitor.getPlatform=()=>'android',
    win=>win.Capacitor.isNativePlatform=()=>false, win=>delete win.Capacitor.nativePromise
  ]){
    const win=host()
    change(win)
    await assert.rejects(shareTrainingCard(win,card(),open))
    assert.equal(win.calls.length,0)
  }
  const win=host()
  let visible=true
  const sending=shareTrainingCard(win,card(),()=>visible)
  visible=false
  await assert.rejects(sending)
  assert.equal(win.calls.length,0)
})
test('diagnostics, large or truncated files and different image dimensions are rejected before native sharing',async()=>{
  const win=host()
  const other=Buffer.from(bytes)
  other.writeUInt32BE(1079,20)
  for(const file of [card(bytes,'diagnostic.json'),card(bytes,'RUNNIT.png','application/json'),
     card(Buffer.alloc(6*1024*1024+1)),card(Buffer.alloc(100)),card(bytes.subarray(0,32)),card(bytes.subarray(0,-1)),card(other)]){
    await assert.rejects(shareTrainingCard(win,file,open))
  }
  assert.equal(win.calls.length,0)
})
test('one sheet at a time, cancellation is not completion and failures release the lock',async()=>{
  const win=host()
  win.Capacitor.nativePromise=async()=>({completed:false})
  const pending=shareTrainingCard(win,card(),open)
  await assert.rejects(shareTrainingCard(win,card(),open))
  assert.equal(await pending,false)
  for(const result of [undefined,true,{completed:'false'},new Error('private')]){
    win.Capacitor.nativePromise=async()=>{if(result instanceof Error)throw result;return result}
    await assert.rejects(shareTrainingCard(win,card(),open),error=>error.message==='Zeitkarte konnte nicht geteilt werden.')
  }
  win.Capacitor.nativePromise=async()=>({completed:true})
  assert.equal(await shareTrainingCard(win,card(),open),true)
})
