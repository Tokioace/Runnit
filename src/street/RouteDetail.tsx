import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronDown, ChevronRight, Flag, GitBranch, LockKeyhole, Pencil, Share2, Swords, Timer, Trash2, Trophy } from 'lucide-react'
import { api } from './api'
import { deletePractice, onDevice } from './deviceCourses'
import { meters } from './geometry'
import RaceCrest from './ui/RaceCrest'
import { Replay } from './Result'
import RouteMap from './RouteMap'
import Elevation from './ui/Elevation'
import { km, type Course, type Entry } from './Routes'
import { closestTimeGap, courseTime } from './resultPrecision'

function Venue({name,visibility}:{name:string,visibility:string}){
  const line=useRef<HTMLSpanElement>(null)
  const [cut,mark]=useState(false)
  const [expanded,toggle]=useState(false)
  useLayoutEffect(()=>{
    const title=line.current
    if(!title||expanded)return
    const fit=()=>mark(title.scrollWidth>title.clientWidth)
    fit()
    if(typeof ResizeObserver==='undefined')return
    const observer=new ResizeObserver(fit)
    observer.observe(title)
    return ()=>observer.disconnect()
  },[expanded,name])
  return <div className="rt-venue" data-open={expanded||undefined}>
    <h1><span ref={line}>{name}</span></h1>
    <p>{visibility} · Street Routes</p>
    {cut&&<button type="button" aria-expanded={expanded}
      aria-label={expanded?'Streckennamen einklappen':'Streckennamen anzeigen'}
      onClick={()=>toggle(!expanded)}><ChevronDown size={17} aria-hidden/></button>}
  </div>
}

export default function Detail({course:c,userId}:{course:Course,userId?:string}){
  const local=onDevice(c.id)
  const endpoints=useMemo(()=>[c.points[0],c.points[c.points.length-1]],[c.points])
  const [,navigate]=useSearchParams()
  const [ghost,pick]=useState('')
  const [tab,view]=useState(local?'Verlauf':'Rangliste')
  const [preview,load]=useState<Entry>()
  const [error,warn]=useState('')
  useEffect(()=>{
    warn('');load(undefined)
    if(!ghost)return
    function choose(row?:Entry){
      if(!row||!Array.isArray(row.points)||row.points.length<2)warn('Dieser Ghost ist nicht mehr verfügbar.')
      else load(row)
    }
    if(local){choose(c.history.find(r=>r.id===ghost));return}
    const request=new AbortController()
    api<Course>('routes.detail',{id:c.id,ghost},request.signal).then(result=>{
      if(!request.signal.aborted)choose(result.history.find(r=>r.id===ghost))
    }).catch(e=>{if(!request.signal.aborted)warn(e.message)})
    return ()=>request.abort()
  },[ghost,c.id])
  async function withdraw(run?:string){
    const message=run?'Diesen Lauf aus Rangliste und Ghost-Auswahl entfernen?':'Diese Version privat machen? Laufende Duelle enden und die öffentliche Wertung entfällt. Persönliche Zeiten bleiben gespeichert.'
    if(!confirm(message))return
    try{
      await api(run?'routes.unshare':'routes.hide',{id:c.id,run})
      window.location.reload()
    }catch(e){warn(e.message)}
  }
  const personal=c.history.filter(r=>r.user_id===(userId||'guest'))
  // The detail response also includes the owner's private history and
  // a requested replay. Only the first 100 distinct public bests are ranked.
  const {board,places}=useMemo(()=>{
    const board:Entry[]=[],seen=new Set<string>(),places=new Map<number,number>()
    for(const row of c.history){
      if(!row.eligible || seen.has(row.user_id))continue
      seen.add(row.user_id)
      board.push(row)
      if(!places.has(row.ms))places.set(row.ms,board.length)
      if(board.length===100)break
    }
    return {board,places}
  },[c.history])
  const rows=tab==='Rangliste'?board:[...personal].sort((a,b)=>b.created-a.created)
  const displayGap=closestTimeGap([board[0]?.ms,personal[0]?.ms,...rows.map(row=>row.ms)])
  const clock=(ms:number)=>courseTime(ms,displayGap)
  const selected=preview?.id===ghost?preview:undefined
  const destination=(mode:string)=>{
    const target='/routes?run='+encodeURIComponent(c.id)+mode
    return userId||local?target:'/login?next='+encodeURIComponent(target)
  }
  const start=destination(selected?'&ghost='+encodeURIComponent(selected.id):'')
  return <>
    <header className="rt-route-title">
      <div className="rt-titlebar">
        <Link to="/routes" aria-label="Street Routes" className="aero-glass"><ArrowLeft size={21}/></Link>
        <Venue name={c.name} visibility={local?'In diesem Tab':c.public?'Öffentlich':'Privat'}/>
        {(local||userId===c.owner)&&<Link aria-label="Neue Version bearbeiten" className="aero-glass" to={'?edit='+c.id}><Pencil size={18}/></Link>}
      </div>
      <div className="rt-spec aero-glass">
        <b>{km(c.meters)}</b>
        <span><Flag size={16}/>{meters(c.points[0],c.points[c.points.length-1])<2?'Rundkurs':'A → B'}</span>
        <span><GitBranch size={18}/>{c.parent?'Version':'Original'}</span>
      </div>
    </header>
    <RouteMap points={c.points} stops={endpoints}/>
    <div className="rt-times">
      {board.length>0&&<button className="aero-glass" onClick={()=>pick(board[0].id)}>
        <span><Trophy size={18}/>Streckenrekord</span>
        <strong>{clock(board[0].ms)}</strong>
        <small>{board[0].name} · Testwertung</small>
      </button>}
      <div className="aero-glass">
        <span><Timer size={18}/>Deine Bestzeit</span>
        {personal.length?<strong>{clock(personal[0].ms)}</strong>:<em>{c.history.length?'Noch keine eigene Zeit':'Noch keine Zeit'}</em>}
      </div>
    </div>
    <div className="st-duo rt-starts">
      {ghost&&!selected
        ? <button className="aero-cta" disabled>{error?'Ghost nicht verfügbar':'Ghost wird geladen …'}</button>
        : <Link className="aero-cta" to={start}><Flag size={18}/>{selected?'Gegen Ghost laufen':'Solo starten'}</Link>}
      {Boolean(c.public)&&<>
        <Link className="aero-button" to={destination('&duel=1')}><Swords size={18}/>1v1 · Live-Duell</Link>
        <Link className="aero-button" aria-label="Teilen" to={'/rivals?route='+c.id}><Share2 size={18}/></Link>
      </>}
    </div>
    <Elevation points={c.points}/>
    {c.history.length>0&&<section className="st-box aero-glass rt-history">
      {local?<h2><Timer size={21}/>Zeiten &amp; Ghosts</h2>:<div className="rt-switch">{['Rangliste','Verlauf'].map(t=><button key={t} aria-pressed={t===tab} onClick={()=>view(t)}>{t}</button>)}</div>}
      <p>{!rows.length?'Noch keine Zeiten.':local?'Deine zehn besten Trainingszeiten in diesem Tab':tab==='Rangliste'?'Geteilte Bestzeiten · ungeprüfte Testwertung':'Eigene Aufzeichnungen dieser Version'}</p>
      {rows.map(r=><button className="st-row" key={r.id} onClick={()=>pick(r.id===ghost?'':r.id)} aria-pressed={ghost===r.id}
        data-own={tab==='Rangliste'&&r.user_id===userId||undefined}>
        {tab==='Rangliste'?<>
          <i className="rt-place">{places.get(r.ms)}.</i>
          <RaceCrest name={r.name}/>
          <bdi>{r.name}</bdi>
        </>:<span>{new Date(r.created).toLocaleDateString('de-DE')}</span>}
        <strong>{clock(r.ms)}</strong><ChevronRight aria-hidden size={18}/></button>)}
      {ghost&&!selected&&!error&&<p role="status">Replay wird geladen …</p>}
      {error&&<p role="alert">{error}</p>}
      {selected&&<><h2>Ghost · {selected.name}</h2>
      <Link className="aero-cta" to={start}>Ghost herausfordern</Link><Replay key={selected.id} path={c.points} userId={selected.user_id} points={selected.points} distance={c.meters} ms={selected.ms}/>{selected.user_id===userId&&Boolean(selected.eligible)&&<button className="aero-button" onClick={()=>withdraw(selected.id)}>Zeit nicht mehr teilen</button>}</>}
      {ghost&&<button className="aero-button" onClick={()=>pick('')}>Ghost abwählen</button>}
    </section>}
    {local&&<button className="aero-button" onClick={()=>{if(confirm('Strecke und Trainingszeiten aus diesem Tab löschen?')){deletePractice(userId,c.id);navigate({},{replace:true})}}}><Trash2 size={16}/>Strecke löschen</button>}
    {c.owner===userId&&Boolean(c.public)&&<button className="aero-button" onClick={()=>withdraw()}><LockKeyhole size={18}/>Version privat machen</button>}
  </>
}
