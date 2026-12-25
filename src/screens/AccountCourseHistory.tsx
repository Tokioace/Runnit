import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Flag, Timer, Trophy } from 'lucide-react';
import { courseHistoryReturn } from '../lib/historySelection';
import { km } from '../street/courseUnits';
import { clearRouteHistory, readRouteHistory, rememberedCourses } from '../lib/accountRouteHistory';
import type { DraftCourse } from '../lib/sessionCourses';
import { formatRaceClock } from '../lib/raceTimeDisplay';
import { ReplayPanel } from '../street/ui/ReplayPanel';

type Props = {course:DraftCourse; userId:string; sessionSignal:AbortSignal};

export default function AccountCourseHistory({course,userId,sessionSignal}:Props) {
  const [{best,times},setHistory] = useState(() => readRouteHistory(sessionSignal,course));
  const [replay,show] = useState(false);
  if (sessionSignal.aborted) return null;

  function clear() {
    clearRouteHistory(sessionSignal,course.id);
    setHistory({times:[]});
    show(false);
  }
  return <>
    <div className="rt-times">
      <div className="aero-glass">
        <span><Timer size={18}/>Deine Bestzeit</span>
        {best?<strong>{formatRaceClock(best.ms)}</strong>:<em>Noch keine Zeit</em>}
      </div>
    </div>
    <Link to={'?run='+encodeURIComponent(course.id)} className="aero-cta"><Flag size={18}/> GPS-Training</Link>
    {best && <section className="aero-glass st-box rt-history">
      <h2><Trophy size={19}/> Diese Sitzung</h2>
      <p>Training ohne Wertung · bis zum App-Neustart oder Abmelden</p>
      {times.map((ms,index)=><div className="st-row" key={index}>
        <span>{index===0?'Letzter Lauf':index===1?'Ein Lauf zuvor':index+' Läufe zuvor'}</span>
        <strong>{formatRaceClock(ms)}</strong>
      </div>)}
      <button className="aero-button" aria-expanded={replay} aria-description={'Bestzeit '+formatRaceClock(best.ms)}
        onClick={()=>show(!replay)}>
        {replay?'Replay schließen':'Replay der Bestzeit'}
      </button>
      {replay && <ReplayPanel key={userId} mode="route" label="Meine Bestzeit" userId={userId} distance={course.meters}
          ms={best.ms} points={best.points} path={course.points}/>}
      <ForgetTraining onConfirm={clear}/>
    </section>}
  </>;
}

function ForgetTraining({onConfirm}:{onConfirm:()=>void}) {
  const [confirm,ask] = useState(false);
  return confirm ? <div className="st-stack" role="group" aria-label="Verlauf löschen">
    <p>Alle Trainingszeiten und den Ghost dieser Streckenversion entfernen?</p>
    <button className="aero-button" onClick={()=>ask(false)}>Behalten</button>
    <button className="aero-button" onClick={onConfirm}>Verlauf endgültig löschen</button>
  </div> : <button className="aero-button" onClick={()=>ask(true)}>Verlauf löschen</button>;
}

// Even if the version was withdrawn elsewhere, allow the runner to erase
// their own in-memory history. Never load a cached path or replay here.
export function UnavailableTraining({id,session}:{id:string;session:AbortSignal}) {
  const destination=courseHistoryReturn(useLocation().state);
  const [cleared,setCleared]=useState(false);
  const entry=rememberedCourses(session).find(row=>row.id===id);
  if(session.aborted || (!entry && !destination && !cleared))return null;
  return <>
    <Link className="aero-cta" to={destination??'/stats?routes=1'}>Zurück zum Verlauf</Link>
    {entry ? <section className="aero-glass st-box rt-history rt-unavailable">
      <h2><Timer size={19}/> Diese Sitzung</h2>
      <div className="st-row"><span>{km(entry.meters)} · Zuletzt</span>
        <strong>{formatRaceClock(entry.lastMs)}</strong></div>
      <p>Du kannst deine Zeiten und den Ghost löschen, ohne die Strecke zu ändern.</p>
      <ForgetTraining onConfirm={()=>{
        clearRouteHistory(session,id);
        setCleared(true);
      }}/>
    </section> : cleared && <p className="rt-retention" role="status">Trainingsverlauf gelöscht.</p>}
  </>;
}
