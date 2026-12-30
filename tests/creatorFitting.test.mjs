import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import * as choices from '../src/street/motion/creatorChoices.ts'
import * as settings from '../src/street/motion/settings.ts'
import {collection} from '../src/street/motion/studio/collection.ts'

// Drive the editor's actual callbacks without opening WebGL or device storage.
const source=readFileSync(new URL('../src/street/motion/Creator.tsx',import.meta.url),'utf8')
const code=ts.transpileModule(source,{fileName:'Creator.tsx',compilerOptions:{
  target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX
}}).outputText

function editor(initial){
  const state=[],refs=[],buttons=new Map(),exports={}
  const studio=Symbol(),locker=Symbol()
  let index,ref,visible,stored,status,raw=JSON.stringify(initial),unreadable=false
  function jsx(type,props){
    if(typeof type==='function')return type(props)
    if(type==='span')return props.children
    if(type==='dialog')props.ref.current={open:true,close(){this.open=false;props.onClose()}}
    if(type==='p'&&props.role==='status')status=props.children.at(-1)
    if(type===studio)visible=props.look
    if(type===locker)buttons.set('shuffle',props.shuffle)
    if(type==='button'){
      const label=props['aria-label']??[props.children].flat().find(child=>typeof child==='string')?.trim()
      if(!props.disabled)buttons.set(label,props.onClick)
    }
  }
  const modules={
    'react/jsx-runtime':{jsx,jsxs:jsx},react:{
      useLayoutEffect(){},useEffect(){},useRef:current=>refs[ref++]??={current},
      useState(start){
        const i=index++
        if(i===state.length)state.push(typeof start==='function'?start():start)
        return [state[i],next=>{state[i]=typeof next==='function'?next(state[i]):next}]
      }
    },
    './settings':{...settings,
      loadPref:(id,key)=>{
        assert.deepEqual([id,key],['owner','runner'])
        if(unreadable)throw Error('Storage unavailable')
        return raw
      },
      saveLook:(id,kit)=>{assert.equal(id,'owner');stored=kit;raw=JSON.stringify(kit);return true}},
    './studio/Looks':{default:locker},'./studio/Studio':{default:studio},
    './studio/teamLook':settings,'./studio/useCatalogue':{useCatalogue:()=>[]},
    './studio/collection':{collection},
    './creatorChoices':{...choices,mixCreator:(look,all)=>choices.mixCreator(look,all,n=>all?n-1:0)}
  }
  runInNewContext(code,{exports,require:name=>modules[name]??{}})
  function render(){
    index=ref=0
    buttons.clear()
    exports.default({userId:'owner'})
  }
  render()
  return {visible:()=>visible,stored:()=>stored,status:()=>status,has:label=>buttons.has(label),
    change:look=>{raw=JSON.stringify(look)},block:value=>{unreadable=value},click(label){
    assert.ok(buttons.has(label),label)
    buttons.get(label)()
    render()
  }}
}

test('a stale draft retains both models and needs fresh approval for each newer save',()=>{
  const old={...settings.teamLook(0,false),face:8,hair:1}
  const other={...settings.teamLook(1,false),face:6,hair:9}
  const {click,visible,stored,change,has,status}=editor(old)
  click('Frau')
  click('Haare')
  click('Space Buns')
  const draft=visible()
  change(other)
  click('Look speichern')
  assert.equal(stored(),undefined)
  click('Abbrechen')
  assert.deepEqual(visible(),draft)
  click('Mann')
  assert.deepEqual(visible(),old)
  click('Frau')
  assert.deepEqual(visible(),draft)
  click('Look speichern')
  change({...other,hair:5})
  click('Look ersetzen')
  assert.equal(stored(),undefined)
  assert.match(status(),/erneut geändert/)
  assert.ok(!has('Look ersetzen'))
  click('Look speichern')
  click('Look ersetzen')
  assert.deepEqual(stored(),draft)
  click('Mann')
  click('Look speichern')
  assert.deepEqual(stored(),old)
})

test('failed reads cannot authorize either a save or a replacement',()=>{
  const {click,stored,block,change}=editor(settings.teamLook(0,false))
  block(true)
  click('Look speichern')
  assert.equal(stored(),undefined)
  block(false)
  change(settings.teamLook(1,false))
  click('Look speichern')
  block(true)
  click('Look ersetzen')
  assert.equal(stored(),undefined)
})

for(const model of [0,1])for(const action of ['Kleidung mischen','Polar Drift']){
  test('model '+model+' keeps the randomized runner during '+action+' over an older mixed look',()=>{
    const old=Object.freeze({...settings.teamLook(model,false),face:model?0:1,hair:model?0:5})
    const {click,visible,stored}=editor(old)
    const identity=({model,face,hair,tint,skin,build})=>[model,face,hair,tint,skin,build]
    click('shuffle')
    const candidate=visible()
    assert.equal(candidate.model,model)
    for(const field of ['face','hair'])assert.ok(choices.creatorOptions(model,field).includes(candidate[field]))
    click(action)
    assert.notEqual(visible().top,candidate.top)
    assert.deepEqual(identity(visible()),identity(candidate))
    click('Mein Look')
    assert.deepEqual(identity(visible()),identity(old))
    click('Mein Look')
    click('Runner übernehmen')
    assert.equal(stored(),undefined)
    click('Look speichern')
    assert.deepEqual(identity(stored()),identity(candidate))
    click('Änderung rückgängig machen')
    assert.deepEqual(visible(),old)
  })
}

test('cancelling a randomized fitting restores the mixed draft and its other model',()=>{
  const old=Object.freeze({...settings.teamLook(1,false),face:0,hair:0})
  const {click,visible,stored}=editor(old)
  click('Mann')
  click('Haare')
  click('Mohawk')
  const edited=visible()
  click('Frau')
  click('shuffle')
  click('Nächstes Outfit')
  click('Anprobe abbrechen')
  assert.deepEqual(visible(),old)
  click('Outfits anprobieren')
  click('Kleidung mischen')
  click('Set übernehmen')
  assert.deepEqual([visible().face,visible().hair],[0,0])
  click('Mann')
  assert.deepEqual(visible(),edited)
  assert.equal(stored(),undefined)
})
