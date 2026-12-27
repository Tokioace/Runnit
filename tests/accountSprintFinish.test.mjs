import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import {StaticRouter} from 'react-router-dom'
import {ghostFinishMotion} from '../src/lib/ghostRunSummary.ts'

// Render the static finish with the real time, card and comparison components. Reject
// unexpected dependencies on either application transport during import.
const root=new URL('../src/',import.meta.url)
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(context.parentURL?.startsWith(root.href)&&specifier.startsWith('.')&&!/\.(css|tsx?)$/.test(specifier))
      specifier+=/\/(FinishBoard|ResultCard|Celebration|RaceCrest|LiveSprint|Runner)$/.test(specifier)?'.tsx':'.ts'
    return next(specifier,context)
  },
  load(url,context,next){
    if(!url.startsWith(root.href))return next(url,context)
    if(/\/(api|localClient|supabaseClient|pendingTrace|deviceCourses)\.ts$/.test(url))
      throw Error('Transport or preview storage imported by the finish')
    const module=source=>({format:'module',source,shortCircuit:true})
    if(url.endsWith('.css'))return module('')
    if(url.endsWith('.tsx'))return module(ts.transpileModule(readFileSync(new URL(url),'utf8').replaceAll('import.meta.env.MODE','"production"'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX},
    }).outputText)
    return next(url,context)
  },
})
const {default:Finish,CompareTraining}=await import('../src/components/race/AccountSprintFinish.tsx')
const {default:Duel}=await import('../src/components/race/AccountDuelFinish.tsx')
const {DuelSoloGoal}=await import('../src/street/ui/FinishBoard.tsx')
const {default:LiveSprint}=await import('../src/street/ui/LiveSprint.tsx')
const {default:Countdown}=await import('../src/components/race/RaceCountdown.tsx')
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
test('Solo, Ghost and 1v1 use static result art without reading or rendering a profile',t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const reads=[]
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem(key){reads.push(key);return null},
  }})
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous)
    else delete globalThis.localStorage
  })
  const css=readFileSync(new URL('../src/street/ui/finish.css',import.meta.url),'utf8')
  assert.match(css,/\.st-victory\s*\{[^}]*\/street\/finish\.webp/)
  assert.match(css,/\.st-chase\s*\{[^}]*\/street\/duel\.webp/)
  function check(component,props,victory){
    const html=render(props,component)
    assert.equal(html.match(/<header\b[^>]*class="(st-victory|st-chase)"/)?.[1],victory?'st-victory':'st-chase')
    assert.doesNotMatch(html,/st-finish-portrait|st-face\b|sr-crest\b|victory-runner|data-view=|<image\b|data:image|private-owner/)
  }
  for(const props of [{},{completeTrace:false},{interrupted:true}]){
    check(Finish,props,true)
    check(Finish,{...props,mode:'ghost',ghostMs:8100},true)
  }
  for(const time of [8011,8012,8013]){
    check(Finish,{mode:'ghost',ghostMs:time},time>8012)
    check(Duel,{opponent:'Rival',opponentMs:time},time>8012)
  }
  assert.equal(render({distance:75,opponent:'Rival',opponentMs:8100},Duel),'')
  assert.deepEqual(reads.filter(key=>/runner(Art)?"/.test(key)),[])
})
test('a saved Solo compares to the chosen training without a race verdict or a second runner',()=>{
  for(const distance of [50,60,100]){
    for(const [ms,comparisonMs,expected] of [
      [8010,8190,'GPS · 0,18 s unter 8,19 s'],
      [8010,8010,'Gleiche Messzeit wie im gewählten Lauf'],
      [8012,8011,'GPS · 1 ms über 8,011 s'],
      [8011,8012,'GPS · 1 ms unter 8,012 s'],
      [8011,8000,'GPS · 0,011 s über 8,000 s'],
    ]){
      const html=render({distance,ms,comparisonMs,savedToAccount:true})
      assert.ok(html.includes('class="st-gap">'+expected+'</span>'))
      assert.match(html,/Ohne Vergleichszeit vorbereiten/)
      assert.match(html,/Freies Solo/)
      assert.doesNotMatch(html,/st-race-pair|Sieg!|Niederlage|Gleichstand|Ghost/)
      if(ms%10)assert.match(html,/Im Ziel<\/h2><b>8,01[12] s/)
    }
  }
})
test('a pending Solo keeps the chosen target under the precise finish time without declaring a result',()=>{
  for(const [distance,ms,comparisonMs,own,target] of [
    [50,9014,9015,'9,014 s','9,015 s'],
    [60,9020,9015,'9,020 s','9,015 s'],
    [100,12560,12560,'12,56 s','12,56 s'],
    [100,12561,12560,'12,561 s','12,56 s'],
  ]){
    const props={distance,ms,comparisonMs}
    const confirmed=render({...props,savedToAccount:true})
    assert.ok(confirmed.includes('Im Ziel</h2><b>'+own+'</b>'))
    for(const state of [{saving:true},{comparisonPending:true}]){
      const html=render({...props,savedToAccount:false,...state})
      const verdict=html.match(/<div class="st-verdict"[^>]*>(.*?)<\/div>/)?.[1]
      assert.ok(verdict?.includes('<b>'+own+'</b><span class="st-pending-target"><span>Ziel '+target+
        '</span><span>Vergleich offen</span></span>'))
      assert.doesNotMatch(html,/st-gap|st-race-pair|data-confirmed-solo|Bestzeit|Sieg!|Niederlage|Gleichstand|Gleiche Messzeit|Ziel geschlagen/)
    }
  }
})
test('the pending target requires an eligible Solo with valid clocks and an unresolved account save',()=>{
  const props={ms:9014,comparisonMs:9015,savedToAccount:false}
  const invalid=[undefined,0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]
  for(const state of [{saving:true},{comparisonPending:true}]){
    for(const change of [{mode:'ghost',ghostMs:8004},{interrupted:true},{distance:75},
      {savedToAccount:true},{withoutSave:true},...invalid.map(ms=>({ms})),...invalid.map(comparisonMs=>({comparisonMs}))]){
      assert.doesNotMatch(render({...props,...state,...change}),/st-pending-target|Vergleich offen/)
    }
  }
  assert.doesNotMatch(render(props),/st-pending-target|Vergleich offen|st-gap/)
  const confirmed=render({...props,savedToAccount:true})
  assert.doesNotMatch(confirmed,/st-pending-target|Vergleich offen/)
  assert.match(confirmed,/GPS · 1 ms unter 9,015 s/)
})
test('opting out of saving still allows a local comparison with a complete trace',()=>{
  const local={comparisonMs:8900,savedToAccount:false,withoutSave:true}
  assert.match(render(local),/GPS · 0,888 s unter 8,900 s/)
  for(const change of [{interrupted:true},{completeTrace:false},{saving:true},{mode:'ghost'}])
    assert.doesNotMatch(render({...local,...change}),/class="st-gap"/)
})
test('only an uninterrupted, confirmed Solo gets this comparison when saving',()=>{
  for(const change of [{interrupted:true},{savedToAccount:false},{saving:true},{mode:'ghost'},
    {comparisonMs:0},{comparisonMs:1.5},{comparisonMs:NaN},{comparisonMs:Infinity}])
    assert.doesNotMatch(render({comparisonMs:8900,savedToAccount:true,...change}),/class="st-gap"/)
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
test('first confirmed Solo and the next reference agree before any earlier run is selected',()=>{
  for(const distance of [50,60,100]){
    for(const [ms,shown] of [[7159,'7,159 s'],[7160,'7,16 s'],[9999,'9,999 s'],[10001,'10,001 s']]){
      const html=render({distance,ms,savedToAccount:true})
      const link=render({distance,ms,selectSolo:()=>{}},CompareTraining)
      assert.match(html,/data-confirmed-solo="true"/)
      assert.match(html,/aria-description="Ohne Vergleichszeit vorbereiten"[^>]*>.*Freies Solo/)
      assert.doesNotMatch(html,/Nochmal/)
      assert.ok(html.includes('Im Ziel</h2><b>'+shown+'</b>'))
      assert.ok(link.includes('<strong>'+shown+'</strong>'))
      assert.doesNotMatch(html,/class="st-gap"/)
    }
  }
})
test('confirmed Solo points to the monthly cup on the same DNA link without awarding progress',()=>{
  for(const distance of [50,60,100]){
    const html=render({distance,savedToAccount:true})
    assert.equal(html.match(/<a\b/g)?.length,1)
    assert.ok(html.includes('href="/dna?distance='+distance+'"'))
    assert.match(html,/class="st-finish-cup" aria-hidden="true"/)
    assert.match(html,/Monats<wbr\/>pokal<span class="sr-only"> ansehen · Runner DNA<\/span>/)
    assert.match(html,/25,2 km\/h/)
    assert.match(html,/Schritte<\/small>48/)
    assert.doesNotMatch(html,/finish-helix|von 3 Tagen|gewonnen|XP|Rangliste|private-owner/)
  }
})
test('unconfirmed, pending, interrupted and Ghost finishes keep the standard DNA link',()=>{
  for(const props of [{savedToAccount:false},{saving:true},{interrupted:true},{mode:'ghost'},{mode:'ghost',ghostMs:8100}]){
    const html=render({savedToAccount:true,...props})
    assert.ok(html.includes('href="/dna?distance=60"'))
    assert.match(html,/finish-helix\.webp/)
    assert.doesNotMatch(html,/st-finish-cup|Monatspokal/)
  }
})
test('the Solo countdown shows a private target without turning it into a Ghost or duel',t=>{
  t.mock.method(console,'error',warning=>assert.match(warning,/useLayoutEffect does nothing on the server/))
  const countdown=props=>renderToStaticMarkup(h(Countdown,{mode:'ghost',sprintMode:'solo',runnerId:'private-owner',
    startsAt:Date.now()+10000,targetDistanceM:50,wakeStatus:'idle',soundEnabled:false,comparisonMs:8123,...props}))
  const solo=countdown({})
  assert.match(solo,/class="st-solo-reference">Vergleich · <strong>8,123 s<\/strong>/)
  assert.doesNotMatch(solo,/st-start-pair|Dein Ghost|1V1 LIVE/)
  const ghost=countdown({sprintMode:'ghost',ghostTimeMs:8124})
  assert.match(ghost,/8,124 s/)
  for(const html of [ghost,countdown({mode:'duel'}),countdown({ghostTimeMs:8124}),countdown({comparisonMs:undefined})])
    assert.doesNotMatch(html,/st-solo-reference|8,123 s/)
})
test('a Solo comparison keeps the exact target separate from the moving clock and has no second runner',()=>{
  const live=props=>renderToStaticMarkup(h(LiveSprint,{mode:'SOLO',target:50,elapsedMs:6234,
    gps:null,speedPeak:null,steps:null,comparisonMs:8123,...props}))
  for(const target of [50,60,100]){
    const html=live({target})
    assert.match(html,/class="st-solo-reference">Vergleich · <strong>8,123 s<\/strong>/)
    assert.match(html,/aria-label="Laufzeit">0:06,23</)
    assert.doesNotMatch(html,/Ghost|st-sprint-versus|data-ghost="true"|s vorn|s zurück|Gleichauf/)
  }
  for(const mode of ['GHOST','1V1 DUELL'])
    assert.doesNotMatch(live({mode}),/st-solo-reference|8,123 s/)
  for(const comparisonMs of [undefined,0,-1,1.5,NaN,Infinity])
    assert.doesNotMatch(live({comparisonMs}),/st-solo-reference/)
})
test('a confirmed training links back to the same Solo distance without encoding the time or account in the URL',()=>{
  const link=props=>render({distance:100,ms:15123,selectSolo:()=>{},guardExit:()=>{},...props},CompareTraining)
  for(const distance of [50,60,100]){
    const html=link({distance})
    assert.match(html,/<a [^>]*class="[^"]*st-repeat-solo[^"]*"/)
    assert.ok(html.includes('href="/races?mode=solo&amp;distance='+distance+'"'))
    assert.ok(html.includes('Nächstes Solo · '+distance+' m</small>Zeit übernehmen'))
    assert.match(html,/15,123 s/)
    assert.doesNotMatch(html,/private-owner/)
  }
  assert.doesNotMatch(link({selectSolo:undefined}),/<a\b/)
  assert.doesNotMatch(link({distance:75}),/<a\b/)
  for(const ms of [undefined,null,0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])
    assert.doesNotMatch(link({ms}),/<a\b/)
})
test('a confirmed rematch can keep the original target or take the new measurement',()=>{
  for(const distance of [50,60,100]){
    for(const [comparisonMs,ms,previous,latest] of [
      [8011,8012,'8,011 s','8,012 s'],[8012,8011,'8,012 s','8,011 s'],[15001,12340,'15,001 s','12,34 s']
    ]){
      const choices=[]
      const props={distance,ms,comparisonMs,guardExit:e=>{if(e.blocked)e.preventDefault()},
        selectSolo:(_,d,time)=>choices.push([d,time])}
      const html=render(props,CompareTraining)
      assert.equal(html.match(/<a\b/g)?.length,2)
      assert.ok(html.includes('Nächstes Solo über '+distance+' m'))
      assert.ok(html.includes('<span>Ziel behalten</span><strong>'+previous+'</strong>'))
      assert.ok(html.includes('<span>Letzte Zeit</span><strong>'+latest+'</strong>'))
      const links=CompareTraining(props).props.children.filter(child=>child.props.onClick)
      assert.deepEqual(links.map(link=>link.props['aria-label']),[
        'Ziel behalten '+previous+' für das nächste Solo über '+distance+' m',
        'Letzte Zeit '+latest+' als Ziel für das nächste Solo über '+distance+' m',
      ])
      for(const link of links){
        assert.equal(link.props.to,'/races?mode=solo&distance='+distance)
        link.props.onClick({blocked:true,preventDefault(){this.defaultPrevented=true}})
        link.props.onClick({defaultPrevented:false})
      }
      assert.deepEqual(choices,[[distance,comparisonMs],[distance,ms]])
    }
  }
})
test('a tie or an invalid previous target leaves only the new measurement',()=>{
  for(const comparisonMs of [8012,0,-1,1.5,NaN,Infinity,undefined]){
    const html=render({comparisonMs,ms:8012,selectSolo:()=>{}},CompareTraining)
    assert.equal(html.match(/<a\b/g)?.length,1)
    assert.match(html,/Zeit übernehmen.*8,012 s/)
    assert.doesNotMatch(html,/st-next-solo|Ziel behalten|Letzte Zeit/)
  }
})
test('the pinned Ghost keeps its exact training time while the moving clock stays in centiseconds',()=>{
  for(const [timeMs,label] of [[8120,'8,12 s'],[8123,'8,123 s'],[8124,'8,124 s']]){
    const rival={timeMs,points:[{ms:0,m:0},{ms:timeMs,m:50}]}
    const html=renderToStaticMarkup(h(LiveSprint,{mode:'GHOST',target:50,elapsedMs:6234,
      gps:null,speedPeak:null,steps:null,rival,deltaSeconds:1,comparisonMs:8999}))
    assert.ok(html.includes('Ghost · '+label))
    assert.doesNotMatch(html,/st-solo-reference|8,999 s/)
    assert.ok(html.includes('0:06,23'))
    assert.ok(!html.includes('s vorn')&&!html.includes('s zurück'))
  }
})
test('only confirmed private Ghost finishes carry the exact measurement to the next Solo',()=>{
  for(const [ms,ghostMs,own,rival,gap] of [
    [8011,8122,'8,011 s','8,122 s','0,111 s Vorsprung'],
    [8011,9122,'8,011 s','9,122 s','1,111 s Vorsprung'],
    [9122,8011,'9,122 s','8,011 s','1,111 s Rückstand'],
    [8000,8011,'8,00 s','8,011 s','0,011 s Vorsprung'],
    [8011,8011,'8,011 s','8,011 s','Auf die Millisekunde gleich']
  ]){
    const props={mode:'ghost',ms,ghostMs,savedToAccount:true,privateGhost:true}
    const html=render(props)
    assert.ok(html.includes('</h2><b>'+own+'</b>'))
    assert.ok(html.includes('<b>'+rival+'</b>')&&html.includes(gap))
    assert.match(html,/Nochmal/)
    assert.doesNotMatch(html,/data-confirmed-solo|Freies Solo/)
    assert.ok(render({ms,selectSolo:()=>{}},CompareTraining).includes('<strong>'+own+'</strong>'))
  }
  for(const change of [{privateGhost:false},{savedToAccount:false},{saving:true},{interrupted:true}]){
    const html=render({mode:'ghost',ms:8011,ghostMs:9122,savedToAccount:true,privateGhost:true,...change})
    assert.ok(html.includes('</h2><b>8,01 s</b>'))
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
      assert.equal(html.match(/class="st-split"/g)?.length,2)
      assert.doesNotMatch(html,/st-face\b|data-view="head"|sr-crest\b/)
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

test('retired duel cannot show a podium, result card, metrics or time',()=>{
  const html=render({distance:75,ms:8001,opponent:'Rival',opponentMs:8100},Duel)
  assert.equal(html,'')
  const blank=render({distance:60,opponent:'Rival',opponentMs:8100,peakMps:Infinity,steps:0.5},Duel)
  assert.doesNotMatch(blank,/km\/h|Schritte|NaN|Infinity/)
})

test('private rematch replaces the map action only on an active sprint with a verified contact',()=>{
  for(const distance of [50,60,100,75]){
    const html=render({distance,ms:8200,opponentMs:8200,opponent:'Wave',onRematch:()=>{}},Duel)
    if(distance===75){
      assert.equal(html,'')
    }else{
      assert.ok(html.includes('Revanche mit Wave über '+distance+' m planen'))
      assert.match(html,/Karte teilen/)
      assert.doesNotMatch(html,/Zur Karte|plan=|peer=|rematch=/)
    }
  }
})

test('a confirmed duel can supply only my exact measurement to a new Solo',()=>{
  assert.equal(typeof DuelSoloGoal,'function')
  const calls=[]
  const selectSolo=(_,distance,ms)=>calls.push([distance,ms])
  for(const distance of [50,60,100]){
    const props={distance,selectSolo,ms:8012,opponentMs:6900,opponent:'OtherRunner'}
    const html=render(props,DuelSoloGoal)
    assert.ok(html.includes('href="/races?mode=solo&amp;distance='+distance+'"'))
    assert.match(html,/<strong>8,012 s<\/strong>/)
    assert.doesNotMatch(html,/6900|6,90|OtherRunner|private-owner|8012|duelId/)
    const entry=DuelSoloGoal(props).props
    assert.equal(entry.replace,false)
    assert.equal(entry.state,undefined)
    const live=DuelSoloGoal({...props,replace:true}).props
    assert.equal(live.replace,true)
    assert.equal(live.to,entry.to)
    assert.equal(live.state,undefined)
    entry.onClick({})
    assert.deepEqual(calls.pop(),[distance,8012])
  }
  for(const ms of [0,NaN,-1,1234.5,Infinity,Number.MAX_SAFE_INTEGER+1]){
    assert.equal(render({ms,selectSolo},DuelSoloGoal),'')
  }
  assert.equal(render({distance:75,selectSolo},DuelSoloGoal),'')
  assert.equal(render({},DuelSoloGoal),'')
})
