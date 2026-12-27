import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Flag, Play } from 'lucide-react'
import { SprintNumber } from './Home'
import SprintPicker from './SprintPicker'
import { sprintSelection } from './sprintSelection'
import { primeStadium } from './Celebration'
import './finish.css'

export default function FirstRun({search}:{search:string}){
  const [meters,select]=useState(()=>sprintSelection(search,60).distance)
  return <section className="st-debut" aria-label="Erster Sprint">
    <div className="st-debut-call">
      <h2 className="aero-title">Deine erste Zeit</h2>
      <SprintNumber distance={meters}/>
      <p>Starte solo. Dein schnellster Lauf wird dein Ghost auf diesem Gerät.</p>
    </div>
    <div className="st-debut-picks">
      <SprintPicker distance={meters} select={select}/>
      <Link to={'/ghost-run?mode=solo&distance='+meters} className="aero-cta">
        <Flag size={19} fill="currentColor" aria-hidden/>Zur Solo-Lobby<ChevronRight size={21} aria-hidden/>
      </Link>
      <Link className="aero-glass" to={'/demo?distance='+meters+'&view=stadium'} onClick={primeStadium}>
        <Play fill="currentColor" size={18} aria-hidden/>Stadion-Demo <span>Ohne GPS</span>
      </Link>
    </div>
  </section>
}
