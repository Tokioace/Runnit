import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, LockKeyhole, MapPin, PencilLine, Plus, Route, Trash2 } from 'lucide-react';
import Nav from '../street/ui/Nav';
import { deleteDraft, saveDraft, sessionCourses, type DraftCourse } from '../lib/sessionCourses';
import { supabase } from '../lib/supabaseClient';
import {
  checkPrivateCourses, deletePrivateCourse, getPrivateCourse, listPrivateCourses,
  privateCourseWriter, PrivateCoursesUnavailable,
} from '../db/privateCourses';
import { courseSketch } from '../street/courseSketch';
import { km } from '../street/courseUnits';
import CoursePath from '../street/CoursePath';
import '../street/street.css';
import '../street/routes.css';
import '../styles/streetRoutes.css';

const Editor = lazy(() => import('../street/RouteEditor'));
const Training = lazy(() => import('./AccountRouteTraining'));
const RouteMap = lazy(() => import('../street/RouteMap'));

type Props = {userId: string; sessionSignal: AbortSignal; beginAccountMutation: () => () => void};
type StorageState = 'loading' | 'ready' | 'unavailable' | 'failed';

export default function StreetRoutesScreen({userId, sessionSignal, beginAccountMutation}: Props) {
  const [query] = useSearchParams();
  const [lifetime] = useState(sessionSignal);
  const [expired, setExpired] = useState(false);
  useLayoutEffect(() => {
    const retire = () => setExpired(true);
    sessionSignal.addEventListener('abort', retire);
    return () => sessionSignal.removeEventListener('abort', retire);
  }, [sessionSignal]);
  if (expired || sessionSignal.aborted || lifetime !== sessionSignal) return <Navigate to="/home" replace />;
  const training = query.has('run');
  if (training && (query.has('edit') || query.has('create') || query.has('id') || !query.get('run')))
    return <Navigate to="/routes" replace />;
  const id = query.get('run') ?? query.get('edit') ?? query.get('id');
  const editing = query.has('create') || query.has('edit');
  return <Drafts key={JSON.stringify([userId, id, editing, training])} owner={userId}
    id={id} editing={editing} training={training} beginAccountMutation={beginAccountMutation} sessionSignal={sessionSignal} />;
}

function CourseLinks({courses}: {courses: DraftCourse[]}) {
  return <>{courses.map(r=><Link className="st-row rt-course" key={r.id} to={'?id='+encodeURIComponent(r.id)}>
    <CoursePath sketch={courseSketch(r.points)} />
    <span>{r.name}<small><b>{km(r.meters)}</b> · {r.points.length} Punkte</small></span><ChevronRight size={18}/>
  </Link>)}</>;
}

function Drafts({id, editing, owner, sessionSignal, training, beginAccountMutation}: {
  training: boolean; beginAccountMutation: () => () => void;
  id: string | null; editing: boolean; owner: string; sessionSignal: AbortSignal
}) {
  const [courses] = useState(() => sessionCourses(sessionSignal));
  const [writePrivate] = useState(() => privateCourseWriter(supabase, owner, sessionSignal));
  const [remote, setRemote] = useState<DraftCourse[]>([]);
  const [storage, setStorage] = useState<StorageState>('loading');
  const [revision, retry] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(false);
  const deletion = useRef<AbortController>();
  const navigate = useNavigate();
  const view = training ? 'run' : editing ? 'editor' : id !== null ? 'detail' : 'directory';
  const local = id?.startsWith('local-');
  const course = (local ? courses : remote).find(c => c.id === id);

  useLayoutEffect(() => {
    const request = new AbortController();
    const retire = () => {
      request.abort();
      deletion.current?.abort();
    };
    sessionSignal.addEventListener('abort', retire);
    const {signal} = request;
    async function load() {
      if (sessionSignal.aborted || (local && !editing)) return;
      setStorage('loading');
      try {
        let rows: DraftCourse[] = [];
        if (id !== null && !local) {
          const saved = await getPrivateCourse(supabase, owner, id, signal);
          if (saved) rows = [saved];
        } else if (editing) {
          await checkPrivateCourses(supabase, owner, signal);
        } else {
          rows = await listPrivateCourses(supabase, owner, signal);
        }
        if (signal.aborted) return;
        setRemote(rows);
        setStorage('ready');
      } catch (reason) {
        if (!signal.aborted) setStorage(reason instanceof PrivateCoursesUnavailable ? 'unavailable' : 'failed');
      }
    }
    void load();
    return () => {
      sessionSignal.removeEventListener('abort', retire);
      retire();
    };
  }, [sessionSignal, owner, id, local, editing, revision]);

  async function remove() {
    if (!confirm || !course || sessionSignal.aborted || deletion.current) return;
    const request = deletion.current = new AbortController();
    setRemoving(true);
    setError('');
    try {
      if (local) deleteDraft(sessionSignal, course.id);
      else await deletePrivateCourse(supabase, owner, course.id, request.signal);
      if (!request.signal.aborted) navigate('/routes', {replace:true});
    } catch {
      if (request.signal.aborted) return;
      deletion.current = undefined;
      setRemoving(false);
      setError(local ? 'Entwurf konnte nicht entfernt werden. Versuche es erneut.'
        : 'Löschung nicht bestätigt. Prüfe deine privaten Strecken.');
    }
  }

  const notice = storage === 'failed' ? <>
    <p role="alert">Private Strecken konnten nicht geladen werden.</p>
    <button className="aero-button" onClick={()=>retry(n=>n+1)}>Erneut versuchen</button>
  </> : storage === 'loading' ? <p role="status">Private Strecken laden …</p>
    : storage === 'unavailable' ? <p>Privater Speicher ist noch nicht verfügbar.</p> : null;

  return <main className="aero-page rt-page account-routes" data-route-view={view}>
    <div className="aero-wrap st-stack">
      <Suspense fallback={<p role="status">Streckenansicht lädt …</p>}>
        {id !== null && !course ? <>
          {local || storage === 'ready' ? <h1>Strecke nicht verfügbar</h1> : notice}
          <Link className="aero-button" to="/routes">Meine Entwürfe</Link>
        </> : training && course ? <Training course={course} userId={owner} sessionSignal={sessionSignal}
          beginAccountMutation={beginAccountMutation}/>
        : editing ? <Editor userId={owner} course={course} sessionSignal={sessionSignal}
          accountStorage={storage} saveRoute={storage === 'ready' ? writePrivate : undefined}
          saveLocal={(name,points,parent) => saveDraft(sessionSignal, name, points, parent)}/>
        : course ? <>
          <header className="rt-titlebar">
            <Link to="/routes" aria-label="Meine Strecken" className="aero-glass"><ArrowLeft /></Link>
            <h1>{course.name}</h1><Route aria-hidden />
          </header>
          <section className="aero-glass st-box rt-summary">
            <h2><MapPin size={20} aria-hidden /> {km(course.meters)} · {course.points.length} Punkte</h2>
            <p>{local ? 'Nur bis zum Neuladen oder Abmelden.' : 'Privat in deinem RUNNIT-Konto.'} Prüfe den Weg vor Ort.</p>
          </section>
          <RouteMap points={course.points} requireMapConsent sessionSignal={sessionSignal} />
          <Link to={'?run='+encodeURIComponent(course.id)} className="aero-cta"><Route size={20}/> GPS-Training</Link>
          <Link to={'?edit='+encodeURIComponent(course.id)} className="aero-button"><PencilLine size={20}/> Neue Version</Link>
          {confirm ? <section role="group" aria-label={local?'Entwurf löschen':'Version löschen'} className="aero-glass st-box">
            <p>{local?'Nur diesen Entwurf unwiderruflich löschen?':'Diese private Version unwiderruflich aus deinem Konto löschen?'}</p>
            <button type="button" className="aero-button" disabled={removing} onClick={()=>{setConfirm(false);setError('')}}>Behalten</button>
            <button type="button" className="aero-button" disabled={removing} onClick={remove}>Endgültig löschen</button>
            {error && <p role="alert">{error}</p>}
          </section> : <button type="button" className="aero-button" onClick={()=>setConfirm(true)}><Trash2 size={18}/> {local?'Entwurf löschen':'Version löschen'}</button>}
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
            <CourseLinks courses={courses}/>
          </section>
          <section className="aero-glass st-box rt-directory">
            <h2 className="rt-heading"><LockKeyhole size={20} aria-hidden /> Private Strecken</h2>
            {notice}
            {storage === 'ready' && !remote.length && <p>Wähle beim Speichern „Privat“, um eine Strecke in deinem Konto zu sichern.</p>}
            {remote.length === 100 && <p>Die letzten 100 Versionen</p>}
            <CourseLinks courses={remote}/>
          </section>
        </>}
      </Suspense>
    </div>
    {!training && <Nav userId={owner} account />}
  </main>;
}
