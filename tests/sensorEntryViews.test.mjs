import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import ts from 'typescript'

const root=new URL('../src/',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.startsWith(root.href)&&specifier.startsWith('.')&&!/\.(css|tsx?)$/.test(specifier))
      specifier+='.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(!url.startsWith(root.href))return next(url,context)
    if(/\/(api|localClient|supabaseClient)\.ts$/.test(url))throw Error('Network client in local sensor test')
    const module=source=>({format:'module',source,shortCircuit:true})
    if(url.endsWith('.css'))return module('')
    if(url.endsWith('.tsx'))return module(ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText)
    return next(url,context)
  },
})
const {default:Field}=await import('../src/screens/GpsFieldTestScreen.tsx')
const {default:Probe}=await import('../src/screens/NativeSensorScreen.tsx')
hooks.deregister()

function render(Component,origin){
  const previous=globalThis.window
  const path=Component===Field?'/gps-field-test':'/native-sensors'
  globalThis.window={location:{href:origin+path}}
  try{return renderToStaticMarkup(h(StaticRouter,{location:path},h(Component)))}
  finally{
    if(previous===undefined)delete globalThis.window
    else globalThis.window=previous
  }
}

test('field test opens without speculative measurements or native-only controls on the web',()=>{
  const html=render(Field,'https://localhost')
  assert.match(html,/Noch keine Standortfreigabe angefragt/)
  assert.match(html,/GPS vorbereiten/)
  assert.match(html,/href="\/gps-lab"/)
  assert.deepEqual([...html.matchAll(/<option value="(\d+)"[^>]*>([^<]+)<\/option>/g)].map(m=>m.slice(1)),
    [['50','50 m'],['60','60 m'],['100','100 m']])
  assert.doesNotMatch(html,/native-sensors|Native Sensor-Diagnose|field-report|field-results|Geschätzte Genauigkeit|Testlauf starten|Testbericht speichern/)
})

test('bundled field test and native probe link to each other without starting a measurement',()=>{
  const origin='capacitor://localhost'
  assert.match(render(Field,origin),/href="\/native-sensors"/)
  const html=render(Probe,origin)
  assert.match(html,/href="\/gps-field-test"/)
  assert.match(html,/Bereit für einen lokalen 30-Sekunden-Sensortest/)
  assert.match(html,/<button[^>]+disabled=""[^>]*>Beenden<\/button>/)
  assert.doesNotMatch(html,/Messung läuft|Ohne Sensorbestätigung|<select|<dl|<section|Stopp erneut versuchen/)
})
