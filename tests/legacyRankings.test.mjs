import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {createElement as h} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {StaticRouter} from 'react-router-dom'
import ts from 'typescript'
import {resolveSprintContract} from '../src/lib/legacySprint60.ts'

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
    if(url.endsWith('street/motion/Runner.tsx'))return module('export function useSavedOutfit(){return {}}; export default function Runner(){return null}')
    if(url.endsWith('.css'))return module('')
    if(url.endsWith('.tsx'))return module(ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText)
    return next(url,context)
  },
})
const {default:Rankings,RankedResults}=await import('../src/screens/AccountRankings.tsx')
hooks.deregister()

const render=(search,props)=>renderToStaticMarkup(h(StaticRouter,{location:'/leaderboard'+search},h(Rankings,props)))
test('951 keeps 60 m selected without mounting the standings loader or offering unsupported routes',t=>{
  globalThis.__RUNNIT_LEGACY_951__=true
  t.after(()=>{delete globalThis.__RUNNIT_LEGACY_951__})
  const member={userId:'private-runner',sessionSignal:new AbortController().signal}
  for(const query of ['','?distance=60','?tab=records&distance=60']){
    const html=render(query,member)
    assert.match(html,/aria-pressed="true">60 m</)
    assert.deepEqual([...html.matchAll(/aria-pressed="(?:true|false)">(\d+) m</g)].map(m=>m[1]),['50','60','100'])
    assert.doesNotMatch(html,/Archiv|distance=75|75 m/)
    for(const meters of [50,100])assert.ok(html.includes('aria-pressed="false">'+meters+' m<'))
    assert.match(html,/1v1 · 60 m<\/h2>/)
    assert.match(html,/role="status" aria-atomic="true">Der Server hat 1v1 und Rangliste für 60\s+m noch nicht bestätigt\./)
    assert.match(html,/aria-describedby="ranking-sprint-status".*Server erneut prüfen<\/button>/)
    for(const mode of ['solo','ghost'])assert.ok(html.includes('/races?mode='+mode+'&amp;distance=60'))
    assert.match(html,/privacy=ranking&amp;distance=60/)
    assert.doesNotMatch(html,/Nur Solo und Ghost|50 m oder 100 m|Ranglistenergebnisse|Rangliste wird geladen|Duell finden|Noch keine öffentliche|\/map\?distance=|view=records|private-runner/)
  }
  for(const props of [{},{...member,sessionSignal:AbortSignal.abort()}]){
    const html=render('?distance=60',props)
    assert.match(html,/Ranglisten-Login.*1v1 · 60 m.*Server erneut prüfen/)
    for(const mode of ['solo','ghost'])assert.ok(html.includes('/races?mode='+mode+'&amp;distance=60'))
    assert.doesNotMatch(html,/Freigaben|private-runner|\/map\?|view=records|Ranglistenergebnisse/)
  }
  for(const meters of [50,100,60]){
    if(meters===60)globalThis.__RUNNIT_LEGACY_951__=false
    const html=render('?distance='+meters,member)
    for(const text of ['Rangliste wird geladen','/map?distance='+meters,'view=records&amp;distance='+meters])
      assert.ok(html.includes(text),text)
    assert.ok(html.includes('aria-label="1v1 · '+meters+' Meter – Duellkarte öffnen"'))
    assert.doesNotMatch(html,/Nur Solo und Ghost|Server erneut prüfen|\/races\?mode=/)
  }
})

test('a confirmed 60 m service offers a direct duel even before the first public result',async t=>{
  globalThis.__RUNNIT_LEGACY_951__=true
  t.after(()=>{delete globalThis.__RUNNIT_LEGACY_951__})
  await resolveSprintContract({rpc:()=>({abortSignal:async()=>({data:'runnit/sprint-60-v1',status:200,error:null})})})
  const shell=render('?distance=60',{userId:'member'})
  assert.match(shell,/aria-label="1v1 · 60 Meter – Duellkarte öffnen"[^>]*href="\/map\?distance=60"/)
  assert.doesNotMatch(shell,/Server erneut prüfen|ranking-sprint-status/)
  const html=renderToStaticMarkup(h(StaticRouter,{location:'/leaderboard?distance=60'},
    h(RankedResults,{signedIn:true,distance:60,board:{scores:[]},compare:()=>{}})))
  assert.match(html,/Noch keine öffentliche Zeit über 60 m\./)
  assert.match(html,/href="\/map\?distance=60"[^>]*>.*60 m · Duell finden/)
  assert.doesNotMatch(html,/Server erneut prüfen|Dein Rang|Platz 1/)
})
