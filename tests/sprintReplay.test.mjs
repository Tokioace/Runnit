import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

// Render the shared replay with the actual runner and route geometry. Reject
// unexpected dependencies on either application transport during import.
const root=new URL('../src/',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.startsWith(root.href)&&specifier.startsWith('.')&&!/\.(css|tsx?)$/.test(specifier))
      specifier+=/\/(ReplayRunner|Sprinter|RouteTrace)$/.test(specifier)?'.tsx':'.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(!url.startsWith(root.href))return next(url,context)
    if(/\/(api|localClient|supabaseClient|pendingTrace|deviceCourses)\.ts$/.test(url))
      throw Error('Transport or preview storage imported by the replay')
    const module=source=>({format:'module',source,shortCircuit:true})
    if(url.endsWith('.css'))return module('')
    if(url.endsWith('.tsx'))return module(ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText)
    return next(url,context)
  },
})
const {default:Replay}=await import('../src/street/ui/SprintReplay.tsx')
hooks.deregister()

const points=[[0,0],[1000,10],[2000,20],[3000,17],[4000,30],[5000,30],[6000,45],[7500,60]]
  .map(([ms,m])=>({ms,m}))
function render(t,props={}){
  // The actual layout effects run only in the browser replay tests.
  const log=t.mock.method(console,'error',warning=>assert.match(warning,/useLayoutEffect does nothing on the server/))
  try {
    return renderToStaticMarkup(h(Replay,{userId:'private-owner',distance:60,ms:7500,points,...props}))
  } finally { log.mock.restore() }
}

test('replay labels interpolation and uses first crossings through a reversal and hold',t=>{
  for(const mode of ['solo','ghost','duel']){
    const html=render(t,{mode})
    assert.match(html,/Illustration · Zwischenwerte interpoliert/)
    for(const [m,time] of [[15,'1,50'],[30,'4,00'],[45,'6,00'],[60,'7,50']])
      assert.ok(html.includes('<small>'+m+' m</small><span>'+time+' s</span>'))
    for(const label of ['Replay vergrößern','Streckenposition im Replay','Zeit im Replay','Zielsprint in Zeitlupe'])
      assert.ok(html.includes(label))
    assert.doesNotMatch(html,/private-owner|Web-Beta|Demo/)
  }
})

test('incomplete traces have no controls or simulated finish',t=>{
  for(const trace of [undefined,[],[{ms:0,m:0}]]){
    const html=render(t,{points:trace})
    assert.match(html,/Keine vollständige Spur/)
    assert.doesNotMatch(html,/<button|<input|st-lane/)
  }
})

test('a planned route uses its reconstruction without a stadium or GPS coordinates',t=>{
  const html=render(t,{mode:'route',path:[[10.123456,11],[10.124456,11]]})
  assert.match(html,/Rekonstruktion auf dem gezeichneten Streckenverlauf/)
  assert.match(html,/Rekonstruktion · Zwischenwerte interpoliert/)
  assert.doesNotMatch(html,/10[.]123456|10[.]124456|st-stadium|Replay vergrößern/)
})

test('the saved account Ghost opens a single full player with start slow motion and all four splits',t=>{
  const html=render(t,{mode:'ghost',label:'Auf diesem Gerät',onGhostClose:()=>{}})
  assert.match(html,/Auf diesem Gerät · 60 m/)
  assert.match(html,/<h2>Ghost-Replay<\/h2>/)
  assert.equal(html.match(/aria-label="Zeit im Replay"/g)?.length,1)
  assert.match(html,/Start in Zeitlupe/)
  assert.match(html,/aria-description="Aktuell 1×, nächstes Tempo 2×"/)
  assert.match(html,/Illustration · Zwischenwerte interpoliert/)
  assert.match(html,/45–60 m/)
  assert.doesNotMatch(html,/Replay vergrößern|private-owner/)
})
