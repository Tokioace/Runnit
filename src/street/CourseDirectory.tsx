import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronRight, Flag, MapPin, Plus, Zap, Compass, Route, Navigation, LocateFixed, Search, RouteOff } from 'lucide-react'
import CoursePath from './CoursePath'
import { km } from './courseUnits'
import { courseSketch } from './courseSketch'
import { isClosedCourse } from './courseShape'
import { meters, type Point } from './geometry'
import { useCourseLocation } from './useCourseLocation'

type Card = {
  id:string, name:string, meters:number, start:Point, sketch:ReturnType<typeof courseSketch>,
  label:string, mine:boolean, loop:boolean
}

export function courseCard(course:{id:string,name:string,meters:number,points:Point[]}, label:string, mine:boolean):Card {
  const {id,name,meters:distance,points}=course
  return {id,name,meters:distance,start:points[0],sketch:courseSketch(points),label,mine,
    loop:isClosedCourse(points)}
}

export type DirectorySelection = {id:string; filter:string; alternate:boolean}

// The shared directory gets only explicitly published versions, never private rows.
export default function CourseDirectory({cards,sessionSignal,waiting,children,community=false,discover=false,partial=false,restore,remember}:{
  restore?:DirectorySelection
  remember?:(selection:DirectorySelection)=>void
  partial?:boolean
  cards:Card[],sessionSignal?:AbortSignal,waiting?:ReactNode,children?:ReactNode,community?:boolean,discover?:boolean
}){
  const [filter,search]=useState(restore?.filter ?? '')
  const [alternate,select]=useState(restore?.alternate ?? false)
  const anchor=useRef<HTMLAnchorElement>(null)
  const pendingReturn=useRef(!!restore)
  useLayoutEffect(()=>{
    if(!pendingReturn.current||!restore||!sessionSignal)return
    const stop=()=>{pendingReturn.current=false}
    window.addEventListener('pointerdown',stop,true)
    window.addEventListener('keydown',stop,true)
    window.addEventListener('wheel',stop,true)
    // Let the general page-entry scroll reset finish first. Never move
    // focus if the runner has already started another interaction.
    let frame=requestAnimationFrame(()=>{
      frame=requestAnimationFrame(()=>{
        const row=anchor.current
        if(!row||!pendingReturn.current||sessionSignal.aborted)return
        stop()
        row.focus({preventScroll:true})
        row.scrollIntoView({block:'center',behavior:'instant'})
      })
    })
    return ()=>{
      cancelAnimationFrame(frame)
      window.removeEventListener('pointerdown',stop,true)
      window.removeEventListener('keydown',stop,true)
      window.removeEventListener('wheel',stop,true)
    }
  },[cards,restore,sessionSignal])
  const {point:here,note:locationNote,pending,toggle:nearby}=useCourseLocation(sessionSignal)
  const account=!!sessionSignal
  const sorted=useMemo(()=>cards.map(r=>({...r,away:here?meters(here,r.start):0})).sort((a,b)=>a.away-b.away),[cards,here])
  const term=filter.trim().normalize().toLowerCase()
  const list=sorted.filter(r=>(!alternate||(account?r.loop:r.mine))&&r.name.normalize().toLowerCase().includes(term))
  const single=account&&!community&&!waiting&&list.length===1
  const primary=community?'Community-Strecken':account?'Meine Strecken':'Strecken entdecken'
  const secondary=account?'Rundkurse':'Meine Strecken'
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
        <p>Deine Strecken.<br/>{account?'Dein Training.':'Deine Rekorde.'}</p>
      </div>
    </header>
    <div className="rt-switch rt-modes aero-glass"><Link to="/races"><Zap size={19}/>Sprint</Link><strong><Flag size={18}/>Street Routes</strong></div>
    <nav className="rt-actions" aria-label="Streckenverwaltung">
      <Link to="?create=1" className="aero-glass"><Plus size={27}/>Neue Strecke erstellen</Link>
      <button className="aero-glass" aria-pressed={!alternate} onClick={()=>{select(false);search('')}}><Compass size={27}/>{primary}</button>
      <button className="aero-glass" aria-pressed={alternate} onClick={()=>{select(true);search('')}}><Route size={27}/>{secondary}</button>
    </nav>
    {(discover||community)&&<Link className="aero-button rt-discover" to={community?'/routes':'?discover=1'}>
      <Compass size={19}/>{community?'Meine Strecken':'Community-Strecken'}
    </Link>}
    <section className="aero-glass st-box rt-directory">
      <h2 className="rt-heading"><MapPin size={20}/>{alternate?secondary:here?'In deiner Nähe':primary}</h2>
      <div className="rt-search">
        <label><Search size={18}/><input type="search" aria-label="Strecken suchen" placeholder="Strecken suchen" autoComplete="off" value={filter} onChange={e=>search(e.target.value)}/></label>
        <button className="aero-button" aria-label={pending?'Standortsuche abbrechen':here?'Entfernung ausblenden':'Nach Nähe sortieren'} aria-pressed={!!here} onClick={nearby}><LocateFixed size={19}/>{pending?'Stopp':'Nähe'}</button>
      </div>
      {locationNote&&<p className="rt-nearby" role="status">{locationNote}</p>}
      {partial&&<p role="status">{list.length?'Suche und Sortierung gelten für geladene Strecken.':'Kein Treffer in den geladenen Strecken.'}</p>}
      {waiting || (!partial && !list.length && (term?<p className="rt-empty" role="status"><RouteOff size={20}/>Keine passende Strecke gefunden.</p>:
        <Link className="rt-first" to="?create=1"><span>{account&&alternate?'Noch kein Rundkurs':alternate?'Noch keine Strecke gespeichert':'Noch keine Strecke verfügbar'}</span>
          <strong>{account&&alternate?'Rundkurs planen':'Deinen ersten Lauf planen'} <ChevronRight size={17}/></strong></Link>))}
      {list.map(r=><Link className="st-row rt-course" data-single={single||undefined} key={r.id} to={'?id='+encodeURIComponent(r.id)}
        ref={restore?.id===r.id?anchor:undefined} onClick={event=>{
          if(event.button===0&&!event.defaultPrevented&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey)
            remember?.({id:r.id,filter,alternate})
        }}>
        <CoursePath sketch={r.sketch}/>
        <span>
          {r.name}
          <small><b>{km(r.meters)}</b> · {single&&(r.loop?'Rundkurs':'A → B')}{single?<br/>:null}{here&&km(r.away)+' entfernt · '}{r.label}</small>
          {single&&<strong>Strecke prüfen <ChevronRight size={18}/></strong>}
        </span>
        {!single&&<ChevronRight size={18}/>}
      </Link>)}
      {children}
    </section>
  </>
}
