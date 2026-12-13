import { SPRINT_DISTANCES, type SprintDistance } from '../../lib/sprintDistance'
import './sprintPicker.css'

export default function SprintPicker({distance,select}:{
  distance:SprintDistance
  select:(distance:SprintDistance)=>void
}){
  return <div className="sr-race-picks" role="group" aria-label="Sprintdistanz">
    {SPRINT_DISTANCES.map(d=><button key={d} aria-pressed={distance===d}
      onClick={()=>select(d)}>{d} m</button>)}
  </div>
}
