import { useState,useRef,useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Flag, Satellite } from 'lucide-react'
import { api } from './api'
import { atTime,routeTracker,meters,type Fix,type Progress } from './geometry'
import { MAX_ACCURACY_M,MAX_LIVE_FIX_AGE_MS,isFreshLiveGpsFix } from '../lib/sprintGps'
import { useRaceCoach } from './motion/useRaceCoach'
import { playArcadeFinishSfx } from '../lib/arcadeRaceAudio'
import { readPref } from './motion/settings'
import Result from './Result'
import { km,clock,type Course,type Entry } from './Routes'

type Props={userId?:string,course:Course,ghost?:Entry}
type Phase='idle'|'waiting'|'running'|'saving'|'finished'|'error'
export default function RouteRun({course,userId,ghost}:Props){
  const [phase,set]=useState<Phase>('idle')
  const [note,warn]=useState('')
  const [share,publish]=useState(false)
  const [ready,agree]=useState(false)
  const [step,advance]=useState({m:0,ms:0})
  const [trace,saveTrace]=useState<Progress[]>([])
  const lifetime=useRef<AbortController>()
  const ticket=useRef('')
  const started=useRef(0)
  const last=useRef(0)
  const active=phase==='running'
  const busy=phase==='waiting'||active
  useRaceCoach({userId,remainingM:active?course.meters-step.m:null,active,route:true,finished:phase==='finished'})
  useEffect(()=>()=>lifetime.current?.abort(),[])
  function stop(reason:string){
    lifetime.current?.abort();set('error');warn(reason)
  }
  useEffect(()=>{
    if(!busy)return
    function retire(){if(document.hidden)stop('Im Hintergrund unterbrochen. Keine Wertung.')}
    document.addEventListener('visibilitychange',retire)
    const timer=setInterval(()=>{
      if(active && performance.now()-last.current>MAX_LIVE_FIX_AGE_MS)stop('GPS-Signal verloren. Keine Wertung.')
    },500)
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',retire)}
  },[busy,active])

  async function start(){
    lifetime.current?.abort()
    const c=lifetime.current=new AbortController()
    set('waiting');warn('GPS wird gesucht …');advance({m:0,ms:0})
    try{
      if(!navigator.geolocation)throw Error('Standortzugriff nicht verfügbar.')
      const answer=await api('routes.start',{id:course.id},c.signal)
      if(c.signal.aborted)return
      ticket.current=answer.id
      const record=routeTracker(course.points)
      const fixes:Fix[]=[]
      let zero=0,ended=false
      const watch=navigator.geolocation.watchPosition(async position=>{
        if(c.signal.aborted||ended)return
        const {longitude,latitude,accuracy}=position.coords
        const {timestamp}=position
        const point:Fix['point']=[longitude,latitude]
        const now=performance.now()
        if(document.hidden)return stop('Im Hintergrund unterbrochen. Keine Wertung.')
        if(!isFreshLiveGpsFix({timestampMs:timestamp,latitude,longitude,accuracyM:accuracy},Date.now()) ||
          !Number.isFinite(accuracy)||accuracy<=0||accuracy>MAX_ACCURACY_M){
          if(!fixes.length)warn('Warte auf einen präziseren GPS-Fix …')
          return
        }
        if(!fixes.length){
          const gap=meters(point,course.points[0])
          if(gap>accuracy+3){warn('Noch '+km(gap)+' bis zum Start.');return}
          zero=timestamp;started.current=now
        }
        const ms=Math.round(timestamp-zero)
        if(fixes.length && ms<=fixes[fixes.length-1].ms)return
        if(Math.abs(now-started.current-ms)>MAX_LIVE_FIX_AGE_MS)return stop('Zeitbasis unterbrochen. Keine Wertung.')
        try{
          const fix={point,accuracy,ms}
          const result=record(fix)
          if(fixes.length>=4000)throw Error('Aufzeichnungslimit erreicht. Keine Wertung.')
          fixes.push(fix);last.current=now
          advance({m:result.m,ms})
          if(!result.finished){set('running');warn('');return}
          ended=true
          navigator.geolocation.clearWatch(watch)
          set('saving')
          if(readPref(userId,'audio')==='on')playArcadeFinishSfx()
          await api('routes.finish',{id:course.id,ticket:ticket.current,fixes,share},c.signal)
          if(!c.signal.aborted){saveTrace(result.trace);set('finished')}
        }catch(e){if(!c.signal.aborted)stop(e.message)}
      },err=>{if(!c.signal.aborted&&!ended)stop(err.code===1?'Standortzugriff verweigert.':'GPS nicht verfügbar. Keine Wertung.')},
      {enableHighAccuracy:true,maximumAge:0,timeout:15000})
      c.signal.addEventListener('abort',()=>navigator.geolocation.clearWatch(watch),{once:true})
    }catch(e){if(!c.signal.aborted)stop(e.message)}
  }
  const done=phase==='finished'
  const gap=ghost?step.m-atTime(ghost.points,step.ms):0
  return <section className="st-stack rt-run">
    <small>STREET ROUTES · {km(course.meters)}</small><h1>{course.name}</h1>
    {done?<Result userId={userId} routeId={course.id} id={ticket.current} mode="route" ms={step.ms} distance={course.meters} points={trace} opponentMs={ghost?.ms}/>:
      <div className="st-box aero-glass">
        {active||phase==='saving'?<>
          <small>{phase==='saving'?'ZIEL · SPEICHERN …':'LIVE · GPS-ZEIT'}</small>
          <b className="rt-clock">{clock(step.ms)}</b>
          <progress value={step.m} max={course.meters} aria-label="Streckenfortschritt"/>
          <h2>{km(step.m)} · noch {km(course.meters-step.m)}</h2>
          {ghost&&<strong>Ghost · {km(Math.abs(gap))} {gap<0?'zurück':'vorn'}</strong>}
        </>:<>
          <h2><Satellite size={21}/>{ghost?'Ghost · '+ghost.name:'Solo'}</h2>
          <p>Die Uhr startet mit dem ersten genauen GPS-Signal bei A. Die Web-Beta benötigt den Bildschirm im Vordergrund. Achte auf den Weg.</p>
          <p>Zur Prüfung sendest du die GPS-Spur nach dem Ziel an den lokalen Testserver. Im Verlauf bleiben nur Zeit und Fortschritt.</p>
          <label><input type="checkbox" checked={ready} disabled={busy} onChange={e=>agree(e.target.checked)}/> Strecke und Auslauf vor Ort geprüft</label>
          {Boolean(course.public)&&<label><input type="checkbox" disabled={busy} checked={share} onChange={e=>publish(e.target.checked)}/> Zeit und Ghost in der Testwertung öffentlich teilen</label>}
        </>}
        {note&&<p role="status">{note}</p>}
        {busy?<button className="aero-button" onClick={()=>stop('Abgebrochen. Keine Wertung.')}>Abbrechen</button>:phase!=='saving'&&
          (userId?<button className="aero-cta" disabled={!ready} onClick={start}><Flag size={19}/>GPS aktivieren &amp; starten</button>:<Link to="/login" className="aero-cta">Anmelden</Link>)}
      </div>}
    {!busy&&phase!=='saving'&&<Link className="aero-button" to={'/routes?id='+course.id}>Zur Strecke</Link>}
  </section>
}
