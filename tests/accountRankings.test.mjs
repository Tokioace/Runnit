import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import ts from 'typescript'
import { rankingMovement } from '../src/lib/rankingMovement.ts'
import { rankingSelection, selectedRival } from '../src/lib/rankingSelection.ts'
import { teamLook } from '../src/street/motion/settings.ts'

// Render the production UI without browser portrait storage or live network.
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
    if(url.endsWith('street/motion/Runner.tsx'))return module(`
      import {createElement as h} from 'react'
      export function useSavedOutfit(){return {}}
      export default function Runner({look,userId}){
        if(look && userId)throw Error('Shared looks must not access another profile')
        return h('i',{'data-source':look?'public':userId?'local':'unknown','data-face':look?.face})
      }`)
    if(/\/street\/(api|localClient)\.ts$/.test(url))throw Error('Isolated client imported into account ranking')
    if(url.endsWith('.css'))return module('')
    if(url.endsWith('.tsx'))return module(ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText)
    return next(url,context)
  },
})
const {default:Screen,RankedResults}=await import('../src/screens/AccountRankings.tsx')
hooks.deregister()

const scores=[
  {id:'private-first',name:'First',ms:8101,rank:1},
  {id:'private-second',name:'Second',ms:8102,rank:2},
  {id:'private-third',name:'Third',ms:8102,rank:3},
]
const render=(child,search='')=>renderToStaticMarkup(h(StaticRouter,{location:'/leaderboard'+search},child))
const results=(mine,chosen)=>render(h(RankedResults,{board:{scores,mine},chosen,distance:60,compare:()=>{}}))

test('ranking shell preserves active distances, extended records and guest controls on session retirement',()=>{
  const shell=render(h(Screen,{userId:'private-second'}),'?distance=100')
  for(const label of ['Street Rankings','Alle Zeiten','/leaderboard?view=records&amp;distance=100','Rekorde','/profile?classic=1&amp;privacy=ranking&amp;distance=100','/map?distance=100','Rangliste wird geladen'])
    assert.ok(shell.includes(label),label)
  assert.doesNotMatch(shell,/75 m|Klassisch|leaderboard\?classic|Testkonto|private-second|Dein Rang|Gleichstand|Hol dir Platz/)
  for(const props of [{},{userId:'private-second',sessionSignal:AbortSignal.abort()}]){
    const guest=render(h(Screen,props))
    assert.match(guest,/href="\/login\?next=%2Fleaderboard%3Fdistance%3D60"[^>]*>Ranglisten-Login<\/a>/)
    assert.match(guest,/href="\/login\?next=%2Fmap%3Fdistance%3D60"/)
    assert.doesNotMatch(guest,/href="\/map\?/)
    assert.doesNotMatch(guest,/Freigaben|private-second/)
  }
})

test('verified places survive ties, comparisons preserve milliseconds and reveal no private identifiers',()=>{
  const html=results(scores[1],'private-first')
  for(const label of ['8,101 s','8,102 s','1 ms zurück','Dein Rang','<strong>#2</strong>'])
    assert.ok(html.includes(label),label)
  assert.doesNotMatch(html,/private-|community-profile|Duell anfragen|Gleichstand/)
  assert.match(results(scores[0],'private-second'),/1 ms vorn/)
  assert.match(results(scores[1],'private-third'),/Gleichstand/)
  assert.doesNotMatch(results(scores[1]),/Direkter Zeitvergleich|Duell finden|Gleichstand|ranking-match/)
})

test('the comparison pairs the two exact clocks with public names and keeps the map action separate',()=>{
  const rows=scores.map((s,i)=>({...s,name:['NeonRush','AeroPilot','Other'][i]}))
  const show=()=>render(h(RankedResults,{board:{scores:rows,mine:rows[1]},chosen:rows[0].id,
    distance:100,compare:()=>{},closeComparison:()=>{}})).split('</section>')[0]
  const match=show()
  assert.match(match,/href="\/profile".*Du · .*<bdi>AeroPilot<\/bdi><strong>8,102 s<\/strong>/)
  assert.match(match,/class="ranking-vs"[^>]+aria-hidden="true".*<linearGradient.*<bdi>NeonRush<\/bdi><strong>8,101 s<\/strong>/)
  assert.match(match,/class="soc-pressure".*role="status".*1 ms zurück.*Vergleich schließen/)
  assert.doesNotMatch(match,/Duell finden|private-|<b[^>]*>VS<\/b>|data-long=/)
  rows[0].name='Langer Name <&> am Ziel'
  assert.match(show(),/data-long="true".*<bdi>Langer Name &lt;&amp;&gt; am Ziel<\/bdi>/)
})

test('unlisted viewers and unavailable rivals never receive a fabricated comparison',()=>{
  assert.doesNotMatch(results(undefined),/Dein Rang|vergleichen|Zeitvergleich|Gleichstand/)
  const unavailable=results(scores[1],null)
  assert.match(unavailable,/nicht mehr verfügbar/)
  assert.doesNotMatch(unavailable,/Direkter Zeitvergleich|aria-pressed="true"/)
  const stale=results(scores[1],'no-longer-listed')
  assert.match(stale,/nicht mehr verfügbar/)
  assert.doesNotMatch(stale,/Direkter Zeitvergleich|Gleichstand/)
  const empty=render(h(RankedResults,{board:{scores:[]},distance:50,compare:()=>{}}))
  assert.match(empty,/Noch keine öffentliche Zeit über 50 m/)
  assert.doesNotMatch(empty,/Platz 1|Dein Rang|Profil ist privat/)
  assert.match(empty,/href="\/login\?next=%2Fmap%3Fdistance%3D50"/)
})

test('unlisted runners can check visibility without inferring their consent or disclosing their id',()=>{
  const shell=(signedIn,mine)=>render(h(RankedResults,{board:{scores,mine},distance:100,signedIn,compare:()=>{}}))
  assert.match(shell(true),/Deine Sichtbarkeit.*Freigaben prüfen/)
  assert.match(shell(true),/classic=1&amp;privacy=ranking&amp;distance=100/)
  assert.doesNotMatch(shell(true),/Profil ist privat|Veröffentlichung erlaubt|private-second/)
  assert.doesNotMatch(shell(false),/Freigaben prüfen/)
  assert.doesNotMatch(shell(true,scores[1]),/Freigaben prüfen/)
})

test('duel entry keeps only the selected distance on login and supports unlisted members',()=>{
  for(const distance of [50,60,100]){
    const path='/map?distance='+distance
    const guest='/login?next='+encodeURIComponent(path)
    const entry=render(h(Screen,{}),'?distance='+distance+'&invite=private&next=https://invalid.example')
    assert.ok(entry.includes('href="'+guest+'"'))
    assert.doesNotMatch(entry,/private|invalid.example/)
    for(const signedIn of [true,false]){
      const html=render(h(RankedResults,{board:{scores:[]},distance,signedIn,compare:()=>{}}))
      assert.ok(html.includes('href="'+(signedIn?path:guest)+'"'))
      assert.ok(html.includes(signedIn?'Duell finden':'Zum 1v1 anmelden'))
    }
  }
})

test('951 presents exact ties as equal, without a mixed-history crown or a fabricated place', t=>{
  globalThis.__RUNNIT_LEGACY_951__=true
  t.after(()=>{delete globalThis.__RUNNIT_LEGACY_951__})
  const rows=scores.map((s,i)=>({...s,ms:i===2?8102:8101}))
  const show=(mine,distance,chosen)=>render(h(RankedResults,{board:{scores:rows,mine},distance,chosen,compare:()=>{}}))
  for(const distance of [50,100]){
    for(const mine of [rows[0],rows[1],undefined]){
      const html=show(mine,distance)
      assert.equal(html.match(/data-rank="tie"/g)?.length,2)
      assert.equal(html.match(/role="img" aria-label="Zeitgleich"[^>]*>=<\/span>/g)?.length,2)
      assert.doesNotMatch(html,/lucide-crown|Dein Rang|data-rank="[12]"/)
      assert.match(html,/data-rank="3".*8,102 s/)
      if(mine){
        assert.match(html,/Du · Zeitgleich/)
        assert.match(show(mine,distance,mine===rows[0]?rows[1].id:rows[0].id),/Du · Zeitgleich.*Gleichstand/)
      }
    }
    const slower=show(rows[2],distance)
    assert.doesNotMatch(slower,/Direkter Zeitvergleich|nicht mehr verfügbar/)
    assert.match(slower,/Dein Rang <\/span><strong>#3<\/strong>/)
    for(const candidate of rows.slice(0,2)){
      assert.match(show(rows[2],distance,candidate.id),/1 ms zurück.*Dein Rang <\/span><strong>#3<\/strong>/)
    }
  }
  globalThis.__RUNNIT_LEGACY_951__=false
  const upgraded=show(rows[0],50)
  assert.match(upgraded,/lucide-crown.*Dein Rang <\/span><strong>#1<\/strong>/)
  assert.doesNotMatch(upgraded,/Zeitgleich|data-rank="tie"/)
})

test('951 at the maximum response limit claims neither an unseen tie nor an outright last rank',t=>{
  globalThis.__RUNNIT_LEGACY_951__=true
  t.after(()=>{delete globalThis.__RUNNIT_LEGACY_951__})
  const rows=Array.from({length:100},(_,i)=>({id:'u'+i,rank:i+1,name:'Runner '+i,ms:7000+i*10}))
  const show=()=>render(h(RankedResults,{board:{scores:rows,mine:rows[99]},distance:50,compare:()=>{}}))
  const capped=show()
  assert.match(capped,/Du · Top 100.*data-rank="99".*data-rank="cutoff".*7,99 s/)
  assert.doesNotMatch(capped,/#100|data-rank="100"|Zeitgleich/)
  rows[99].ms=rows[98].ms
  assert.match(show(),/Du · Zeitgleich.*data-rank="tie".*data-rank="tie"/)
  globalThis.__RUNNIT_LEGACY_951__=false
  assert.match(show(),/data-rank="100".*Dein Rang <\/span><strong>#100/)
})

test('the podium awards only listed places and identifies the owner’s private fallback',()=>{
  const rows=scores.map((s,i)=>({...s,look:teamLook(i%2,false)}))
  const show=(n,own)=>render(h(RankedResults,{board:{scores:rows.slice(0,n),mine:own},distance:100,compare:()=>{}}))
  assert.doesNotMatch(show(0),/Siegerehrung|Siegerpokal|medaille/)
  assert.match(show(1),/Siegerpokal.*Goldmedaille/)
  assert.doesNotMatch(show(1),/Silbermedaille|Bronzemedaille|Second|Third/)
  assert.match(show(2),/Siegerpokal.*Goldmedaille.*Silbermedaille/)
  for(const n of [1,2,3]){
    const html=show(n)
    assert.equal(html.match(/class="podium-medal"/g)?.length,n)
    assert.equal(html.match(/class="podium-trophy"/g)?.length,1)
  }
  assert.doesNotMatch(show(2),/Bronzemedaille|Third/)
  assert.equal(show(3).match(/data-source="public"/g)?.length,3)
  assert.doesNotMatch(show(3),/podium-visibility/)
  delete rows[1].look
  delete rows[2].look
  const html=show(3,rows[2])
  assert.match(html,/Siegerpokal.*Goldmedaille.*First.*Silbermedaille.*Second.*Bronzemedaille.*Third/)
  assert.equal(html.match(/data-source="public"/g)?.length,1)
  assert.match(html,/data-place="2".*sr-crest podium-crest/)
  assert.match(html,/data-place="3".*data-source="local"/)
  assert.match(html,/Dein Look · Nur für dich/)
  assert.doesNotMatch(html,/private-|data-source="unknown"/)
  assert.doesNotMatch(results(undefined),/data-source=/)
})

test('the published snapshot takes precedence on the owner’s podium until withdrawal',()=>{
  for(const own of [0,1,2]){
    const rows=scores.map(s=>({...s}))
    const mine=rows[own]
    mine.look={...teamLook(1,false),face:8}
    const show=()=>render(h(RankedResults,{board:{scores:rows,mine},distance:100,compare:()=>{}}))
    const publicView=show()
    assert.match(publicView,/data-source="public" data-face="8"/)
    assert.match(publicView,/Dein Look · Öffentliche Momentaufnahme/)
    assert.doesNotMatch(publicView,/Nur für dich|private-/)
    delete mine.look
    const privateView=show()
    assert.match(privateView,/class="podium-figure"><i data-source="local"/)
    assert.match(privateView,/Dein Look · Nur für dich/)
    assert.doesNotMatch(privateView,/Öffentliche Momentaufnahme|data-source="public"|private-/)
  }
})

test('suspending the podium hides public looks without claiming that sharing was withdrawn',()=>{
  const rows=scores.map(s=>({...s,look:teamLook(1,false)}))
  const show=mine=>render(h(RankedResults,{board:{scores:rows,mine},distance:100,compare:()=>{},suspended:true}))
  const mine=show(rows[1])
  assert.match(mine,/data-source="local"/)
  assert.doesNotMatch(mine,/data-source="public"|Nur für dich|Öffentliche Momentaufnahme/)
  assert.match(mine,/Dein Look · Freigabe ungeprüft/)
  assert.doesNotMatch(show(),/data-source=|podium-visibility/)
})

test('the complete board keeps the 280th place, the exact next target and all rows reachable',()=>{
  const rows=Array.from({length:281},(_,i)=>({id:'private-'+i,name:'Run'+i,rank:i+1,ms:7000+i*10}))
  rows[280].ms=rows[279].ms+1 // The closest time is behind me, not my next target.
  const show=chosen=>render(h(RankedResults,{
    board:{scores:rows,mine:rows[279],total:281},distance:60,compare:()=>{},chosen,
    changes:new Map([[rows[279].id,3],[rows[278].id,-1]]),
  }))
  const html=show()
  assert.doesNotMatch(html,/ranking-match|Ziel #279/)
  assert.match(show(rows[278].id),/class="ranking-crown".*Bronzemedaille.*Direkter Zeitvergleich.*data-rank="4"/)
  assert.match(show(rows[278].id),/Run278.*Ziel #279.*Dein Rang <\/span><strong>#280<\/strong>/)
  assert.match(html,/3 Plätze gestiegen seit dem letzten Abruf/)
  assert.match(html,/1 Platz gefallen seit dem letzten Abruf/)
  assert.equal(html.match(/data-rank="/g)?.length,281)
  assert.doesNotMatch(html,/podium-visibility/)
  assert.match(html,/data-rank="281".*281 Runner/)
  assert.doesNotMatch(html,/Top 100|private-/)
  assert.match(show(rows[280].id),/1 ms vorn/)
  assert.doesNotMatch(show('expired'),/Ziel #279|Direkter Zeitvergleich/)
})

test('10,000 places keep a continuous range, the direct target and a distant comparison without mounting every row',()=>{
  const rows=Array.from({length:10000},(_,i)=>({id:'private-'+i,name:'Run'+(i+1),rank:i+1,ms:7000+i}))
  const show=chosen=>render(h(RankedResults,{
    board:{scores:rows,mine:rows[7999],total:rows.length},distance:60,compare:()=>{},chosen,
  }))
  const html=show()
  const mounted=[...html.matchAll(/data-rank="(\d+)"/g)].map(m=>Number(m[1]))
  assert.ok(mounted.length<150)
  assert.deepEqual(mounted.slice(0,4).sort((a,b)=>a-b),[1,2,3,4])
  assert.deepEqual(mounted.slice(-2),[9999,10000])
  assert.ok(mounted.includes(7999) && mounted.includes(8000))
  assert.doesNotMatch(html,/ranking-match|Ziel #7999/)
  assert.match(show(rows[7998].id),/Run7999.*Ziel #7999.*Dein Rang <\/span><strong>#8000<\/strong>/)
  assert.equal(new Set(mounted).size,mounted.length)
  assert.doesNotMatch(html,/Run5000|private-/)
  assert.match(show(rows[4999].id),/Run5000.*3,00 s zurück.*10000 Runner/)
  assert.match(show(rows[4998].id),/Run4999.*3,001 s zurück.*10000 Runner/)
})

test('returning from Profile without scroll state mounts the verified comparison button even far from my rank',()=>{
  const rows=Array.from({length:1000},(_,i)=>({id:'private-'+i,name:'Run'+(i+1),rank:i+1,ms:7000+i}))
  const mine=rows[279],session=new AbortController()
  const ticket=rankingSelection(session.signal,mine.id,60,rows[501].id)
  // Browser Back restores the route ticket, but the prior panel and
  // its scroll window were discarded when leaving the ranking menu.
  const show=()=>render(h(RankedResults,{
    board:{scores:rows,mine,total:rows.length},distance:60,compare:()=>{},closeComparison:()=>{},
    chosen:selectedRival(session.signal,mine.id,60,ticket),
  }))
  const html=show()
  assert.ok(html.includes('Vergleich schließen'))
  assert.equal(html.match(/Mit Run502 vergleichen" aria-pressed="true"/g)?.length??0,1)
  const places=[...html.matchAll(/data-rank="(\d+)"/g)].map(entry=>Number(entry[1]))
  assert.ok(places.includes(280)&&places.includes(502))
  assert.ok(places.length<150)
  assert.equal(new Set(places).size,places.length)
  session.abort()
  assert.doesNotMatch(show(),/Run502|Vergleich schließen/)
})

test('a resumed comparison mounts the confirmed opponent at its new place and drops unavailable choices',()=>{
  const rows=Array.from({length:1000},(_,i)=>({id:'private-'+i,name:'Run'+(i+1),rank:i+1,ms:7000+i}))
  const show=(mine=rows[279])=>render(h(RankedResults,{
    board:{scores:rows,mine,total:rows.length},distance:60,compare:()=>{},chosen:'private-501',
    returnOrigin:{first:467,last:531,offset:494*44},
  }))
  assert.match(show(),/data-rank="502".*Mit Run502 vergleichen" aria-pressed="true"/)
  // Only the selection is retained. The next verified response supplies
  // the current place, name and consent to display the runner.
  rows[501]={...rows[501],id:'replacement',name:'Replacement'}
  rows[794]={...rows[794],id:'private-501',name:'Updated'}
  const moved=show()
  assert.match(moved,/data-rank="795".*Mit Updated vergleichen" aria-pressed="true"/)
  assert.doesNotMatch(moved,/private-|Replacement|Run502/)
  assert.doesNotMatch(show(null),/Updated|Replacement|ranking-match|aria-pressed="true"/)
  rows[794]={...rows[794],id:'removed',name:'Withdrawn'}
  const withdrawn=show()
  assert.match(withdrawn,/nicht mehr verfügbar/)
  assert.doesNotMatch(withdrawn,/Updated|Replacement|Withdrawn|ranking-match|aria-pressed="true"/)
})

test('only consecutive confirmed placements from the same distance and sign-in can move',()=>{
  const auth=new AbortController()
  const moved=scores.map((s,i)=>({...s,rank:[2,1,3][i]}))
  const compare=(rows,distance=60,viewer='viewer',legacy=false)=>
    [...rankingMovement({scores:rows},distance,viewer,auth.signal,legacy)]
  assert.deepEqual(compare(scores),[])
  assert.deepEqual(compare(moved,50),[])
  assert.deepEqual(compare(moved),[['private-first',-1],['private-second',1]])
  assert.deepEqual(compare(moved),[])
  assert.deepEqual(compare([]),[])
  assert.deepEqual(compare(scores),[])
  assert.deepEqual(compare(moved,60,'other'),[])
  assert.deepEqual(compare(scores,60,'other',true),[])
  assert.deepEqual(compare(scores,60,'other'),[])
  assert.deepEqual([...rankingMovement({scores:moved},60,'other',new AbortController().signal)],[])
  auth.abort()
  assert.deepEqual(compare(moved,60,'other'),[])
  assert.deepEqual([...rankingMovement({scores:moved},60)],[])
})

test('movement respects the ranking contract and the ambiguous positions on 951',()=>{
  const session=new AbortController().signal
  const compare=(scores,legacy,total)=>[...rankingMovement({scores,total},100,'viewer',session,legacy)]
  const rows=Array.from({length:100},(_,i)=>({id:'s'+i,rank:i+1,name:'Run',ms:7000+i*10}))
  const changed=rows.map((row,i)=>({...row,id:rows[i^1].id}))
  rows[1].ms=rows[0].ms
  assert.deepEqual(compare(rows,true),[])
  const changes=new Map(compare(changed,true))
  for(const id of ['s0','s1','s98','s99'])assert.equal(changes.has(id),false)
  assert.equal(changes.get('s2'),-1)
  assert.deepEqual(compare(rows,false),[])
  assert.deepEqual(compare(changed,false,100),[])
})
