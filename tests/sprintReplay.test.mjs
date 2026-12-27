import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { preciseDuelFinish } from '../src/lib/raceTimeDisplay.ts'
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
const {default:Replay,comparisonLabel}=await import('../src/street/ui/SprintReplay.tsx')
const {default:PairLane,replayRival}=await import('../src/street/ui/PairLane.tsx')
const {replayComparison}=await import('../src/street/motion/replayComparison.ts')
const {replaySplits,sectionTimes,pairedSections,strongestGain}=await import('../src/street/motion/replaySections.ts')
const {teamLook,teamModel,initialLook,choices,saveLook,getLook}=await import('../src/street/motion/settings.ts')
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

test('course jumps use distance, the first arrival at a hold and the recorded finish',t=>{
  const route={mode:'route',path:[[0,0],[.001,0]],distance:111.2,ms:60000,
    points:[{ms:0,m:0},{ms:8000,m:27.8},{ms:15000,m:27.8},{ms:35000,m:83.4},{ms:60000,m:111.2}]}
  const html=render(t,route)
  assert.match(html,/Zur Streckenposition springen/)
  for(const [label,clock] of [['Start','0:00,00'],['25 %','0:08,00'],['50 %','0:25,00'],['75 %','0:35,00'],['Ziel','1:00,00']])
    assert.ok(html.includes(clock+'">'+label+'</button>'))
  for(const bad of [{ms:61000},{distance:112},{points:route.points.slice(1)},
    {points:route.points.slice(0,-1)},{points},{points:route.points.map((p,i)=>i===2?{...p,ms:8000}:p)}])
    assert.doesNotMatch(render(t,{...route,...bad}),/Zur Streckenposition springen/)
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

const opponent={
  timeMs:8200,
  points:[[0,0],[1000,4],[2500,15],[4500,30],[6400,45],[8200,60]].map(([ms,m])=>({ms,m})),
}

test('the finish shortcut distinguishes the jump at quarter speed from a tempo change',t=>{
  for(const mode of ['solo','ghost','duel']){
    const paired=mode!=='solo'
    const html=render(t,{mode,ghost:paired?opponent:undefined})
    const finish=html.match(/<button[^>]*aria-label="Zielsprint in Zeitlupe"[^>]*>.*?<\/button>/)?.[0]
    assert.ok(finish?.includes('>Ziel<small>0,25×</small>'))
    const crossing=paired?'ersten Zieleinlauf':'Zieleinlauf'
    assert.ok(finish.includes('aria-description="Springt 1,5 Sekunden vor den '+crossing+' und spielt mit Vierteltempo ab."'))
    assert.match(html,/aria-label="Wiedergabetempo"/)
  }
})

test('both runners remain exactly as selected, even with matching models and palettes',()=>{
  for(const id of [0,1]){
    for(const accent of choices.accent.keys())for(const fabric of choices.fabric.keys()){
      const own=Object.freeze({...teamLook(id,false),accent,fabric,skin:5,tint:4,accessory:7})
      for(const shared of [own,teamLook(1-id,false),{...initialLook,top:8,hair:5,accessory:1}]){
        Object.freeze(shared)
        assert.equal(replayRival('duel',own,shared),shared)
        assert.equal(replayRival('ghost',own,shared),own)
        assert.equal(replayRival('ghost',own,shared,true),shared)
      }
      assert.equal(replayRival('duel',own),undefined)
      assert.equal(replayRival('ghost',own),own)
    }
  }
})

test('only a personal Ghost with a runner gets the ice filter in either replay view',t=>{
  t.mock.method(console,'error',warning=>assert.match(warning,/useLayoutEffect does nothing on the server/))
  const own={timeMs:7500,points}
  const pair=replayComparison(60,own,opponent)
  const standard=teamLook(0,false)
  const custom={...teamLook(1,false),skin:1,tint:4,accessory:7}
  for(const expanded of [false,true]){
    const draw=props=>renderToStaticMarkup(h(PairLane,{mode:'ghost',pair,frame:pair.at(4000),elapsed:4000,
      distance:60,ownMs:own.timeMs,rivalMs:opponent.timeMs,expanded,...props}))
    for(const props of [{outfit:standard},{outfit:custom,externalGhost:false,rivalLook:standard}]){
      const html=draw(props)
      assert.equal(html.match(/data-ice="true"/g)?.length,1)
      assert.equal(html.match(/<feColorMatrix\b/g)?.length,1)
      const [ghost,self]=html.split('data-side="rival"')[1].split('data-side="own"')
      assert.match(ghost,!expanded&&props.outfit===standard?/class="st-compact-runner"/:/class="st-replay-runner"/)
      assert.doesNotMatch(self,/data-ice|<feColorMatrix\b/)
    }
    // A shared look can even match the viewer's. Identity comes from the race mode.
    for(const rivalLook of [undefined,standard,custom]){
      for(const props of [{mode:'duel',outfit:standard},{externalGhost:true,outfit:standard},{outfit:undefined}]){
        assert.doesNotMatch(draw({...props,rivalLook}),/data-ice|<feColorMatrix\b/)
      }
    }
  }
})

test('an unshared look gets only a disclosed timing marker without a substitute avatar',t=>{
  const privateLane=render(t,{mode:'duel',ghost:opponent})
  assert.match(privateLane,/data-side="rival" data-private="true"/)
  assert.match(privateLane,/Look des Rivalen privat/)
  const anonymous=privateLane.split('data-side="rival"')[1].split('data-side="own"')[0]
  assert.match(anonymous,/st-profile-marker/)
  assert.doesNotMatch(anonymous,/<canvas|<img|class="stride"|st-replay-ground/)
  const custom={...teamLook(1,false),skin:1,tint:4,accessory:7}
  for(const opened of [false,true]){
    const html=render(t,{mode:'duel',ghost:opponent,rivalLook:custom,onGhostClose:opened?()=>{}:undefined})
    assert.doesNotMatch(html,/data-private|Look des Rivalen privat|zoe-1.webp/)
    assert.equal(html.match(/<canvas /g)?.length,opened?2:1)
    assert.equal(html.match(/class="st-replay-ground"[^>]*><i><\/i><i><\/i><i><\/i><\/div><canvas /g)?.length,opened?2:1)
    assert.equal(html.includes('data-mini="true"'),!opened)
    assert.match(html,/data-side="rival".*?st-replay-runner/)
  }
})

test('only live mesh candidates in a pair request ground projections in compact mode',t=>{
  const custom={...teamLook(1,false),skin:1,tint:4,accessory:7}
  const duel=render(t,{mode:'duel',ghost:opponent,rivalLook:custom})
  assert.match(duel,/class="st-replay-ground" data-mini="true"/)
  assert.doesNotMatch(duel,/st-replay-marks/)
  assert.doesNotMatch(render(t,{mode:'duel',ghost:opponent,rivalLook:teamLook(1,false)}),/st-replay-ground/)
  assert.doesNotMatch(render(t,{mode:'solo'}),/st-replay-ground/)
})

test('a lost duel check and fresh comparison mount paused at the same local timestamp',t=>{
  const ownTime={current:5250}
  for(const ghost of [undefined,opponent]){
    const html=render(t,{mode:'duel',ghost,ownTime})
    sharedClock(html,ghost?8200:7500)
    assert.match(html,/aria-label="Zeit im Replay"[^>]*value="5250"/)
    assert.match(html,/aria-label="Replay starten"/)
    assert.doesNotMatch(html,/aria-label="Pause"|aria-label="Replay schließen"/)
    assert.equal(html.includes('data-side="rival"'),!!ghost)
  }
})

test('the last tenth stays selectable until the actual sprint finish, including after sharing ends',t=>{
  for(const distance of [50,60,100]){
    const trace=timeMs=>({timeMs,points:Array.from({length:21},(_,i)=>({ms:timeMs*i/20,m:distance*i/20}))})
    for(const ghost of [trace(12500),undefined]){
      const draw=current=>render(t,{mode:'duel',distance,ms:12000,points:trace(12000).points,ghost,ownTime:{current}})
      const lane=html=>html.match(/<input[^>]*aria-label="Streckenposition im Replay"[^>]*>/)[0]
      const before=draw(11999),finish=draw(12000)
      assert.equal(before.includes('data-side="rival"'),!!ghost)
      assert.ok(lane(before).includes('unter '+distance+' m'))
      assert.ok(lane(before).includes('value="'+(distance-.1)+'"'))
      assert.ok(lane(finish).includes('value="'+distance+'"'))
      if(!ghost){
        assert.ok(before.includes(' · &lt;'+distance+' m'))
        assert.ok(before.includes('aria-valuetext="12,00 s · unter '+distance+' m"'))
        assert.ok(finish.includes('aria-valuetext="12,00 s · '+distance+',0 m"'))
      }
    }
  }
})

test('a duel cannot carry set time or the later rival finish into the local player or other modes',t=>{
  for(const [current,expected] of [[-780,0],[8200,7500],[NaN,0],[Infinity,0],[4000,4000]]){
    for(const mode of ['duel','ghost','solo']){
      const html=render(t,{mode,ownTime:{current}})
      const slider=html.match(/<input[^>]*aria-label="Zeit im Replay"[^>]*>/)[0]
      assert.ok(slider.includes('value="'+(mode==='duel'?expected:0)+'"'))
      assert.doesNotMatch(html,/data-side="rival"|Rivale/)
    }
  }
})

function sharedClock(html,ms){
  const sliders=html.match(/<input\b[^>]*aria-label="Zeit im Replay"[^>]*>/g)??[]
  assert.equal(sliders.length,1)
  assert.ok(sliders[0].includes('max="'+ms+'"'))
  assert.equal(html.match(/aria-label="Streckenposition im Replay"/g)?.length,1)
}

for(const [mode,label] of [['ghost','Ghost'],['duel','Rivale']]){
  test(mode+' renders both traces from GO until the later finish, keeping the runner’s splits',t=>{
    const mine={timeMs:7500,points}
    for(const [run,ghost,half,finish] of [[mine,opponent,'4,00','7,50'],[opponent,mine,'4,50','8,20']]){
      const html=render(t,{mode,ms:run.timeMs,points:run.points,ghost})
      sharedClock(html,8200)
      assert.equal(html.match(/class="st-pair-row"/g)?.length,2)
      assert.ok(html.includes('aria-valuetext="Du 0,0 m, '+label+' 0,0 m"'))
      assert.ok(html.includes('aria-valuetext="0,00 s · Gleichauf"'))
      assert.ok(html.includes('<small>30 m</small><span>'+half+' s</span>'))
      assert.ok(html.includes('<small>60 m</small><span>'+finish+' s</span>'))
    }
  })
}

test('the live lead agrees with both lane readouts in either direction without rounding the tracks',t=>{
  const elapsed=5250
  const log=t.mock.method(console,'error',warning=>assert.match(warning,/useLayoutEffect does nothing on the server/))
  for(const distance of [50,60,100]){
    const timeMs=distance*100+3000
    function run(m){
      const points=[{ms:0,m:0},{ms:2500,m:12},{ms:elapsed,m}]
      for(let ms=elapsed+1000;ms<timeMs;ms+=1000)
        points.push({ms,m:m+(distance-m)*(ms-elapsed)/(timeMs-elapsed)})
      return {timeMs,points:[...points,{ms:timeMs,m:distance}]}
    }
    for(const [ahead,behind,lead] of [[28.36,23.74,'4,7'],[28.34,23.66,'4,6']]){
      for(const [mode,label] of [['duel','Rivale'],['ghost','Ghost']]){
        for(const [mine,theirs] of [[ahead,behind],[behind,ahead]]){
          const pair=replayComparison(distance,run(mine),run(theirs))
          const frame=pair.at(elapsed)
          const html=renderToStaticMarkup(h(PairLane,{mode,pair,frame,elapsed,expanded:false,
            distance,ownMs:timeMs,rivalMs:timeMs}))
          for(const value of [mine,theirs])assert.ok(html.includes('<b>'+value.toFixed(1).replace('.',',')+' m</b>'))
          assert.equal(comparisonLabel(pair,frame,elapsed,label),(mine>theirs?'Du':label)+' +'+lead+' m')
          assert.equal(frame.gapM,ahead-behind)
          assert.equal(frame.ownM,mine)
          assert.equal(frame.rivalM,theirs)
        }
      }
    }
  }
  log.mock.restore()
})

test('the first arrival retains a moving distance gap until both lanes finish',()=>{
  const fast={timeMs:7500,points}
  for(const label of ['Ghost','Rivale']){
    for(const [a,b] of [[fast,opponent],[opponent,fast]]){
      const pair=replayComparison(60,a,b)
      const winner=a===fast?'Du':label
      for(const t of [7500,7800,8000]){
        const frame=pair.at(t)
        assert.ok(frame.gapM>.1)
        assert.equal(comparisonLabel(pair,frame,t,label),winner+' +'+frame.gapM.toFixed(1).replace('.',',')+' m')
      }
      assert.equal(comparisonLabel(pair,pair.at(8200),8200,label),winner+' +700 ms')
    }
    const tie=replayComparison(60,fast,fast)
    assert.equal(comparisonLabel(tie,tie.at(7500),7500,label),'Zeitgleich')
  }
})

test('the first arrival fixes both the winner and the stadium while the other lane closes proportionally',t=>{
  t.mock.method(console,'error',warning=>assert.match(warning,/useLayoutEffect does nothing on the server/))
  const first={timeMs:7500,points}
  const close={timeMs:7502,points:[...points.slice(0,-1),{ms:7502,m:60}]}
  for(const mode of ['ghost','duel'])for(const last of [opponent,close,first]){
    for(const [own,ghost] of [[first,last],[last,first]]){
      const pair=replayComparison(60,own,ghost)
      const draw=elapsed=>{
        const html=renderToStaticMarkup(h(PairLane,{mode,pair,frame:pair.at(elapsed),elapsed,
          expanded:false,outfit:teamLook(0,false),distance:60,ownMs:own.timeMs,rivalMs:ghost.timeMs}))
        const values=Array.from(html.matchAll(/class="st-(?:stadium|pacer)"[^>]*transform:translateX\(([^%]+)%\)/g),m=>Number(m[1]))
        assert.equal(values.length,3)
        assert.ok(values.every(Number.isFinite))
        const [stadium,rivalX,ownX]=values
        return own===first?[stadium,ownX,rivalX]:[stadium,rivalX,ownX]
      }
      const start=draw(7500),[stadium,line,behind]=start
      const before=draw(7499.999)
      assert.ok(before.every((x,i)=>Math.abs(x-start[i])<.001))
      if(last===first)assert.equal(line,behind)
      else assert.ok(line>behind)
      const mid=(7500+last.timeMs)/2
      for(const elapsed of [mid,mid,last.timeMs,mid,7500]){
        const [background,winner,trailer]=draw(elapsed)
        assert.equal(background,stadium)
        assert.equal(winner,line)
        const fraction=pair.finishGapM?pair.at(elapsed).gapM/pair.finishGapM:0
        assert.ok(Math.abs((line-trailer)-(line-behind)*fraction)<1e-9)
      }
    }
  }
})

test('a shared camera relaxes at ties and locks both lane scales on the first finish',t=>{
  t.mock.method(console,'error',warning=>assert.match(warning,/useLayoutEffect does nothing on the server/))
  const fast={timeMs:7500,points}
  for(const mode of ['duel','ghost'])for(const [own,rival] of [[fast,opponent],[opponent,fast],[fast,fast]]){
    const pair=replayComparison(60,own,rival)
    for(const elapsed of [0,1800,4900,7499,7500,7900,8200]){
      const frame=pair.at(elapsed)
      const html=renderToStaticMarkup(h(PairLane,{mode,pair,frame,elapsed,expanded:true,
        distance:60,outfit:teamLook(0,false),rivalLook:teamLook(1,false),ownMs:own.timeMs,rivalMs:rival.timeMs}))
      assert.equal(html.match(/class="st-stadium"/g)?.length,1)
      const zoom=Number(html.match(/--pair-zoom:([0-9.]+)/)?.[1])
      const anchors=[...html.matchAll(/translateX\(([^%]+)%\) scale\(var\(--pair-zoom\)\)/g)].map(m=>Number(m[1]))
      assert.equal(anchors.length,2)
      assert.ok(zoom>=1&&zoom<=1.17)
      if(frame.ownM===frame.rivalM){
        assert.equal(anchors[0],anchors[1])
        assert.equal(zoom,1)
      }
      if(elapsed>=7499)assert.equal(zoom,1)
      if(elapsed===1800&&own!==rival)assert.ok(zoom>1)
    }
  }
})

test('GPS reversal after the first finish holds the stride with the illustration but keeps measured labels',t=>{
  t.mock.method(console,'error',warning=>assert.match(warning,/useLayoutEffect does nothing on the server/))
  const run=(...rows)=>({timeMs:rows.at(-1)[0],points:rows.map(([ms,m])=>({ms,m}))})
  const fast=run([0,0],[2000,10],[4000,28],[6000,46],[6500,50])
  const late=run([0,0],[2000,12],[4000,28],[6000,49],[6500,46],[6750,45],[7000,48],[8000,50])
  for(const [a,b] of [[fast,late],[late,fast]]){
    const pair=replayComparison(50,a,b)
    const draw=elapsed=>{
      const html=renderToStaticMarkup(h(PairLane,{mode:'ghost',pair,frame:pair.at(elapsed),elapsed,
        expanded:false,outfit:teamLook(0,false),distance:50,ownMs:a.timeMs,rivalMs:b.timeMs}))
      const poses=Array.from(html.matchAll(/class="st-compact-runner"[^>]*><img [^>]*style="([^"]+)"/g),m=>m[1])
      assert.equal(poses.length,2)
      if(elapsed===6750)assert.match(html,/45,0 m/)
      return poses
    }
    const before=draw(6500)
    assert.deepEqual(draw(6750),before)
    assert.notDeepEqual(draw(7000),before)
    assert.deepEqual(draw(6750),before)
  }
})

test('a photo finish keeps each finish split distinct and only the first runner at the line',t=>{
  const run=timeMs=>({timeMs,points:[...points.slice(0,-1),{ms:timeMs,m:60}]})
  const first=run(7501),last=run(7504)
  for(const [mode,label] of [['ghost','Ghost'],['duel','Rivale']]){
    for(const [own,ghost] of [[first,last],[last,first]]){
      const html=render(t,{mode,ms:own.timeMs,points:own.points,ghost})
      const finish=own===first?'7,501':'7,504'
      assert.ok(html.includes('<small>60 m</small><span>'+finish+' s</span>'))
      const pair=replayComparison(60,own,ghost)
      const log=t.mock.method(console,'error',warning=>assert.match(warning,/useLayoutEffect does nothing on the server/))
      const draw=elapsed=>renderToStaticMarkup(h(PairLane,{mode,pair,frame:pair.at(elapsed),elapsed,
        expanded:false,outfit:teamLook(0,false),distance:60,ownMs:own.timeMs,rivalMs:ghost.timeMs}))
      const winner=own===first?'Du':label
      const describe=t=>comparisonLabel(pair,pair.at(t),t,label)
      assert.equal(describe(7501),winner+' im Ziel')
      assert.equal(describe(7503),winner+' im Ziel')
      assert.equal(describe(7504),winner+' +3 ms')
      assert.equal(describe(7502),winner+' im Ziel')
      const line=draw(first.timeMs)
      assert.equal(line.match(/<small[^>]*>Im Ziel<\/small>/g)?.length,1)
      assert.match(line,/<b>7,501 s<\/b>/)
      assert.match(line,/&lt;60 m/)
      const ownPosition=own===first?'60,0 m':'unter 60 m'
      const rivalPosition=ghost===first?'60,0 m':'unter 60 m'
      assert.ok(line.includes('aria-valuetext="Du '+ownPosition+', '+label+' '+rivalPosition+'"'))
      const end=draw(last.timeMs)
      assert.equal(end.match(/<small[^>]*>Im Ziel<\/small>/g)?.length,2)
      assert.match(end,/<b>7,504 s<\/b>/)
      assert.doesNotMatch(end,/unter 60 m|&lt;60 m/)
      log.mock.restore()
    }
  }
})

test('solo ignores an opponent and a finish time alone cannot supply a second lane',t=>{
  for(const props of [{mode:'solo',ghost:opponent},{mode:'duel',ghost:{timeMs:8200}}]){
    const html=render(t,props)
    sharedClock(html,7500)
    assert.doesNotMatch(html,/st-pair-row|Gleichauf|Rivale|Ghost/)
    assert.match(html,/aria-valuetext="0,00 s · 0,0 m"/)
  }
})

test('both average speeds stay visible through a chase and a simultaneous pace increase',t=>{
  const log=t.mock.method(console,'error',warning=>assert.match(warning,/useLayoutEffect does nothing on the server/))
  const run=meters=>({timeMs:8000,points:meters.map((m,i)=>({ms:[0,500,1000,1500,2000,2500,3000,5000,7000,8000][i],m}))})
  const fast=run([0,1,2,3,6,10,14,30,46,50])
  const ahead=run([0,4,6,8,10,12,14,30,46,50])
  for(const mode of ['duel','ghost']){
    for(const mine of [true,false]){
      const pair=replayComparison(50,mine?fast:ahead,mine?ahead:fast)
      function draw(elapsed){
        return renderToStaticMarkup(h(PairLane,{mode,pair,frame:pair.at(elapsed),elapsed,
          expanded:false,outfit:teamLook(0,false),distance:50,ownMs:8000,rivalMs:8000}))
      }
      const chase=draw(2500)
      assert.match(chase,/Ø 7,0 m\/s/)
      assert.match(chase,/Ø 4,0 m\/s/)
      assert.match(chase,mine?/Holst auf.* und legst zu/:/Holt auf.* und legt zu/)
      assert.equal(chase.match(/class="st-pair-cue"/g)?.length,1)
      assert.doesNotMatch(draw(3000),/Holst auf|Holt auf/)
      assert.match(draw(3000),mine?/Legst zu/:/Legt zu/)
      assert.doesNotMatch(draw(5000),/st-pair-cue| m\/s/)
      assert.doesNotMatch(draw(8000),/st-pair-cue| m\/s/)
      assert.equal(draw(8000).match(/<small[^>]*>Im Ziel<\/small>/g)?.length,2)
    }
  }
  log.mock.restore()
})

test('profile replay never substitutes a drawing or a default kit while the actual mesh loads',t=>{
  const saved=new Map()
  const localStorage={getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)}
  for(const [key,value] of Object.entries({localStorage,window:new EventTarget()})){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>previous?Object.defineProperty(globalThis,key,previous):delete globalThis[key])
  }
  for(const model of [0,1])for(const accessory of [0,6,7])for(const modular of [true,false]){
    const outfit={...teamLook(model,false),accessory,accent:model?1:3,...modular?{top:8,legs:7}:{}}
    assert.ok(saveLook('private-owner',outfit))
    for(const mode of ['solo','ghost','duel']){
      for(const opened of [false,true,false]){
        const html=render(t,{mode,ghost:opponent,rivalLook:outfit,onGhostClose:opened?()=>{}:undefined})
        const lanes=mode==='solo'?1:2
        assert.equal(html.match(/<canvas /g)?.length,lanes)
        assert.equal(html.match(/class="st-profile-marker"/g)?.length,lanes)
        assert.doesNotMatch(html,/class="stride"|st-compact-runner|private-owner|<linearGradient[^>]+glass/)
        assert.deepEqual(getLook('private-owner'),outfit)
      }
    }
  }
})

test('every modular cut requests the full profile path in both lanes, including the saved example kits',t=>{
  for(const model of [0,1])for(const legs of choices.legs.keys()){
    const look={...initialLook,model,legs,top:model?8:6,accessory:model?7:6}
    const html=render(t,{mode:'duel',ghost:opponent,rivalLook:look})
    const rival=html.split('data-side="rival"')[1].split('data-side="own"')[0]
    assert.match(rival,/<canvas [^>]*st-replay-runner/)
    assert.doesNotMatch(rival,/<img|class="stride"/)
  }
})

test('stadium contact shadows appear only during a shared planted step of both runners',async()=>{
  const {compactContact,compactFrame}=await import('../src/street/motion/compactStride.ts')
  const {teamStride,teamPaletteSize}=await import('../src/street/motion/studio/teamStride.ts')
  const palette=new Float32Array(teamPaletteSize)
  for(let i=0;i<96;i++){
    const m=i<16?i/8:i<64?2+(i-16)/4:14+(i-64)*3.8/32
    const planted=[0,1].every(id=>teamStride(id,m,100,palette).shadows.slice(1)
      .some(s=>s.opacity>=.94-1e-5))
    const point=compactContact(compactFrame(m))
    assert.equal(!!point,planted,'contact in cell '+i)
    if(point)assert.ok(point[0]>0&&point[0]<128&&point[1]>100&&point[1]<128)
  }
  assert.equal(compactContact(68),undefined)
  assert.notDeepEqual(compactContact(68,'ghost'),compactContact(68,'self'))
  assert.deepEqual(compactContact(68,'self'),compactContact(0,'self'))
})

test('compact runners use the current team sheets only for exact palettes and never need a second clock',async t=>{
  const {compactFrame,compactSheet}=await import('../src/street/motion/compactStride.ts')
  for(const [id,name] of ['zak','zoe'].entries()){
    for(const fabric of [0,1]){
      const outfit={...teamLook(id,false),fabric}
      assert.equal(teamModel(outfit),id)
      const path=compactSheet(outfit)
      assert.equal(path,'/street/replay/'+name+'-'+fabric+'.webp')
      const data=readFileSync(new URL('../public'+path,import.meta.url))
      assert.equal(data.toString('ascii',8,16),'WEBPVP8X')
      assert.ok(data[20]&16)
      assert.equal(data.readUIntLE(24,3)+1,12*128)
      assert.equal(data.readUIntLE(27,3)+1,8*128)
      assert.ok(data.length<240000)
      const poses=readFileSync(new URL('../public'+path.replace('.webp','-still.webp'),import.meta.url))
      assert.equal(poses.toString('ascii',8,16),'WEBPVP8X')
      assert.ok(poses[20]&16)
      assert.equal(poses.readUIntLE(24,3)+1,2*384)
      assert.equal(poses.readUIntLE(27,3)+1,384)
      assert.ok(poses.length<48000)
      for(const field of Object.keys(choices).filter(field=>field!=='fabric')){
        assert.equal(compactSheet({...outfit,[field]:(outfit[field]+1)%choices[field].length}),undefined)
      }
      assert.equal(compactSheet({...outfit,fabric:2}),undefined)
    }
  }
  for(let i=0;i<96;i++){
    const m=i<16?i/8:i<64?2+(i-16)/4:14+(i-64)*3.8/32
    assert.equal(compactFrame(m),i)
    if(i>=64)assert.equal(compactFrame(m+3.8*17),i)
  }
  for(const m of [-1,0,Infinity,NaN])assert.equal(compactFrame(m),0)
  assert.equal(compactFrame(13.99),64)
  for(const mode of ['solo','ghost','duel']){
    const html=render(t,{mode,ghost:opponent,rivalLook:{...teamLook(1,false),fabric:1}})
    assert.equal(html.match(/st-compact-runner/g)?.length,mode==='solo'?1:2)
    assert.equal(html.match(/<img [^>]*data-loading="true"/g)?.length,mode==='solo'?1:2)
    assert.equal(html.match(/zak-0.webp/g)?.length,mode==='ghost'?2:1)
    assert.equal(html.includes('zoe-1.webp'),mode==='duel')
    assert.doesNotMatch(html,/<canvas/)
  }
  assert.doesNotMatch(render(t,{mode:'ghost',onGhostClose:()=>{}}),/st-compact-runner/)
})

function quarters(distance,durations){
  const trace=[{ms:0,m:0}]
  durations.forEach((dt,i)=>trace.push({ms:trace[i].ms+dt,m:distance*(i+1)/4}))
  return sectionTimes(replaySplits(trace,distance,trace.at(-1).ms),trace)
}

test('section gaps subtract the two displayed times and reverse only the faster lane',()=>{
  for(const distance of [50,60,100]){
    const a=quarters(distance,[3004,3205,3103,3105])
    const b=quarters(distance,[3005,3104,3096,3105])
    // 3.00 vs 3.01 and 3.21 vs 3.10. The third pair both display 3.10.
    const gaps=(own,other)=>pairedSections(own,other).map(({gapCs,faster})=>[gapCs,faster])
    assert.deepEqual(gaps(a,b),[[1,'own'],[11,'other'],[0,null],[0,null]])
    assert.deepEqual(gaps(b,a),[[1,'other'],[11,'own'],[0,null],[0,null]])
  }
})

test('a missing section on either or both lanes leaves only that comparison open',()=>{
  const own=quarters(60,[2500,2500,2500,2500])
  const other=quarters(60,[2800,2800,2800,2800])
  own[0].duration=null
  other[1].duration=null
  own[2].duration=null
  other[2].duration=null
  const rows=pairedSections(own,other)
  assert.deepEqual(rows.map(({gapCs,faster})=>[gapCs,faster]),[[null,null],[null,null],[null,null],[30,'own']])
})

test('strongest gain compares displayed times and returns the start of the runner’s section',()=>{
  for(const [distance,label] of [[50,'12,5–25'],[60,'15–30'],[100,'25–50']]){
    const own=quarters(distance,[3000,3104,3000,3000])
    const pair=times=>pairedSections(own,quarters(distance,times))
    // 3.21 − 3.10 = 0.11. Rounding the raw 101 ms difference would tie the third section.
    assert.deepEqual(strongestGain(pair([2800,3205,3100,2980])),{from:3000,label,gainCs:11})
    assert.equal(strongestGain(pair([2800,3205,3106,2980])),null)
    assert.equal(strongestGain(pair([3004,3000,3000,2980])),null)
    assert.deepEqual(strongestGain(pair([3100,3200,3000,3200])),{from:9104,label:own[3].label,gainCs:20})
  }
})

test('strongest gain requires four complete pairs of positive millisecond durations',()=>{
  const rows=pairedSections(quarters(60,[2000,2000,2000,2000]),quarters(60,[2100,2000,2000,2000]))
  assert.deepEqual(strongestGain(rows),{from:0,label:'0–15',gainCs:10})
  assert.equal(strongestGain(rows.slice(0,3)),null)
  assert.equal(strongestGain([...rows,rows[3]]),null)
  for(const field of ['duration','other'])for(const bad of [null,0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
    const incomplete=rows.map((row,i)=>i===3?{...row,[field]:bad}:row)
    assert.equal(strongestGain(incomplete),null)
  }
})

test('a lost duel highlights the largest displayed rival gain on the viewer’s own clock',t=>{
  for(const [distance,label] of [[50,'25–37,5'],[60,'30–45'],[100,'50–75']]){
    // Keep an observation halfway through each quarter, including long starts.
    const trace=times=>times.flatMap((ms,i)=>i===0?[{ms,m:0}]:[
      {ms:(ms+times[i-1])/2,m:distance*(i-.5)/4},{ms,m:distance*i/4}
    ])
    const points=trace([0,2680,5580,8930,12180])
    const ghost={timeMs:9030,points:trace([0,4290,5870,7450,9030])}
    const props={distance,mode:'duel',points,ms:12180,ghost}
    const html=render(t,{...props,ownTime:{current:5580}})
    assert.equal(html.match(/class="st-gain"/g)?.length,1)
    assert.match(html,/class="st-gain" data-training-focus="true" aria-current="time"/)
    assert.ok(html.includes('<b>'+label+' m</b> <small>Trainingsfokus</small>'))
    assert.ok(html.includes('<strong>Rivale 1,77 s schneller</strong>'))
    assert.ok(html.includes('Zu deinem Abschnittsanfang springen und pausieren.'))
    assert.doesNotMatch(render(t,{...props,ownTime:{current:5870}}),/class="st-gain"[^>]*aria-current/)
    assert.doesNotMatch(render(t,{...props,ghost:undefined}),/st-gain|Trainingsfokus|Rivale/)
    assert.doesNotMatch(render(t,{...props,onGhostClose:()=>{}}),/st-gain|Trainingsfokus/)
    const training=render(t,{...props,mode:'ghost'})
    assert.doesNotMatch(training,/data-training-focus|Trainingsfokus/)
    assert.match(training,/<strong>Du 1,61 s schneller<\/strong>/)
  }
})

test('a shared largest loss, draw or win keeps a unique own gain and missing splits remove the shortcut',t=>{
  const trace=times=>times.map((ms,i)=>({ms,m:i*15}))
  const own={mode:'duel',points:trace([0,2000,4000,6000,8000]),ms:8000}
  for(const times of [
    [0,2300,3800,5304,7304], // Different raw losses, both displayed as 0.50 s.
    [0,2300,4000,6000,8000],
    [0,2300,4100,6100,8100]
  ]){
    const html=render(t,{...own,ghost:{timeMs:times.at(-1),points:trace(times)}})
    assert.doesNotMatch(html,/data-training-focus|Trainingsfokus/)
    assert.match(html,/<b>0–15 m<\/b> <small>Hinspringen<\/small>.*?<strong>Du 0,30 s schneller<\/strong>/)
  }
  const sparse={timeMs:7500,points:[{ms:0,m:0},{ms:2250,m:19},{ms:4250,m:31},{ms:6250,m:43},{ms:7500,m:60}]}
  assert.doesNotMatch(render(t,{...own,ghost:sparse}),/st-gain|Trainingsfokus/)
  assert.doesNotMatch(render(t,{...own,ghost:{timeMs:7000,points:trace([0,1500,3000,5000,7000])}}),/st-gain/)
})

test('compact section gain lives only as long as both complete tracks are available',t=>{
  for(const mode of ['duel','ghost']){
    const html=render(t,{mode,ghost:opponent})
    assert.match(html,/class="st-gain"[^>]*aria-current="time"[^>]*>.*?<b>0–15 m<\/b> <small>Hinspringen<\/small>.*?<strong>Du 1,00 s schneller<\/strong>/)
    if(mode==='duel'){
      const later=render(t,{mode,ghost:opponent,ownTime:{current:5250}})
      assert.match(later,/class="st-gain"/)
      assert.doesNotMatch(later,/class="st-gain"[^>]*aria-current/)
    }
    assert.equal((html.match(/class="st-gain"/g)||[]).length,1)
    assert.doesNotMatch(render(t,{mode}),/st-gain/)
    assert.doesNotMatch(render(t,{mode,ghost:opponent,onGhostClose:()=>{}}),/st-gain/)
    assert.doesNotMatch(render(t,{mode,ghost:{timeMs:7500,points}}),/st-gain/)
  }
  assert.doesNotMatch(render(t,{mode:'solo',ghost:opponent}),/st-gain/)
})

test('two-lane theatre compares matching sections, not cumulative leads',t=>{
  for(const [mode,name] of [['ghost','Ghost'],['duel','Rivale']]){
    const html=render(t,{mode,ghost:opponent,onGhostClose:()=>{}})
    assert.match(html,/Abschnittszeiten im Vergleich/)
    assert.equal(html.match(/data-faster="true"/g).length,4)
    assert.ok(html.includes('aria-label="0–15 Meter. Du 1,50 s, '+name+' 2,50 s. Du 1,00 s schneller. Zum Abschnitt springen"'))
    assert.ok(html.includes('aria-label="15–30 Meter. Du 2,50 s, '+name+' 2,00 s. '+name+' 0,50 s schneller. Zum Abschnitt springen"'))
    assert.ok(html.includes('aria-label="45–60 Meter. Du 1,50 s, '+name+' 1,80 s. Du 0,30 s schneller. Zum Abschnitt springen"'))
    assert.doesNotMatch(html,/Schnellste Zeit/)
  }
})

test('only the affected split reserves space after long holds by both runners',t=>{
  const held=seconds=>({
    timeMs:(seconds+12)*1000,
    points:Array.from({length:seconds+13},(_,i)=>({ms:i*1000,m:Math.max(0,i-seconds)*5}))
  })
  for(const [pause,chars] of [[7,7],[101,8]]){
    const own=held(pause),ghost=held(pause+2)
    const html=render(t,{mode:'ghost',points:own.points,ms:own.timeMs,ghost,onGhostClose:()=>{}})
    const rows=html.match(/<button[^>]+aria-label="[^"]+Zum Abschnitt springen"[^>]*>/g)
    assert.equal(rows.length,4)
    assert.ok(rows[0].includes('Du '+(pause+3)+',00 s, Ghost '+(pause+5)+',00 s. Du 2,00 s schneller.'))
    assert.ok(rows[0].includes('data-time-chars="'+chars+'"'))
    assert.ok(rows.slice(1).every(row=>row.includes('data-time-chars="6"')))
    assert.match(html,new RegExp('data-time-chars="'+chars+'"[^>]*><small>15 m</small><span>'+(pause+3)+',00 s</span>'))
  }
})

test('spoken gaps match the section labels across a rounding boundary from either side',t=>{
  const trace=first=>[0,first,4000,6000,8000].map((ms,i)=>({ms,m:i*15}))
  for(const [own,rival,expected] of [[2004,2005,'Du'],[2005,2004,'Rivale']]){
    const html=render(t,{mode:'duel',points:trace(own),ms:8000,ghost:{timeMs:8000,points:trace(rival)},onGhostClose:()=>{}})
    assert.ok(html.includes(expected+' 0,01 s schneller. Zum Abschnitt springen'))
    assert.ok(html.includes('15–30 Meter. Du 2,00 s, Rivale 2,00 s. Zeitgleich. Zum Abschnitt springen'))
  }
})

test('the active comparison follows the runner’s split even when the other lane is behind',t=>{
  for(const [current,label,summary] of [
    [1499,'0–15','Du 1,00 s schneller'],
    [1500,'15–30','Rivale 0,50 s schneller'],
    [7500,'45–60','Du 0,30 s schneller']
  ]){
    const html=render(t,{mode:'duel',ghost:opponent,ownTime:{current},onGhostClose:()=>{}})
    assert.ok(html.includes(label+' m <strong>'+summary+'</strong>'))
    const active=html.match(/<button[^>]*aria-current="step"[^>]*>/g)
    assert.ok(active.some(tag=>tag.includes('aria-label="'+label+' Meter.')))
  }
})

test('interpolated sections never award a tie or a missing measurement',t=>{
  const sparse={timeMs:8200,points:[{ms:0,m:0},{ms:2250,m:19},{ms:4250,m:31},{ms:6250,m:43},{ms:8200,m:60}]}
  const html=render(t,{mode:'ghost',ghost:sparse,onGhostClose:()=>{}})
  assert.doesNotMatch(render(t,{mode:'ghost',ghost:sparse}),/st-gain/)
  assert.equal(html.match(/Vergleich offen\. Zu wenige Messpunkte/g)?.length,2)
  assert.ok(html.includes('0–15 m <strong>Teilzeit fehlt</strong>'))
  assert.ok(html.includes('45–60 Meter. Du 1,50 s, Ghost ohne Teilzeit. Vergleich offen. Zu wenige Messpunkte.'))
  assert.ok(html.includes('0–15 Meter. Du 1,50 s, Ghost ohne Teilzeit. Vergleich offen. Zu wenige Messpunkte.'))
  assert.match(html,/<button[^>]+aria-label="0–15 Meter[^>]*><span>0–15 m<\/span><b data-faster="false">1,50 s<\/b><b data-faster="false">Lücke<\/b>/)
  const close=structuredClone(opponent)
  close.points[2].ms=1503
  const tied=render(t,{mode:'duel',ghost:close,onGhostClose:()=>{}})
  assert.ok(tied.includes('0–15 m <strong>Zeitgleich</strong>'))
  assert.ok(tied.includes('0–15 Meter. Du 1,50 s, Rivale 1,50 s. Zeitgleich.'))
  assert.doesNotMatch(render(t,{mode:'duel',onGhostClose:()=>{}}),/st-pair-times/)
})

test('the 60 m finish stays precise while a missing last section follows its own runner',t=>{
  // The isolated HTTP fixture has an observation at 44.5 m for the first
  // runner and at exactly 45 m for the second. The finish is not a fix.
  const trace=(timeMs,meters)=>({timeMs,points:[0,2250,4500,6750,timeMs].map((ms,i)=>({ms,m:meters[i]}))})
  const first=trace(9001,[0,13.5,29,44.5,60]),second=trace(9002,[0,14,28,45,60])
  for(const [own,ghost,description,labels] of [
    [first,second,'Du ohne Teilzeit, Rivale 2,25 s',['Lücke','2,25 s']],
    [second,first,'Du 2,25 s, Rivale ohne Teilzeit',['2,25 s','Lücke']],
    [first,first,'Du ohne Teilzeit, Rivale ohne Teilzeit',['Lücke','Lücke']]
  ]){
    const html=render(t,{mode:'duel',points:own.points,ms:own.timeMs,ghost,onGhostClose:()=>{}})
    const row=html.match(/<button[^>]+aria-label="45–60 Meter[^>]*>.*?<\/button>/)?.[0]
    assert.ok(row?.includes(description+'. Vergleich offen. Zu wenige Messpunkte. Zum Abschnitt springen'))
    assert.deepEqual([...row.matchAll(/<b data-faster="false">([^<]+)<\/b>/g)].map(m=>m[1]),labels)
    assert.doesNotMatch(row,/data-faster="true"|Zeitgleich|schneller/)
    if(own!==ghost)assert.ok(html.includes(own.timeMs===9001?'9,001 s':'9,002 s'))
  }
})

test('only an expanded pair with a sustained change of lead offers the slow pass',t=>{
  const trace=(faster=false)=>Array.from({length:21},(_,i)=>{
    const ms=i*500
    const lead=faster?Math.min(i,2)-Math.max(0,Math.min(i-8,4))+Math.max(0,i-18):0
    return {ms,m:i*3+lead}
  })
  const a=trace(true),b=trace()
  for(const mode of ['ghost','duel']){
    const props={mode,points:a,ms:10000,ghost:{timeMs:10000,points:b}}
    const expanded={...props,onGhostClose:()=>{}}
    const label='aria-label="Überholszene in Zeitlupe"'
    for(const pair of [expanded,{...expanded,points:b,ghost:{timeMs:10000,points:a}}]){
      const html=render(t,pair)
      assert.equal(html.split(label).length,2)
      const scene=html.match(/<button[^>]*aria-label="Überholszene in Zeitlupe"[^>]*>.*?<\/button>/)?.[0]
      assert.match(scene,/aria-description="Zum ersten geschätzten Führungswechsel im Replay. Vierteltempo."/)
      assert.match(scene,/>Überholszene<span aria-hidden="true"><svg.*?<\/svg>0,25×<\/span>/)
    }
    assert.ok(!render(t,props).includes(label))
    assert.ok(!render(t,{...expanded,points:b}).includes(label))
    assert.ok(!render(t,{...expanded,mode:'solo'}).includes(label))
    assert.ok(!render(t,{...expanded,ghost:undefined}).includes(label))
  }
})

test('each inline and expanded lane offers its own recorded finish even at a one millisecond gap',t=>{
  for(const [mode,label] of [['ghost','Ghost'],['duel','Rivale']]){
    for(const delta of [-1,0,1]){
      const ghost={timeMs:7500+delta,points:[...points.slice(0,-1),{ms:7500+delta,m:60}]}
      const props={mode,ghost}
      for(const html of [render(t,props),render(t,{...props,onGhostClose:()=>{}})]){
        const buttons=html.match(/<button[^>]+class="st-pair-label"[^>]*>/g)??[]
        assert.equal(buttons.length,2)
        const times=delta===0?['7,50','7,50']:[delta<0?'7,499':'7,501','7,500']
        for(const [index,name] of [label,'Du'].entries()){
          assert.ok(buttons[index].includes('aria-label="'+name+' – zum Zieleinlauf springen"'))
          assert.ok(buttons[index].includes('title="'+name+' · Zieleinlauf bei '+times[index]+' s"'))
        }
      }
      assert.doesNotMatch(render(t,{mode,onGhostClose:()=>{}}),/zum Zieleinlauf springen/)
    }
  }
})

test('storage failure and corrupt kits never put a mascot on the account or Ghost lane',t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  t.after(()=>original?Object.defineProperty(globalThis,'localStorage',original):delete globalThis.localStorage)
  for(const raw of [null,'{','{}','{"model":29}','{"hair":"0","model":0}']){
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem(){if(raw===null)throw Error('no access');return raw}
    }})
    for(const mode of ['solo','ghost','duel']){
      const html=render(t,{mode,ghost:opponent,onGhostClose:()=>{}})
      assert.equal(html.match(/class="st-profile-marker"/g)?.length,mode==='solo'?1:2)
      assert.doesNotMatch(html,/<canvas |<img |class="stride"/)
      assert.match(html,/Streckenposition im Replay|Zeit im Replay/)
    }
  }
})

test('a named Ghost has its own profile and cannot silently become the viewer',t=>{
  const props={mode:'ghost',ghost:opponent,externalGhost:true}
  const kit={...teamLook(1,false),hair:4}
  const html=render(t,{...props,rivalLook:kit})
  assert.match(html,/data-side="rival".*?st-replay-runner/)
  assert.match(html,/data-side="own".*?st-compact-runner/)
  const hidden=render(t,props)
  assert.match(hidden,/data-side="rival" data-private="true"/)
  assert.match(hidden,/Look des Rivalen privat/)
  const own=render(t,{...props,externalGhost:false,rivalLook:kit})
  assert.equal(own.match(/class="st-compact-runner"/g)?.length,2)
})

test('a public route never reads a runner preference, including on incomplete paths',t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const reads=[]
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>{reads.push(key);return null}}})
  t.after(()=>previous?Object.defineProperty(globalThis,'localStorage',previous):delete globalThis.localStorage)
  for(const path of [undefined,[],[[10,11]],[[10,11],[10.1,11]]]){
    const html=render(t,{mode:'route',path,userId:'other-profile'})
    assert.doesNotMatch(html,/other-profile|st-compact-runner|st-replay-runner/)
  }
  assert.deepEqual(reads,[])
  render(t,{mode:'solo'})
  assert.ok(reads.length)
})

test('an exact Solo reference or local replay keeps the final split precise without inventing a second lane',t=>{
  for(const mode of ['solo','ghost']){
    const ms=8123
    const own={mode,points:[...points.slice(0,-1),{ms,m:60}],ms}
    const html=render(t,{...own,preciseTraining:true})
    assert.ok(html.includes('<small>60 m</small><span>8,123 s</span>'))
    assert.doesNotMatch(html,/st-pair-row|st-pair-times|Gleichauf|Rivale/)
    assert.ok(render(t,own).includes('<small>60 m</small><span>8,12 s</span>'))
    assert.ok(render(t,{...own,mode:'duel',preciseTraining:true}).includes('<small>60 m</small><span>8,12 s</span>'))
  }
})

test('a confirmed Ghost keeps both training times and the exact final gap without changing duels',t=>{
  const run=timeMs=>({timeMs,points:[0,12,24,36,48,60].map(m=>({ms:Math.round(timeMs*m/60),m}))})
  for(const [ms,rivalMs,mine,theirs,lead] of [
    [8011,8122,'8,011 s','8,122 s','Du +111 ms'],
    [8011,9122,'8,011 s','9,122 s','Du +1,111 s'],
    [9122,8011,'9,122 s','8,011 s','Ghost +1,111 s'],
    [8000,8011,'8,00 s','8,011 s','Du +11 ms'],
    [8011,9011,'8,011 s','9,011 s','Du +1,00 s'],
    [8011,8011,'8,011 s','8,011 s','Zeitgleich']
  ]){
    const own=run(ms),ghost=run(rivalMs)
    const props={mode:'ghost',ms,points:own.points,ghost,preciseTraining:true}
    const html=render(t,props)
    assert.ok(html.includes('<small>60 m</small><span>'+mine+'</span>'))
    assert.ok(html.includes('title="Du · Zieleinlauf bei '+mine+'"'))
    assert.ok(html.includes('title="Ghost · Zieleinlauf bei '+theirs+'"'))
    const pair=replayComparison(60,own,ghost)
    const elapsed=pair.durationMs,frame=pair.at(elapsed)
    const lanes=renderToStaticMarkup(h(PairLane,{mode:'ghost',training:true,pair,frame,elapsed,
      expanded:false,distance:60,ownMs:ms,rivalMs}))
    assert.deepEqual([...lanes.matchAll(/<b>([^<]+)<\/b>/g)].map(m=>m[1]),[theirs,mine])
    assert.equal(comparisonLabel(pair,frame,elapsed,'Ghost',true),lead)
    if(ms===8011&&rivalMs===9122){
      const duel=render(t,{...props,mode:'duel'})
      assert.ok(duel.includes('<small>60 m</small><span>8,01 s</span>'))
      assert.ok(duel.includes('title="Rivale · Zieleinlauf bei 9,12 s"'))
      assert.equal(comparisonLabel(pair,frame,elapsed,'Rivale'),'Du +1,11 s')
    }
  }
})

test('a confirmed close duel keeps its finish precision with no shared trace or after revocation',t=>{
  for(const [ms,rivalMs,mine,other] of [[8004,8015,'8,004','8,015'],[8015,8004,'8,015','8,004'],
    [10004,11015,'10,004','11,015'],[11015,10004,'11,015','10,004']]){
    const own={mode:'duel',points:[...points.slice(0,-1),{ms,m:60}],ms,ownTime:{current:ms}}
    const ghost={timeMs:rivalMs,points:[...points.slice(0,-1),{ms:rivalMs,m:60}]}
    const confirmed={...own,preciseFinish:preciseDuelFinish(ms,rivalMs)}
    for(const html of [render(t,confirmed),render(t,{...confirmed,onGhostClose:()=>{}})]){
      assert.ok(html.includes('<small>60 m</small><span>'+mine+' s</span>'))
      assert.ok(html.includes('aria-valuetext="'+mine+' s · 60,0 m"'))
      assert.ok(!html.includes(other+' s'))
      assert.doesNotMatch(html,/st-pair-row|st-pair-times|Gleichauf|Rivale|zum Zieleinlauf springen/)
      assert.match(html,/class="st-lane"/)
    }
    assert.ok(render(t,{...confirmed,ghost}).includes('<small>60 m</small><span>'+mine+' s</span>'))
    assert.ok(!render(t,own).includes('<small>60 m</small><span>'+mine+' s</span>'))
    for(const mode of ['solo','ghost'])assert.ok(!render(t,{...confirmed,mode}).includes('<small>60 m</small><span>'+mine+' s</span>'))
  }
})

test('retired sprint traces have no player, while independent courses keep their measured length',t=>{
  for(const mode of [undefined,'solo','ghost','duel'])assert.equal(render(t,{distance:75,mode}),'')
  assert.match(render(t,{distance:75,mode:'route',path:[[0,0],[.001,0]]}),/st-timeline/)
})
