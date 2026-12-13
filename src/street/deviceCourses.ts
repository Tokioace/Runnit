import {lengthOf,type Point,type Progress} from './geometry.ts'
import {routeIssue} from './footRoute.ts'
import type { Course } from './Routes'

// Private practice is scoped to the current tab + runner. No public ranking,
// background sync, raw GPS observations or route coordinates in URLs.
export const onDevice=(id?:string)=>!!id?.startsWith('local-')
export function draftOwner(origin:string,userId:string){
  return 'account:'+JSON.stringify([origin,userId])
}
const key=(owner?:string)=>'runnit:practice:v1:'+(owner||'guest')
export function practiceCourses(owner?:string):Course[]{
  try {
    const rows=JSON.parse(sessionStorage.getItem(key(owner))||'[]')
    if(!Array.isArray(rows))return []
    return rows.filter(r=>r&&typeof r.id==='string'&&/^local-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(r.id)&&r.owner===(owner||'guest')&&!r.public&&
      Array.isArray(r.points)&&!routeIssue(r.points)&&Array.isArray(r.history)&&typeof r.name==='string'&&r.name.trim()&&r.name.length<=64)
      .map(row=>({...row,meters:lengthOf(row.points)}))
  }catch{return []}
}
function persist(owner:string|undefined,rows:Course[]){
  try{sessionStorage.setItem(key(owner),JSON.stringify(rows))}
  catch{throw Error('Kein Speicher im Browser verfügbar. Prüfe den privaten Modus oder lösche alte Strecken.')}
}
export function keepPractice(owner:string|undefined,name:string,points:Point[],parent?:string){
  const issue=routeIssue(points)
  if(issue||!name.trim()||name.length>64)throw Error(issue||'Streckenname prüfen.')
  const id='local-'+crypto.randomUUID()
  const course:Course={id,name,points,meters:lengthOf(points),owner:owner||'guest',public:0,parent,history:[]}
  persist(owner,[course,...practiceCourses(owner)])
  return {id}
}
export function keepPracticeTime(owner:string|undefined,id:string,points:Progress[],ms:number){
  const rows=practiceCourses(owner)
  const course=rows.find(c=>c.id===id)
  if(!course)throw Error('Die private Strecke ist nicht mehr in diesem Tab.')
  const time={id:crypto.randomUUID(),user_id:owner||'guest',name:'Du',ms,points,created:Date.now(),eligible:0}
  course.history=[...course.history,time].sort((a,b)=>a.ms-b.ms).slice(0,10)
  persist(owner,rows)
}
export function deletePractice(owner:string|undefined,id:string){
  persist(owner,practiceCourses(owner).filter(c=>c.id!==id))
}
