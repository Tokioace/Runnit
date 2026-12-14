import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import ts from 'typescript'

// Render the production UI without browser portrait storage or live network.
const root=new URL('../src/',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.startsWith(root.href)&&specifier.startsWith('.')&&!/\.(css|tsx?)$/.test(specifier))
      specifier+=/\/(RankingUI|RaceCrest)$/.test(specifier)?'.tsx':'.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(!url.startsWith(root.href))return next(url,context)
    const module=source=>({format:'module',source,shortCircuit:true})
    if(url.endsWith('lib/supabaseClient.ts'))return module('export const supabase={}')
    if(/\/street\/(api|localClient)\.ts$/.test(url))throw Error('Isolated client imported into account contacts')
    if(url.endsWith('.css'))return module('')
    if(url.endsWith('.tsx'))return module(ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText)
    return next(url,context)
  },
})
const {default:Screen,ContactList}=await import('../src/screens/AccountContacts.tsx')
hooks.deregister()

const available={id:'private-id',name:'Twilight',version:null,state:'available'}
const states={
  available:['Anfragen','Sperren'], outgoing:['Zurückziehen','Sperren'],
  incoming:['Annehmen','Ablehnen','Sperren'],accepted:['Entfernen','Sperren'],blocked:['Entsperren'],
}
const list=(contacts,options={})=>renderToStaticMarkup(h(ContactList,{contacts,busy:false,...options}))

test('each rendered row offers only transitions applicable to its own state',()=>{
  for(const [state,allowed] of Object.entries(states)){
    const html=list([{...available,state,version:'private-revision'}])
    assert.equal((html.match(/<button /g)??[]).length,allowed.length)
    for(const action of allowed)assert.ok(html.includes(action),state+' needs '+action)
    assert.doesNotMatch(html,/private-|Bestätigen|Chat|Einladen/)
    assert.match(html,/<bdi>Twilight<\/bdi>/)
  }
  assert.match(list([]),/abgeschlossenen Duellen/)
})

test('the confirmation belongs to a specific response object, even for duplicate names',()=>{
  const same={...available,id:'private-second'}
  const confirmation={peer:same,action:'block'}
  const html=list([available,same],{confirmation})
  assert.equal(html.match(/Bestätigen/g)?.length,1)
  assert.match(html,/Anfragen sind in beide Richtungen gesperrt/)
  assert.match(html,/Duelle und Ranglisten bleiben sichtbar/)
  assert.doesNotMatch(html,/private-/)
  assert.doesNotMatch(list([available,{...same}],{confirmation}),/Bestätigen/)
  const pending=list([same],{confirmation,busy:true})
  assert.equal(pending.match(/disabled=/g)?.length,2)
})

test('expired sessions cannot render contact controls or private data',()=>{
  const render=session=>renderToStaticMarkup(h(StaticRouter,{location:'/rivals?tab=contacts'},
    h(Screen,{userId:'private-owner',session})))
  assert.equal(render(AbortSignal.abort()),'')
  const html=render(new AbortController().signal)
  assert.match(html,/Duellbilanz/)
  assert.match(html,/Aktualisieren/)
  assert.doesNotMatch(html,/private-|Bestätigen|Anfragen/)
})
