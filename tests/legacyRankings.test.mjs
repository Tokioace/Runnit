import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {createElement as h} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {StaticRouter} from 'react-router-dom'
import ts from 'typescript'

// Render the real routing and distance controls without a browser or backend.
const root=new URL('../src/',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.startsWith(root.href)&&specifier.startsWith('.')&&!/\.(css|tsx?)$/.test(specifier))
      specifier+=/\/(RankingUI|Runner|RaceCrest)$/.test(specifier)?'.tsx':'.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(!url.startsWith(root.href))return next(url,context)
    const module=source=>({format:'module',source,shortCircuit:true})
    if(url.endsWith('lib/supabaseClient.ts'))return module('export const supabase={}')
    if(url.endsWith('street/motion/Runner.tsx'))return module('export default function Runner(){return null}')
    if(url.endsWith('.css'))return module('')
    if(url.endsWith('.tsx'))return module(ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText)
    return next(url,context)
  },
})
const {default:Rankings}=await import('../src/screens/AccountRankings.tsx')
hooks.deregister()

const render=(search,props)=>renderToStaticMarkup(h(StaticRouter,{location:'/leaderboard'+search},h(Rankings,props)))
test('951 keeps 60 m selected without mounting the standings loader or offering unsupported routes',t=>{
  globalThis.__RUNNIT_LEGACY_951__=true
  t.after(()=>{delete globalThis.__RUNNIT_LEGACY_951__})
  const member={userId:'private-runner',sessionSignal:new AbortController().signal}
  for(const query of ['','?distance=60','?tab=records&distance=60']){
    const html=render(query,member)
    assert.match(html,/aria-pressed="true">60 m</)
    for(const meters of [50,100])assert.ok(html.includes('aria-pressed="false">'+meters+' m<'))
    assert.match(html,/role="status" aria-atomic="true".*Nur Solo und Ghost.*Der Server wertet 60\s+m noch nicht\..*Für 1v1 und Rangliste wähle 50\s+m oder 100\s+m\./)
    for(const meters of [50,100])assert.ok(html.includes('aria-label="1v1 · '+meters+' Meter – Duellkarte öffnen"'))
    for(const mode of ['solo','ghost'])assert.ok(html.includes('/races?mode='+mode+'&amp;distance=60'))
    assert.match(html,/privacy=ranking&amp;distance=60/)
    assert.deepEqual([...html.matchAll(/href="(\/map\?[^"]*)"/g)].map(hit=>hit[1]),['/map?distance=50','/map?distance=100'])
    assert.doesNotMatch(html,/Ranglistenergebnisse|Rangliste wird geladen|Duell finden|Noch keine öffentliche|\/map\?distance=60|view=records|private-runner/)
  }
  for(const props of [{},{...member,sessionSignal:AbortSignal.abort()}]){
    const html=render('?distance=60',props)
    assert.match(html,/Anmelden.*Nur Solo und Ghost.*Der Server wertet 60\s+m noch nicht\./)
    for(const mode of ['solo','ghost'])assert.ok(html.includes('/races?mode='+mode+'&amp;distance=60'))
    assert.doesNotMatch(html,/Freigaben|private-runner|\/map\?|view=records|Ranglistenergebnisse/)
  }
  for(const meters of [50,100,60]){
    if(meters===60)globalThis.__RUNNIT_LEGACY_951__=false
    const html=render('?distance='+meters,member)
    for(const text of ['Rangliste wird geladen','/map?distance='+meters,'view=records&amp;distance='+meters])
      assert.ok(html.includes(text),text)
    assert.doesNotMatch(html,/Nur Solo und Ghost|Der Server wertet|\/races\?mode=/)
  }
})
