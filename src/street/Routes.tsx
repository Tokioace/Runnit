import CourseDirectory, { courseCard } from './CourseDirectory'
import { km } from './courseUnits'
import { formatRaceClock as clock } from '../lib/raceTimeDisplay'
import { lazy, Suspense, useEffect, useState, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from './api'
import { useRouteSave } from './useRouteSave'
import { keepPractice, onDevice, practiceCourses } from './deviceCourses'
import { type Point, type Progress } from './geometry'
import type { Account } from './Street'
import './routes.css'

// Course cards use only their geometry. Fetch the map engine, elevation
// and race HUD when the corresponding view is actually opened.
const Detail=lazy(()=>import('./RouteDetail'))
const RouteEditor=lazy(()=>import('./RouteEditor'))
const RouteRun=lazy(()=>import('./RouteRun'))

export type Entry={id:string,user_id:string,name:string,ms:number,points:Progress[],created:number,eligible:number}
export type Course={id:string,owner:string,name:string,public:number,meters:number,points:Point[],history:Entry[],parent?:string}
type Tile=Pick<Course,'id'|'name'|'meters'|'public'> & {mine:boolean,points:string}
export { clock, km }

function Directory({userId}:Account){
  const [rows,set]=useState<ReturnType<typeof courseCard>[]>()
  const [error,warn]=useState('')
  useEffect(()=>{
    const c=new AbortController()
    api<Tile[]>('routes.list',{},c.signal).then(rows=>{
      if(!c.signal.aborted)set(rows.map(row=>courseCard({...row,points:JSON.parse(row.points)},onDevice(row.id)?'dieser Tab':row.public?'öffentlich':'privat',row.mine)))
    }).catch(e=>{if(!c.signal.aborted)warn(e.message)})
    return ()=>c.abort()
  },[])
  const saved=useMemo(()=>practiceCourses(userId).map(r=>courseCard(r,'dieser Tab',true)),[userId])
  const cards=useMemo(()=>[...saved,...(rows||[])],[saved,rows])
  return <CourseDirectory cards={cards} waiting={error?<p role="alert">{error} Du kannst in diesem Tab trainieren.</p>:
    !rows&&!saved.length?<p role="status">Strecken laden …</p>:null}/>
}
function PreviewEditor({userId,course}:Account & {course?:Course}){
  const saveRoute=useRouteSave(userId)
  return <RouteEditor userId={userId} course={course} saveLocal={(name,points,parent)=>keepPractice(userId,name,points,parent)} saveRoute={saveRoute} allowPublic allowStart preloadMap/>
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
      q.has('create')||q.has('edit')?<PreviewEditor key={JSON.stringify([userId,id])} userId={userId} course={active}/>:
      unavailable?<><p role="alert">Dieser Ghost ist nicht mehr verfügbar.</p>
        <Link className="aero-button" to={'/routes?id='+active.id}>Zur Strecke</Link></>:
      q.has('run')&&active?<RouteRun key={q.toString()} course={active} userId={userId} duel={!!active.public&&q.has('duel')} ghost={selected}/>:
      active?<Detail course={active} userId={userId}/>:<Directory userId={userId}/>}
    </Suspense>
  </div></main>
}
