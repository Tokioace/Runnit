import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {createElement as h} from 'react'
import * as jsx from 'react/jsx-runtime'
import {renderToStaticMarkup} from 'react-dom/server'
import ts from 'typescript'
import {choices,matchesArt,preferenceKey,rememberLookArt,saveLook,teamLook} from '../src/street/motion/settings.ts'
import {outfitStore} from '../src/street/motion/savedOutfit.ts'
import {decodePodiumLook,encodePodiumLook} from '../src/db/sprintPages.ts'

// Render both production components, independently of the mocked Runner used
// in the ranking shell tests. No browser, GPU, network or device storage.
const root=new URL('../src/',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.startsWith(root.href)&&specifier.startsWith('.')&&!/\.(css|tsx?)$/.test(specifier)){
      if(specifier.endsWith('/Runner'))specifier+='.tsx?owner'
      else specifier+=/\/(RankingUI|RaceCrest)$/.test(specifier)?'.tsx':'.ts'
    }
    return next(specifier,context)
  },
  load(url,context,next){
    if(!url.startsWith(root.href))return next(url,context)
    if(url.endsWith('.css'))return {format:'module',source:'',shortCircuit:true}
    if(!new URL(url).pathname.endsWith('.tsx'))return next(url,context)
    return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText}
  },
})
const {RankingPodium}=await import('../src/screens/RankingPodium.tsx?owner')
hooks.deregister()

function mountDevice(t){
  const storage=new Map(),reads=[]
  const device={
    getItem:key=>{reads.push(key);return storage.get(key)??null},
    setItem:(key,value)=>storage.set(key,value),
  }
  for(const [key,value] of Object.entries({window:new EventTarget(),document:new EventTarget(),localStorage:device,WebGL2RenderingContext:undefined})){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>previous?Object.defineProperty(globalThis,key,previous):delete globalThis[key])
  }
  return reads
}

test('private podium keeps the same pose input on image exports and switches it on a real Creator change',t=>{
  mountDevice(t)
  // Inspect the exact look reference passed to Figure. Replacing it retires
  // the pose and starts another GL capture, even if all 12 IDs are equal.
  const source=readFileSync(new URL('screens/RankingPodium.tsx',root),'utf8')+'\nexport {OwnerFigure}'
  const {outputText}=ts.transpileModule(source,{fileName:'RankingPodium.tsx',compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,
  }})
  const exports={}
  let store
  const modules={
    'react/jsx-runtime':jsx,
    '../street/motion/settings':{matchesArt},
    '../street/motion/Runner':{useSavedOutfit(id,view){
      store??=outfitStore(id,view)
      return store.snapshot()
    }},
  }
  new Function('exports','require',outputText)(exports,name=>modules[name]??{})
  const figure=look=>exports.OwnerFigure({score:{id:'owner',rank:1,look}}).props
  const kit={...teamLook(1,false),face:6,hair:9}
  assert.ok(saveLook('owner',kit))
  const first=figure().look
  assert.deepEqual(first,kit)
  const stop=store.subscribe(()=>{})
  window.dispatchEvent(Object.assign(new Event('storage'),{key:preferenceKey('owner','runnerArt')}))
  assert.equal(figure().look,first)
  window.dispatchEvent(new Event('pageshow'))
  assert.ok(saveLook('owner',kit))
  assert.ok(saveLook('other',teamLook(0,false)))
  assert.equal(figure().look,first)
  const next={...kit,hair:0}
  assert.ok(saveLook('owner',next))
  assert.deepEqual(figure().look,next)
  assert.equal(figure(first).look,first)
  assert.equal(figure(first).local,false)
  stop()
})

test('without WebGL only the owner can reuse a saved Creator image matching the entire published look',t=>{
  const reads=mountDevice(t)
  const kit={...teamLook(1,false),face:3,hair:7,accent:4}
  const body='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  const save=look=>saveLook('owner',look,()=>rememberLookArt('owner',look,true,()=>({body,portrait:body,head:body})))
  const published=decodePodiumLook(encodePodiumLook(kit))
  const leaders=[1,2,3].map(rank=>({rank,id:'other-'+rank,name:'Runner '+rank,ms:7200+rank,look:published}))
  const show=mine=>renderToStaticMarkup(h(RankingPodium,{leaders,mine,time:()=>'',compare:()=>{}}))
  for(const row of leaders){
    const original=row.id
    row.id='owner'
    assert.ok(save(kit))
    const html=show(row)
    assert.equal(html.split(body).length-1,1)
    assert.match(html,/Öffentliche Momentaufnahme/)
    reads.length=0
    assert.ok(!show(undefined).includes(body))
    assert.ok(!show(leaders.find(other=>other!==row)).includes(body))
    assert.ok(!reads.includes(preferenceKey('owner','runner')))
    assert.ok(!reads.includes(preferenceKey('owner','runnerArt')))
    row.id=original
  }
  const mine=leaders[1]
  mine.id='owner'
  for(const [field,values] of Object.entries(choices)){
    assert.ok(save({...kit,[field]:(kit[field]+1)%values.length}))
    assert.ok(!show(mine).includes(body),field)
  }
  // The settings can outlive a failed image export. A previous capture
  // cannot represent the new matching settings.
  assert.ok(saveLook('owner',kit))
  assert.ok(!show(mine).includes(body))
  assert.ok(save(kit))
  delete mine.look
  assert.ok(show(mine).includes(body))
})
