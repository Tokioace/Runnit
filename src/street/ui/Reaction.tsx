import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, ChevronRight, Flag, Hand, RotateCcw, Volume2, VolumeX, Zap } from 'lucide-react'
import { requestedSprint } from '../../lib/sprintDistance'
import { readPref, type Identity } from '../motion/settings'
import { Wordmark } from './Home'
import './reaction.css'

type Phase='idle'|'set'|'go'|'early'|'paused'|'late'|'split'|'finish'
const names:Record<Phase,string>={
  idle:'Bereit?', set:'Warten', go:'Los!', early:'Fehlstart', paused:'Pause', late:'Zeit um',
  split:'Treffer', finish:'Bestzeit',
}
const labels:Record<Phase,string>={
  idle:'Training starten',set:'Noch warten',go:'Jetzt tippen',early:'Neu ansetzen',
  paused:'Weiter',late:'Neu ansetzen',split:'Nächster Start',finish:'Neue Serie',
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

// One short optional starting tone. No sensor, ticket, GPS, score or race APIs.
function signal(sound:AudioContext|undefined){
  if(sound?.state!=='running')return
  const tone=sound.createOscillator(), envelope=sound.createGain(), now=sound.currentTime
  tone.frequency.value=988
  envelope.gain.setValueAtTime(0,now)
  envelope.gain.linearRampToValueAtTime(.13,now+.004)
  envelope.gain.exponentialRampToValueAtTime(.0001,now+.19)
  tone.connect(envelope).connect(sound.destination)
  tone.start(now)
  tone.stop(now+.2)
}

export default function Reaction({userId}:Identity){
  const distance=requestedSprint(useLocation().search)
  const [phase,set]=useState<Phase>('idle')
  const [times,record]=useState<number[]>([])
  const [muted,mute]=useState(true)
  const sound=useRef<AudioContext>()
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
      void sound.current?.close().catch(()=>{})
    }
  },[])
  function toggle(){
    if(!muted){mute(true);return}
    try {
      const ctx=sound.current??=new AudioContext()
      void ctx.resume().then(()=>{if(ctx.state==='running')mute(false)}).catch(()=>mute(true))
    } catch {mute(true)}
  }
  function hit(time:number){
    if(current.current==='go'){
      // Use the event origin, not time spent queueing on a busy main thread.
      const origin=time>1e12?time-performance.timeOrigin:time
      const latency=Math.round(origin-opened.current)
      if(latency<=0)return change('early')
      if(latency>=timeoutMs)return change('late')
      record([...times,latency])
      change(times.length===2?'finish':'split')
      return
    }
    if(current.current==='set')return change('early')
    if(current.current==='finish')record([])
    if(!muted)void sound.current?.resume().catch(()=>{})
    change('set')
    next.current=window.setTimeout(()=>{
      frame.current=requestAnimationFrame(()=>{
        if(document.hidden)return change('paused')
        // Commit the visual cue inside the frame that starts the local clock.
        flushSync(()=>change('go'))
        opened.current=performance.now()
        next.current=window.setTimeout(()=>change('late'),timeoutMs)
        if(!muted)signal(sound.current)
        if(readPref(userId,'pulse')==='on')navigator.vibrate?.(26)
      })
    },1400+Math.random()*2450)
  }
  const value=finish?best:last
  const message=finish?'Mittelwert '+Math.round(times.reduce((a,b)=>a+b,0)/3)+' ms · Schnellster Start '+(times.indexOf(best)+1)
    :split?(count===1?'Erste Zeit gesetzt. Noch zwei Starts.':last<times[0]?(times[0]-last)+' ms schneller als beim ersten Start.':'Noch ein Start. Hol dir die Bestzeit!')
    :detail[phase]
  return <main className="rx" data-phase={phase}>
    <div className="rx-bay">
      <header>
        <Link className="aero-glass" to="/" aria-label="Zur Startseite"><ArrowLeft/></Link>
        <Wordmark/>
        <button className="aero-glass" type="button" aria-label="Startton" aria-pressed={!muted} onClick={toggle} disabled={locked||typeof AudioContext==='undefined'}>
          {muted?<VolumeX/>:<Volume2/>}
        </button>
      </header>
      <div className="rx-cast" aria-hidden="true"/>
      <section>
        <h1><Zap size={17} fill="currentColor"/> Reaktionsstart <span>{Math.min(3,count+(split?0:1))} / 3</span></h1>
        <div className="rx-rail" aria-hidden="true">
          {lamps.map(i=><i key={i}/>)}
        </div>
        <div role="status" aria-atomic="true" className="rx-display">
          <div className="rx-call" key={phase}>
            {finish&&<small>Beste Reaktion</small>}
            <strong>{split||finish?<>{value}<em> ms</em></>:names[phase]}</strong>
          </div>
          <p>{message}</p>
        </div>
        <ol className="rx-laps" aria-label="Reaktionszeiten">
          {rounds.map(i=><li key={i} data-best={finish&&times[i]===best} aria-current={i===count?'step':undefined}>
            <span>0{i+1}</span> {times[i]!==undefined?times[i]+' ms':'—'}
          </li>)}
        </ol>
        <button className="rx-pad aero-cta" type="button"
          onPointerDown={e=>{if(e.isPrimary&&e.button===0)hit(e.timeStamp)}}
          onClick={e=>{if(e.detail===0)hit(e.timeStamp)}}
          onKeyUp={e=>{if(e.key===' '||e.key==='Enter')e.preventDefault()}}
          onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat)hit(e.timeStamp)}}}>
          {finish?<RotateCcw/>:locked?<Hand/>:<Zap fill="currentColor"/>}{labels[phase]}
        </button>
        <Link to={'/races?distance='+distance} className="rx-next"><Flag size={16}/> Zum {distance}-m-Sprint <ChevronRight size={17}/></Link>
        <p className="rx-note">Fingerreaktion · Ohne GPS oder Wertung</p>
      </section>
    </div>
  </main>
}
