import { km } from './courseUnits'
import { cityMode } from './city/mode'
import { useState,useEffect,useRef,useLayoutEffect } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronRight, Crown, Flag, History, Play, RotateCcw, Timer, Trophy } from 'lucide-react'
import { api, sessionOwner, sessionSignal, StreetError } from './api'
import FormGraph from './social/FormGraph'
import ResultCard from './ui/ResultCard'
import Runner from './motion/Runner'
import { Badge, comparisonTime, duelRequestPath, type Person } from './social/shared'
import type { Progress, Point } from './geometry'
import { formatRaceTime } from '../lib/runnerHistory'
import { isSprintDistance, SPRINT_DISTANCES, RECORDED_DISTANCES } from '../lib/sprintDistance'
import { closestTimeGap,courseTime } from './resultPrecision'
import { raceSoundAllowed, sharedRaceAudioContext } from '../lib/arcadeRaceAudio'
import { announce } from './motion/announcer'
import { SprintNumber } from './ui/Home'
import SprintPicker from './ui/SprintPicker'
import { sprintSelection } from './ui/sprintSelection'
import { Celebration, primeStadium } from './ui/Celebration'
import { readPref } from './motion/settings'
import type { Account } from './Street'
import './street.css'
import SprintReplay, { type SprintReplayProps } from './ui/SprintReplay'

type Review = {complete:boolean,pb?:number|null,rank?:number,previous?:number|null,rival?:Person}
type Run = {
  rival?:Person,review?:Review,onExitDuel?:()=>void,
  userId:string,id?:string,distance:number,ms:number,mode:'solo'|'ghost'|'duel'|'route',
  speed?:number|null,accel?:number|null,steps?:number|null,opponentMs?:number|null,points?:Progress[],
  path?:Point[], duelId?:string, routeId?:string, historic?:boolean, pendingDuel?:boolean
}
type Stored = Run & {id:string,route_id?:string,duel_id?:string,created:number,complete?:number,eligible?:number}

export function Replay(props:SprintReplayProps) {
  return <SprintReplay {...props} label={cityMode?'Demo':'Web-Beta'}/>
}

const modeNames={route:'Street Routes',duel:'1v1',solo:'Solo',ghost:'Ghost'}

// The timer shows centiseconds. Never round a non-zero lead to “0,00 s”.
const margin=(ms:number)=>ms>0&&ms<10?ms+' ms':formatRaceTime(ms)

export default function Result(run:Run){
  const {id='',duelId,mode,distance,ms,opponentMs,routeId,historic}=run
  const [issue,setIssue]=useState<{step:'save'|'review',retry:boolean}>()
  const [attempt,retry]=useState(0)
  const [liveReview,update]=useState<Review>()
  const writing=useRef<{id:string;receipt:Promise<{complete:boolean}>}>()
  const review=historic?run.review:liveReview
  const pb=review?.pb
  useEffect(()=>{
    // Live 1v1 replay upload already starts on the first confirmed time.
    // Read the comparison only when both traces have qualified.
    if(historic||(!id&&!duelId)||(mode==='duel'&&!opponentMs))return
    const controller=new AbortController()
    let step:'save'|'review'='review'
    async function record(){
      const signal=controller.signal
      if(!routeId&&!duelId){
        // The private summary and history are separate writes. A tap on
        // “Nochmal” retires only the review, not the account's history write.
        if(sessionOwner()!==run.userId)return
        step='save'
        if(writing.current?.id!==id){
          writing.current={id,receipt:api('run.save',run,sessionSignal)}
        }
        const outcome=await writing.current.receipt
        if(signal.aborted||sessionSignal.aborted)return
        if(!outcome.complete){update({complete:false});return}
      }
      step='review'
      const evidence=await api('run.review',{id,duelId},signal)
      if(!signal.aborted)update(evidence)
    }
    record().catch(error=>{
      if(controller.signal.aborted||sessionSignal.aborted)return
      // An acknowledged upload remains valid when only the comparison
      // failed. Repeating the read must never repeat the write.
      if(step==='save'&&writing.current?.id===id)writing.current=undefined
      const temporary=error instanceof StreetError && (error.status>=500 || error.status===408)
      setIssue({step,retry:temporary&&!cityMode&&sessionOwner()===run.userId})
    })
    return ()=>controller.abort()
  },[id,duelId,routeId,historic,mode,distance,ms,opponentMs,run.userId,attempt])
  const compared=typeof opponentMs==='number' && opponentMs>0
  const course=!!routeId||mode==='route'
  const win=compared&&ms<opponentMs
  const record=typeof pb==='number'&&ms<pb
  const heading=compared ? ms===opponentMs?'Gleichstand':ms<opponentMs?'Sieg!':'Niederlage': 'Im Ziel'
  const delta=compared ? Math.abs(ms-opponentMs) : 0
  const displayGap=closestTimeGap([ms,opponentMs,pb])
  const finishTime=(value:number)=>course?courseTime(value,displayGap):comparisonTime(value,displayGap)
  const art=course?'river':compared&&!win?'duel':mode==='solo'?'skyline-sprint':'finish'
  // A later review may still award a record badge. Do not start a second
  // crowd or interrupt a victory if the server responds mid-celebration.
  const [kind,celebrate]=useState<'win'|'record'|'finish'>()
  const complete=review?.complete
  useEffect(()=>{
    if(kind||historic||run.pendingDuel||complete===false)return
    if(win)return celebrate('win')
    if(record)return celebrate('record')
    if(compared||mode==='duel')return
    if(complete)return celebrate('finish')
    const timer=setTimeout(()=>celebrate('finish'),550)
    return ()=>clearTimeout(timer)
  },[kind,historic,run.pendingDuel,complete,win,record,compared,mode])
  const sound=mode!=='route'||readPref(run.userId,'audio')==='on'
  useEffect(()=>{
    if(!sound||historic||!compared||win||kind||record||complete===false)return
    let cancel:(()=>void)|undefined
    const timer=setTimeout(()=>{
      if(!raceSoundAllowed()||document.hidden)return
      const ctx=sharedRaceAudioContext()
      if(ctx?.state==='running')cancel=announce(ctx,delta===0?'draw':'loss')
    },520)
    return ()=>{clearTimeout(timer);cancel?.()}
  },[sound,historic,compared,win,kind,record,complete,delta])
  const gap=typeof pb==='number'?ms-pb:null
  const focus=win?margin(delta)+' Vorsprung':compared
    ? delta===0?'Auf die Millisekunde gleich':margin(delta)+' Rückstand'
    :review?.complete&&pb===null?'Erste Zeit über '+Math.round(distance)+' m'
    :gap>0?margin(gap)+' bis zur Bestzeit':''
  // A shared ghost can match your PB too. Label the comparison time,
  // without claiming it was recorded by this runner.
  const ghostAtBest=mode==='ghost'&&compared&&opponentMs===pb&&!review?.rank&&ms!==pb
  const hasBest=typeof pb==='number'&&!record&&!ghostAtBest
  const showPrevious=record&&!review.rank&&!ghostAtBest&&(historic||compared)
  // Without a public rank, a confirmed first effort sets the personal
  // benchmark. Missing evidence is distinct from a verified empty history.
  const debut=compared&&!course&&review?.complete&&pb===null&&!review.rank
  const progress=hasBest||showPrevious||debut||Boolean(review?.rank)
  const discipline=mode!=='route'&&isSprintDistance(distance)?'?distance='+distance:''
  const profile=run.userId&&run.userId!=='guest'?'/community-profile/'+encodeURIComponent(run.userId)+discipline:'/profile'
  const speed=run.speed>0?run.speed*3.6:review?.complete?distance*3600/ms:null
  // The server rechecks the other runner's current sharing and contact
  // choices. A public map cannot promise a rematch with the same person.
  const rival=!cityMode&&compared&&mode==='duel'&&review?.complete ? (historic?run.rival:review.rival) : undefined
  const opponent=cityMode?run.rival:rival
  const rematch=cityMode&&compared&&discipline&&opponent?id:undefined
  const next=rematch ? '/demo?duel=1&distance='+distance
    :rival ? duelRequestPath(rival.id,distance)
    :routeId ? '/routes?id='+routeId
    :mode==='route' ? '/routes'
    :!discipline ? '/races'
    :mode==='duel' ? '/map?distance='+distance
    :'/races?distance='+distance+'&mode='+mode
  const nextLabel=rematch||rival?'Revanche':mode==='route'&&!routeId?'Strecken':!routeId&&!discipline?'Sprint wählen':mode==='duel'?'Neues 1v1':'Nochmal'
  const place=mode==='duel'&&compared&&delta>0?(win?1:2):null
  const cheer=kind && !historic && review?.complete!==false
  return <section className="st-result" data-podium={cheer?kind:undefined}>
    <header data-place={place??undefined} className={win||!compared?'st-victory':'st-chase'}>
      <small><Flag size={15} aria-hidden/><span><span className="st-event-mode">{modeNames[mode]} · </span>{km(distance)} · {cityMode?'Demo':'Web-Beta'}</span></small>
      {cheer&&<Celebration kind={kind} userId={run.userId} repeatable race
        sound={sound}/>}
      <div className="st-verdict" role="status" aria-atomic="true">
        <h2>{heading}</h2><b>{finishTime(ms)}</b>
        {focus&&<span className="st-gap">{place&&<strong>{place}. Platz · 1v1</strong>}
          {win&&<Trophy size={15} aria-hidden/>}{focus}</span>}
      </div>
    </header>
    {record&&<div className="st-record"><Trophy size={20} aria-hidden/>Neue Bestzeit!{pb!==opponentMs&&<strong>{margin(pb-ms)} schneller</strong>}</div>}
    {review?.complete===false&&<p>Kein bestätigter Vergleich. Keine Rangwertung.</p>}
    <div className="st-classification">
      {compared&&<section className="st-race-pair aero-glass">
        <div className="st-readout">
          <small><Timer size={16} aria-hidden/>{ghostAtBest?'Du vs. Bestzeit':mode==='ghost'?'Du vs. Ghost':'Zeitvergleich'}</small>
        </div>
        {/* Bar length is relative speed over this same course, never a rank. */}
        {[ms,opponentMs].map((time,i)=><div className="st-split" key={i}>
          {opponent&&<span className="st-face" aria-hidden="true">
            {i===0?<Runner userId={run.userId} head/>:<Badge name={opponent.name}/>}
          </span>}
          <strong><span>{i===0?'Du':opponent?.name??(mode==='ghost'?'Ghost':mode==='duel'?'Rivale':'Vergleich')}</span>
            {delta>0&&time===Math.min(ms,opponentMs)&&<Crown size={14} fill="currentColor" aria-hidden/>}
          </strong>
          <div aria-hidden><i style={{width:Math.min(ms,opponentMs)/time*100+'%'}}/></div>
          <b>{finishTime(time)}</b>
        </div>)}
      </section>}
      {progress&&<dl className="st-standing aero-glass">
        {review?.rank&&<div>
          <dt><Flag size={14} aria-hidden/>{cityMode?'Demo-Rang':routeId?'Streckenrang':Math.round(distance)+' m-Rangliste'}</dt>
          <dd>{review.previous&&review.previous!==review.rank?<span>#{review.previous} → </span>:null}#{review.rank}</dd>
        </div>}
        {debut&&<div className="st-first-mark">
          <dt><Timer size={15} aria-hidden/>Erste Zeit</dt>
          <dd>{Math.round(distance)} m</dd>
        </div>}
        {showPrevious&&<div>
          <dt><Timer size={15} aria-hidden/>Vorherige Bestzeit</dt>
          <dd>{finishTime(pb)}</dd>
        </div>}
        {hasBest&&<div>
          <dt><Trophy size={14} aria-hidden/>{gap===0?'Bestzeit':'Bisherige Bestzeit'}</dt>
          <dd className={gap===0?'st-level':undefined}>{gap===0?'Eingestellt':finishTime(pb)}</dd>
          {compared&&gap>0&&!review.rank&&<small>+{margin(gap)} zur Bestzeit</small>}
        </div>}
      </dl>}
      <Link className="st-metrics aero-glass" to={profile}>
        <span className="st-dna"><img src="/street/finish-helix.webp" width={39} height={52} alt=""/><b><em>Runner </em>DNA</b></span>
        {speed!==null&&<span><small>{run.speed>0?'Spitze':'Durchschnitt'}</small>{speed.toFixed(1).replace('.',',')} km/h</span>}
        {run.steps>0&&<span><small>Schritte</small>{run.steps}</span>}
        <ChevronRight size={17} aria-hidden/>
      </Link>
    </div>
    <div className="st-duo">
      {cityMode?<Link className="aero-button" to="/rivals">Demo-Crew</Link>:<ResultCard key={[id,ms,distance].join('/')}
        event={(course?'STREET ROUTES':modeNames[mode].toUpperCase())+'  /  '+Math.round(distance)+' M'}
        art={art} time={finishTime(ms)}/>}
      <Link className="aero-cta" to={next} onClick={e=>{
        // A new duel can have exactly the same map URL. Retire the result
        // only for a normal in-tab activation, never for a new tab.
        if(e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&!e.defaultPrevented)
          run.onExitDuel?.()
      }} state={rematch?{rematch,fromPicker:true}:undefined}
        aria-label={rival?'Revanche mit '+rival.name+' anfragen':undefined}><RotateCcw size={16}/>{nextLabel}</Link>
    </div>
    {issue&&<div className="st-recovery aero-glass">
      <p role="status">{issue.step==='save'?'Verlauf noch nicht bestätigt.':writing.current?.id===id&&!duelId&&!routeId
        ?'Verlauf gespeichert. Vergleich fehlt.':'Vergleich gerade nicht verfügbar.'}</p>
      {issue.retry&&<button className="aero-button" onClick={()=>{
        if(sessionOwner()!==run.userId)return
        setIssue(undefined)
        retry(i=>i+1)
      }} aria-label={issue.step==='save'?'Verlauf erneut speichern':'Vergleich erneut laden'}>
        <RotateCcw size={16} aria-hidden/>{issue.step==='save'?'Speichern':'Neu laden'}
      </button>}
    </div>}
    {!issue&&attempt>0&&!review&&<p role="status">Prüfe Verlauf …</p>}
    <Replay userId={run.userId} mode={mode} distance={distance} ms={ms} points={run.points} path={run.path}/>
  </section>
}

const isCourse=(run:Stored)=>Boolean(run.route_id)||run.mode==='route'
const historyState=(run:Stored)=>{
  if(!run.complete)return 'Spur fehlt'
  if(run.mode==='duel'&&!run.eligible)return 'Ohne Vergleich'
  if(cityMode)return 'Demo'
  return run.eligible?'Testlauf':'Persönlich'
}

function FirstRun({search}:{search:string}){
  const [meters,select]=useState(()=>sprintSelection(search,60).distance)
  return <section className="st-debut" aria-label="Erster Sprint">
    <div className="st-debut-call">
      <h2 className="aero-title">Deine erste Zeit</h2>
      <SprintNumber distance={meters}/>
      <p>Starte solo. Dein schnellster Lauf wird dein Ghost auf diesem Gerät.</p>
    </div>
    <div className="st-debut-picks">
      <SprintPicker distance={meters} select={select}/>
      <Link to={'/ghost-run?mode=solo&distance='+meters} className="aero-cta">
        <Flag size={19} fill="currentColor" aria-hidden/>Zur Solo-Lobby<ChevronRight size={21} aria-hidden/>
      </Link>
      <Link className="aero-glass" to={'/demo?distance='+meters+'&view=stadium'} onClick={primeStadium}>
        <Play fill="currentColor" size={18} aria-hidden/>Stadion-Demo <span>Ohne GPS</span>
      </Link>
    </div>
  </section>
}

export function HistoryView({userId}:Account){
  const [query,change]=useSearchParams()
  const {state}=useLocation()
  const fromDna=!!userId && state?.runner===userId && isSprintDistance(state?.dnaDistance)
  const back=fromDna?'/community-profile/'+encodeURIComponent(userId)+'?tab=history&distance='+state.dnaDistance:state?.fromHome?'/':'/profile'
  const [runs,set]=useState<Stored[]>()
  const [records,setRecords]=useState<Record<number,Stored>>({})
  const [selected,open]=useState<Stored>()
  const [error,warn]=useState('')
  const [attempt,retry]=useState(0)
  const [loading,load]=useState<string>()
  const request=useRef<AbortController>()
  const distance=RECORDED_DISTANCES.find(m=>String(m)===query.get('distance'))
  const routes=!distance&&query.has('routes')
  const archive=distance===75||records[75]||runs?.some(r=>!isCourse(r)&&r.distance===75)
  const options=['Alle',...SPRINT_DISTANCES.map(m=>m+' m'),...(archive?['75 m']:[]),'Routen']
  const choice=distance?distance+' m':routes?'Routen':'Alle'
  const visible=runs?.filter(r=>distance?!isCourse(r)&&r.distance===distance:!routes||isCourse(r))
  // The list is capped. Never imply that its quickest complete time is an
  // all-time PB, or compare unrelated routes which happen to be as long.
  const comparable=distance && visible ? visible.filter(r=>r.complete && (r.mode!=='duel'||r.eligible) && r.ms>0) : []
  // The unfiltered one-run archive needs no second copy of this row.
  // Never extrapolate a record, a win or a trend from this view.
  const feature=!selected&&!cityMode&&!distance&&!routes&&runs?.length===1?runs[0]:null
  const again=feature&&(isCourse(feature)?'/routes':isSprintDistance(feature.distance)
    ? feature.mode==='duel'?'/map?distance='+feature.distance:'/races?distance='+feature.distance+'&mode='+feature.mode
    :'/races')
  const record=distance?records[distance]:undefined
  const fastest=record??comparable.reduce<Stored|undefined>((best,r)=>!best||r.ms<best.ms?r:best,undefined)
  const listedGap=closestTimeGap([...comparable.map(r=>r.ms),record?.ms])
  const selectedGap=selected ? closestTimeGap([selected.ms,selected.opponentMs,selected.review?.pb]) : 0
  const listTime=(r:Stored)=>{
    const gap=r.id===selected?.id&&selectedGap>0&&selectedGap<10?selectedGap:listedGap
    return isCourse(r)?courseTime(r.ms,gap):comparisonTime(r.ms,gap)
  }
  const trend=comparable.slice(0,10).map(r=>r.ms).reverse()
  const delta=trend.length>1 ? comparable[0].ms-comparable[1].ms : null
  const exit=useRef<HTMLButtonElement>(null)
  const ledger=useRef<HTMLElement>(null)
  const anchor=useRef<{id:string,top:number}>()
  const [unavailable,failRow]=useState<string>()
  const origin=fromDna?{runner:userId,dnaDistance:state.dnaDistance}:state?.fromHome?{fromHome:true}:null
  useLayoutEffect(()=>{
    // Measure after the result leaves and any trend graph is back. Absolute
    // scroll offsets would include the height of the previous result.
    if(selected){
      exit.current?.focus({preventScroll:true})
      window.scrollTo(0,0)
    }else if(anchor.current){
      const {id,top}=anchor.current
      anchor.current=undefined
      const button=Array.from(ledger.current?.querySelectorAll<HTMLButtonElement>('.st-row')??[]).find(b=>b.dataset.run===id)
      if(!button)return
      const box=button.getBoundingClientRect()
      const bottom=document.querySelector('.aero-base')?.getBoundingClientRect().top || innerHeight
      const y=Math.max(2,Math.min(top,bottom-box.height-4))
      window.scrollBy(0,box.top-y)
      button.focus({preventScroll:true})
    }
  },[selected,runs])
  function close(){
    request.current?.abort()
    open(undefined)
    failRow(undefined)
    load(undefined)
    warn('')
  }
  function backToList(){
    close()
    change(query,{replace:true,state:origin,preventScrollReset:true})
  }
  function filter(label:string){
    if(label===choice)return
    anchor.current=undefined
    close()
    const next=new URLSearchParams()
    if(label==='Routen')next.set('routes','1')
    else if(label!=='Alle')next.set('distance',String(parseInt(label)))
    change(next,{replace:true,state:origin,preventScrollReset:true})
    if(selected)window.scrollTo(0,0)
  }
  useEffect(()=>{
    const c=new AbortController()
    api<{runs:Stored[],recordRuns?:Record<number,Stored>}>('summary',{historyOnly:true},c.signal).then(r=>{
      if(c.signal.aborted)return
      set(r.runs)
      setRecords(r.recordRuns??{})
      // Treat history state only as a selection hint. Resolve the ID against
      // this account's response, never request a foreign or stale reference.
      // A return from a rematch goes to the list, without re-reading a replay.
      if(userId&&state?.profileOwner===userId&&state.rowId&&Number.isFinite(state.rowTop)){
        anchor.current={id:state.rowId,top:state.rowTop}
      }else if((fromDna||(userId&&state?.profileOwner===userId))&&state.personalRun){
        const row=r.runs.find(r=>r.id===state.personalRun)??Object.values(r.recordRuns??{}).find(r=>r.id===state.personalRun)
        if(row)void inspect(row)
        else warn('Der Lauf ist nicht mehr in der aktuellen Liste.')
      }
    })
      .catch(()=>{if(!c.signal.aborted)warn('Verlauf nicht erreichbar.')})
    return ()=>{c.abort();request.current?.abort()}
  },[attempt])
  async function inspect(row:Stored,button?:HTMLButtonElement){
    request.current?.abort()
    const c=request.current=new AbortController()
    failRow(undefined)
    load(row.id)
    try{
      const data=await api<Stored>('run.read',{id:row.id},c.signal)
      if(c.signal.aborted)return
      if(button){
        const rowTop=button.getBoundingClientRect().top
        anchor.current={id:row.id,top:rowTop}
        change(query,{replace:true,state:{...origin,profileOwner:userId,rowId:row.id,rowTop},preventScrollReset:true})
      }else if(state?.personalRun){
        change(query,{replace:true,state:origin,preventScrollReset:true})
      }
      open(data)
      warn('')
    }catch{
      if(!c.signal.aborted){
        if(button)failRow(row.id)
        else warn('Lauf nicht abrufbar.')
      }
    }
    finally{if(!c.signal.aborted)load(undefined)}
  }
  return <main className="aero-page st-history"><div className="aero-wrap st-stack">
    <header className="st-history-head">
      {selected?<button className="aero-glass" aria-label="Zurück zum Verlauf" ref={exit} onClick={backToList}><ArrowLeft/></button>
        :<Link className="aero-glass" to={back} aria-label={fromDna?'Zurück zur Runner DNA':state?.fromHome?'Home':'Profil'}><ArrowLeft/></Link>}
      <div><small><History size={17} aria-hidden/>{cityMode?'Demo · ':''}{distance===75?'Archiv':choice==='Alle'?'Verlauf':choice}</small><h1>Meine Rennen</h1></div>
      {selected?<time dateTime={new Date(selected.created).toISOString()}>
        {new Date(selected.created).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})}
      </time>:fastest&&<button className="st-quickest" onClick={()=>inspect(fastest)} aria-label={(record?'Persönliche Bestzeit öffnen, ':'Schnellsten Lauf der Liste öffnen, ')+listTime(fastest)}>
        <span><Crown size={16}/>{record?'Bestzeit':'Beste Zeit der Liste'}</span>
        <strong>{listTime(fastest)}<Play size={16} fill="currentColor"/></strong>
      </button>}
    </header>
    {error&&<p role="alert">{error} {!runs&&<button className="aero-button" onClick={()=>{warn('');retry(n=>n+1)}}>Erneut laden</button>}</p>}
    {selected&&<Result key={selected.id} {...selected} userId={userId} routeId={selected.route_id} historic/>}
    {runs&&runs.length>0&&<div className="aero-glass st-filters" role="group" aria-label="Läufe anzeigen">
      {options.map(label=><button key={label} aria-pressed={choice===label} onClick={()=>filter(label)}>{label}</button>)}
    </div>}
    {!selected&&delta!==null&&<section className="aero-glass st-trend">
      <FormGraph form={trend} caption={<>
        <span>Letzter Vergleich<small>{distance} m · {trend.length} Zeiten</small></span>
        <strong>{delta===0?'Gleich schnell':margin(Math.abs(delta))+(delta<0?' schneller':' langsamer')}</strong>
      </>}/>
    </section>}
    {!cityMode && !error && !selected && runs?.length===0 && !routes && distance!==75
      ? <FirstRun key={distance??0} search={query.toString()}/>
      : <section ref={ledger} className="aero-glass st-box st-ledger" aria-busy={!!loading}>
      {!feature&&visible&&visible.length>0&&<small>{visible.length} {visible.length===1?'Lauf':'Läufe'} · {cityMode?'Fiktive Demozeiten':'Web-Beta · Testzeiten'}{runs.length===200?' · Letzte 200':''}</small>}
      {!runs&&!error && <p role="status">Läufe werden geladen …</p>}
      {visible?.length===0&&<>
        <h2>{runs.length===200?'Kein Treffer in den letzten 200 Läufen':distance?'Noch kein Lauf über '+distance+' m':routes?'Noch keine Street Route':'Dein erster Lauf wartet.'}</h2>
        {distance===75||(runs.length===200&&choice!=='Alle')?<button className="aero-button" onClick={()=>filter('Alle')}>Alle Läufe</button>
          :<Link to={routes?'/routes':distance?'/races?distance='+distance:'/races'} className="aero-cta"><Flag/>{routes?'Strecken entdecken':'Zum Start'}</Link>}
      </>}
      {visible?.map(r=><button key={r.id} data-run={r.id} className="st-row" aria-pressed={selected?.id===r.id} onClick={e=>inspect(r,e.currentTarget)}>
        {feature?<span className="st-keepsake" data-mode={isCourse(r)?'route':r.mode}>
          <small><Flag size={14} aria-hidden/>Web-Beta · {historyState(r)}</small>
          <span className="st-verdict">
            <em>{km(r.distance)} · {modeNames[r.mode]}</em>
            <b>{listTime(r)}</b>
          </span>
          <span className="st-stamp">
            <time dateTime={new Date(r.created).toISOString()}>{new Date(r.created).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})}</time>
            {loading===r.id?'Lädt …':unavailable===r.id?<span role="alert">Erneut laden</span>:'Ergebnis öffnen'}<ChevronRight size={18} aria-hidden/>
          </span>
        </span>:<>
        <i data-mode={isCourse(r)?'route':r.mode} aria-hidden/>
        <span>{km(r.distance)} · {r.mode==='route'?'Route':modeNames[r.mode]}<small>{new Date(r.created).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})}</small></span>
        <strong>{r.id===fastest?.id&&<Crown size={15} aria-label={record?'Bestzeit':'Beste Zeit der Liste'}/>}{listTime(r)}<small>{loading===r.id?'Lädt …':unavailable===r.id?<span role="alert">Erneut laden</span>:historyState(r)}</small></strong><ChevronRight size={16}/></>}
      </button>)}
      {again&&<Link className="aero-cta" to={again}><RotateCcw size={19} aria-hidden/>
        {isCourse(feature)?'Strecken entdecken':!isSprintDistance(feature.distance)?'Sprint wählen':
          feature.mode==='duel'?'Neues 1v1 · '+feature.distance+' m':feature.distance+' m erneut laufen'}
        <ChevronRight size={18} aria-hidden/>
      </Link>}
    </section>}
  </div></main>
}
