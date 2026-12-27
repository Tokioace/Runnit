import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, ChevronsRight, Crown, Flag, Timer, Trophy } from 'lucide-react'
import type { SelectSolo } from '../../hooks/useSoloComparison'
import { trainingTime } from '../../lib/raceTimeDisplay'
import { isSprintDistance } from '../../lib/sprintDistance'
import { km } from '../courseUnits'
import './finish.css'

// V172 visual components only. Callers decide which results have evidence,
// where the athlete may navigate, and whether the celebration may play.
type Hero = {
  mode:string; distance:number; label:string; time:string; heading:string; headingId?:string;
  win:boolean; compared:boolean; focus:string; pendingTarget?:string; place?:number|null; children?:ReactNode
}
export function FinishHero({mode,distance,label,time,heading,headingId,win,compared,focus,pendingTarget,place,children}:Hero) {
  return <header data-place={place??undefined} className={win||!compared?'st-victory':'st-chase'}>
    <small><Flag size={15} aria-hidden/><span><span className="st-event-mode">{mode} · </span>{km(distance)} · {label}</span></small>
    {children}
    <div className="st-verdict" role="status" aria-atomic="true">
      <h2 id={headingId}>{heading}</h2><b>{time}</b>
      {pendingTarget ? <span className="st-pending-target">
        <span>Ziel {pendingTarget}</span><span>Vergleich offen</span>
      </span> : focus&&<span className="st-gap">{place&&<strong>{place}. Platz · 1v1</strong>}
        {win&&<Trophy size={15} aria-hidden/>}{focus}</span>}
    </div>
  </header>
}

// Both entries take only the runner's own time. Replace an ended live race,
// but leave the history available through Back. No IDs or times in the URL.
type SoloGoal = { distance:number; ms:number; selectSolo?:SelectSolo; replace?:boolean }
export function DuelSoloGoal({distance,ms,selectSolo,replace=false}:SoloGoal) {
  if(!selectSolo || !isSprintDistance(distance) || !Number.isSafeInteger(ms) || ms<=0)return null
  return <Link className="st-repeat-solo duel-solo-goal" replace={replace} to={'/races?mode=solo&distance='+distance}
    onClick={event=>selectSolo(event,distance,ms)}>
    <span><small>Solo · {distance} m</small>Meine Zeit schlagen</span>
    <strong>{trainingTime(ms)}</strong><ChevronsRight size={20} aria-hidden/>
  </Link>
}

type Pair = {
  ms:number; opponentMs:number; label:string; opponent:string;
  finishTime:(ms:number)=>string
}
export function FinishPair({ms,opponentMs,label,opponent,finishTime}:Pair) {
  const fastest=Math.min(ms,opponentMs)
  return <section className="st-race-pair aero-glass">
    <div className="st-readout">
      <small><Timer size={16} aria-hidden/>{label}</small>
    </div>
    {/* Relative speeds over the same course. These bars never imply a rank. */}
    {[ms,opponentMs].map((time,i)=><div className="st-split" key={i}>
      <strong><span>{i===0?'Du':opponent}</span>
        {ms!==opponentMs&&time===fastest&&<Crown size={14} fill="currentColor" aria-hidden/>}
      </strong>
      <div aria-hidden><i style={{width:fastest/time*100+'%'}}/></div>
      <b>{finishTime(time)}</b>
    </div>)}
  </section>
}

type Metrics = {
  profile:string; speed:number|null; peak:boolean; steps?:number|null; cup?:boolean;
  onExit?:React.MouseEventHandler<HTMLAnchorElement>
}
export function FinishMetrics({profile,speed,peak,steps,cup,onExit}:Metrics){
  return <Link className="st-metrics aero-glass" to={profile} onClick={onExit}>
    <span className="st-dna">{cup ? <>
      <span className="st-finish-cup" aria-hidden="true"><Trophy size={22}/></span>
      <b>Monats<wbr/>pokal<span className="sr-only"> ansehen · Runner DNA</span></b>
    </> : <>
      <img src="/street/finish-helix.webp" width={39} height={52} alt=""/><b><em>Runner </em>DNA</b>
    </>}</span>
    {speed!==null&&<span><small>{peak?'Spitze':'Durchschnitt'}</small>{speed.toFixed(1).replace('.',',')} km/h</span>}
    {steps>0&&<span><small>Schritte</small>{steps}</span>}
    {speed===null&&!(steps>0)&&<small className="st-dna-open">Öffnen</small>}
    <ChevronRight size={17} aria-hidden/>
  </Link>
}
