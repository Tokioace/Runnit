import { formatRaceClock as clock } from '../lib/raceTimeDisplay'
import { lazy, memo, Suspense, useEffect, useState, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronRight, Flag, MapPin, Plus, Zap, Compass, Route, Navigation, LocateFixed, Search, RouteOff } from 'lucide-react'
import { api } from './api'
import { onDevice, practiceCourses } from './deviceCourses'
import { meters, type Point, type Progress } from './geometry'
import type { Account } from './Street'
import { useCourseLocation } from './useCourseLocation'
import { courseSketch } from './courseSketch'
import './routes.css'

// Course cards use only their geometry. Fetch the map engine, elevation
// and race HUD when the corresponding view is actually opened.
const Detail=lazy(()=>import('./RouteDetail'))
const RouteEditor=lazy(()=>import('./RouteEditor'))
const RouteRun=lazy(()=>import('./RouteRun'))

export type Entry={id:string,user_id:string,name:string,ms:number,points:Progress[],created:number,eligible:number}
export type Course={id:string,owner:string,name:string,public:number,meters:number,points:Point[],history:Entry[],parent?:string}
type Tile=Pick<Course,'id'|'name'|'meters'|'public'> & {mine:boolean,points:string}
export const km=(m:number)=>m<1000?Math.round(m)+' m':(m/1000).toFixed(2).replace('.',',')+' km'
export { clock }

type Card=Omit<Tile,'points'> & {start:Point,sketch:ReturnType<typeof courseSketch>}
function card({points,...route}:Omit<Tile,'points'> & {points:Point[]}):Card {
  return {...route,start:points[0],sketch:courseSketch(points)}
}
const Path=memo(function Path({sketch:{first,last,line}}:Pick<Card,'sketch'>){
  return <svg viewBox="0 0 90 55" className="rt-sketch" aria-hidden>
    <polyline stroke="var(--aero-lime)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" fill="none" points={line}/>
    <g transform={'translate('+first+')'}>
      <circle r="5" fill="#042346" stroke="#dcff48" strokeWidth="1.5"/>
      <circle r="2" fill="#fff"/>
    </g>
    <g transform={'translate('+last+')'}>
      {first!==last&&<circle r="3" fill="white" stroke="#011830" strokeWidth="1.5"/>}
      <path d="M0 -3V-12H9V-6H0" stroke="#012049" strokeWidth="2.6" fill="none" strokeLinejoin="round"/>
      <path d="M0 -3V-12" stroke="white" strokeWidth="1.2"/>
      <path d="M0 -12H9V-6H0Z" fill="white"/>
      <path d="M0 -12h3v3H0zm6 0h3v3H6zm-3 3h3v3H3z" fill="#011731"/>
    </g>
  </svg>
})
function Directory({userId}:Account){
  const [rows,set]=useState<Card[]>()
  const [filter,search]=useState('')
  const {point:here,note:locationNote,pending,toggle:nearby}=useCourseLocation()
  const [mine,own]=useState(false)
  const [error,warn]=useState('')
  useEffect(()=>{
    const c=new AbortController()
    api<Tile[]>('routes.list',{},c.signal).then(rows=>{
      if(!c.signal.aborted)set(rows.map(row=>card({...row,points:JSON.parse(row.points)})))
    }).catch(e=>{if(!c.signal.aborted)warn(e.message)})
    return ()=>c.abort()
  },[])
  const saved=useMemo(()=>practiceCourses(userId).map(r=>card({name:r.name,id:r.id,public:0,meters:r.meters,mine:true,points:r.points})),[userId])
  const sorted=useMemo(()=>[...saved,...(rows||[])].map(r=>({...r,away:here?meters(here,r.start):0})).sort((a,b)=>a.away-b.away),[saved,rows,here])
  const list=sorted.filter(r=>(!mine||r.mine)&&r.name.toLowerCase().includes(filter.trim().toLowerCase()))
  return <>
    <header className="rt-hero">
      <img className="rt-hero-art" alt="" src="/street/courses.webp" width="1200" height="800" loading="eager"/>
      <div className="rt-titlebar">
        <Link to="/races" className="aero-glass" aria-label="Zurück zu Rennen"><ArrowLeft size={21}/></Link>
        <img src="/street/wordmark.svg" alt="RUNNIT"/>
        <Link to="/map" className="aero-glass" aria-label="1v1 auf der Karte"><Navigation size={20}/></Link>
      </div>
      <div className="rt-sign">
        <h1><span>Street</span> <span>Routes</span></h1>
        <p>Deine Strecken.<br/>Deine Rekorde.</p>
      </div>
    </header>
    <div className="rt-switch rt-modes aero-glass"><Link to="/races"><Zap size={19}/>Sprint</Link><strong><Flag size={18}/>Street Routes</strong></div>
    <nav className="rt-actions" aria-label="Streckenverwaltung">
      <Link to="?create=1" className="aero-glass"><Plus size={27}/>Neue Strecke erstellen</Link>
      <button className="aero-glass" aria-pressed={!mine} onClick={()=>{own(false);search('')}}><Compass size={27}/>Strecken entdecken</button>
      <button className="aero-glass" aria-pressed={mine} onClick={()=>{own(true);search('')}}><Route size={27}/>Meine Strecken</button>
    </nav>
    <section className="aero-glass st-box rt-directory">
      <h2 className="rt-heading"><MapPin size={20}/>{mine?'Meine Strecken':here?'In deiner Nähe':'Strecken entdecken'}</h2>
      <div className="rt-search">
      <label><Search size={18}/><input type="search" aria-label="Strecken suchen" placeholder="Strecken suchen" value={filter} onChange={e=>search(e.target.value)}/></label>
      <button className="aero-button" aria-label={pending?'Standortsuche abbrechen':here?'Entfernung ausblenden':'Nach Nähe sortieren'} aria-pressed={!!here} onClick={nearby}><LocateFixed size={19}/>{pending?'Stopp':'Nähe'}</button>
      </div>
      {locationNote&&<p className="rt-nearby" role="status">{locationNote}</p>}
      {error?<p role="alert">{error} Du kannst in diesem Tab trainieren.</p>:!rows&&!saved.length?<p role="status">Strecken laden …</p>:list.length===0?filter?<p className="rt-empty"><RouteOff size={20}/>Keine passende Strecke gefunden.</p>:<Link className="rt-first" to="?create=1"><span>{mine?'Noch keine Strecke gespeichert':'Noch keine Strecke verfügbar'}</span><strong>Deinen ersten Lauf planen <ChevronRight size={17}/></strong></Link>:null}
      {list?.map(r=><Link className="st-row rt-course" key={r.id} to={'?id='+r.id}>
        <Path sketch={r.sketch}/><span>{r.name}<small><b>{km(r.meters)}</b> · {here&&km(r.away)+' entfernt · '}{onDevice(r.id)?'dieser Tab':r.public?'öffentlich':'privat'}</small></span><ChevronRight size={18}/>
      </Link>)}
    </section>

  </>
}
export default function Streets({userId}:Account){
  const [q]=useSearchParams()
  const id=q.get('id')||q.get('run')||q.get('edit')
  const [course,set]=useState<Course>()
  const [error,warn]=useState('')
  useEffect(()=>{
    window.scrollTo(0,0)
    warn('');set(undefined)
    if(onDevice(id)){
      const saved=practiceCourses(userId).find(c=>c.id===id)
      if(saved)set(saved)
      else warn('Diese private Strecke ist in diesem Tab nicht mehr verfügbar.')
      return
    }
    if(!id)return
    const c=new AbortController()
    api('routes.detail',{id,ghost:q.get('ghost')},c.signal).then(r=>{if(!c.signal.aborted)set(r)}).catch(e=>{if(!c.signal.aborted)warn(e.message)})
    return ()=>c.abort()
  },[id,q.has('run'),q.get('ghost'),q.has('create'),q.has('edit'),userId])
  const active=course&&course.id===id?course:null
  // The directory lists times only. Each new run must resolve the selected
  // trace for this account before it can enter GPS preparation.
  const challenge=q.has('run')&&!q.has('duel')&&q.has('ghost')
  const selected=challenge?active?.history.find(r=>r.id===q.get('ghost')):undefined
  const unavailable=challenge&&active&&(!Array.isArray(selected?.points)||selected.points.length<2)
  const layout=q.has('create')||q.has('edit')?'editor':q.has('run')?'run':id?'detail':'directory'
  return <main className="aero-page rt-page" data-route-view={layout}><div className="aero-wrap st-stack">
    <Suspense fallback={<p role="status">{layout==='editor'?'Karte laden …':'Strecke laden …'}</p>}>
    {error?<><p role="alert">{error}</p><Link className="aero-button" to="/routes">Zurück</Link></>:id&&!active?<p role="status">Strecke laden …</p>:
      q.has('create')||q.has('edit')?<RouteEditor key={id||'new'} userId={userId} course={active}/>:
      unavailable?<><p role="alert">Dieser Ghost ist nicht mehr verfügbar.</p>
        <Link className="aero-button" to={'/routes?id='+active.id}>Zur Strecke</Link></>:
      q.has('run')&&active?<RouteRun key={q.toString()} course={active} userId={userId} duel={!!active.public&&q.has('duel')} ghost={selected}/>:
      active?<Detail course={active} userId={userId}/>:<Directory userId={userId}/>}
    </Suspense>
  </div></main>
}
