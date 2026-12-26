import { useState } from 'react'
import { Check } from 'lucide-react'
import { board, events, me, person, stamp } from '../city/data'
import Runner from './Runner'
import './tourSocial.css'

// Guest lessons only. No account, chat or race actions, not even a saved
// preference. Reopening the example always starts a new rehearsal.
function CrewLesson(){
  const [selected,select] = useState('')
  const runner = person('elena')
  const event = events[0]
  return <>
    <div className="lesson-message">
      <img alt="" src={'/street/kit/city-'+runner.name+'.webp'}/>
      <div><b>{runner.name}</b>Wann passt dir der Sprint an der {event.site}?</div>
    </div>
    <div className="lesson-choices" role="group" aria-label="Startzeit ausprobieren">
      {['18:30','19:00','19:30'].map(time=>
        <button key={time} aria-pressed={selected===time} onClick={()=>select(time)}>
          {selected===time&&<Check size={17} aria-hidden/>}{time}
        </button>)}
    </div>
    <div className="lesson-note" role="status">{selected ? selected+' Uhr gewählt · Nichts gesendet' : 'Wähle eine Zeit zur Probe'}</div>
  </>
}

function RankingLesson(){
  const [meters,select] = useState(100)
  const {scores} = board(meters,'city')
  return <>
    <div className="lesson-choices" role="group" aria-label="Distanz ausprobieren">
      {[50,60,100].map(m=>
        <button key={m} aria-pressed={meters===m} onClick={()=>select(m)}>{m} m</button>)}
    </div>
    <ol className="lesson-podium" aria-label="Beispielzeiten in Backnang" aria-live="polite">
      {scores.slice(0,3).map(({name,id,rank,ms})=>
        <li key={id} data-lead={rank===1}>
          <b>{rank}</b>
          {id===me?<Runner head userId={me}/>:<img alt="" src={'/street/kit/city-'+name+'.webp'}/>}
          <span>{name}</span><strong>{stamp(ms)}</strong>
        </li>)}
    </ol>
  </>
}

export default function TourSocial({ranking}:{ranking:boolean}){
  return <div className="tour-social" data-ranking={ranking}>
    <div className="lesson-cover"><span>DEMO · {ranking?'BACKNANG':'RIVALEN'}</span>
      <b>{ranking?'Top 3':'Murr Crew'}</b>
    </div>
    {ranking?<RankingLesson/>:<CrewLesson/>}
  </div>
}
