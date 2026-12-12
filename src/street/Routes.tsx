import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronRight, Flag, Globe, LockKeyhole, MapPin, Pencil, Plus, RotateCcw, Share2, Undo2, Zap } from 'lucide-react'
import { api } from './api'
import { meters, lengthOf, type Point, type Progress } from './geometry'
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
export const clock=(ms:number)=>Math.floor(ms/60000)+':'+String(Math.floor(ms%60000/1000)).padStart(2,'0')+','+String(Math.floor(ms%1000/10)).padStart(2,'0')

function Path({json}:{json:string}){
  const points:Point[]=JSON.parse(json)
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
  const x=Math.min(...xs),y=Math.max(...ys),scale=Math.cos(y*Math.PI/180)
  const dx=(Math.max(...xs)-x)*scale,dy=y-Math.min(...ys),k=Math.min(64/dx,34/dy)
  return <svg viewBox="0 0 80 50" className="rt-sketch" aria-hidden>
    <polyline stroke="#ccff20" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" fill="none" points={points.map(p=>
      [40+((p[0]-x)*scale-dx/2)*k,25+((y-p[1])-dy/2)*k].join(',')).join(' ')}/>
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
  const list=rows?.map(r=>({...r,away:here?meters(here,JSON.parse(r.points)[0]):0})).sort((a,b)=>a.away-b.away).filter(r=>(!mine||r.mine)&&r.name.toLowerCase().includes(filter.trim().toLowerCase()))
  return <>
    <header className="rt-hero aero-glass"><h1>Street<br/>Routes</h1><p>Deine Strecken.<br/>Deine Rekorde.</p></header>
    <div className="rt-switch aero-glass"><Link to="/races"><Zap size={18}/>Sprint</Link><strong><Flag size={18}/>Street Routes</strong></div>
    <Link className="aero-cta" to={userId?'?create=1':'/login?next=/routes'}><Plus/>Neue Strecke erstellen</Link>
    <section className="aero-glass st-box">
      <div className="rt-switch"><button aria-pressed={!mine} onClick={()=>own(false)}>Entdecken</button><button aria-pressed={mine} onClick={()=>own(true)}>Meine Strecken</button></div>
      <input type="search" aria-label="Strecken suchen" placeholder="Strecken suchen" value={filter} onChange={e=>search(e.target.value)}/>
      <button className="aero-button" aria-pressed={!!here} onClick={nearby}><MapPin size={16}/>{here?'Entfernung ausblenden':'Nach Nähe sortieren'}</button>
      {locationNote&&<p role="status">{locationNote}</p>}
      {error?<p role="alert">{error}</p>:!list?<p>Strecken laden …</p>:list.length===0?<p>{mine?'Keine eigene Strecke gefunden.':'Keine passenden öffentlichen oder eigenen Strecken gefunden.'}</p>:null}
      {list?.map(r=><Link className="st-row" key={r.id} to={'?id='+r.id}>
        <Path json={r.points}/><span>{r.name}<small>{km(r.meters)} · {here&&km(r.away)+' entfernt · '}{r.public?'öffentlich':'privat'}</small></span><ChevronRight size={18}/>
      </Link>)}
    </section>
    <Link className="aero-button" to="/map"><MapPin size={18}/>1v1 auf der Karte</Link>
  </>
}
function Editor({course}:{course?:Course}){
  const [points,move]=useState<Point[]>(course?.points||[])
  const [name,rename]=useState(course?.name||'')
  const [publish,toggle]=useState(false)
  const [busy,lock]=useState(false)
  const [error,warn]=useState('')
  const [,navigate]=useSearchParams()
  async function save(){
    if(busy)return
    lock(true);warn('')
    try{
      const data=await api('routes.save',{points,name,public:publish,parent:course?.id})
      navigate({id:data.id},{replace:true})
    }catch(e){warn(e.message);lock(false)}
  }
  return <>
    <h1>{course?'Neue Version':'Neue Strecke'}</h1>
    <p className="st-note">Karte vergrößern und Start A, Wegpunkte und Ziel B antippen. Ziehe einen Punkt zum Verschieben. Kartenausschnitte lädt OpenStreetMap.</p>
    <RouteMap points={points} change={p=>{if(!busy&&p.length<=256)move(p)}}/>
    <div className="st-duo">
      <button className="aero-button" disabled={busy||!points.length} onClick={()=>move(points.slice(0,-1))}><Undo2 size={16}/>Zurück</button>
      <button className="aero-button" disabled={busy||points.length<3||points.length>=256} onClick={()=>move([...points,points[0]])}><RotateCcw size={16}/>Rundkurs</button>
    </div>
    <section className="aero-glass st-box">
      <h2>{km(lengthOf(points))} · {points.length} Punkte</h2>
      <p>Direkte Linien zwischen Punkten. Setze an jeder Kurve einen Wegpunkt.</p>
      {points.length>=2&&<Elevation points={points}/>}
      <label>Streckenname<input maxLength={64} disabled={busy} value={name} onChange={e=>rename(e.target.value)} placeholder="Deine Strecke"/></label>
      <label className="st-row"><input type="checkbox" disabled={busy} checked={publish} onChange={e=>toggle(e.target.checked)}/>{publish?<Globe/>:<LockKeyhole/>}{publish?'Öffentlich':'Privat'}</label>
      {publish&&<p role="alert">Alle können den exakten Verlauf und Start und Ziel sehen. Vermeide private Adressen. Frühere Versionen bleiben bestehen.</p>}
      <p>Prüfe Zugänglichkeit, Verkehr und Auslauf vor Ort.</p>
      {error&&<p role="alert">{error}</p>}
      <button disabled={busy||!name.trim()||points.length<2} onClick={save} className="aero-cta">{busy?'Speichern …':'Strecke speichern'}</button>
    </section>
  </>
}
function Detail({course:c,userId}:{course:Course,userId?:string}){
  const [ghost,pick]=useState('')
  const [tab,view]=useState('Rangliste')
  const [preview,load]=useState<Entry>()
  const [error,warn]=useState('')
  useEffect(()=>{
    warn('');load(undefined)
    if(!ghost)return
    const request=new AbortController()
    api<Course>('routes.detail',{id:c.id,ghost},request.signal).then(result=>{
      if(!request.signal.aborted)load(result.history.find(r=>r.id===ghost))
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
  const personal=c.history.filter(r=>r.user_id===userId)
  const board=c.history.filter((r,i,rows)=>r.eligible && rows.findIndex(x=>x.eligible&&x.user_id===r.user_id)===i)
  const rows=tab==='Rangliste'?board:[...personal].sort((a,b)=>b.created-a.created)
  const selected=preview?.id===ghost?preview:undefined
  return <>
    <div className="st-row"><h1>{c.name}</h1>{userId===c.owner&&<Link aria-label="Neue Version bearbeiten" className="aero-button" to={'?edit='+c.id}><Pencil size={17}/></Link>}</div>
    <div className="st-note">{km(c.meters)} · {c.public?'Öffentlich':'Privat'} · {c.parent?'Neue Version':'Original'} · A → B</div>
    <RouteMap points={c.points}/>
    <Elevation points={c.points}/>
    {board.length>0&&<div className="st-box aero-glass"><small>STRECKENREKORD · TESTWERTUNG</small>
      <button className="st-row" onClick={()=>pick(board[0].id)}><span>{board[0].name}</span><strong>{clock(board[0].ms)}</strong><ChevronRight size={17}/></button>
    </div>}
    {Boolean(c.public)&&<Link className="aero-cta" to={userId?'?run='+c.id+'&duel=1':'/login?next=/routes'}>1v1 · Live-Duell</Link>}
    <div className="st-duo">
      <Link className="aero-cta" to={userId?'?run='+c.id+(selected?'&ghost='+ghost:''):'/login?next=/routes'}><Flag size={18}/>{selected?'Gegen Ghost laufen':'Solo starten'}</Link>
      {Boolean(c.public)&&<Link className="aero-button" to={'/rivals?route='+c.id}><Share2 size={16}/>Teilen</Link>}
    </div>
    <section className="st-box aero-glass">
      <h2>{personal.length?'Deine Bestzeit · '+clock(personal[0].ms):'Noch keine eigene Zeit'}</h2>
      <div className="rt-switch">{['Rangliste','Verlauf'].map(t=><button key={t} aria-pressed={t===tab} onClick={()=>view(t)}>{t}</button>)}</div>
      <p>{tab==='Rangliste'?'Freiwillig geteilte Bestzeiten · ungeprüfte Testwertung':'Eigene Aufzeichnungen dieser Version'}</p>
      {!rows.length&&<p>Keine Zeiten vorhanden.</p>}
      {rows.map((r,i)=><button className="st-row" key={r.id} onClick={()=>pick(r.id===ghost?'':r.id)} aria-pressed={ghost===r.id}>
        <span>{tab==='Rangliste'?(rows.findIndex(x=>x.ms===r.ms)+1)+'. '+r.name:new Date(r.created).toLocaleDateString('de-DE')}</span><strong>{clock(r.ms)}</strong><ChevronRight/></button>)}
      {ghost&&!selected&&!error&&<p role="status">Replay wird geladen …</p>}
      {error&&<p role="alert">{error}</p>}
      {selected&&<><h2>Ghost · {selected.name}</h2>
      <Link className="aero-cta" to={userId?'?run='+c.id+'&ghost='+selected.id:'/login'}>Ghost herausfordern</Link><Replay key={selected.id} path={c.points} userId={selected.user_id} points={selected.points} distance={c.meters} ms={selected.ms}/>{selected.user_id===userId&&Boolean(selected.eligible)&&<button className="aero-button" onClick={()=>withdraw(selected.id)}>Zeit nicht mehr teilen</button>}<button className="aero-button" onClick={()=>pick('')}>Ghost abwählen</button></>}
    </section>
    {c.owner===userId&&Boolean(c.public)&&<button className="aero-button" onClick={()=>withdraw()}><LockKeyhole size={18}/>Version privat machen</button>}
  </>
}
export default function Streets({userId}:Account){
  const [q]=useSearchParams()
  const id=q.get('id')||q.get('run')||q.get('edit')
  const [course,set]=useState<Course>()
  const [error,warn]=useState('')
  useEffect(()=>{
    warn('');set(undefined)
    if(!id)return
    const c=new AbortController()
    api('routes.detail',{id,ghost:q.get('ghost')},c.signal).then(r=>{if(!c.signal.aborted)set(r)}).catch(e=>{if(!c.signal.aborted)warn(e.message)})
    return ()=>c.abort()
  },[id,q.has('run'),q.get('ghost')])
  const active=course&&course.id===id?course:null
  return <main className="aero-page rt-page"><div className="aero-wrap st-stack">
    {(id||q.has('create'))&& !q.has('run')&&<Link to="/routes" className="aero-button rt-back"><ArrowLeft size={17}/>Street Routes</Link>}
    {error?<><p role="alert">{error}</p><Link className="aero-button" to="/routes">Zurück</Link></>:id&&!active?<p role="status">Strecke laden …</p>:
      q.has('create')||q.has('edit')?userId?<Editor key={id||'new'} course={active}/>:<Link to="/login" className="aero-cta">Anmelden</Link>:
      q.has('run')&&active?<RouteRun key={q.toString()} course={active} userId={userId} duel={!!active.public&&q.has('duel')} ghost={q.has('duel')?undefined:active.history.find(r=>r.id===q.get('ghost'))}/>:
      active?<Detail course={active} userId={userId}/>:<Directory userId={userId}/>}
  </div></main>
}
