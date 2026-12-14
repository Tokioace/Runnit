import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flag, Timer, Trophy } from 'lucide-react';
import { clearRouteHistory, readRouteHistory } from '../lib/accountRouteHistory';
import type { DraftCourse } from '../lib/sessionCourses';
import { formatRaceClock } from '../lib/raceTimeDisplay';

const SprintReplay = lazy(() => import('../street/ui/SprintReplay'));

type Props = {course:DraftCourse; userId:string; sessionSignal:AbortSignal};

export default function AccountCourseHistory({course,userId,sessionSignal}:Props) {
  const [{best,times},setHistory] = useState(() => readRouteHistory(sessionSignal,course));
  const [replay,show] = useState(false);
  const [confirm,ask] = useState(false);
  if (sessionSignal.aborted) return null;

  function clear() {
    clearRouteHistory(sessionSignal,course.id);
    setHistory({times:[]});
    show(false);
    ask(false);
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
      <p>Training ohne Wertung · bis zum Neuladen oder Abmelden</p>
      {times.map((ms,index)=><div className="st-row" key={index}>
        <span>{index===0?'Letzter Lauf':index===1?'Ein Lauf zuvor':index+' Läufe zuvor'}</span>
        <strong>{formatRaceClock(ms)}</strong>
      </div>)}
      <button className="aero-button" aria-expanded={replay} onClick={()=>show(!replay)}>
        {replay?'Replay schließen':'Replay ansehen'}
      </button>
      {replay && <Suspense fallback={<p role="status">Bestzeit laden …</p>}>
        <SprintReplay mode="route" label="Meine Bestzeit" userId={userId} distance={course.meters}
          ms={best.ms} points={best.points} path={course.points}/>
      </Suspense>}
      {confirm ? <div className="st-stack" role="group" aria-label="Verlauf löschen">
        <p>Alle Trainingszeiten und den Ghost dieser Streckenversion entfernen?</p>
        <button className="aero-button" onClick={()=>ask(false)}>Behalten</button>
        <button className="aero-button" onClick={clear}>Verlauf endgültig löschen</button>
      </div> : <button className="aero-button" onClick={()=>ask(true)}>Verlauf löschen</button>}
    </section>}
  </>;
}
