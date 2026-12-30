import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import { initialLook, teamLook, rememberLookArt, saveLook, coachLooks, profileLook, preferenceKey } from '../src/street/motion/settings.ts'
import { outfitStore } from '../src/street/motion/savedOutfit.ts'
import { creatorModel, editCreator } from '../src/street/motion/creatorChoices.ts'

const source=new URL('../src/street/motion/Runner.tsx',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL===source.href&&specifier==='./settings')specifier+='.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(url!==source.href)return next(url,context)
    return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(source,'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}
    }).outputText}
  }
})
const {default:Runner,runnerFrame,canCaptureRunner}=await import('../src/street/motion/Runner.tsx')
hooks.deregister()

function outfitDevice(t,first){
  const key='runnit:street:v1:'+JSON.stringify(['owner','runner'])
  const storage=new Map([[key,JSON.stringify(first)]])
  const page=new EventTarget(),visibility=Object.assign(new EventTarget(),{hidden:false})
  const device={getItem:k=>storage.get(k)??null,setItem:(k,value)=>storage.set(k,value)}
  for(const [name,value] of Object.entries({window:page,document:visibility,localStorage:device})){
    const previous=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{configurable:true,value})
    t.after(()=>previous?Object.defineProperty(globalThis,name,previous):delete globalThis[name])
  }
  function hide(hidden){
    visibility.hidden=hidden
    visibility.dispatchEvent(new Event('visibilitychange'))
  }
  return {page,hide,replace:look=>storage.set(key,JSON.stringify(look))}
}

for(const transition of ['subscribe','resume'])test('owner model switch without a delivered outfit event on '+transition,t=>{
  const first={...teamLook(0,false),face:8,hair:1}
  const next={...teamLook(1,false),face:6,hair:9}
  const {hide,replace}=outfitDevice(t,first)
  const store=outfitStore('owner')
  const before=store.snapshot()
  let updates=0
  if(transition==='subscribe')saveLook('owner',next)
  const stop=store.subscribe(()=>updates++)
  if(transition==='resume'){
    assert.equal(updates,0)
    hide(true)
    replace(next)
    hide(false)
  }
  const after=store.snapshot()
  assert.notEqual(after,before)
  assert.deepEqual(before.saved,first)
  assert.deepEqual(after.saved,next)
  assert.equal(updates,1)
  // An unchanged profile must not restart the map or podium renderer.
  hide(true)
  hide(false)
  assert.equal(store.snapshot(),after)
  // Matching body alone is insufficient. Legacy IDs on that same model
  // remain valid even though the Creator no longer offers them together.
  for(const look of [{...next,face:0},{...next,face:0,hair:0}]){
    hide(true)
    replace(look)
    hide(false)
    assert.deepEqual(store.snapshot().saved,look)
  }
  assert.equal(updates,3)
  stop()
  replace(first)
  hide(false)
  assert.equal(updates,3)
})

test('map keeps the live mesh across portrait exports and page restores but follows the active runner',t=>{
  const first={...teamLook(0,false),face:8,hair:1}
  const second={...teamLook(1,false),face:6,hair:9}
  const {page,replace}=outfitDevice(t,first)
  const map=outfitStore('owner','map')
  const fallback=outfitStore('owner')
  const current=map.snapshot()
  let changes=0,images=0
  const stop=map.subscribe(()=>changes++)
  const stopImages=fallback.subscribe(()=>images++)
  page.dispatchEvent(Object.assign(new Event('storage'),{key:preferenceKey('owner','runnerArt')}))
  assert.equal(images,1)
  page.dispatchEvent(new Event('pageshow'))
  saveLook('owner',first)
  saveLook('other',second)
  assert.equal(map.snapshot(),current)
  assert.equal(changes,0)
  replace(second)
  page.dispatchEvent(new Event('pageshow'))
  assert.deepEqual(map.snapshot().saved,second)
  saveLook('owner',{...second,hair:0})
  assert.deepEqual(map.snapshot().saved,{...second,hair:0})
  assert.equal(changes,2)
  stop()
  stopImages()
  const other=outfitStore('other','map')
  const active=other.snapshot()
  const stopOther=other.subscribe(()=>changes++)
  assert.deepEqual(active.saved,second)
  saveLook('owner',first)
  assert.equal(other.snapshot(),active)
  assert.equal(changes,2)
  stopOther()
})

for(const view of ['inline','theater','podium','map','profile'])test('native resume reconciles only this visible '+view+' outfit',t=>{
  const first={...teamLook(0,false),face:8,hair:1}
  const next={...teamLook(1,false),face:6,hair:9}
  const {hide,replace}=outfitDevice(t,first)
  let updates=0
  const store=outfitStore('owner',view)
  const stop=store.subscribe(()=>updates++)
  // Capacitor can deliver resume without page restoration, visibility
  // changes or an earlier pause. Media playback may bubble a DOM event.
  replace(next)
  const resume=()=>document.dispatchEvent(new Event('resume'))
  document.dispatchEvent(Object.defineProperty(new Event('resume'),'target',{value:{}}))
  assert.equal(updates,0)
  resume()
  assert.deepEqual(store.snapshot().saved,next)
  const current=store.snapshot()
  resume()
  assert.equal(store.snapshot(),current)
  assert.equal(updates,1)
  hide(true)
  replace(first)
  resume()
  assert.equal(updates,1)
  hide(false)
  assert.deepEqual(store.snapshot().saved,first)
  stop()
  replace(next)
  resume()
  assert.equal(updates,2)
})

test('a public route without a runner never queries a private look on native resume',t=>{
  const {page,hide}=outfitDevice(t,teamLook(1,false))
  const keys=[]
  localStorage.getItem=key=>{keys.push(key);return null}
  const route=outfitStore('owner','off')
  const stop=route.subscribe(()=>assert.fail('Public route updated from a private look'))
  document.dispatchEvent(new Event('resume'))
  hide(true)
  hide(false)
  page.dispatchEvent(new Event('pageshow'))
  assert.deepEqual(keys,[])
  assert.equal(route.snapshot().saved,undefined)
  stop()
})

test('a resumed replay follows the saved identity without restarting an unchanged lane',t=>{
  const {page,hide,replace}=outfitDevice(t,teamLook(0,false))
  let updates=0
  const inline=outfitStore('owner','inline')
  const stop=inline.subscribe(()=>updates++)
  hide(true)
  const saved={...teamLook(1,false),face:6,hair:9}
  replace(saved)
  hide(false)
  const current=inline.snapshot()
  assert.deepEqual(current.saved,saved)
  page.dispatchEvent(new Event('pageshow'))
  page.dispatchEvent(new Event('runnit:outfit'))
  assert.equal(inline.snapshot(),current)
  assert.equal(updates,1)
  stop()
  const legacy={...saved,face:0,hair:0}
  replace(legacy)
  assert.deepEqual(outfitStore('owner','theater').snapshot().saved,legacy)
})

test('missing WebGL2 skips runner captures without hiding preset portraits or replacing custom ones',t=>{
  const api='WebGL2RenderingContext'
  const original=Object.getOwnPropertyDescriptor(globalThis,api)
  t.after(()=>original?Object.defineProperty(globalThis,api,original):delete globalThis[api])
  Object.defineProperty(globalThis,api,{configurable:true,value:undefined})
  const views=['portrait','head','body']
  for(const frame of views)assert.equal(canCaptureRunner(frame),false)
  const look=teamLook(1,false)
  const render=look=>renderToStaticMarkup(h(Runner,{portrait:true,look}))
  assert.match(render(look),/zoe-portrait\.webp/)
  assert.match(render({...look,accent:4}),/data-unavailable="true"/)
  Object.defineProperty(globalThis,api,{configurable:true,value:class {}})
  for(const frame of views)assert.equal(canCaptureRunner(frame),true)
  for(const frame of ['top','legs','shoes'])assert.equal(canCaptureRunner(frame),false)
})

test('Home shares one portrait capture across the greeting and own rank without splitting full profile requests',()=>{
  assert.deepEqual(runnerFrame({portrait:true,preparePortrait:true}),{camera:'portrait',portraitOnly:true})
  assert.deepEqual(runnerFrame({head:true,portraitBadge:true}),{camera:'head',portraitOnly:true})
  for(const [props,camera] of [
    [{preparePortrait:true},'body'],
    [{portrait:true},'portrait'],
    [{head:true},'head'],
    [{head:true,portraitBadge:true,look:initialLook},'head'],
    [{portrait:true,preparePortrait:true,frame:'portrait'},'portrait'],
    [{head:true,portraitBadge:true,frame:'body'},'body']
  ])assert.deepEqual(runnerFrame(props),{camera,portraitOnly:false})
})

test('profile renders matching local images across the single-model upgrade without sharing them',t=>{
  const storage=new Map()
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>storage.get(key)??null}})
  t.after(()=>{
    if(original)Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage
  })
  const put=(key,data)=>storage.set('runnit:street:v1:'+JSON.stringify(['owner',key]),JSON.stringify(data))
  const render=(props={})=>renderToStaticMarkup(h(Runner,{userId:'owner',...props}))
  const {model,...old}=initialLook
  const art={rig:'rcb2',look:old,body:'data:image/webp;base64,AAAA',head:'data:image/png;base64,BBBB',portrait:'data:image/webp;base64,CCCC'}
  put('runner',old)
  put('runnerArt',art)
  assert.ok(render().includes(art.body))
  assert.ok(render({head:true}).includes(art.head))
  assert.ok(render({head:true,portraitBadge:true}).includes(art.head))
  assert.ok(render({portrait:true,preparePortrait:true}).includes(art.portrait))
  assert.ok(render({portrait:true}).includes(art.portrait))
  assert.match(render({userId:'other'}),/athletes\/zak-body\.webp/)
  for(const saved of [{...old,model:1},initialLook,{...old,face:1},{...old,hair:undefined}]){
    put('runner',saved)
    assert.doesNotMatch(render(),/<image /)
  }
  put('runner',initialLook)
  put('runnerArt',{...art,look:{...old,model}})
  assert.ok(render().includes(art.body))
  for(const look of [{...initialLook,skin:4},{...initialLook,hair:undefined},{...initialLook,unknown:1}]){
    put('runnerArt',{...art,look})
    assert.doesNotMatch(render(),/<image /)
  }
})

test('saving the same single-model runner after a switch keeps its verified images if capture fails',t=>{
  const storage=new Map()
  const page=new EventTarget()
  const device={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}
  for(const [key,value] of Object.entries({window:page,localStorage:device})){
    const original=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key])
  }
  const field=name=>'runnit:street:v1:'+JSON.stringify(['owner',name])
  const {model,...old}={...initialLook,face:1,hair:2}
  const art={look:old,rig:'rcb2',body:'data:image/webp;base64,AAAA',
    portrait:'data:image/webp;base64,BBBB',head:'data:image/webp;base64,CCCC'}
  const put=(runner=old,images=art)=>{
    storage.set(field('runner'),JSON.stringify(runner))
    storage.set(field('runnerArt'),JSON.stringify(images))
  }
  const render=props=>renderToStaticMarkup(h(Runner,{userId:'owner',renderMissing:false,...props}))
  put()
  assert.ok(render({}).includes(art.body))
  const draft={look:profileLook('owner')}
  const other=editCreator(draft,creatorModel(draft,1))
  const restored=creatorModel(other,model)
  assert.deepEqual(restored,{model,...old})
  const seen=[]
  page.addEventListener('runnit:outfit',()=>seen.push(render({portrait:true})))
  assert.equal(saveLook('owner',restored,()=>{throw Error('lost context')}),true)
  assert.deepEqual(JSON.parse(storage.get(field('runner'))),restored)
  assert.ok(seen[0].includes(art.portrait))
  assert.ok(render({}).includes(art.body))
  assert.ok(render({head:true}).includes(art.head))
  assert.deepEqual(JSON.parse(storage.get(field('runnerArt'))),{...art,look:restored})

  // Only an exact, previously paired legacy record can cross the upgrade.
  for(const [before,images,next] of [
    [restored,art,restored],[old,art,other.look],[old,art,{...restored,hair:0}],
    [old,{...art,look:{...old,face:2}},restored],[old,{...art,rig:'obsolete'},restored],
    [old,{...art,portrait:null},restored],
  ]){
    put(before,images)
    assert.equal(saveLook('owner',next),true)
    assert.deepEqual(JSON.parse(storage.get(field('runnerArt'))),images)
    assert.ok(!render({}).includes(art.body))
  }
  put()
  const updated={...art,body:'data:image/webp;base64,DDDD'}
  assert.equal(saveLook('owner',restored,()=>rememberLookArt('owner',restored,true,()=>({
    body:updated.body,portrait:updated.portrait,head:updated.head
  }))),true)
  assert.ok(render({}).includes(updated.body))
})

test('the first outfit notification already gives read-only menus the matching Creator portrait',t=>{
  const storage=new Map()
  const page=new EventTarget()
  const device={
    getItem:key=>storage.get(key)??null,
    setItem:(key,value)=>storage.set(key,value)
  }
  for(const [key,value] of Object.entries({window:page,localStorage:device})){
    const original=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key])
  }
  const render=userId=>renderToStaticMarkup(h(Runner,{userId,portrait:true,imageOnly:true}))
  const seen=[]
  page.addEventListener('runnit:outfit',()=>seen.push(render('owner')))
  const first='data:image/webp;base64,AAAA',second='data:image/webp;base64,BBBB'
  for(const [look,src] of [[coachLooks.Zak,first],[coachLooks.Zoe,second]]){
    const remember=()=>rememberLookArt('owner',look,true,()=>({body:src,head:src,portrait:src}))
    assert.equal(saveLook('owner',look,remember),true)
  }
  assert.equal(seen.length,2)
  assert.ok(seen[0].includes(first))
  assert.ok(seen[1].includes(second))
  assert.ok(!render('other').includes(second))

  // An optional capture can fail after the preference was saved.
  assert.equal(saveLook('owner',coachLooks.Zak,()=>{throw Error('lost context')}),true)
  assert.equal(seen.length,3)
  assert.equal(seen[2],'')
  device.setItem=()=>{throw Error('storage full')}
  let captured=false
  assert.equal(saveLook('owner',coachLooks.Zoe,()=>{captured=true}),false)
  assert.equal(captured,false)
  assert.equal(seen.length,3)
})

test('an explicit save during a portrait outage preserves only the matching complete owner cache',t=>{
  const storage=new Map()
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)
  }})
  t.after(()=>{
    if(original)Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage
  })
  const key=(id,field)=>'runnit:street:v1:'+JSON.stringify([id,field])
  const runner=key('owner','runner'),art=key('owner','runnerArt')
  const images={body:'data:image/webp;base64,AAAA',portrait:'data:image/webp;base64,BBBB',head:'data:image/png;base64,CCCC'}
  const changed={...images,head:'data:image/webp;base64,DDDD'}
  let reads=0
  const capture=()=>{reads++;return changed}
  for(const look of Object.values(coachLooks)){
    const original=JSON.stringify({...images,look})
    storage.set(runner,JSON.stringify(look))
    storage.set(art,original)
    reads=0
    rememberLookArt('owner',{...look},false,capture)
    rememberLookArt('owner',{...look,skin:5},true,capture)
    rememberLookArt('other',look,false,capture)
    const get=localStorage.getItem
    localStorage.getItem=key=>{
      if(key===art)throw Error('Temporary read error')
      return get(key)
    }
    try{rememberLookArt('owner',look,false,capture)}
    finally{localStorage.getItem=get}
    assert.equal(reads,0)
    assert.equal(storage.has(key('other','runnerArt')),false)
    for(const bad of ['data:,','https://invalid.example','data:image/png;base64,'+'A'.repeat(300000)]){
      rememberLookArt('owner',look,true,()=>({...changed,body:bad}))
    }
    assert.equal(storage.get(art),original)
    rememberLookArt('owner',look,true,capture)
    assert.equal(reads,1)
    const expected=JSON.stringify({...changed,look,rig:'rcb2',materials:2})
    assert.equal(storage.get(art),expected)
    for(const stale of ['bad json',null,{...images,head:null,look},{...images,look:{...look,build:0}}]){
      storage.set(art,typeof stale==='string'?stale:JSON.stringify(stale))
      rememberLookArt('owner',look,false,capture)
      assert.equal(storage.get(art),JSON.stringify({...changed,look}))
    }
  }
})

test('only a live studio’s own successful, byte-identical export skips repeat capture',t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const storage=new Map()
  let captures=0,writes=0,unreadable=false,full=false
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem(key){
      if(unreadable&&key.includes('runnerArt'))throw Error('unavailable')
      return storage.get(key)??null
    },
    setItem(key,value){if(full)throw Error('quota');writes++;storage.set(key,value)}
  }})
  t.after(()=>{
    if(original)Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage
  })
  const key=(id,field)=>'runnit:street:v1:'+JSON.stringify([id,field])
  const art=key('owner','runnerArt')
  const look={...coachLooks.Zoe}
  const images={body:'data:image/webp;base64,AAAA',portrait:'data:image/webp;base64,BBBB',head:'data:image/png;base64,CCCC'}
  const capture=()=>{captures++;return images}
  const save=(last,id='owner')=>rememberLookArt(id,{...look},true,capture,last)
  storage.set(key('owner','runner'),JSON.stringify(look))
  const first=save()
  const raw=storage.get(art)
  assert.ok(first)
  assert.equal(save(save(first)),first)
  assert.deepEqual([captures,writes],[1,1])
  save() // New studio after a context loss cannot trust an earlier export.
  storage.set(key('other','runner'),JSON.stringify(look))
  storage.set(key('other','runnerArt'),raw)
  save(first,'other')
  assert.deepEqual([captures,writes],[3,3])
  for(const value of [raw.slice(0,-1),raw.replace('CCCC','CC'),raw.replace('AAAA','DDDD'),null]){
    storage.set(art,value)
    save(first)
    assert.equal(storage.get(art),raw)
  }
  assert.deepEqual([captures,writes],[7,7])
  unreadable=true
  full=true
  assert.equal(save(first),undefined)
  assert.deepEqual([captures,writes],[8,7])
  unreadable=full=false
  look.accent=1
  assert.equal(save(first),undefined) // Saved profile no longer matches.
  storage.set(key('owner','runner'),JSON.stringify(look))
  save(first)
  assert.deepEqual([captures,writes],[9,8])
  assert.equal(JSON.parse(storage.get(art)).look.accent,1)
})

test('first visits, missing captures and locker previews use the matching team render without saving a look',t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const storage=new Map()
  const put=(field,data)=>storage.set('runnit:street:v1:'+JSON.stringify(['owner',field]),JSON.stringify(data))
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>storage.get(key)??null}})
  t.after(()=>{if(original)Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage})
  const render=props=>renderToStaticMarkup(h(Runner,{userId:'owner',...props}))
  assert.ok(render({}).includes('/street/athletes/zak-body.webp'))
  assert.equal(storage.size,0)
  for(const [id,name] of ['zak','zoe'].entries()){
    const look=teamLook(id,false)
    const cache='data:image/webp;base64,AAAA'
    storage.clear()
    put('runnerArt',{look,body:cache,rig:'rcb2'})
    assert.ok(!render({}).includes(cache))
    put('runner',look)
    assert.ok(render({}).includes(cache))
    put('runnerArt',null)
    for(const frame of ['body','head','portrait']){
      const path='/street/athletes/'+name+'-'+(frame==='body'?'body':'portrait')+'.webp'
      assert.equal(readFileSync(new URL('../public'+path,import.meta.url)).toString('ascii',8,12),'WEBP')
      assert.ok(render({[frame]:true}).includes(path))
      assert.ok(render({frame,look}).includes(path))
      assert.ok(!render({frame,look:{...look,accent:4}}).includes(path))
    }
    assert.ok(!render({frame:'body',look:teamLook(id,true)}).includes(name+'-body.webp'))
  }
})

test('missing captures never paint a substitute body or disclose a different account',t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  t.after(()=>original?Object.defineProperty(globalThis,'localStorage',original):delete globalThis.localStorage)
  const kit={...teamLook(1,false),top:8,legs:7}
  for(const raw of [undefined,JSON.stringify(kit),'{',JSON.stringify({...kit,top:-1})]){
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem(key){if(!raw)throw Error('denied');return key.includes('runnerArt')?null:raw}
    }})
    for(const props of [{},{portrait:true},{head:true},{frame:'body',look:kit}]){
      const render=imageOnly=>renderToStaticMarkup(h(Runner,{userId:'private-owner',imageOnly,...props}))
      const html=render(false)
      assert.match(html,/data-unavailable="true"/)
      assert.doesNotMatch(html,/private-owner|<image |linearGradient|<ellipse|<circle|zak-|zoe-/)
      assert.equal(render(true),'')
    }
  }
})

test('the starting clock can use a verified portrait but never an obsolete capture or a new GPU readback',t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const look={...teamLook(1,false),top:8,legs:7,shoes:2}
  const cache={look,portrait:'data:image/webp;base64,AAAA'}
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>JSON.stringify(key.includes('runnerArt')?cache:look)
  }})
  t.after(()=>original?Object.defineProperty(globalThis,'localStorage',original):delete globalThis.localStorage)
  const render=()=>renderToStaticMarkup(h(Runner,{userId:'owner',portrait:true,renderMissing:false}))
  assert.match(render(),/data-unavailable="true"/)
  cache.rig='rcb2'
  assert.ok(render().includes(cache.portrait))
  cache.look={...look,model:0}
  assert.doesNotMatch(render(),/<image /)
  for(const [name,count] of [['ReadyLobby',1],['RaceCountdown',3]]){
    const component=readFileSync(new URL('../src/components/race/'+name+'.tsx',import.meta.url),'utf8')
    assert.equal(component.match(/<Runner [^>]+renderMissing=\{false\}/g)?.length,count)
  }
})

test('updated clothing bypasses stale full-body captures while retaining unaffected portraits',t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  t.after(()=>original?Object.defineProperty(globalThis,'localStorage',original):delete globalThis.localStorage)
  const src='data:image/webp;base64,AAAA'
  for(const look of [{...initialLook,legs:7},{...initialLook,fabric:1,accent:4}]){
    const art={look,body:src,portrait:src,rig:'rcb2'}
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem:key=>JSON.stringify(key.includes('runnerArt')?art:look)
    }})
    const render=portrait=>renderToStaticMarkup(h(Runner,{userId:'owner',portrait}))
    assert.doesNotMatch(render(false),/<image /)
    assert.equal(render(true).includes(src),look.legs===7)
    art.materials=2
    assert.ok(render(false).includes(src)&&render(true).includes(src))
    art.materials=3
    assert.doesNotMatch(render(false),/<image /)
  }
})

test('a recovered Home or Profile portrait follows only this session and exact outfit into read-only race views',async t=>{
  const {portraitSession,PortraitContext}=await import('../src/street/motion/portraitSession.ts')
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const look={...teamLook(1,false),top:8,legs:7,accessory:7}
  const src='data:image/webp;base64,AAAA'
  const stale='data:image/png;base64,BBBB'
  let saved=look,writes=0
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>JSON.stringify(key.includes('runnerArt')?{look,portrait:stale}:saved),
    setItem(){writes++}
  }})
  t.after(()=>original?Object.defineProperty(globalThis,'localStorage',original):delete globalThis.localStorage)
  const page=new EventTarget()
  const controller=new AbortController()
  const session=portraitSession('owner',controller.signal)
  const dispose=session.mount(page)
  t.after(dispose)
  const render=(props={},scope=session)=>renderToStaticMarkup(h(PortraitContext.Provider,{value:scope},
    h(Runner,{userId:'owner',portrait:true,imageOnly:true,...props})))
  const publish=()=>session.prepare('owner',look)(src)
  assert.equal(render(),'')
  assert.equal(session.prepare('other',look),undefined)
  assert.equal(session.prepare(undefined,look),undefined)
  session.prepare('owner',look)('https://invalid.example')
  assert.equal(render(),'')
  publish()
  assert.ok(render().includes(src))
  assert.ok(render({imageOnly:false,renderMissing:false}).includes(src))
  assert.ok(render({imageOnly:false,preparePortrait:true}).includes(src))
  const badge=render({imageOnly:false,head:true,portraitBadge:true})
  assert.ok(badge.includes(src) && badge.includes('viewBox="18 3 124 124"'))
  assert.ok(!render({imageOnly:false,head:true,portraitBadge:true,userId:'other'}).includes(src))
  assert.ok(!render({imageOnly:false,head:true,portraitBadge:true,look}).includes(src))
  assert.equal(render({userId:'other'}),'')
  assert.equal(render({userId:undefined}),'')
  assert.equal(render({frame:'portrait'}),'')
  assert.equal(render({look}),'')
  assert.equal(render({head:true}),'')
  assert.equal(render({portrait:false}),'')
  assert.equal(render({},portraitSession('owner',new AbortController().signal)),'')
  for(const field of Object.keys(look)){
    saved={...look,[field]:look[field]===0?1:0}
    assert.ok(!render().includes(src),field)
  }
  saved=look
  assert.ok(render().includes(src))
  controller.abort()
  assert.equal(render(),'')
  assert.equal(session.prepare('owner',look),undefined)
  assert.equal(writes,0)
})

test('session portrait invalidation retires late or stale draws on page cache, outfit and account changes',async t=>{
  const {portraitSession}=await import('../src/street/motion/portraitSession.ts')
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const look=coachLooks.Zoe
  let stored=look
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return JSON.stringify(stored)}}})
  t.after(()=>original?Object.defineProperty(globalThis,'localStorage',original):delete globalThis.localStorage)
  const page=new EventTarget()
  const controller=new AbortController()
  const session=portraitSession('owner',controller.signal)
  const dispose=session.mount(page)
  const src='data:image/webp;base64,AAAA'
  const read=()=>session.read('owner',look)
  const storage=key=>Object.assign(new Event('storage'),{key})
  const prepare=()=>session.prepare('owner',look)
  const late=prepare()
  stored=coachLooks.Zak
  late(src)
  assert.equal(read(),undefined)
  stored=look
  let changes=0
  const unsubscribe=session.subscribe(()=>changes++)
  for(const event of [new Event('runnit:outfit'),storage('runnit:street:v1:["owner","runner"]'),storage(null),new Event('pagehide')]){
    prepare()(src)
    const pending=prepare()
    page.dispatchEvent(storage('runnit:street:v1:["other","runner"]'))
    assert.equal(read(),src)
    page.dispatchEvent(event)
    assert.equal(read(),undefined)
    if(event.type==='pagehide'){
      assert.equal(prepare(),undefined)
      page.dispatchEvent(new Event('pageshow'))
    }
    pending(src)
    assert.equal(read(),undefined)
  }
  assert.equal(changes,8)
  unsubscribe()
  const pending=prepare()
  prepare()(src)
  dispose()
  pending(src)
  assert.equal(read(),undefined)
  assert.equal(changes,8)
  const cleanup=session.mount(page)
  const old=prepare()
  controller.abort()
  page.dispatchEvent(new Event('pageshow'))
  old(src)
  assert.equal(read(),undefined)
  cleanup()
})

test('full-size Creator export keeps the same frame available for a compact storage retry',async t=>{
  const {savedBody}=await import('../src/street/motion/studio/savedBody.ts')
  const owner='owner',look={...coachLooks.Zoe}
  const key=field=>'runnit:street:v1:'+JSON.stringify([owner,field])
  const storage=new Map([[key('runner'),JSON.stringify(look)]])
  const large='data:image/webp;base64,AAAA',small='data:image/webp;base64,BBBB'
  const portrait='data:image/webp;base64,CCCC',head='data:image/webp;base64,DDDD'
  const sizes=[]
  let writes=0,limit='none',fault='',captures=0
  const stage={width:352,height:752,pose:'body'}
  function install(name,value){
    const original=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    t.after(()=>{if(original)Object.defineProperty(globalThis,name,original);else delete globalThis[name]})
  }
  install('document',{createElement(){
    const target={
      getContext:()=>({drawImage(source){target.pose=source.pose}}),
      toDataURL(){
        sizes.push([this.width,this.height])
        if(this.pose!=='body')return 'data:,'
        if(this.width===352){
          if(fault==='throw')throw Error('encoder failed')
          if(fault==='size')return large+'A'.repeat(300000)
          return large
        }
        return fault==='small'?'data:,':small
      }
    }
    return target
  }})
  install('localStorage',{
    getItem:k=>storage.get(k)??null,
    setItem(k,v){
      writes++
      if(limit==='all'||(limit==='full'&&JSON.parse(v).body===large))throw Error('quota')
      storage.set(k,v)
    }
  })
  function capture(){
    captures++
    stage.pose='body'
    const result=savedBody(stage)
    stage.pose='head'
    return {...result,portrait,head}
  }
  const save=last=>rememberLookArt(owner,look,true,capture,last)
  const read=()=>JSON.parse(storage.get(key('runnerArt')))
  const first=save()
  assert.equal(first.raw,storage.get(key('runnerArt')))
  assert.equal(read().body,large)
  assert.equal(save(first),first)
  assert.deepEqual([captures,writes,sizes],[1,1,[[352,752]]])
  limit='full'
  const retried=save()
  assert.equal(retried.raw,storage.get(key('runnerArt')))
  assert.deepEqual(read(),{body:small,portrait,head,look,rig:'rcb2',materials:2})
  assert.equal(save(retried),retried)
  assert.deepEqual([captures,writes,sizes.slice(1)],[2,3,[[352,752],[176,376]]])
  limit='all'
  assert.equal(save(),undefined)
  assert.equal(storage.get(key('runnerArt')),retried.raw)
  assert.equal(writes,5)
  limit='full'
  fault='small'
  assert.equal(save(),undefined)
  assert.equal(storage.get(key('runnerArt')),retried.raw)
  assert.equal(writes,6)
  limit='none'
  for(fault of ['throw','size']){
    assert.ok(save())
    assert.equal(read().body,small)
    assert.deepEqual(sizes.slice(-2),[[352,752],[176,376]])
  }
  assert.equal(storage.size,2)
})
