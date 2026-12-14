import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import {StaticRouter} from 'react-router-dom'

// Render the V172 finish with the real time, card and comparison components. Reject
// unexpected dependencies on either application transport during import.
const root=new URL('../src/',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.startsWith(root.href)&&specifier.startsWith('.')&&!/\.(css|tsx?)$/.test(specifier))
      specifier+=/\/(FinishBoard|ResultCard|Celebration)$/.test(specifier)?'.tsx':'.ts'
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
hooks.deregister()
const render=props=>{
  const old=globalThis.matchMedia
  globalThis.matchMedia=()=>({matches:true})
  try {
    return renderToStaticMarkup(h(StaticRouter,{location:'/ghost-run'},
      h(Finish,{userId:'private-owner',mode:'solo',distance:60,ms:8012,peakMps:7,steps:48,
        completeTrace:true,interrupted:false,sound:false,saving:false,...props})))
  }finally{
    if(old)globalThis.matchMedia=old
    else delete globalThis.matchMedia
  }
}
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

test('rounding cannot turn an 11 ms Ghost gap into a displayed 20 ms difference',()=>{
  const html=render({mode:'ghost',ms:8014,ghostMs:8025})
  for(const value of ['8,014 s','8,025 s','0,011 s Vorsprung'])assert.ok(html.includes(value))
})
