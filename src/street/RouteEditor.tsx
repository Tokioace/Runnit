import { useState, useRef, useLayoutEffect, useMemo, useId } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowDownUp, Check, ChevronDown, Flag, Globe, LockKeyhole, PencilLine, RotateCcw, Route, Smartphone, Undo2 } from 'lucide-react'
import type { Point } from './geometry'
import { closeCourse, courseSummary } from './courseShape'
import { planWalk, routeIssue, MAX_STOPS, type Walk } from './footRoute'

import { subscribeContactRefresh } from '../lib/contactRefresh'
import { createFinishRefresh } from '../lib/finishRefresh'
import { PrivateCourseWriteUnavailable } from '../db/privateCourses'
import { km } from './courseUnits'
import type { Course } from './Routes'
import RouteMap from './RouteMap'
import Elevation from './ui/Elevation'

const empty:Point[]=[]
const onDevice=(id?:string)=>!!id?.startsWith('local-')
type Submission={name:string;points:Point[];public:boolean;parent?:string}
type EditorProps = {
  course?:Pick<Course,'id'|'name'|'points'>
  userId?:string
  sessionSignal?:AbortSignal
  saveLocal:(name:string,points:Point[],parent?:string)=>{id:string}
  saveRoute?:(draft:Submission,signal:AbortSignal)=>Promise<{id:string}>
  checkSave?:(draft:Submission,signal:AbortSignal)=>Promise<string|null>
  accountStorage?:'loading' | 'ready' | 'unavailable' | 'failed'
  retryStorage?:()=>void
  allowPublic?:boolean
  allowStart?:boolean
  preloadMap?:boolean
}

// The host supplies account persistence. Without it only a temporary,
// account-scoped draft can be saved. Remount for each owner and course.
export default function RouteEditor({course,userId,sessionSignal,saveLocal,saveRoute,checkSave,accountStorage,retryStorage,allowPublic,allowStart,preloadMap}:EditorProps){
  const storageNote=useId()
  const [expired,expire]=useState(false)
  const [draft,move]=useState<Point[]>(course?.points||[])
  const [manual,draw]=useState(!!course)
  const [choices,setChoices]=useState<Walk[]>([])
  const [selected,select]=useState(0)
  const [name,rename]=useState(course?.name||'')
  const [visibility,share]=useState<'device'|'private'|'public'>(accountStorage||!userId||!saveRoute||onDevice(course?.id)?'device':'private')
  const [busy,lock]=useState(false)
  const [writeUnavailable,disablePrivateWrite]=useState(false)
  const [planning,wait]=useState(false)
  const [error,warn]=useState('')
  const [,navigate]=useSearchParams()
  const summary=useRef<HTMLDivElement>(null)
  const current=useRef<AbortController>()
  const saving=useRef<AbortController>()
  useLayoutEffect(()=>{
    function cancel(){current.current?.abort();saving.current?.abort()}
    function retire(){cancel();expire(true)}
    sessionSignal?.addEventListener('abort',retire)
    return ()=>{sessionSignal?.removeEventListener('abort',retire);cancel()}
  },[sessionSignal])
  useLayoutEffect(()=>{
    if (accountStorage && !busy && (writeUnavailable || (error && visibility==='private'))) {
      summary.current?.querySelector('.rt-commit')?.scrollIntoView({block:'nearest'})
    }
  },[error,accountStorage,busy,visibility,writeUnavailable])
  // Switching the drawing tool is a preview, never an edit. Keep the
  // requested waypoints and all returned alternatives until a real change.
  // Manual editing starts on the selected path, including snapped A and B.
  const walkStops=useMemo(()=>draft.length<=MAX_STOPS ? draft :
    Array.from({length:MAX_STOPS},(_,i)=>draft[Math.round(i*(draft.length-1)/(MAX_STOPS-1))]),[draft])
  const chosen=choices[selected]
  // The secondary lines compare only verified responses from this search.
  // They never supply draggable stops, elevation, save data or race geometry.
  const alternatives=useMemo(()=>manual||choices.length<2?undefined:
    choices.filter(w=>w!==chosen).map(w=>w.points),[manual,choices,chosen])
  const stops=manual?(chosen?.points??draft):walkStops
  const points=manual?stops:chosen?.points||empty
  const issue=routeIssue(points)
  const {distance,defaultName,loop,requestedLoop}=courseSummary(points,stops)
  const step=stops.length<2?0:!manual&&!chosen?1:2
  const localNotice=allowStart?'Strecke und Zeiten bleiben nur für diese Sitzung erhalten.':'Beim App-Neustart oder Abmelden geht der Entwurf verloren.'
  const submission=useMemo(()=>({
    points,name:name.trim()||defaultName,public:visibility==='public',
    parent:onDevice(course?.id)?undefined:course?.id
  }),[points,name,defaultName,visibility,course?.id])
  const [receipt,setReceipt]=useState<{draft:Submission;id?:string}>()
  const matching=receipt?.draft===submission&&visibility==='private'&&step===2&&!issue
  const confirmed=matching?receipt?.id:undefined
  // Leave the editor open. Only an explicit tap may save or open a route.
  useLayoutEffect(()=>{
    if(!matching||confirmed||!checkSave||!sessionSignal||sessionSignal.aborted||busy||planning)return
    let read:AbortController|undefined
    const queue=createFinishRefresh(async()=>{
      if(sessionSignal.aborted||saving.current||!observer.available())return
      const request=new AbortController()
      read=request
      const id=await checkSave(submission,request.signal)
      if(!id||request.signal.aborted||sessionSignal.aborted||saving.current||!observer.available())return
      setReceipt({draft:submission,id})
      warn('')
    },()=>{ /* An inconclusive read leaves the existing retry available. */ })
    const observer=subscribeContactRefresh(()=>void queue.refresh(true),()=>read?.abort(),window,document)
    function stop(){
      observer.dispose()
      queue.close()
      read?.abort()
      sessionSignal?.removeEventListener('abort',stop)
    }
    sessionSignal.addEventListener('abort',stop,{once:true})
    return stop
  },[matching,confirmed,checkSave,submission,sessionSignal,busy,planning])
  const original=course?.points??empty
  // A tool switch alone does not change the geometry. Undoing every edit
  // should also let the runner leave without a warning.
  const dirty=name!==(course?.name??'')||!!chosen||draft.length!==original.length||
    draft.some(([x,y],i)=>x!==original[i][0]||y!==original[i][1])
  if(expired||sessionSignal?.aborted)return <p role="alert">Sitzung beendet. Bitte melde dich erneut an.</p>
  function cancelPlan(){
    current.current?.abort()
    current.current=undefined
    wait(false);warn('')
  }
  function changeTool(free:boolean){
    if(free===manual||busy)return
    cancelPlan()
    draw(free)
  }
  function edit(next:Point[]){
    if(busy)return
    if(next.length>(manual?2048:MAX_STOPS)){
      warn(manual?'Zu viele Punkte. Kürze die Strecke.':'Maximal 20 Punkte. Entferne einen oder wähle „Manuell“.')
      return
    }
    cancelPlan()
    select(0);setChoices([]);move(next)
  }
  function closeLoop(){
    const next=closeCourse(stops)
    if(next===stops){
      warn('Der vorletzte Wegpunkt liegt zu nah am Start. Verschiebe ihn vor dem Schließen.')
      return
    }
    edit(next)
  }
  async function plan(){
    if(planning||busy||manual||sessionSignal?.aborted)return
    const c=current.current=new AbortController()
    wait(true);warn('')
    const alarm=setTimeout(()=>c.abort(),14000)
    try{
      const data=await planWalk(stops,c.signal)
      if(!c.signal.aborted&&current.current===c){setChoices(data);select(0)}
    }catch(e){if(current.current===c)warn(c.signal.aborted?'Zeitüberschreitung. Versuche es erneut oder wähle „Manuell“.':e.message)}
    finally{clearTimeout(alarm);if(current.current===c)wait(false)}
  }
  async function save(start:boolean){
    if(busy||planning||saving.current||sessionSignal?.aborted)return
    if(issue){warn(issue);return}
    if(confirmed){navigate({id:confirmed},{replace:true});return}
    const c=saving.current=new AbortController()
    lock(true);warn('');setReceipt(undefined)
    try{
      if(visibility!=='device'&&(!userId||!saveRoute||(visibility==='public'&&!allowPublic)))throw Error('Speicherort nicht verfügbar.')
      const data=visibility==='device'?saveLocal(submission.name,points,course?.id):
        await saveRoute(submission,c.signal)
      if(!data?.id)throw Error('Bestätigung fehlt.')
      if(!c.signal.aborted)navigate(start?{run:data.id}:{id:data.id},{replace:true})
    }catch(e){
      if(!c.signal.aborted){
        if (visibility==='private' && accountStorage && (e instanceof PrivateCourseWriteUnavailable)) {
          // Remain in this editor. Keeping a temporary draft takes a new tap.
          share('device');disablePrivateWrite(true)
          lock(false);saving.current=undefined
          return
        }
        if(visibility==='private'&&checkSave)setReceipt({draft:submission})
        warn(e.message);lock(false);saving.current=undefined
      }
    }
  }
  return <section className="rt-editor st-stack" data-step={step}
    data-exit={accountStorage?(busy?'saving':dirty&&!confirmed?'unsaved':undefined):undefined}>
    <header className="rt-titlebar">
      <Link className="aero-glass" to="/routes" aria-label="Street Routes"><ArrowLeft size={21}/></Link>
      <h1>{course?'Neue Version':'Neue Strecke'}</h1>
      {step===0?<Route size={26} aria-hidden/>:<button type="button" className="rt-jump aero-glass" aria-label={step===1?'Planen · zu den Streckenoptionen':'Prüfen · zu den Streckenoptionen'} onClick={()=>{
        summary.current?.focus({preventScroll:true})
        // At low heights start-aligning the whole panel can leave the
        // confirmation behind the dock. Bring the actions into view instead.
        const actions=summary.current?.querySelector('.rt-commit')
        if(actions)actions.scrollIntoView({block:'nearest'})
        else summary.current?.scrollIntoView({block:'start'})
      }}><span>{step===1?'Planen':'Prüfen'}</span><ChevronDown size={18}/></button>}
    </header>
    <ol className="rt-stage" aria-label="Streckenplanung">
      {['A & B','Route','Bestätigen'].map((title,i)=><li key={title} aria-current={step===i?'step':undefined} className={i<=step?'rt-reached':''}>
        <b>{i<step?<Check size={16}/>:i+1}</b>{title}</li>)}
    </ol>
    <div className="rt-switch aero-glass">
      <button aria-pressed={!manual} onClick={()=>changeTool(false)} disabled={busy}><Route size={17}/>Fußwege</button>
      <button aria-pressed={manual} onClick={()=>changeTool(true)} disabled={busy}><PencilLine size={17}/>Manuell</button>
    </div>
    <RouteMap userId={userId} requireMapConsent={!preloadMap} sessionSignal={sessionSignal} points={points} stops={stops} alternatives={alternatives} change={edit}/>
    <div className="aero-glass st-box rt-summary" tabIndex={-1} ref={summary}>
      <div className="rt-waypoints">
        <h2>{step===0?<><Route size={21}/>{stops.length?'Ziel B setzen':'Start A setzen'}</>:<>
          {distance&&<strong>{distance}</strong>} {stops.length} Punkte
        </>}</h2>
        {stops.length>0&&<div className="rt-tools">
          <button title="Letzten Punkt entfernen" aria-label="Letzten Punkt entfernen" disabled={busy} onClick={()=>edit(stops.slice(0,-1))}><Undo2 size={19}/></button>
          <button title="Richtung umkehren" aria-label="Richtung umkehren" disabled={busy||stops.length<2} onClick={()=>edit([...stops].reverse())}><ArrowDownUp size={19}/></button>
          <button title="Rundkurs schließen" aria-label="Rundkurs schließen" disabled={busy||stops.length<3||requestedLoop} onClick={closeLoop}><RotateCcw size={19}/></button>
        </div>}
      </div>
      {step===0&&<p>{preloadMap?(manual?'Gerade Linien. Tippe auf jede Kurve.':'Tippe auf die Karte oder nutze deinen Standort.'):'Nutze deinen Standort, gib Koordinaten ein oder lade die Karte.'} Jeder neue Punkt wird zum Ziel.</p>}
      {manual&&!preloadMap&&<p>Skizze mit geraden Linien. Setze einen Punkt an jeder Kurve und prüfe den Weg vor Ort.</p>}
      {step===1&&<>
        {walkStops!==draft&&<p role="status">Für Fußwege sind {MAX_STOPS} von {draft.length} Punkten ausgewählt. Bis zur Bearbeitung oder Berechnung bleibt dein Entwurf unter „Manuell“ erhalten.</p>}
        <p>FOSSGIS erhält beim Suchen die Punkte und deine IP-Adresse. Prüfe den Weg vor Ort.</p>
        <button className="aero-cta" disabled={planning} onClick={plan}><Route size={19}/>{planning?'Suche Fußwege …':'Schnellsten Fußweg suchen'}</button>
      </>}
      {chosen&&<>
        {!manual&&<div className="rt-choices" role="group" aria-label="Fußwege zur Auswahl. Der gewählte Weg ist durchgezogen, weitere Wege sind gestrichelt.">{choices.map((walk,i)=>
          <button key={i} disabled={busy} aria-pressed={i===selected} onClick={()=>{select(i);warn('')}}>
            <span>{i===0?'Schnellster Fußweg':'Alternative '+i}</span>
            <b>{km(walk.distance)} · ca. {Math.max(1,Math.round(walk.seconds/60))} min</b>
          </button>)}</div>}
        <p>{loop!==requestedLoop&&<strong>{loop?'Dieser Fußweg endet am Start. ':'Dieser Fußweg hat ein separates Ziel B. '}</strong>}{chosen.snap>2&&<strong>Wegpunkte um bis zu {Math.ceil(chosen.snap)} m verschoben. </strong>}{!manual&&'Gehzeit geschätzt · '}FOSSGIS, © OpenStreetMap-Mitwirkende</p>
      </>}
      {step===2&&<>
        <label className="rt-name"><PencilLine size={18}/><input aria-label="Streckenname" maxLength={64} disabled={busy} value={name} onChange={e=>{rename(e.target.value);warn('')}} placeholder={defaultName}/></label>
        {userId&&saveRoute&&!writeUnavailable&&<div className="rt-storage" role="group" aria-label="Speicherort">
          <button aria-pressed={visibility==='device'} disabled={busy} onClick={()=>{share('device');warn('')}}><Smartphone size={17}/>Diese Sitzung</button>
          <button aria-pressed={visibility==='private'} disabled={busy} onClick={()=>{share('private');warn('')}}><LockKeyhole size={17}/>Privat</button>
          {allowPublic&&<button aria-pressed={visibility==='public'} disabled={busy} onClick={()=>{share('public');warn('')}}><Globe size={17}/>Öffentlich</button>}
        </div>}
        {accountStorage==='loading'&&<p role="status">Privater Speicher wird geprüft …</p>}
        {writeUnavailable?<div className="rt-storage-warning">
          <p id={storageNote} role="alert"><strong>Privates Speichern ist hier noch nicht verfügbar.</strong> {localNotice}</p>
        </div>:accountStorage==='failed'?<div className="rt-storage-warning">
          <p id={storageNote} role="alert"><strong>Privater Speicher nicht erreichbar.</strong> {localNotice}</p>
          {retryStorage&&<button type="button" className="aero-button" disabled={busy}
            onClick={retryStorage}><RotateCcw size={17} aria-hidden/>Speicher erneut prüfen</button>}
        </div>:
         visibility==='public'?<p role="alert">Alle sehen den genauen Verlauf inklusive Start und Ziel. Vermeide private Adressen. Frühere Versionen bleiben bestehen.</p>:
         visibility==='device'?<p id={storageNote}>{localNotice}</p>:
         confirmed?<p role="status" id={storageNote}>Privat in deinem RUNNIT-Konto gespeichert.</p>:
         accountStorage?<p id={storageNote}>Name und genauer Verlauf werden privat in deinem RUNNIT-Konto gespeichert.</p>:
         <p>Privat · Kann bei Neustart verfallen.</p>}
        {issue&&<p role="status">{issue}</p>}
      </>}
      {error&&<p role="alert">{error}</p>}
      {step===2&&<>
        <div className="rt-commit">
          <button disabled={busy||!!issue} onClick={()=>save(false)} className={allowStart?'aero-button':'aero-cta'}
            aria-label={accountStorage?undefined:'Strecke speichern'} aria-describedby={accountStorage?storageNote:undefined}>
            {accountStorage?(busy?'Speichern …':confirmed?<><Check size={18} aria-hidden/>Strecke öffnen</>:visibility==='private'?<><LockKeyhole size={18} aria-hidden/>Privat speichern</>:
              <><Smartphone size={18} aria-hidden/>Nur vorübergehend behalten</>):'Speichern'}
          </button>
          {allowStart&&<button disabled={busy||!!issue} onClick={()=>save(true)} className="aero-cta"><Flag size={18}/>{busy?'Speichern …':'Speichern & zum Start'}</button>}
        </div>
      </>}
    </div>
    {step===2&&<Elevation points={points} sessionSignal={sessionSignal}/>}
  </section>
}
