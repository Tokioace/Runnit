import { courseHistoryReturn } from '../lib/historySelection'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, Flag, GitBranch, Pencil } from 'lucide-react'
import type { Point } from './geometry'
import { isClosedCourse } from './courseShape'
import { km } from './courseUnits'
import RouteTitle from './RouteTitle'

export default function CourseHeading({course:c,visibility,editable}:{
  course:{id:string,name:string,meters:number,points:Point[],parent?:string},visibility:string,editable:boolean
}) {
  const history=courseHistoryReturn(useLocation().state)
  return <header className="rt-route-title">
    <div className="rt-titlebar">
      <Link to={history??(c.id.startsWith('shared-')?'/routes?discover=1':'/routes')}
        aria-label={history?'Zurück zum Verlauf':'Street Routes'} className="aero-glass"><ArrowLeft size={21}/></Link>
      <RouteTitle name={c.name} visibility={visibility}/>
      {editable&&<Link aria-label="Neue Version bearbeiten" className="aero-glass" to={'?edit='+encodeURIComponent(c.id)}><Pencil size={18}/></Link>}
    </div>
    <div className="rt-spec aero-glass">
      <b>{km(c.meters)}</b>
      <span><Flag size={16}/>{isClosedCourse(c.points)?'Rundkurs':'A → B'}</span>
      <span><GitBranch size={18}/>{c.parent?'Version':'Original'}</span>
    </div>
  </header>
}
