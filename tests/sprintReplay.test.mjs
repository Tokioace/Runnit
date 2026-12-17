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
const {default:Replay,comparisonLabel}=await import('../src/street/ui/SprintReplay.tsx')
const {default:PairLane,replayRival}=await import('../src/street/ui/PairLane.tsx')
const {replayComparison}=await import('../src/street/motion/replayComparison.ts')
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

test('both runners remain exactly as selected, even with matching models and palettes',()=>{
  for(const id of [0,1]){
    for(const accent of choices.accent.keys())for(const fabric of choices.fabric.keys()){
      const own=Object.freeze({...teamLook(id,false),accent,fabric,skin:5,tint:4,accessory:7})
      for(const shared of [own,teamLook(1-id,false),{...initialLook,top:8,hair:5,accessory:1}]){
        Object.freeze(shared)
        assert.equal(replayRival('duel',own,shared),shared)
        assert.equal(replayRival('ghost',own,shared),own)
      }
      assert.equal(replayRival('duel',own),undefined)
      assert.equal(replayRival('ghost',own),own)
    }
  }
})

test('an unshared look gets a disclosed silhouette without guessing an opposite-sex rival',t=>{
  const privateLane=render(t,{mode:'duel',ghost:opponent})
  assert.match(privateLane,/data-side="rival" data-private="true"/)
  assert.match(privateLane,/Look des Rivalen privat/)
  assert.doesNotMatch(privateLane,/zoe-1.webp/)
  const custom={...teamLook(1,false),skin:1,tint:4,accessory:7}
  for(const opened of [false,true]){
    const html=render(t,{mode:'duel',ghost:opponent,rivalLook:custom,onGhostClose:opened?()=>{}:undefined})
    assert.doesNotMatch(html,/data-private|Look des Rivalen privat|zoe-1.webp/)
    assert.equal(html.match(/<canvas /g)?.length,opened?2:1)
    assert.equal(html.includes('data-mini="true"'),!opened)
    assert.match(html,/data-side="rival".*?st-replay-runner/)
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
      assert.equal(line.match(/Im Ziel/g)?.length,1)
      assert.match(line,/7,501 s/)
      assert.match(line,/&lt;60 m/)
      const ownPosition=own===first?'60,0 m':'unter 60 m'
      const rivalPosition=ghost===first?'60,0 m':'unter 60 m'
      assert.ok(line.includes('aria-valuetext="Du '+ownPosition+', '+label+' '+rivalPosition+'"'))
      const end=draw(last.timeMs)
      assert.equal(end.match(/Im Ziel/g)?.length,2)
      assert.match(end,/7,504 s/)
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
      assert.equal(draw(8000).match(/Im Ziel/g)?.length,2)
    }
  }
  log.mock.restore()
})

test('reopening a saved team replay keeps the original visor independent of the shirt accent',t=>{
  const saved=new Map()
  const localStorage={getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)}
  for(const [key,value] of Object.entries({localStorage,window:new EventTarget()})){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>previous?Object.defineProperty(globalThis,key,previous):delete globalThis[key])
  }
  const lenses=['#229cff','#fe39ef']
  for(const model of [0,1]){
    const outfit={...teamLook(model,false),accent:model?1:3}
    assert.ok(saveLook('private-owner',outfit))
    for(const mode of ['solo','ghost','duel']){
      const expected=mode==='solo'?[model]:[mode==='ghost'?model:1-model,model]
      for(const opened of [false,true,false]){
        const html=render(t,{mode,ghost:opponent,rivalLook:teamLook(1-model,false),onGhostClose:opened?()=>{}:undefined})
        const glass=[...html.matchAll(/<linearGradient id="[^"]+glass"[^>]*>(.*?)<\/linearGradient>/g)]
        assert.deepEqual(glass.map(match=>match[1].match(/#229cff|#fe39ef/)?.[0]),expected.map(id=>lenses[id]))
        assert.ok(html.includes(choices.accent[outfit.accent]))
        assert.deepEqual(getLook('private-owner'),outfit)
      }
    }
  }
  // The earlier modular visor still uses its chosen accent.
  assert.ok(saveLook('private-owner',{...initialLook,accent:3}))
  assert.match(render(t,{mode:'solo'}),/<linearGradient id="[^"]+glass"[^>]*>.*?#fe39ef/)
})

test('fallback visor follows the kit type through a shared duel on both models',t=>{
  for(const model of [0,1])for(const accessory of [6,7]){
    const accent=model?0:3
    const team={...teamLook(model,false),accessory,accent}
    // The same athlete and colours with a modular top use the Studio lens.
    const modular={...team,top:8}
    assert.equal(teamModel(team),model)
    assert.equal(teamModel(modular),undefined)
    for(const [look,lens,frame] of [
      [team,model?'#fe39ef':'#229cff',model?'#ff279e':'#16caff'],
      [modular,model?'#229cff':'#fe39ef',choices.accent[accent]]
    ]){
      const html=render(t,{mode:'duel',ghost:opponent,rivalLook:look})
      const rival=html.split('data-side="rival"')[1].split('data-side="own"')[0]
      const glass=rival.match(/<linearGradient id="[^"]+glass"[^>]*>(.*?)<\/linearGradient>/)?.[1]
      assert.ok(glass?.includes('stop-color="'+lens+'"'))
      assert.ok(rival.includes('fill="'+frame+'" stroke-width="1.8"'))
    }
  }
})

test('the vector replay keeps the Studio trouser cut and calf coverage on both legs of either model',t=>{
  for(const model of [0,1]){
    const variants=new Set()
    for(const legs of choices.legs.keys()){
      const look={...initialLook,model,legs,top:8,skin:model?1:4,fabric:model?2:5,accent:model?2:0}
      const html=render(t,{mode:'duel',ghost:opponent,rivalLook:look})
      const rival=html.split('data-side="rival"')[1].split('data-side="own"')[0]
      const svg=rival.match(/<svg class="stride".*?<\/svg>/)?.[0]
      assert.ok(svg)
      // Compare geometry independently of React's paint identifiers.
      const paths=[...svg.matchAll(/<path [^>]*>/g)].map(match=>match[0])
      variants.add(paths.map(path=>path.match(/ d="([^"]+)"/)?.[1]).join('|'))
      const both=(start,material)=>{
        const pair=paths.filter(path=>path.startsWith('<path d="'+start))
        assert.equal(pair.length,2,choices.legs[legs]+' '+start)
        assert.ok(pair.every(path=>path.includes(material)),choices.legs[legs]+' '+material)
      }
      const loose=legs===2||legs===4
      const skin=[1,3,6,7].includes(legs)
      both('M-11 0Q-10-10',skin?'skin)':loose?'top)':'dark)')
      both(loose?'M-14 66L':'M-15 58L',loose?'dark)':'boot)')
      const trim='stroke="'+choices.accent[look.accent]+'"'
      if(legs===0)both('M-19 33L','fill="'+choices.fabric[look.fabric]+'"')
      if(legs===1)both('M-24-8L','dark)')
      if(legs===2)both('M-12-5L-4 0','fill="'+choices.accent[look.accent]+'"')
      if(legs===3)both('M-24 53L',trim)
      if(legs===4){
        both('M-23 26L','top)') // Cargo pocket and knee band
        both('M-14 5L',trim)
      }
      if(legs===5)both('M-11 51L','fill="'+choices.fabric[look.fabric]+'"')
      if(legs===6)both('M-23 47L','stroke="#edfeff"')
      if(legs===7){
        both('M-13-3Q6-19','dark)')
        both('M-19 34L',trim)
      }
    }
    assert.equal(variants.size,8)
  }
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

test('two-lane theatre compares matching sections, not cumulative leads',t=>{
  for(const [mode,name] of [['ghost','Ghost'],['duel','Rivale']]){
    const html=render(t,{mode,ghost:opponent,onGhostClose:()=>{}})
    assert.match(html,/Abschnittszeiten im Vergleich/)
    assert.equal(html.match(/data-faster="true"/g).length,4)
    assert.ok(html.includes('0–15 Meter. Du 1,50 s, '+name+' 2,50 s. Du schneller.'))
    assert.ok(html.includes('15–30 Meter. Du 2,50 s, '+name+' 2,00 s. '+name+' schneller.'))
    assert.ok(html.includes('45–60 Meter. Du 1,50 s, '+name+' 1,80 s. Du schneller.'))
    assert.doesNotMatch(html,/Schnellste Zeit/)
  }
})

test('interpolated sections never award a tie or a missing measurement',t=>{
  const sparse={timeMs:8200,points:[{ms:0,m:0},{ms:2250,m:19},{ms:4250,m:31},{ms:6250,m:43},{ms:8200,m:60}]}
  const html=render(t,{mode:'ghost',ghost:sparse,onGhostClose:()=>{}})
  assert.equal(html.match(/Vergleich offen/g)?.length,2)
  assert.ok(html.includes('45–60 Meter. Du 1,50 s, Ghost —. Vergleich offen.'))
  assert.ok(html.includes('0–15 Meter. Du 1,50 s, Ghost —. Vergleich offen.'))
  assert.match(html,/<button[^>]+aria-label="0–15 Meter[^>]*><span>0–15 m<\/span><b data-faster="false">1,50 s<\/b><b data-faster="false">—<\/b>/)
  const close=structuredClone(opponent)
  close.points[2].ms=1503
  const tied=render(t,{mode:'duel',ghost:close,onGhostClose:()=>{}})
  assert.ok(tied.includes('0–15 Meter. Du 1,50 s, Rivale 1,50 s. Zeitgleich.'))
  assert.doesNotMatch(render(t,{mode:'duel',onGhostClose:()=>{}}),/st-pair-times/)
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
    const label='aria-label="Überholen in Zeitlupe"'
    const html=render(t,expanded)
    assert.equal(html.split(label).length,2)
    assert.ok(html.includes('geschätzten Führungswechsel'))
    assert.ok(!render(t,props).includes(label))
    assert.ok(!render(t,{...expanded,points:b}).includes(label))
    assert.ok(!render(t,{...expanded,mode:'solo'}).includes(label))
    assert.ok(!render(t,{...expanded,ghost:undefined}).includes(label))
  }
})

test('each expanded lane offers its own recorded finish even at a one millisecond gap',t=>{
  for(const [mode,label] of [['ghost','Ghost'],['duel','Rivale']]){
    for(const delta of [-1,0,1]){
      const ghost={timeMs:7500+delta,points:[...points.slice(0,-1),{ms:7500+delta,m:60}]}
      const props={mode,ghost}
      const html=render(t,{...props,onGhostClose:()=>{}})
      const buttons=html.match(/<button[^>]+class="st-pair-label"[^>]*>/g)??[]
      assert.equal(buttons.length,2)
      const times=delta===0?['7,50','7,50']:[delta<0?'7,499':'7,501','7,500']
      for(const [index,name] of [label,'Du'].entries()){
        assert.ok(buttons[index].includes('aria-label="'+name+' – zum Zieleinlauf springen"'))
        assert.ok(buttons[index].includes('title="'+name+' · Zieleinlauf bei '+times[index]+' s"'))
      }
      assert.doesNotMatch(render(t,props),/zum Zieleinlauf springen/)
      assert.doesNotMatch(render(t,{mode,onGhostClose:()=>{}}),/zum Zieleinlauf springen/)
    }
  }
})
