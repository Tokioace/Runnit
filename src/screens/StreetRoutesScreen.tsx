import { lazy, Suspense, useLayoutEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, MapPin, PencilLine, Plus, Route, Trash2 } from 'lucide-react';
import BottomNav from '../components/ui/BottomNav';
import { deleteDraft, saveDraft, sessionCourses } from '../lib/sessionCourses';
import { courseSketch } from '../street/courseSketch';
import { km } from '../street/courseUnits';
import CoursePath from '../street/CoursePath';
import '../street/street.css';
import '../street/routes.css';
import '../styles/streetRoutes.css';

const Editor = lazy(() => import('../street/RouteEditor'));
const RouteMap = lazy(() => import('../street/RouteMap'));

type Props = {userId: string; sessionSignal: AbortSignal};

export default function StreetRoutesScreen({userId, sessionSignal}: Props) {
  const [query] = useSearchParams();
  const [expired, setExpired] = useState(false);
  useLayoutEffect(() => {
    const retire = () => setExpired(true);
    sessionSignal.addEventListener('abort', retire);
    return () => sessionSignal.removeEventListener('abort', retire);
  }, [sessionSignal]);
  if (expired || sessionSignal.aborted) return <Navigate to="/home" replace />;
  const id = query.get('edit') ?? query.get('id');
  const editing = query.has('create') || query.has('edit');
  return <Drafts key={JSON.stringify([id, editing])} owner={userId}
    id={id} editing={editing} sessionSignal={sessionSignal} />;
}

function Drafts({id, editing, owner, sessionSignal}: {
  id: string | null; editing: boolean; owner: string; sessionSignal: AbortSignal
}) {
  const [courses] = useState(() => sessionCourses(sessionSignal));
  const course = courses.find(c => c.id === id);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const view = editing ? 'editor' : id !== null ? 'detail' : 'directory';
  function remove() {
    if (!confirm || !course || sessionSignal.aborted) return;
    try {
      deleteDraft(sessionSignal, course.id);
      navigate('/routes', {replace:true});
    } catch { setError('Entwurf konnte nicht entfernt werden. Versuche es erneut.'); }
  }
  return <main className="aero-page rt-page account-routes" data-route-view={view}>
    <div className="aero-wrap st-stack">
      <Suspense fallback={<p role="status">Streckenansicht lädt …</p>}>
        {id !== null && !course ? <>
          <h1>Strecke nicht verfügbar</h1>
          <Link className="aero-button" to="/routes">Meine Entwürfe</Link>
        </> : editing ? <Editor userId={owner} course={course} sessionSignal={sessionSignal}
          saveLocal={(name,points,parent) => saveDraft(sessionSignal, name, points, parent)}/>
        : course ? <>
          <header className="rt-titlebar">
            <Link to="/routes" aria-label="Meine Entwürfe" className="aero-glass"><ArrowLeft /></Link>
            <h1>{course.name}</h1><Route aria-hidden />
          </header>
          <section className="aero-glass st-box rt-summary">
            <h2><MapPin size={20} aria-hidden /> {km(course.meters)} · {course.points.length} Punkte</h2>
            <p>Nur bis zum Neuladen oder Abmelden. Prüfe den Weg vor Ort.</p>
          </section>
          <RouteMap points={course.points} requireMapConsent sessionSignal={sessionSignal} />
          <Link to={'?edit='+encodeURIComponent(course.id)} className="aero-cta"><PencilLine size={20}/> Neue Version</Link>
          {confirm ? <section role="group" aria-label="Entwurf löschen" className="aero-glass st-box">
            <p>Nur diesen Entwurf unwiderruflich löschen?</p>
            <button type="button" className="aero-button" onClick={()=>setConfirm(false)}>Behalten</button>
            <button type="button" className="aero-button" onClick={remove}>Endgültig löschen</button>
            {error && <p role="alert">{error}</p>}
          </section> : <button type="button" className="aero-button" onClick={()=>setConfirm(true)}><Trash2 size={18}/> Entwurf löschen</button>}
        </> : <>
          <header className="rt-hero">
            <img className="rt-hero-art" alt="" src="/street/courses.webp" width="1200" height="800"/>
            <div className="rt-titlebar">
              <Link to="/home" className="aero-glass" aria-label="Zurück zu Home"><ArrowLeft /></Link>
              <img src="/street/wordmark.svg" alt="RUNNIT"/>
              <Route aria-hidden />
            </div>
            <div className="rt-sign">
              <h1><span>Street</span> <span>Routes</span></h1>
              <p>Deine Stadt.<br/>Dein Kurs.</p>
            </div>
          </header>
          <Link to="?create=1" className="aero-cta"><Plus /> Neue Strecke erstellen</Link>
          <section className="aero-glass st-box rt-directory">
            <h2 className="rt-heading"><MapPin size={20} aria-hidden /> Meine Entwürfe</h2>
            <p>Lokale Entwürfe gehen beim Neuladen oder Abmelden verloren.</p>
            {courses.length === 0 && <p>Plane einen Fußweg von A nach B oder zeichne einen Rundkurs.</p>}
            {courses.map(r=><Link className="st-row rt-course" key={r.id} to={'?id='+encodeURIComponent(r.id)}>
              <CoursePath sketch={courseSketch(r.points)} />
              <span>{r.name}<small><b>{km(r.meters)}</b> · {r.points.length} Punkte</small></span><ChevronRight size={18}/>
            </Link>)}
          </section>
        </>}
      </Suspense>
    </div>
    <BottomNav />
  </main>;
}
