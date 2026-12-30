import { randomIndex } from '../../lib/randomIndex';
import { raceForeground } from '../../lib/raceForeground'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ChevronLeft, Crown, Flame, Hand, RotateCcw, Volume2, VolumeX, Zap, Trophy } from 'lucide-react'
import { sharedRaceAudioContext, observeEffectsVolume, raceSoundAllowed } from '../../lib/arcadeRaceAudio'
import { startCall } from '../motion/announcer'
import { readPref } from '../motion/settings'
import { pulse } from '../motion/useRaceCoach'
import { primeStadium } from './Celebration'
import { Wordmark } from './Home'
import { formatRaceTime } from '../../lib/runnerHistory'
import type { cityChallenge,cityRematch } from '../city/data'
import { ghosts, cutoff, reactionAt } from './ghostTrial'
import './ghostStart.css'

type Phase='idle'|'ready'|'set'|'go'|'early'|'late'|'paused'|'lag'
type Rival=ReturnType<typeof cityChallenge>
type Rematch=ReturnType<typeof cityRematch>
type Attempt={ms:number;best:number;streak:number}
export type Trial=Attempt & {
  ghost:{name:string;ms:number}; rematch?:Rematch; rival?:Rival; sound:boolean; mute:(value:boolean)=>void
  retry:()=>void; choose:()=>void; stopGo:()=>void; crowns:number
}
type Props={rematch?:Rematch;rival?:Rival;userId?:string;distance:number;exit:()=>void;children:(trial:Trial)=>ReactNode;guestReturn?:boolean;muted?:boolean}
const labels={
  idle:'Ghost-Duell',ready:'Ready',set:'Set',go:'Go!',
  early:'Fehlstart',late:'Zu spät',paused:'Pause',lag:'Pause',
}

export default function GhostStart({userId,distance,exit,children,rematch,rival,guestReturn,muted}:Props){
  const [level,pick]=useState(0)
  const [localSound,enable]=useState(!muted)
  const soundAllowed=useSyncExternalStore(observeEffectsVolume,raceSoundAllowed)
  const sound=localSound&&soundAllowed
  const [phase,set]=useState<Phase>('idle')
  const [attempt,run]=useState<Attempt>()
  const [best,save]=useState(0)
  const [streak,score]=useState(0)
  const [cleared,award]=useState<number[]>([])
  const tail=useRef<()=>void>()
  function stopGo(){tail.current?.();tail.current=undefined}
  const gate=useRef<{line:number;shown?:number;frame:number;cancel?:()=>void}>()
  const ghost=rival?.ghost??rematch?.ghost??ghosts[level]
  const waiting=phase==='ready'||phase==='set'||phase==='go'
  function retire(){
    if(!gate.current)return
    cancelAnimationFrame(gate.current.frame)
    gate.current.cancel?.()
    gate.current=undefined
  }
  useEffect(()=>{
    const foreground=raceForeground()
    function interrupted(){
      stopGo()
      if(!gate.current)return
      retire()
      set('paused')
    }
    const unsubscribe=foreground.subscribe(()=>{if(!foreground.visible())interrupted()})
    window.addEventListener('blur',interrupted)
    return ()=>{
      unsubscribe()
      retire()
      stopGo()
      window.removeEventListener('blur',interrupted)
    }
  },[])
  // The target time schedules audio. Only the committed green frame may
  // open the input window. Drop a stalled start instead of scoring the lag.
  useLayoutEffect(()=>{
    const active=gate.current
    if(phase!=='go'||!active||active.shown!==undefined)return
    const now=performance.now()
    if(now-active.line>50){
      retire()
      set('lag')
      return
    }
    active.shown=now
    if(readPref(userId,'pulse')==='on')pulse(32)
  },[phase,userId])
  function arm(){
    if(!raceForeground().visible()||gate.current)return
    stopGo()
    run(undefined)
    set('ready')
    if(sound)primeStadium()
    const ctx=sound?sharedRaceAudioContext():null
    const delay=2190+randomIndex(490)
    const line=performance.now()+delay
    const cancel=ctx?startCall(ctx,ctx.currentTime+delay/1000):undefined
    let step:Phase='ready'
    function tick(){
      const active=gate.current
      if(!active||active.line!==line)return
      const left=line-performance.now()
      if(active.shown!==undefined && performance.now()-active.shown>=cutoff){
        retire()
        score(0)
        set('late')
        return
      }
      const next=left>1000?'ready':left>0?'set':'go'
      if(step!==next){
        set(next)
        step=next
      }
      active.frame=requestAnimationFrame(tick)
    }
    gate.current={line,frame:requestAnimationFrame(tick),cancel}
  }
  function tap(stamp:number){
    const active=gate.current
    if(!active){
      if(!waiting)arm()
      return
    }
    const result=reactionAt(stamp,active.shown??active.line)
    if((active.shown===undefined||result==='early')&&reactionAt(stamp,active.line)!=='early'){
      // An input was queued while GO was due but still missing.
      retire()
      set('lag')
      return
    }
    if(typeof result!=='number'){
      retire()
      score(0)
      set(result)
      return
    }
    // Leave the short GO tail audible across the transition into playback.
    cancelAnimationFrame(active.frame)
    tail.current=active.cancel
    gate.current=undefined
    const fastest=best?Math.min(best,result):result
    const wins=result<ghost.ms?streak+1:0
    if(wins&&!cleared.includes(level))award([...cleared,level])
    score(wins)
    save(fastest)
    run({ms:result,best:fastest,streak:wins})
  }
  if(attempt)return children({...attempt,ghost,rematch,rival,sound,mute:enable,retry:arm,stopGo,crowns:cleared.length,
    choose:()=>{stopGo();run(undefined);set('idle')}})
  const help=phase==='early'?'Warte auf Grün. Dann einmal tippen.':
    phase==='late'?'Tippe direkt bei GO auf die Startfläche.':
    phase==='lag'?'Grün kam zu spät. Kein Versuch gezählt.':
    phase==='paused'?'Start unterbrochen. Versuch es noch einmal.':
    waiting?'Erst bei Grün tippen!':'Tippe bei GO schneller als dein Ghost.'
  return <section className="gt" data-step={phase} data-rematch={rematch||rival?true:undefined} data-rival={rival?true:undefined} aria-label="Ghost-Duell">
    <div className="gt-scene" aria-hidden="true"><div/><i/></div>
    <div className="gt-bay">
      <header>
        <button className="aero-glass" onClick={exit} aria-label={guestReturn?'Zurück zu Home':'Zurück zur Auswahl'}><ChevronLeft/></button>
        <Wordmark/>
        <button className="aero-glass" aria-label="Stadionton" aria-pressed={sound}
          disabled={!soundAllowed} onClick={()=>{
            if(sound)gate.current?.cancel?.()
            else primeStadium()
            enable(!sound)
          }}>{sound?<Volume2/>:<VolumeX/>}</button>
      </header>
      <div className="gt-tag">Arcade · {distance} m · Ohne GPS</div>
      <div className="gt-console">
        <div className="gt-ready">
          <div className="gt-lights" aria-hidden="true">{[0,1,2].map(n=><i key={n}/>)}</div>
          <h1 aria-live="polite" aria-atomic="true">{rematch&&phase==='idle'?'Revanche':labels[phase]}</h1>
        </div>
        <p>{help}</p>
        {rival?<div className="gt-target aero-glass">
          <img src={'/street/kit/city-'+rival.ghost.name+'.webp'} alt="" width="96" height="96"/>
          <div><span>Dein Ghost</span><strong>{rival.ghost.name}</strong></div>
          <div><span>{rival.season?'Monatszeit':'Bestzeit'}</span><strong>{formatRaceTime(rival.target)}</strong></div>
          <b>Reaktion unter {rival.ghost.ms} ms zum Sieg</b>
        </div>:rematch?<div className="gt-rematch aero-glass">
          <div><span>Dein Lauf bei {rematch.reference} ms</span><strong>{formatRaceTime(rematch.previous)}</strong></div>
          <div className="gt-opponent">
            <img src={'/street/kit/city-'+ghost.name+'.webp'} alt=""/>
            <span>{ghost.name}</span><strong>{formatRaceTime(rematch.target)}</strong></div>
          <b>Für den Sieg unter {ghost.ms} ms tippen</b>
        </div>:<div className="gt-choice" role="group" aria-label="Ghost wählen">
          {ghosts.map(({name,ms},i)=><button key={ms} className="aero-glass" disabled={waiting}
            aria-pressed={i===level} onClick={()=>pick(i)}>
            {cleared.includes(i)&&<Crown size={18} fill="currentColor" aria-label="Geschlagen"/>}
            {name}<strong>{ms} <small>ms</small></strong></button>)}
        </div>}
        <div className="gt-stats">
          <span><Trophy/>Bestzeit <b>{best?best+' ms':'—'}</b></span>
          <span><Flame/><b>{streak}</b> {streak===1?'Sieg':'Siege in Folge'}</span>
        </div>
        <button type="button" className="gt-pad aero-cta"
          onPointerDown={e=>{if(e.isPrimary&&e.button===0)tap(e.timeStamp)}}
          onClick={e=>{if(e.detail===0)tap(e.timeStamp)}}
          onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat)tap(e.timeStamp)}}}
          onKeyUp={e=>{if(e.key===' '||e.key==='Enter')e.preventDefault()}}>
          {waiting?phase==='go'?<><Zap fill="currentColor"/>Jetzt tippen!</>:<><Hand/>Warten …</>:
            phase==='idle'?<><Zap fill="currentColor"/>Duell starten</>:<><RotateCcw/>Neu starten</>}
        </button>
        <small>Fingerreaktion · Simulierter Lauf · Ohne Wertung</small>
      </div>
    </div>
  </section>
}
