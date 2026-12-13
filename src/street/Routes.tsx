import { formatRaceClock as clock } from '../lib/raceTimeDisplay'
import { useEffect, useState, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronRight, Flag, LockKeyhole, MapPin, Pencil, Plus, Share2, Zap, Trash2, Compass, Route, Navigation, LocateFixed, Search, Trophy, Timer, Swords, GitBranch, RouteOff } from 'lucide-react'
import { api } from './api'
import RouteEditor from './RouteEditor'
import { onDevice, practiceCourses, deletePractice } from './deviceCourses'
import { meters, type Point, type Progress } from './geometry'
import type { Account } from './Street'
import { Replay } from './Result'
import RouteMap from './RouteMap'
import Elevation from './ui/Elevation'
import RouteRun from './RouteRun'
import './routes.css'

export type Entry={id:string,user_id:string,name:string,ms:number,points:Progress[],created:number,eligible:number}
export type Course={id:string,owner:string,name:string,public:number,meters:number,points:Point[],history:Entry[],parent?:string}
type Tile=Pick<Course,'id'|'name'|'meters'|'public'> & {mine:boolean,points:string}
export const km=(m:number)=>m<1000?Math.round(m)+' m':(m/1000).toFixed(2).replace('.',',')+' km'
export { clock }

function Path({json}:{json:string}){
  const points:Point[]=JSON.parse(json)
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
  const x=Math.min(...xs),y=Math.max(...ys),scale=Math.cos(y*Math.PI/180)
  const dx=(Math.max(...xs)-x)*scale,dy=y-Math.min(...ys),k=Math.min(64/dx,34/dy)
  const line=points.map(p=>[40+((p[0]-x)*scale-dx/2)*k,25+((y-p[1])-dy/2)*k])
  return <svg viewBox="0 0 80 50" className="rt-sketch" aria-hidden>
    <polyline stroke="var(--aero-lime)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" fill="none" points={line.map(p=>p.join(',')).join(' ')}/>
    <circle cx={line[0][0]} cy={line[0][1]} r="3" fill="#062c4d" stroke="#fff" strokeWidth="1.5"/>
    <circle cx={line[line.length-1][0]} cy={line[line.length-1][1]} r="3" fill="#fff" stroke="#082844" strokeWidth="1.5"/>
  </svg>
}
function Directory({userId}:Account){
  const [rows,set]=useState<Tile[]>()
  const [filter,search]=useState('')
  const [here,locate]=useState<Point>()
  const [locationNote,report]=useState('')
  function nearby(){
    if(here){locate(undefined);report('');return}
    if(!navigator.geolocation){report('Ortung nicht verfügbar.');return}
    report('Suche Standort …')
    navigator.geolocation.getCurrentPosition(({coords})=>{
      locate([coords.longitude,coords.latitude]);report('Entfernung zum Start · Luftlinie')
    },()=>report('Standort nicht verfügbar. Suche nach Namen möglich.'),{timeout:10000})
  }
  const [mine,own]=useState(false)
  const [error,warn]=useState('')
  useEffect(()=>{
    const c=new AbortController()
    api('routes.list',{},c.signal).then(set).catch(e=>{if(!c.signal.aborted)warn(e.message)})
    return ()=>c.abort()
  },[])
  const saved=useMemo(()=>practiceCourses(userId).map(r=>({name:r.name,id:r.id,owner:r.owner,public:0,meters:r.meters,mine:true,points:JSON.stringify(r.points)})),[userId])
  const sorted=useMemo(()=>[...saved,...(rows||[])].map(r=>({...r,away:here?meters(here,JSON.parse(r.points)[0]):0})).sort((a,b)=>a.away-b.away),[saved,rows,here])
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
      <button className="aero-button" aria-label={here?'Entfernung ausblenden':'Nach Nähe sortieren'} aria-pressed={!!here} onClick={nearby}><LocateFixed size={19}/>Nähe</button>
      </div>
      {locationNote&&<p role="status">{locationNote}</p>}
      {error?<p role="alert">{error} Du kannst in diesem Tab trainieren.</p>:!rows&&!saved.length?<p role="status">Strecken laden …</p>:list.length===0?filter?<p className="rt-empty"><RouteOff size={20}/>Keine passende Strecke gefunden.</p>:<Link className="rt-first" to="?create=1"><span>{mine?'Noch keine Strecke gespeichert':'Noch keine Strecke verfügbar'}</span><strong>Deinen ersten Lauf planen <ChevronRight size={17}/></strong></Link>:null}
      {list?.map(r=><Link className="st-row rt-course" key={r.id} to={'?id='+r.id}>
        <Path json={r.points}/><span>{r.name}<small><b>{km(r.meters)}</b> · {here&&km(r.away)+' entfernt · '}{onDevice(r.id)?'dieser Tab':r.public?'öffentlich':'privat'}</small></span><ChevronRight size={18}/>
      </Link>)}
    </section>

  </>
}
function Detail({course:c,userId}:{course:Course,userId?:string}){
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
  const board=c.history.filter((r,i,rows)=>r.eligible && rows.findIndex(x=>x.eligible&&x.user_id===r.user_id)===i)
  const rows=tab==='Rangliste'?board:[...personal].sort((a,b)=>b.created-a.created)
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
        <div className="rt-venue">
          <h1>{c.name}</h1>
          <p>{local?'In diesem Tab':c.public?'Öffentlich':'Privat'} · Street Routes</p>
        </div>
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
      {rows.map((r,i)=><button className="st-row" key={r.id} onClick={()=>pick(r.id===ghost?'':r.id)} aria-pressed={ghost===r.id}>
        <span>{tab==='Rangliste'?(rows.findIndex(x=>x.ms===r.ms)+1)+'. '+r.name:new Date(r.created).toLocaleDateString('de-DE')}</span><strong>{clock(r.ms)}</strong><ChevronRight/></button>)}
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
    {error?<><p role="alert">{error}</p><Link className="aero-button" to="/routes">Zurück</Link></>:id&&!active?<p role="status">Strecke laden …</p>:
      q.has('create')||q.has('edit')?<RouteEditor key={id||'new'} userId={userId} course={active}/>:
      unavailable?<><p role="alert">Dieser Ghost ist nicht mehr verfügbar.</p>
        <Link className="aero-button" to={'/routes?id='+active.id}>Zur Strecke</Link></>:
      q.has('run')&&active?<RouteRun key={q.toString()} course={active} userId={userId} duel={!!active.public&&q.has('duel')} ghost={selected}/>:
      active?<Detail course={active} userId={userId}/>:<Directory userId={userId}/>}
  </div></main>
}
