import { useState,useRef,useEffect,useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Flag, Satellite, Swords, Ghost, Play } from 'lucide-react'
import { keepPracticeTime, onDevice } from './deviceCourses'
import { readPosition } from './position'
import { ghostFixOrder } from '../lib/ghostGpsReadiness'
import { api, StreetError, sessionSignal } from './api'
import { useScreenWakeLock } from '../hooks/useScreenWakeLock'
import { matchesRouteReceipt } from './live/routeReceipt'
import { atTime,cumulative,routeTracker,meters,type Fix,type Progress } from './geometry'
import { MAX_ACCURACY_M,MAX_LIVE_FIX_AGE_MS,isFreshLiveGpsFix } from '../lib/sprintGps'
import { useRaceCoach } from './motion/useRaceCoach'
import { playArcadeFinishSfx,scheduleArcadeStartSfx,unlockRaceAudio } from '../lib/arcadeRaceAudio'
import { duelClockDiscontinuous } from '../lib/duelClock'
import { readPref } from './motion/settings'
import Runner from './motion/Runner'
import { CoursePreview } from './ui/RacePreview'
import { routeLiveHint, routeMetres } from './courseUnits'
import RouteTrace from './RouteTrace'
import RouteTitle from './RouteTitle'
import Result from './Result'
import RouteLobby,{type RouteStart} from './live/RouteLobby'
import { km,clock,type Course,type Entry } from './Routes'

type Props={userId?:string,course:Course,ghost?:Entry,duel:boolean}
type Standing={state:string,opponentMs?:number}
type Phase='idle'|'waiting'|'running'|'saving'|'finished'|'error'
export default function RouteRun({course,userId,ghost,duel}:Props){
  const local=onDevice(course.id)
  const [accuracy,signal]=useState<number>()
  const [fixAt,sampled]=useState<number>()
  const [now,tick]=useState(0)
  const waitingSince=useRef(0)
  const [phase,set]=useState<Phase>('idle')
  const [note,warn]=useState('')
  const [share,publish]=useState(false)
  const [ready,agree]=useState(false)
  const [step,advance]=useState({m:0,ms:0,turnPending:false})
  const [trace,saveTrace]=useState<Progress[]>([])
  const [standing,show]=useState<Standing>()
  const [count,countdown]=useState(0)
  const lifetime=useRef<AbortController>()
  const ticket=useRef('')
  const last=useRef(0)
  const metres=routeMetres(course.meters,step.m)
  const active=phase==='running'
  const busy=phase==='waiting'||active
  const wake=useScreenWakeLock(busy)
  const fixAge=fixAt===undefined ? null : Math.max(0,now-fixAt)
  const stale=fixAge!==null&&fixAge>MAX_LIVE_FIX_AGE_MS
  const liveFix=!!accuracy&&fixAge!==null&&!stale
  const progressReady=liveFix&&!step.turnPending
  const ghostM=ghost?atTime(ghost.points,step.ms):undefined
  const gap=ghostM===undefined?0:step.m-ghostM
  const compare=ghost&&(!active||progressReady)
  const resolved=Math.abs(gap)>2*MAX_ACCURACY_M
  const ghostFinished=ghost&&step.ms>=ghost.ms
  const routeDistances=useMemo(()=>cumulative(course.points),[course.points])
  useRaceCoach({userId,remainingM:active&&progressReady?course.meters-step.m:null,active,route:true,finished:phase==='finished',
    audioEnabled:progressReady,ghostGapM:ghost && progressReady && step.ms<ghost.ms?gap:null,recordGhost:Boolean(ghost?.eligible&&course.history.find(h=>h.eligible)?.id===ghost.id),
    routePoints:course.points,routeDistances,progressM:step.m})
  // Age the displayed measurement from GPS acquisition. The race watchdog
  // below separately enforces the existing arrival-time limit.
  useEffect(()=>{
    if(!active||fixAt===undefined||!accuracy)return
    const handle=window.setTimeout(()=>tick(Date.now()),Math.max(0,fixAt+MAX_LIVE_FIX_AGE_MS+1-Date.now()))
    return ()=>window.clearTimeout(handle)
  },[active,fixAt,accuracy])
  useEffect(()=>()=>lifetime.current?.abort(),[])
  function stop(reason:string){
    lifetime.current?.abort();set('error');warn(reason);countdown(0);agree(false)
  }
  useEffect(()=>{
    if(!busy)return
    const timer=setInterval(()=>{
      if(!active)tick(Date.now())
      if(active && performance.now()-last.current>MAX_LIVE_FIX_AGE_MS)stop('GPS-Signal verloren. Keine Wertung.')
    },500)
    return ()=>clearInterval(timer)
  },[busy,active])

  async function start(race?:RouteStart){
    lifetime.current?.abort()
    const c=lifetime.current=new AbortController()
    waitingSince.current=Date.now();tick(waitingSince.current);sampled(undefined)
    signal(undefined);set('waiting');warn('GPS wird gesucht …');advance({m:0,ms:0,turnPending:false});show(undefined)
    const offset=Date.now()-performance.now()
    const deadline=race?race.epoch-offset:0
    let ended=false,stored=false,submitted=false,beat:number,interval:number
    let pollGeneration=0
    let retire:ReturnType<typeof scheduleArcadeStartSfx>
    // A cached document can receive pagehide without visibilitychange.
    // Invalidate queued GPS callbacks immediately, including while waiting
    // for the start ticket. Once the finish is frozen, preserve its upload.
    const suspend=()=>{
      if(!ended&&!c.signal.aborted)stop('Im Hintergrund unterbrochen. Keine Wertung.')
    }
    const visibility=()=>{if(document.hidden)suspend()}
    const detach=()=>{
      window.removeEventListener('pagehide',suspend)
      document.removeEventListener('visibilitychange',visibility)
    }
    window.addEventListener('pagehide',suspend)
    document.addEventListener('visibilitychange',visibility)
    c.signal.addEventListener('abort',()=>{
      detach()
      clearTimeout(beat);clearInterval(interval);retire?.()
      if(race&&!submitted)void api('lobby.abort',{lobby:race.lobby}).catch(()=>{})
    },{once:true})
    async function heartbeat(){
      if(c.signal.aborted||!race)return
      const request=++pollGeneration
      try{
        const info=await api<Standing>('lobby.status',{lobby:race.lobby},c.signal)
        if(c.signal.aborted||pollGeneration!==request)return
        if(info.state==='aborted'&&!ended)return stop('Duell abgebrochen. Keine Wertung.')
        if(stored)show(info)
        if(['completed','aborted'].includes(info.state))return
      }catch{if(c.signal.aborted||pollGeneration!==request)return}
      beat=window.setTimeout(heartbeat,stored?2500:6500)
    }
    try{
      if(document.hidden)return suspend()
      if(!window.isSecureContext||!navigator.geolocation)throw Error('Standortzugriff nicht verfügbar.')
      // Request location inside the tap, before any network round trip.
      // For account runs, only samples received after the start ticket count.
      ticket.current=race?.ticket||''
      let ticketReady=local||!!race
      const settings={enableHighAccuracy:true,maximumAge:0,timeout:15000}
      let latest:number|null=null
      let interruptions=0
      const onError=(err:GeolocationPositionError)=>{
        if(c.signal.aborted||ended)return
        if(err.code===1)return stop('Standort blockiert. Für diese Seite erlauben und am iPhone „Genauer Standort“ aktivieren.')
        // POSITION_UNAVAILABLE and TIMEOUT can be temporary. The watch
        // remains active until the start deadline or the live gap limit.
        if(fixes.length)signal(undefined)
        if(!fixes.length){
          // A provider change can enqueue the new position and the error
          // together. Compare position timestamps only with other fixes.
          // Retire one-shots from before the error, independently of time.
          interruptions++
          anchor=undefined;sampled(undefined);signal(undefined);warn('GPS kurzzeitig nicht verfügbar. Suche weiter bei A …')
        }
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
          sampled(anchor.ms);signal(Math.ceil(anchor.accuracy));tick(Date.now())
          set('running');warn('')
        },50)
      }
      const receive=async (position:GeolocationPosition)=>{

        if(c.signal.aborted||ended)return
        const {longitude,latitude,accuracy}=position.coords
        const {timestamp}=position
        if(!fixes.length){
          const observed=Date.now()
          if(ticketReady){
            const order=ghostFixOrder(latest,{timestampMs:timestamp},observed)
            if(order.ignore)return
            latest=order.timestampMs
          }
          tick(observed)
          sampled(Number.isFinite(timestamp)&&timestamp<=observed ? timestamp : undefined)
          signal(Number.isFinite(accuracy)&&accuracy>0?Math.ceil(accuracy):undefined)
        }
        if(!ticketReady){warn('Standort empfangen. Bestätige den Start …');return}
        const point:Fix['point']=[longitude,latitude]
        const now=performance.now()
        if(document.hidden||duelClockDiscontinuous(offset,Date.now(),now))return stop('Zeitbasis unterbrochen. Keine Wertung.')
        if(!isFreshLiveGpsFix({timestampMs:timestamp,latitude,longitude,accuracyM:accuracy},Date.now()) ||
          !Number.isFinite(accuracy)||accuracy<=0||accuracy>MAX_ACCURACY_M){
          if(fixes.length)signal(undefined)
          if(!fixes.length){
            anchor=undefined
            warn(accuracy>MAX_ACCURACY_M
              ? 'Benötigt ± '+MAX_ACCURACY_M+' m oder besser. Aktiviere „Genauer Standort“ und geh ins Freie.'
              : 'Warte auf eine aktuelle GPS-Position. Bleib bei Start A.')
          }
          return
        }
        if(!fixes.length){
          if(race&&timestamp>race.epoch)return
          const toStart=meters(point,course.points[0])
          if(toStart>accuracy+3){anchor=undefined;warn('Noch '+km(toStart)+' bis zum Start A.'+(race?'':' Die Uhr startet dort automatisch.'));return}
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
          advance({m:result.m,ms,turnPending:result.turnPending})
          if(!result.finished){
            sampled(timestamp);tick(Date.now());signal(Math.ceil(accuracy))
            set('running');warn('');return
          }
          ended=true
          detach()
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
            fixes.length=0
            try{keepPracticeTime(userId,course.id,result.trace,ms);warn('')}
            catch{warn('Dein Ergebnis konnte nicht für diese Sitzung gespeichert werden.')}
            saveTrace(result.trace);set('finished');return
          }
          // A lost response is not a rejected run. Once the upload starts,
          // unmount must not cancel the other runner's still-valid ticket.
          const id=ticket.current
          submitted=true
          let outcome:Standing|undefined
          try{
            const answer=await api('routes.finish',{id:course.id,ticket:id,lobby:race?.lobby,fixes,share},sessionSignal)
            if(answer?.id!==id)throw Error('Zielbestätigung fehlt.')
            outcome=answer.duel
          }catch(error){
            if(c.signal.aborted)return
            if(error instanceof StreetError && error.status===400){
              submitted=false
              throw error
            }
            warn('Zielbestätigung fehlt. Prüfe deinen gespeicherten Lauf …')
            const receipt=await api('run.read',{id},c.signal).catch(()=>null)
            if(c.signal.aborted)return
            if(!matchesRouteReceipt(receipt,{ticket:id,owner:userId,route:course.id,distance:course.meters,ms})){
              return stop('Speicherung nicht bestätigt. Prüfe „Meine Rennen“, bevor du neu startest.')
            }
          }finally{fixes.length=0}
          if(c.signal.aborted)return
          stored=true
          // Supersede any pre-finish poll. A late 'running' must not undo
          // a completed match, even if the second runner finished first.
          pollGeneration++
          clearTimeout(beat)
          saveTrace(result.trace);show(outcome);warn('');set('finished')
          if(race && outcome?.state!=='completed' && outcome?.state!=='aborted')void heartbeat()
        }catch(e){if(!c.signal.aborted)stop(e.message)}
      }
      if(!race){
        const expiry=setTimeout(()=>{
          if(!ended&&!c.signal.aborted&&!fixes.length)stop('Kein zuverlässiger Start bei A innerhalb von 45 Sekunden. Bitte erneut versuchen.')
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
        signal(undefined);sampled(undefined)
        ticketReady=true
        warn('Warte auf GPS bei A …')
      }
      const watch=navigator.geolocation.watchPosition(receive,onError,settings)
      if(c.signal.aborted){navigator.geolocation.clearWatch(watch);return}
      // A stationary phone may send its only fix during the ticket request.
      // Keep that sample out of the race. While waiting at A, ask for a
      // new, uncached position if the watch has stopped delivering updates.
      let pending=false
      const refresh=()=>{
        if(c.signal.aborted||ended||fixes.length||pending||document.hidden)return
        if(latest!==null && Date.now()-latest<1500)return
        pending=true
        const generation=interruptions
        readPosition(position=>{
          pending=false
          if(generation===interruptions&&!fixes.length&&!document.hidden)void receive(position)
        },error=>{
          pending=false
          if(error?.code===1&&!fixes.length)onError(error)
        },{enableHighAccuracy:true,maximumAge:0,timeout:6000},c.signal)
      }
      const timer=window.setInterval(()=>{
        if(ended||fixes.length){clearInterval(timer);return}
        refresh()
      },2000)
      c.signal.addEventListener('abort',()=>{clearInterval(timer);navigator.geolocation.clearWatch(watch)},{once:true})
    }catch(e){if(!c.signal.aborted)stop(e.message)}
  }
  const done=phase==='finished'
  const pendingDuel=duel && standing?.state!=='completed' && standing?.state!=='aborted'
  const inLobby=duel && ready && (phase==='idle'||phase==='error')
  const preparing=phase==='idle'||phase==='error'
  const locating=phase==='waiting'&&count===0
  const modeName=duel?'Live-Duell':ghost?'Ghost · '+ghost.name:'Solo'
  const waitSeconds=Math.max(0,Math.floor((now-waitingSince.current)/1000))
  return <section className="st-stack rt-run" data-phase={count>0?'countdown':phase}>
    <header className="rt-venue">
      {preparing&&<Link className="aero-glass rt-back" aria-label="Zur Strecke" to={'/routes?id='+course.id}><ArrowLeft size={21}/></Link>}
      {done?<Flag size={22} aria-hidden/>:<span className="rt-self"><Runner userId={userId} portrait/></span>}
      {preparing?<RouteTitle name={course.name}
        kicker={phase==='error'?modeName+' · '+km(course.meters):inLobby?'STREET ROUTES · '+km(course.meters):'STREET ROUTES'}/>
        :<div>
          <small>STREET ROUTES · {active||phase==='saving'?metres.total:km(course.meters)}</small>
          <h1>{course.name}</h1>
        </div>}
    </header>
    {(locating||preparing&&!(duel&&ready))&&<div className="rt-pregame aero-glass">
      {phase==='error'?<div className="rt-gps">
        <b><Satellite size={18} aria-hidden/>Lauf gestoppt</b>
        <p role="status">{note}</p>
      </div>:<div className="rt-brief-title"><small>START BEI A</small><strong>{km(course.meters)}</strong></div>}
      <RouteTrace path={course.points} progress={0} preview/>
      {!locating&&<CoursePreview path={course.points} distance={course.meters} userId={userId}/>}
    </div>}
    {done?<>{duel&&standing?.state!=='completed'&&<p role="status">{standing?.state==='aborted'?'Kein Duellergebnis.':'Warte auf die zweite bestätigte Zeit …'}</p>}
      {local&&<p role="status">{note||'Privates Training · nur für diese Sitzung · keine Rangwertung'}</p>}
      <Result pendingDuel={pendingDuel} path={course.points} userId={userId} routeId={course.id} id={ticket.current} mode="route" ms={step.ms} distance={course.meters} points={trace} opponentMs={duel ? standing?.state==='completed' ? standing.opponentMs : undefined : ghost?.ms}/></>:
      <div className="st-box aero-glass">
        {active||phase==='saving'?<>
          <div className="rt-telemetry">
            <small className="rt-live-label">{phase==='saving'?'ZIEL · SPEICHERN …':'LIVE · GPS-ZEIT'}</small>
            {active&&<span data-ready={liveFix}><Satellite size={16} aria-hidden/>
              {liveFix?'GPS ± '+accuracy+' m':'GPS wartet'}</span>}
          </div>
          <b className="rt-clock" role="timer" data-long={step.ms>=5_999_995||undefined}>{clock(step.ms)}</b>
          <div className="rt-live-trace" data-stale={active&&!progressReady||undefined}>
            <RouteTrace path={course.points} progress={step.m} ghost={compare&&resolved&&!ghostFinished?ghostM:undefined}/>
            <div className="rt-live-progress">
              <span><small>Distanz</small>{metres.done}</span>
              <progress value={step.m} max={course.meters} aria-label="Streckenfortschritt"/>
              <span><small>Noch</small>{metres.left}</span>
            </div>
          </div>
          {compare&&<strong className="rt-gap">
            <span>Ghost</span>
            {ghostFinished?'im Ziel':!resolved?'Abstand unklar':gap<0?'Du liegst '+km(-gap)+' zurück':'Du liegst '+km(gap)+' vorn'}
          </strong>}
        </>:<>
          {!inLobby&&phase!=='error'&&<h2 className="rt-format">{duel?<Swords size={22}/>:ghost?<Ghost size={22}/>:<Play size={22}/>}{modeName}</h2>}
          {count>0?<div className="rt-countdown">
            <span>START IN</span><strong key={count}>{count}</strong>
            <progress max={10} value={count} aria-label="Sekunden bis zum Start"/>
          </div>:locating?<p className="rt-consent">
            {local?'Nur für diese Sitzung':share?'Zeit und Ghost öffentlich':duel?'Zeit für deinen Gegner sichtbar':'Privater Verlauf'}
            {' · '}{duel?'Gemeinsamer Start bei A':'Automatischer Start bei A'}
          </p>:<>
          {inLobby?<p className="rt-disclosure">GPS-Spur zur Prüfung an den Testserver. Dein Gegner sieht deine Zeit.</p>:<>
          <p className="rt-signal"><b>{duel?'Gemeinsamer Countdown bei A.':'Start mit genauem GPS bei A.'}</b> Display anlassen, Blick auf den Weg.</p>
          <p>{local?'Training nur für diese Sitzung. GPS-Daten bleiben auf deinem Gerät.':'GPS-Spur zur Prüfung an den Testserver. Zeit und Fortschritt im Verlauf.'}{duel&&' Dein Gegner sieht deine Zeit.'}</p>
          </>}
          <label className="rt-verify"><input type="checkbox" checked={ready} disabled={busy} onChange={e=>{agree(e.target.checked);if(e.target.checked&&readPref(userId,'audio')==='on')void unlockRaceAudio()}}/> Strecke und Auslauf vor Ort geprüft</label>
          {Boolean(course.public)&&<label className="rt-post-time"><input type="checkbox" disabled={busy} checked={share} onChange={e=>publish(e.target.checked)}/> Zeit und Ghost öffentlich teilen</label>}
          </>}
        </>}
        {active&&<small className="rt-screen" role="status">{routeLiveHint(liveFix,step.turnPending,wake==='held')}</small>}
        {phase==='saving'&&note&&<p role="status">{note}</p>}
        {phase!=='saving'&&phase!=='error'&&note&&<div className={'rt-gps '+(phase==='waiting'&&fixAge!==null&&!stale&&accuracy&&accuracy<=MAX_ACCURACY_M?'ready':'')}>
          <b><Satellite size={18}/>{accuracy?'GPS ± '+accuracy+' m':'GPS · Suche …'}
            {phase==='waiting'&&<small>{fixAge===null ? waitSeconds+' s' : (fixAge/1000).toFixed(1)+' s alt'}</small>}
          </b>
          <p role="status">{phase==='waiting'&&stale?'Position veraltet. Suche weiter bei A …'
            : phase==='waiting'&&fixAge===null&&waitSeconds>=7?'Kein GPS-Signal. Geh ins Freie und prüfe „Genauer Standort“ in den Ortungsdiensten.':note}</p>
        </div>}
        {busy?<button className="aero-button rt-stop" onClick={()=>stop('Abgebrochen. Keine Wertung.')}>Abbrechen</button>:phase!=='saving'&&
          (!userId&&!local?<Link to="/login" className="aero-cta">Anmelden</Link>:duel?ready&&<RouteLobby origin={course.points[0]} routeId={course.id} userId={userId} onStart={start}/>:<button className="aero-cta" disabled={!ready} title={ready?undefined:'Bestätige zuerst die Streckenprüfung.'} onClick={()=>start()}><Flag size={19}/>GPS aktivieren &amp; starten</button>)}
      </div>}
    {done&&<Link className="aero-button" to={'/routes?id='+course.id}>Zur Strecke</Link>}
  </section>
}
