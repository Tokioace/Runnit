import { nativeHaptic, nativeHapticsAvailable, webPulse } from '../../lib/nativeHaptics.ts'
import { randomIndex } from '../../lib/randomIndex';
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, ChevronRight, Flag, Flame, Hand, RotateCcw, Trophy, Volume2, VolumeX, Zap } from 'lucide-react'
import { getEffectsVolume, raceSoundAllowed, sharedRaceAudioContext, unlockRaceAudio } from '../../lib/arcadeRaceAudio'
import { requestedSprint } from '../../lib/sprintDistance'
import { readPref, type Identity } from '../motion/settings'
import { Wordmark } from './Home'
import { Celebration } from './Celebration'
import './reaction.css'

type Phase='idle'|'set'|'go'|'early'|'paused'|'late'|'split'|'finish'
const names:Record<Phase,string>={
  idle:'Bereit?', set:'Warten', go:'Los!', early:'Fehlstart', paused:'Pause', late:'Zeit um',
  split:'Treffer', finish:'Bestzeit',
}
const labels:Record<Phase,string>={
  idle:'Training starten',set:'Noch warten',go:'Jetzt tippen',early:'Neu ansetzen',
  paused:'Weiter',late:'Neu ansetzen',split:'Nächster Start',finish:'Revanche',
}
const detail:Record<Phase,string>={
  idle:'Tippe bei Grün so schnell du kannst. Drei Starts.',
  set:'Erst tippen, wenn das Signal grün ist.',go:'Tippe jetzt auf die Startfläche!',
  early:'Zu früh! Dieser Versuch zählt nicht.',paused:'Start unterbrochen. Deine Zeiten bleiben.',
  late:'Kein Treffer. Versuch es noch einmal.',split:'',finish:'',
}
const lamps=[0,1,2,3,4]
const rounds=[0,1,2]
const timeoutMs=4000
const average=(series:number[])=>Math.round(series.reduce((a,b)=>a+b,0)/series.length)
function compare(delta:number,reference=''){
  const speed=delta===0?'Gleich schnell':Math.abs(delta)+' ms '+(delta<0?'schneller':'langsamer')
  if(!reference)return speed
  return speed+(delta===0?' wie ':' als ')+reference
}

// One short optional starting tone. No sensor, ticket, GPS, score or race APIs.
function signal(){
  if(!raceSoundAllowed())return
  const sound=sharedRaceAudioContext()
  if(sound?.state!=='running')return
  const tone=sound.createOscillator(), envelope=sound.createGain(), now=sound.currentTime
  tone.frequency.value=988
  envelope.gain.setValueAtTime(0,now)
  envelope.gain.linearRampToValueAtTime(.13*getEffectsVolume(),now+.004)
  envelope.gain.exponentialRampToValueAtTime(.0001,now+.19)
  tone.connect(envelope).connect(sound.destination)
  tone.start(now)
  tone.stop(now+.2)
  return tone
}

export default function Reaction({userId}:Identity){
  const distance=requestedSprint(useLocation().search)
  const [phase,set]=useState<Phase>('idle')
  const [times,record]=useState<number[]>([])
  // Only the first full series is kept as a benchmark, regardless of rematches.
  // This is a local finger drill. Leaving the screen discards the whole visit.
  const [first,benchmark]=useState<number[]>()
  const [series,setSeries]=useState(1)
  const [personal,setPersonal]=useState<number>()
  const [streak,setStreak]=useState(0)
  const [selected,inspect]=useState<number>()
  const [muted,mute]=useState(true)
  const cue=useRef<OscillatorNode>()
  const opened=useRef(0)
  const current=useRef<Phase>('idle')
  const next=useRef(0)
  const frame=useRef(0)
  const locked=phase==='set'||phase==='go'
  const finish=phase==='finish'
  const split=phase==='split'
  const count=times.length
  const best=Math.min(...times)
  const last=times[count-1]
  function cancel(){
    window.clearTimeout(next.current)
    window.cancelAnimationFrame(frame.current)
  }
  function change(p:Phase){
    cancel()
    if(p==='early'||p==='late')setStreak(0)
    current.current=p
    set(p)
  }
  useEffect(()=>{
    const pause=()=>{
      if(current.current==='go'||current.current==='set')change('paused')
    }
    const hide=()=>{if(document.hidden)pause()}
    window.addEventListener('blur',pause)
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('pagehide',pause)
    return ()=>{
      cancel()
      window.removeEventListener('blur',pause)
      document.removeEventListener('visibilitychange',hide)
      window.removeEventListener('pagehide',pause)
      cue.current?.disconnect()
    }
  },[])
  function toggle(){
    if(!muted){
      cue.current?.disconnect()
      mute(true)
      return
    }
    void unlockRaceAudio().then(enabled=>mute(!enabled))
  }
  function hit(time:number){
    if(current.current==='go'){
      // Use the event origin, not time spent queueing on a busy main thread.
      const origin=time>1e12?time-performance.timeOrigin:time
      const latency=Math.round(origin-opened.current)
      if(latency<=0)return change('early')
      if(latency>=timeoutMs)return change('late')
      setPersonal(previous=>Math.min(previous??latency,latency))
      setStreak(previous=>previous+1)
      record([...times,latency])
      change(times.length===2?'finish':'split')
      return
    }
    if(current.current==='set')return change('early')
    if(current.current==='finish'){
      if(!first)benchmark(times)
      setSeries(n=>n+1)
      inspect(undefined)
      record([])
    }
    if(!muted)void unlockRaceAudio()
    change('set')
    next.current=window.setTimeout(()=>{
      frame.current=requestAnimationFrame(()=>{
        if(document.hidden)return change('paused')
        // Commit the visual cue inside the frame that starts the local clock.
        flushSync(()=>change('go'))
        opened.current=performance.now()
        next.current=window.setTimeout(()=>change('late'),timeoutMs)
        if(!muted)cue.current=signal()
        if(readPref(userId,'pulse')==='on'){
          if(nativeHapticsAvailable())nativeHaptic('reaction')
          else webPulse(26)
        }
      })
    },1400+randomIndex(2450))
  }
  const review=finish&&selected!==undefined
  const value=review?times[selected]:finish?best:last
  const spread=count?Math.max(...times)-best:0
  function feedback(){
    if(finish){
      if(selected!==undefined){
        const difference=times[selected]-best
        const local=difference?difference+' ms hinter deiner Bestzeit':'Schnellster Start dieser Serie'
        return first?<>Start {selected+1} in Serie 1 · {first[selected]} ms<br/>{compare(times[selected]-first[selected])} · Spanne {spread} ms</>:<>{local}<br/>Ø {average(times)} ms · Spanne {spread} ms</>
      }
      return <>Ø {average(times)} ms · {first?compare(average(times)-average(first),'Serie 1'):'Spanne '+spread+' ms'}<br/>Tippe auf eine Zeit zum Vergleichen.</>
    }
    if(split){
      if(first)return <>Start {count} · {compare(last-first[count-1],'in Serie 1')}.<br/>Nächstes Ziel · unter {first[count]} ms</>
      return count===1?'Erste Zeit gesetzt. Noch zwei Starts.':compare(last-times[0],'beim ersten Start')+'. Noch einer!'
    }
    if(phase==='set'&&first)return 'Bei Grün tippen. Ziel unter '+first[count]+' ms.'
    return detail[phase]
  }
  return <main className="rx" data-phase={phase}>
    {finish&&<Celebration kind="training" userId={userId} sound={!muted}/>}
    <div className="rx-bay">
      <header>
        <Link className="aero-glass" to={import.meta.env.MODE==='street'?'/':'/home'} aria-label="Zur Startseite" ><ArrowLeft/></Link>
        <Wordmark/>
        <button className="aero-glass" type="button" aria-label="Startton" title="Startsignal und Jubel" aria-pressed={!muted} onClick={toggle} disabled={locked||!raceSoundAllowed()||!('AudioContext' in window || 'webkitAudioContext' in window)}>
          {muted?<VolumeX/>:<Volume2/>}
        </button>
      </header>
      <div className="rx-cast" aria-hidden="true"/>
      <section>
        <h1><Zap size={17} fill="currentColor"/> Reaktionsstart <span>{Math.min(3,count+(split?0:1))} / 3</span></h1>
        <div className="rx-rail" aria-hidden="true">
          {lamps.map(i=><i key={i}/>)}
        </div>
        <div className="rx-scores">
          <span><Trophy size={15} aria-hidden/>Bestzeit <b>{personal?personal+' ms':'—'}</b></span>
          <b>Serie {series}</b>
          <span><Flame size={15} aria-hidden/><b>{streak}</b> in Folge</span>
        </div>
        <div role="status" aria-atomic="true" className="rx-display">
          <div className="rx-call" key={phase+String(selected)}>
            {finish&&<small>{review?'Start '+(selected+1):'Beste Reaktion · Serie '+series}</small>}
            <strong>{split||finish?<>{value}<em> ms</em></>:names[phase]}</strong>
          </div>
          <p>{feedback()}</p>
        </div>
        <ol className="rx-laps" aria-label="Reaktionszeiten">
          {rounds.map(i=><li key={i} data-best={finish&&times[i]===best} aria-current={i===count?'step':undefined}>
            {finish?<button type="button" aria-label={'Start '+(i+1)+', '+times[i]+' Millisekunden vergleichen'} aria-pressed={i===selected} onClick={()=>inspect(i===selected?undefined:i)}>
              <span>0{i+1}</span> {times[i]} ms
            </button>:<><span>0{i+1}</span> {times[i]!==undefined?times[i]+' ms':'—'}</>}
          </li>)}
        </ol>
        <button className="rx-pad aero-cta" type="button"
          onPointerDown={e=>{if(e.isPrimary&&e.button===0)hit(e.timeStamp)}}
          onClick={e=>{if(e.detail===0)hit(e.timeStamp)}}
          onKeyUp={e=>{if(e.key===' '||e.key==='Enter')e.preventDefault()}}
          onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat)hit(e.timeStamp)}}}>
          {finish?<RotateCcw/>:locked?<Hand/>:<Zap fill="currentColor"/>}{labels[phase]}{finish&&<small>gegen Serie 1</small>}
        </button>
        <Link to={'/races?distance='+distance} className="rx-next"><Flag size={16}/> Zum {distance}-m-Sprint <ChevronRight size={17}/></Link>
        <p className="rx-note">Fingerreaktion · Ohne GPS oder Speicherung</p>
      </section>
    </div>
  </main>
}
