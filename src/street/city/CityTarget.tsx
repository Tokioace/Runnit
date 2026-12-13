import { Link } from 'react-router-dom'
import { ChevronRight, Ghost, MapPin } from 'lucide-react'
import { board, stamp } from './data'
import type { SprintDistance } from '../../lib/sprintDistance'

// A public leaderboard target is different from the runner's personal
// record. In particular Luca's private 60 m ghost isn't a ranked time.
export default function CityTarget({distance}:{distance:SprintDistance}){
  const {mine,scores}=board(distance)
  const target=mine && scores.filter(score=>score.ms<mine.ms).pop()
  return <section className="sr-city-targets" aria-label="Demo in Backnang">
    {mine&&target&&<div className="sr-mark aero-glass">
      <Link to={'/leaderboard?distance='+distance+'&all=1&rival='+target.id}
        aria-label={'Rang '+target.rank+' mit '+target.name+' vergleichen'}>
        <img src={'/street/kit/city-'+target.name+'.webp'} width="78" height="78" alt=""/>
        <div>
          <small>Rang #{target.rank} · {distance} m</small>
          <strong>{target.name} <i>{stamp(target.ms)}</i></strong>
          <span>{stamp(mine.ms-target.ms)} vor dir <ChevronRight size={16} aria-hidden/></span>
        </div>
      </Link>
      <Link className="aero-button" to={'/demo?duel=1&distance='+distance}
        state={{fromPicker:true,fromSetup:true,cityRival:{id:target.id,scope:'global',season:false}}}
        aria-label={target.name+' als Demo-Ghost herausfordern'}>
        <Ghost size={19} aria-hidden/>Fordern
      </Link>
    </div>}
    <Link className="sr-map-strip aero-glass" to={'/map?distance='+distance}>
      <MapPin size={21} aria-hidden/>Rekorde &amp; Events in Backnang <ChevronRight size={18} aria-hidden/>
    </Link>
  </section>
}
