import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import {StaticRouter} from 'react-router-dom'
import {ghostFinishMotion} from '../src/lib/ghostRunSummary.ts'
import {teamLook,writePref} from '../src/street/motion/settings.ts'

// Render the V172 finish with the real time, card and comparison components. Reject
// unexpected dependencies on either application transport during import.
const root=new URL('../src/',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.startsWith(root.href)&&specifier.startsWith('.')&&!/\.(css|tsx?)$/.test(specifier))
      specifier+=/\/(FinishBoard|ResultCard|Celebration|Runner|RaceCrest)$/.test(specifier)?'.tsx':'.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(!url.startsWith(root.href))return next(url,context)
    if(/\/(api|localClient|supabaseClient|pendingTrace|deviceCourses)\.ts$/.test(url))
      throw Error('Transport or preview storage imported by the finish')
    const module=source=>({format:'module',source,shortCircuit:true})
    if(url.endsWith('.css'))return module('')
    if(url.endsWith('.tsx'))return module(ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText)
    return next(url,context)
  },
})
const {default:Finish}=await import('../src/components/race/AccountSprintFinish.tsx')
const {default:Duel}=await import('../src/components/race/AccountDuelFinish.tsx')
hooks.deregister()
const render=(props,Component=Finish)=>{
  const old=globalThis.matchMedia
  globalThis.matchMedia=()=>({matches:true})
  try {
    return renderToStaticMarkup(h(StaticRouter,{location:'/ghost-run'},
      h(Component,{userId:'private-owner',mode:'solo',distance:60,ms:8012,peakMps:7,steps:48,
        motionGaps:0,completeTrace:true,interrupted:false,sound:false,saving:false,...props})))
  }finally{
    if(old)globalThis.matchMedia=old
    else delete globalThis.matchMedia
  }
}
test('Solo, Ghost and duel keep the exact local portrait inside the decorative header and out of the share controls',t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const store=new Map()
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value),
  }})
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous)
    else delete globalThis.localStorage
  })
  const save=(id,field,data)=>assert.ok(writePref(id,field,JSON.stringify(data)))
  const portrait='data:image/webp;base64,bWluZQ=='
  const other='data:image/png;base64,b3RoZXI='
  const screens=[[Finish,{mode:'solo'}],[Finish,{mode:'ghost',ghostMs:7900}],
    [Duel,{opponent:'Rival',opponentMs:8100}]]
  function check(expected){
    for(const [Component,props] of screens){
      const html=render(props,Component)
      const header=html.match(/<header\b[^>]*>(.*?)<\/header>/s)?.[1]
      const slot=header?.match(/<div class="st-finish-portrait" aria-hidden="true">(.*?)<\/div>/s)?.[1]
      assert.ok(slot!==undefined)
      if(expected){
        assert.match(slot,/data-view="portrait"/)
        assert.ok(slot.includes('<image href="'+expected+'"'))
      }else assert.equal(slot,'')
      assert.ok(html.includes('Karte teilen'))
      assert.ok(!html.includes(other))
      assert.ok(!html.replace(slot,'').includes(portrait))
      assert.doesNotMatch(html,/private-owner|other-owner/)
    }
  }
  for(const [model,name] of [[0,'zak'],[1,'zoe']]){
    const preset=teamLook(model,false)
    const custom={...preset,shoes:1}
    save('other-owner','runner',custom)
    save('other-owner','runnerArt',{look:custom,portrait:other})
    save('private-owner','runner',preset)
    save('private-owner','runnerArt',{look:custom,portrait,rig:'rcb2'})
    check('/street/athletes/'+name+'-portrait.webp')
    save('private-owner','runner',custom)
    check(portrait)
    save('private-owner','runnerArt',{look:custom,portrait})
    check('')
    save('private-owner','runnerArt',{rig:'rcb2',look:{...custom,model:1-model},portrait})
    check('')
    save('private-owner','runnerArt',{rig:'rcb2',look:{...custom,shoes:2},portrait})
    check('')
  }
  for(const props of [{completeTrace:false},{interrupted:true}]){
    assert.doesNotMatch(render(props),/st-finish-portrait/)
    assert.doesNotMatch(render({...props,mode:'ghost',ghostMs:7900}),/st-finish-portrait/)
  }
  assert.doesNotMatch(render({distance:75,opponent:'Rival',opponentMs:8100},Duel),/st-finish-portrait/)
})
test('regular Solo uses Street finish art and links to the same distance without naming a rank or account',()=>{
  for(const distance of [50,60,100]){
    const html=render({distance,ghostMs:7000})
    assert.match(html,/class="st-victory"/)
    assert.match(html,/Im Ziel<\/h2><b>8,01 s/)
    assert.match(html,/Jubel wiederholen/)
    assert.match(html,/25,2 km\/h/)
    assert.match(html,/Schritte<\/small>48/)
    assert.match(html,/Karte teilen/)
    assert.match(html,/Nochmal/)
    assert.ok(html.includes('href="/dna?distance='+distance+'"'))
    assert.ok(html.includes(distance+' m · Training'))
    assert.doesNotMatch(html,/private-owner|Web-Beta|Demo|Rangliste|Bestzeit|st-race-pair|community-profile/)
  }
})
test('Ghost finish distinguishes ties and sub-centisecond leads, and awards no win on a draw',()=>{
  for(const [ghostMs,verdict,gap] of [
    [8014,'Sieg!','2 ms Vorsprung'],[8011,'Niederlage','1 ms Rückstand'],
    [8012,'Gleichstand','Auf die Millisekunde gleich'],[9052,'Sieg!','1,04 s Vorsprung']
  ]){
    const html=render({mode:'ghost',ghostMs})
    assert.ok(html.includes(verdict)&&html.includes(gap))
    assert.equal(html.match(/class="st-split"/g)?.length,2)
    assert.equal(html.includes('Jubel wiederholen'),ghostMs>8012)
    if(Math.abs(ghostMs-8012)>0&&Math.abs(ghostMs-8012)<10){
      assert.ok(html.includes('8,012 s')&&html.includes((ghostMs/1000).toFixed(3).replace('.',',')+' s'))
    }
  }
})
test('incomplete or interrupted traces never invent a Ghost result',()=>{
  for(const input of [{completeTrace:false},{interrupted:true},{ghostMs:NaN},{ghostMs:0},{ghostMs:10.5}]){
    const html=render({mode:'ghost',ghostMs:8500,peakMps:null,steps:null,...input})
    assert.doesNotMatch(html,/st-race-pair|Sieg!|Niederlage|Gleichstand|Vorsprung|Rückstand|km\/h|Schritte/)
    if(input.interrupted)assert.doesNotMatch(html,/Jubel wiederholen|Karte teilen/)
  }
})
test('another sprint is disabled while the save is pending',()=>{
  assert.match(render({saving:true}),/<button type="button" class="aero-cta" disabled=""[^>]*>.*?Nochmal/)
})

test('a partial motion trace cannot supply the step total for Solo or Ghost',()=>{
  const start=1700000000000
  const partial=ghostFinishMotion([0,100,200,300].map(t_ms=>({t_ms,steps:0})),[start+200],start,start+8012)
  assert.equal(partial.steps,1)
  assert.equal(partial.gaps,1)
  for(const mode of ['solo','ghost']){
    const sprint={mode,ghostMs:8014,peakMps:8,steps:28}
    const html=render({...sprint,steps:partial.steps,motionGaps:partial.gaps})
    assert.doesNotMatch(html,/Schritte/)
    assert.match(html,/28,8 km\/h/)
    if(mode==='ghost')assert.match(html,/2 ms Vorsprung/)
    else assert.match(html,/Im Ziel/)
    assert.match(render(sprint),/Schritte<\/small>28/)
    assert.doesNotMatch(render({...sprint,interrupted:true}),/Schritte/)
    assert.doesNotMatch(render({...sprint,steps:1.5}),/Schritte/)
  }
})

test('rounding cannot turn an 11 ms Ghost gap into a displayed 20 ms difference',()=>{
  const html=render({mode:'ghost',ms:8014,ghostMs:8025})
  for(const value of ['8,014 s','8,025 s','0,011 s Vorsprung'])assert.ok(html.includes(value))
})

test('regular duel uses the shared podium for win, loss and tie without inventing a ranking',()=>{
  for(const distance of [50,60,100]){
    for(const [ms,title,place] of [[9999,'Sieg!',1],[10001,'Niederlage',2],[10000,'Gleichstand',null]]){
      const html=render({distance,ms,opponentMs:10000,opponent:'Rival <name>'},Duel)
      assert.ok(html.includes('id="duel-finish-title">'+title+'</h2>'))
      assert.ok(html.includes('Rival &lt;name&gt;'))
      assert.equal(html.match(/class="st-face"/g)?.length,2)
      assert.match(html,/data-view="head"/)
      assert.match(html,/class="sr-crest /)
      assert.ok(html.includes('/dna?distance='+distance+'"'))
      assert.ok(html.includes('Karte teilen')&&html.includes('Zur Karte'))
      assert.doesNotMatch(html,/private-owner|Web-Beta|Demo-Rang|Bestzeit|Training|Revanche/)
      if(place){
        assert.ok(html.includes(place+'. Platz · 1v1'))
        assert.ok(html.includes(place===1?'1 ms Vorsprung':'1 ms Rückstand'))
        assert.ok(html.includes('10,000 s'))
      }else{
        assert.doesNotMatch(html,/Platz|lucide-crown|Vorsprung|Rückstand|data-podium=/)
      }
    }
  }
})

test('archive duel shows the original result without current distance actions or fabricated metrics',()=>{
  const html=render({distance:75,ms:8001,opponent:'Rival',opponentMs:8100},Duel)
  assert.ok(html.includes('75 m · Archiv')&&html.includes('Zur Karte'))
  assert.doesNotMatch(html,/\/dna|Karte teilen|Revanche/)
  const blank=render({distance:60,opponent:'Rival',opponentMs:8100,peakMps:Infinity,steps:0.5},Duel)
  assert.doesNotMatch(blank,/km\/h|Schritte|NaN|Infinity/)
})

test('private rematch replaces the map action only on an active sprint with a verified contact',()=>{
  for(const distance of [50,60,100,75]){
    const html=render({distance,ms:8200,opponentMs:8200,opponent:'Wave',onRematch:()=>{}},Duel)
    if(distance===75){
      assert.doesNotMatch(html,/Revanche/)
      assert.match(html,/Zur Karte/)
    }else{
      assert.ok(html.includes('Revanche mit Wave über '+distance+' m planen'))
      assert.match(html,/Karte teilen/)
      assert.doesNotMatch(html,/Zur Karte|plan=|peer=|rematch=/)
    }
  }
})
