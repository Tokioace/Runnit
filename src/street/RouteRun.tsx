import { useState,useRef,useEffect,useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Flag, Satellite, Swords, Ghost, Play } from 'lucide-react'
import { keepPracticeTime, onDevice } from './deviceCourses'
import { api } from './api'
import { atTime,cumulative,routeTracker,meters,type Fix,type Progress } from './geometry'
import { MAX_ACCURACY_M,MAX_LIVE_FIX_AGE_MS,isFreshLiveGpsFix } from '../lib/sprintGps'
import { useRaceCoach } from './motion/useRaceCoach'
import { playArcadeFinishSfx,scheduleArcadeStartSfx,unlockRaceAudio } from '../lib/arcadeRaceAudio'
import { duelClockDiscontinuous } from '../lib/duelClock'
import { readPref } from './motion/settings'
import Runner from './motion/Runner'
import RouteTrace from './RouteTrace'
import Result from './Result'
import RouteLobby,{type RouteStart} from './live/RouteLobby'
import { km,clock,type Course,type Entry } from './Routes'

type Props={userId?:string,course:Course,ghost?:Entry,duel:boolean}
type Standing={state:string,opponentMs?:number}
type Phase='idle'|'waiting'|'running'|'saving'|'finished'|'error'
export default function RouteRun({course,userId,ghost,duel}:Props){
  const local=onDevice(course.id)
  const [accuracy,signal]=useState<number>()
  const [phase,set]=useState<Phase>('idle')
  const [note,warn]=useState('')
  const [share,publish]=useState(false)
  const [ready,agree]=useState(false)
  const [step,advance]=useState({m:0,ms:0})
  const [trace,saveTrace]=useState<Progress[]>([])
  const [standing,show]=useState<Standing>()
  const [count,countdown]=useState(0)
  const lifetime=useRef<AbortController>()
  const ticket=useRef('')
  const last=useRef(0)
  const active=phase==='running'
  const busy=phase==='waiting'||active
  const gap=ghost?step.m-atTime(ghost.points,step.ms):0
  const routeDistances=useMemo(()=>cumulative(course.points),[course.points])
  useRaceCoach({userId,remainingM:active?course.meters-step.m:null,active,route:true,finished:phase==='finished',
    ghostGapM:ghost && step.ms<ghost.ms?gap:null,recordGhost:Boolean(ghost?.eligible&&course.history.find(h=>h.eligible)?.id===ghost.id),
    routePoints:course.points,routeDistances,progressM:step.m})
  useEffect(()=>()=>lifetime.current?.abort(),[])
  function stop(reason:string){
    lifetime.current?.abort();set('error');warn(reason);countdown(0);agree(false)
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

  async function start(race?:RouteStart){
    lifetime.current?.abort()
    const c=lifetime.current=new AbortController()
    signal(undefined);set('waiting');warn('GPS wird gesucht …');advance({m:0,ms:0});show(undefined)
    const offset=Date.now()-performance.now()
    const deadline=race?race.epoch-offset:0
    let ended=false,stored=false,beat:number,interval:number
    let retire:ReturnType<typeof scheduleArcadeStartSfx>
    c.signal.addEventListener('abort',()=>{
      clearTimeout(beat);clearInterval(interval);retire?.()
      if(race&&!stored)void api('lobby.abort',{lobby:race.lobby}).catch(()=>{})
    },{once:true})
    async function heartbeat(){
      if(c.signal.aborted||!race)return
      try{
        const info=await api<Standing>('lobby.status',{lobby:race.lobby},c.signal)
        if(c.signal.aborted)return
        if(info.state==='aborted'&&!ended)return stop('Duell abgebrochen. Keine Wertung.')
        if(stored)show(info)
        if(['completed','aborted'].includes(info.state))return
      }catch{if(c.signal.aborted)return}
      beat=window.setTimeout(heartbeat,stored?2500:6500)
    }
    try{
      if(!navigator.geolocation)throw Error('Standortzugriff nicht verfügbar.')
      // Request location inside the tap, before any network round trip.
      // For account runs, only samples received after the start ticket count.
      ticket.current=race?.ticket||''
      let ticketReady=local||!!race
      const settings={enableHighAccuracy:true,maximumAge:0,timeout:15000}
      const onError=(err:GeolocationPositionError)=>{
        if(c.signal.aborted||ended)return
        if(err.code===1)return stop('Standort blockiert. Erlaube den Standort für diese Website und aktiviere auf dem iPhone „Genauer Standort“.')
        // POSITION_UNAVAILABLE and TIMEOUT can be temporary. The watch
        // remains active until the start deadline or the live gap limit.
        if(!fixes.length){anchor=undefined;signal(undefined);warn('GPS kurzzeitig nicht verfügbar. Suche weiter bei A …')}
      }
      const record=routeTracker(course.points)
      const fixes:Fix[]=[]
      let zero=0,started=0
      let anchor:Fix|undefined
      if(race){
        heartbeat()
        if(readPref(userId,'audio')==='on')retire=scheduleArcadeStartSfx(race.epoch,deadline)
        interval=window.setInterval(()=>{
          const remaining=deadline-performance.now()
          if(duelClockDiscontinuous(offset,Date.now(),performance.now())||document.hidden||remaining< -250)
            return stop('Startzeit nicht zuverlässig. Keine Wertung.')
          countdown(Math.max(0,Math.ceil(remaining/1000)))
          if(remaining>0)return
          clearInterval(interval)
          if(!anchor||race.epoch-anchor.ms>MAX_LIVE_FIX_AGE_MS)return stop('Kein aktuelles GPS-Signal bei A. Bitte neu starten.')
          const fix={...anchor,ms:0}
          record(fix);fixes.push(fix)
          zero=race.epoch;started=last.current=deadline
          set('running');warn('')
        },50)
      }
      const receive=async (position:GeolocationPosition)=>{

        if(c.signal.aborted||ended)return
        const {longitude,latitude,accuracy}=position.coords
        const {timestamp}=position
        if(!fixes.length)signal(Number.isFinite(accuracy)&&accuracy>0?Math.ceil(accuracy):undefined)
        if(!ticketReady){warn('Standort empfangen. Bestätige den Start …');return}
        const point:Fix['point']=[longitude,latitude]
        const now=performance.now()
        if(document.hidden||duelClockDiscontinuous(offset,Date.now(),now))return stop('Zeitbasis unterbrochen. Keine Wertung.')
        if(!isFreshLiveGpsFix({timestampMs:timestamp,latitude,longitude,accuracyM:accuracy},Date.now()) ||
          !Number.isFinite(accuracy)||accuracy<=0||accuracy>MAX_ACCURACY_M){
          if(!fixes.length){anchor=undefined;warn('Warte auf ein aktuelles Signal mit höchstens ± '+MAX_ACCURACY_M+' m. Aktiviere den genauen Standort und geh ins Freie.')}
          return
        }
        if(!fixes.length){
          if(race&&timestamp>race.epoch)return
          const toStart=meters(point,course.points[0])
          if(toStart>accuracy+3){anchor=undefined;warn('Noch '+km(toStart)+' bis zum Start.');return}
          if(race){anchor={point,accuracy,ms:timestamp};warn('Startposition erkannt.');return}
          zero=timestamp;started=now
        }
        const ms=Math.round(timestamp-zero)
        if(fixes.length && ms<=fixes[fixes.length-1].ms)return
        if(Math.abs(now-started-ms)>MAX_LIVE_FIX_AGE_MS)return stop('Zeitbasis unterbrochen. Keine Wertung.')
        try{
          const fix={point,accuracy,ms}
          const result=record(fix)
          if(fixes.length>=15000)throw Error('Aufzeichnungslimit erreicht. Keine Wertung.')
          fixes.push(fix);last.current=now
          advance({m:result.m,ms})
          if(!result.finished){set('running');warn('');return}
          ended=true
          navigator.geolocation.clearWatch(watch)
          set('saving')
          if(readPref(userId,'audio')==='on')playArcadeFinishSfx()
          // The midpoint estimate can lead the server by half the round trip.
          // Wait out that uncertainty AFTER freezing the GPS time. Never adjust
          // a finish or widen the server's validation window to make it fit.
          if(race){
            await new Promise(resolve=>setTimeout(resolve,Math.ceil(race.uncertaintyMs)+3))
            if(c.signal.aborted)return
          }
          if(local){
            if(fixes.length<4)throw Error('Zu wenige Messpunkte für den Zieleinlauf.')
            try{keepPracticeTime(userId,course.id,result.trace,ms);warn('')}
            catch{warn('Dein Ergebnis konnte in diesem Tab nicht gespeichert werden.')}
            saveTrace(result.trace);set('finished');return
          }
          const answer=await api('routes.finish',{id:course.id,ticket:ticket.current,lobby:race?.lobby,fixes,share},c.signal)
          stored=true
          if(!c.signal.aborted){saveTrace(result.trace);show(answer.duel);set('finished')}
        }catch(e){if(!c.signal.aborted)stop(e.message)}
      }
      if(!race){
        const expiry=setTimeout(()=>{
          if(!c.signal.aborted&&!fixes.length)stop('Kein zuverlässiger Start bei A innerhalb von 45 Sekunden. Bitte erneut versuchen.')
        },45000)
        c.signal.addEventListener('abort',()=>clearTimeout(expiry),{once:true})
      }
      if(!ticketReady){
        // Begin the permission prompt on the user's tap. Do not rely on a
        // stationary watch firing twice if the first fix beats the server.
        navigator.geolocation.getCurrentPosition(p=>{
          if(!ticketReady)void receive(p)
        },e=>{if(e.code===1&&!ticketReady)onError(e)},settings)
        ticket.current=(await api('routes.start',{id:course.id},c.signal)).id
        if(c.signal.aborted)return
        ticketReady=true
        warn('Warte auf GPS bei A …')
      }
      const watch=navigator.geolocation.watchPosition(receive,onError,settings)
      c.signal.addEventListener('abort',()=>navigator.geolocation.clearWatch(watch),{once:true})
    }catch(e){if(!c.signal.aborted)stop(e.message)}
  }
  const done=phase==='finished'
  return <section className="st-stack rt-run" data-phase={count>0?'countdown':phase}>
    <header className="rt-venue">
      <span className="rt-self"><Runner userId={userId} portrait/></span>
      <div>
        <small>STREET ROUTES · {km(course.meters)}</small>
        <h1>{course.name}</h1>
      </div>
    </header>
    {done?<>{duel&&standing?.state!=='completed'&&<p role="status">{standing?.state==='aborted'?'Kein Duellergebnis.':'Warte auf die zweite bestätigte Zeit …'}</p>}
      {local&&<p role="status">{note||'Privates Training · nur in diesem Tab · keine Rangwertung'}</p>}
      <Result path={course.points} userId={userId} routeId={course.id} id={ticket.current} mode="route" ms={step.ms} distance={course.meters} points={trace} opponentMs={standing?.opponentMs??ghost?.ms}/></>:
      <div className="st-box aero-glass">
        {active||phase==='saving'?<>
          <small className="rt-live-label">{phase==='saving'?'ZIEL · SPEICHERN …':'LIVE · GPS-ZEIT'}</small>
          <b className="rt-clock" data-long={step.ms>=6_000_000||undefined}>{clock(step.ms)}</b>
          <div className="rt-live-trace"><RouteTrace path={course.points} progress={step.m}/></div>
          <progress value={step.m} max={course.meters} aria-label="Streckenfortschritt"/>
          <h2 className="rt-live-progress"><span>{km(step.m)}</span> <span>noch {km(course.meters-step.m)}</span></h2>
          {ghost&&<strong>Ghost · {step.ms>=ghost.ms?'im Ziel':Math.abs(gap)<2*MAX_ACCURACY_M?'auf gleicher Höhe':km(Math.abs(gap))+(gap<0?' zurück':' vorn')}</strong>}
        </>:<>
          <h2 className="rt-format">{duel?<Swords size={22}/>:ghost?<Ghost size={22}/>:<Play size={22}/>}{duel?'Live-Duell':ghost?'Ghost · '+ghost.name:'Solo'}</h2>
          {count>0?<div className="rt-countdown">
            <span>START IN</span><strong key={count}>{count}</strong>
            <progress max={10} value={count} aria-label="Sekunden bis zum Start"/>
          </div>:<>
          <p>{duel?'Beide starten nach dem gemeinsamen Countdown bei A. Deine Zeit wird deinem Gegner angezeigt.':'Die Uhr startet mit dem ersten genauen GPS-Signal bei A.'} Lass den Bildschirm an und achte auf den Weg.</p>
          {local?<p>Training in diesem Tab. Die GPS-Messpunkte bleiben auf deinem Gerät.</p>:<p>Zur Prüfung sendest du die GPS-Spur nach dem Ziel an den Testserver. Im Verlauf bleiben Zeit und Fortschritt.</p>}
          <label className="rt-verify"><input type="checkbox" checked={ready} disabled={busy} onChange={e=>{agree(e.target.checked);if(e.target.checked&&readPref(userId,'audio')==='on')void unlockRaceAudio()}}/> Strecke und Auslauf vor Ort geprüft</label>
          {Boolean(course.public)&&<label><input type="checkbox" disabled={busy} checked={share} onChange={e=>publish(e.target.checked)}/> Zeit und Ghost in der Testwertung öffentlich teilen</label>}
          </>}
        </>}
        {note&&<div role="status" className={'rt-gps '+(accuracy&&accuracy<=MAX_ACCURACY_M?'ready':'')}>
          <b><Satellite size={18}/>{phase==='error'?'Lauf gestoppt':accuracy?'GPS ± '+accuracy+' m':'GPS · Position suchen'}</b><p>{note}</p></div>}
        {!busy&&!ready&&(local||userId)&&<p>Bestätige die Streckenprüfung, um den Start freizuschalten.</p>}
        {busy?<button className="aero-button rt-stop" onClick={()=>stop('Abgebrochen. Keine Wertung.')}>Abbrechen</button>:phase!=='saving'&&
          (!userId&&!local?<Link to="/login" className="aero-cta">Anmelden</Link>:duel?ready&&<RouteLobby routeId={course.id} userId={userId} onStart={start}/>:<button className="aero-cta" disabled={!ready} onClick={()=>start()}><Flag size={19}/>GPS aktivieren &amp; starten</button>)}
      </div>}
    {!busy&&phase!=='saving'&&<Link className="aero-button" to={'/routes?id='+course.id}>Zur Strecke</Link>}
  </section>
}
