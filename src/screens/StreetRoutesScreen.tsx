import { lazy, Suspense, type MouseEvent, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Route, Trash2 } from 'lucide-react';
import AccountCourseHistory, { UnavailableTraining } from './AccountCourseHistory';
import VisibleCourse, { useTrainingVisit } from './VisibleCourse';
import { subscribePrivateVisit } from '../lib/contactRefresh';
import { clearRouteHistory } from '../lib/accountRouteHistory';
import Nav from '../street/ui/Nav';
import { deleteDraft, saveDraft, sessionCourses, type DraftCourse } from '../lib/sessionCourses';
import { supabase } from '../lib/supabaseClient';
import {
  checkPrivateCourses, confirmPrivateCourse, deletePrivateCourse, getPrivateCourse, listPrivateCourses,
  openPrivateDirectory, privateCourseWriter, PrivateCoursesUnavailable, type CourseCursor,
} from '../db/privateCourses';
import CourseDirectory, { courseCard, type DirectorySelection } from '../street/CourseDirectory';
import CourseHeading from '../street/CourseHeading';
import '../street/street.css';
import '../street/routes.css';
import '../styles/streetRoutes.css';

const communityEnabled = import.meta.env.VITE_SHARED_COURSES_TEST === 'true';
// Gate the imports themselves so a disabled build ships no sharing RPC.
const SharedRoutes = communityEnabled ? lazy(() => import('./SharedRoutes')) : null;
const Publication = communityEnabled ? lazy(() => import('./SharedRoutes').then(m => ({default:m.Publication}))) : null;
const Editor = lazy(() => import('../street/RouteEditor'));
const Training = lazy(() => import('./AccountRouteTraining'));
const RouteMap = lazy(() => import('../street/RouteMap'));
// Elevation also imports MapLibre for terrain coordinates. Keep it out of the directory.
const Elevation = lazy(() => import('../street/ui/Elevation'));

type Props = {userId: string; sessionSignal: AbortSignal; beginAccountMutation: () => () => void};
type StorageState = 'loading' | 'ready' | 'unavailable' | 'failed';

export default function StreetRoutesScreen({userId, sessionSignal, beginAccountMutation}: Props) {
  const [query] = useSearchParams();
  const [lifetime] = useState(sessionSignal);
  // Only for the immediate directory → detail → directory trip. Never put
  // searches, names or location data into the URL or navigation history.
  const [selection, remember] = useState<DirectorySelection>();
  const detail = query.has('run') || query.has('create') || query.has('edit') || query.has('discover')
    ? null : query.get('id');
  useLayoutEffect(() => {
    // The click can commit before the router changes the page. Only
    // consume the selection when entering a different view.
    remember(previous => previous?.id === detail ? previous : undefined);
  }, [detail]);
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
  if (query.has('discover') || id?.startsWith('shared-')) {
    if (!SharedRoutes || editing || (query.has('discover') && id !== null)) return <Navigate to="/routes" replace />;
    const shared = <Suspense fallback={<p role="status">Strecken laden …</p>}>
      <SharedRoutes key={JSON.stringify([userId,id,training])} userId={userId} sessionSignal={sessionSignal}
        beginAccountMutation={beginAccountMutation} id={id} training={training}/>
    </Suspense>;
    return training ? shared : <VisibleCourse session={sessionSignal} userId={userId}>{shared}</VisibleCourse>;
  }
  const content = <Drafts key={JSON.stringify([userId, id, editing, training])} owner={userId}
    selection={selection} remember={remember}
    id={id} editing={editing} training={training} beginAccountMutation={beginAccountMutation} sessionSignal={sessionSignal} />;
  // The editor owns unsaved work and the training screen owns GPS cleanup.
  // Neither may be restarted by a detail refresh.
  return detail && !detail.startsWith('local-')
    ? <VisibleCourse session={sessionSignal} userId={userId}>{content}</VisibleCourse>
    : content;
}

function Drafts({id, editing, owner, sessionSignal, training, beginAccountMutation, selection, remember}: {
  selection?:DirectorySelection; remember:(value?:DirectorySelection) => void;
  training: boolean; beginAccountMutation: () => () => void;
  id: string | null; editing: boolean; owner: string; sessionSignal: AbortSignal
}) {
  const [courses] = useState(() => sessionCourses(sessionSignal));
  const [restore] = useState(() => id === null && !editing ? selection : undefined);
  const [selectedCard, setSelectedCard] = useState<ReturnType<typeof courseCard>>();
  const [writePrivate] = useState(() => privateCourseWriter(supabase, owner, sessionSignal));
  const [remote, setRemote] = useState<DraftCourse[]>([]);
  const [directoryOffline, setDirectoryOffline] = useState(false);
  const [directory, setDirectory] = useState<ReturnType<typeof courseCard>[]>([]);
  const [next, setNext] = useState<{cursor:CourseCursor; signal:AbortSignal}>();
  const [paging, setPaging] = useState<'idle'|'loading'|'failed'>('idle');
  const pendingPage = useRef<AbortSignal>();
  const cards = useMemo(() => [
    ...courses.map(c => courseCard(c, 'Entwurf', true)),
    ...directory,
    ...(selectedCard ? [selectedCard] : []),
  ], [courses,directory,selectedCard]);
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
  const visit = useTrainingVisit(sessionSignal, training);
  // Cancel an unfinished first read. Once mounted, the training component
  // owns its result and rechecks the exact same version on return.
  const holdRead = visit === 'hidden' && !course;
  const review = useMemo(() => training && course && !local
    ? (signal:AbortSignal) => confirmPrivateCourse(supabase, owner, sessionSignal, course, signal)
    : undefined, [training, course, local, owner, sessionSignal]);
  const stops = useMemo(() => course && [course.points[0], course.points[course.points.length - 1]], [course]);

  useLayoutEffect(() => {
    async function load(signal:AbortSignal) {
      if (sessionSignal.aborted || (local && !editing)) return;
      setDirectoryOffline(false);
      setStorage('loading');
      try {
        let rows: DraftCourse[] = [];
        if (id !== null && !local) {
          const saved = await getPrivateCourse(supabase, owner, sessionSignal, id, signal);
          if (saved) rows = [saved];
        } else if (editing) {
          await checkPrivateCourses(supabase, owner, sessionSignal, signal);
        } else {
          const target = restore?.id.startsWith('local-') ? undefined : restore?.id;
          const page = await openPrivateDirectory(supabase, owner, sessionSignal, signal, target);
          if (signal.aborted) return;
          // Keep the compact cards only. Opening a route rechecks the full version.
          setDirectory(page.courses.map(c => courseCard(c, 'eigene Version', true)));
          setSelectedCard(page.selected ? courseCard(page.selected, 'zuletzt geöffnet', true) : undefined);
          setNext(page.next ? {cursor:page.next, signal} : undefined);
        }
        if (signal.aborted) return;
        setRemote(rows);
        setStorage('ready');
      } catch (reason) {
        if (!signal.aborted) setStorage(reason instanceof PrivateCoursesUnavailable ? 'unavailable' : 'failed');
      }
    }
    if (holdRead) return;
    if (id === null && !editing) {
      // Only fetch server cards during a visible, online visit. Local drafts
      // and the search belong to this login, not to the current page request.
      return subscribePrivateVisit(sessionSignal, signal => void load(signal), offline => {
        pendingPage.current = undefined;
        setDirectory([]);
        setSelectedCard(undefined);
        setNext(undefined);
        setPaging('idle');
        setDirectoryOffline(offline);
        setStorage('loading');
      }, window, document);
    }
    const request = new AbortController();
    const retire = () => {
      request.abort();
      deletion.current?.abort();
    };
    sessionSignal.addEventListener('abort', retire);
    void load(request.signal);
    return () => {
      sessionSignal.removeEventListener('abort', retire);
      retire();
    };
  }, [sessionSignal, owner, id, local, editing, revision, restore, holdRead]);

  async function loadOlder() {
    if (!next || next.signal.aborted || sessionSignal.aborted || pendingPage.current) return;
    const {signal, cursor} = next;
    pendingPage.current = signal;
    setPaging('loading');
    try {
      const page = await listPrivateCourses(supabase, owner, sessionSignal, signal, cursor);
      if (signal.aborted || sessionSignal.aborted) return;
      const seen = new Set(directory.map(c => c.id));
      if (page.courses.some(c => seen.has(c.id))) throw new Error('Doppelte Streckenkennung.');
      if (!page.next || page.courses.some(c => c.id === selectedCard?.id)) setSelectedCard(undefined);
      setDirectory([...directory, ...page.courses.map(c => courseCard(c, 'eigene Version', true))]);
      setNext(page.next ? {cursor:page.next, signal} : undefined);
      setPaging('idle');
    } catch {
      if (!signal.aborted && !sessionSignal.aborted) setPaging('failed');
    } finally {
      if (pendingPage.current === signal) pendingPage.current = undefined;
    }
  }

  async function remove() {
    if (!confirm || !course || sessionSignal.aborted || deletion.current ||
        document.visibilityState !== 'visible') return;
    const request = deletion.current = new AbortController();
    setRemoving(true);
    setError('');
    try {
      if (local) deleteDraft(sessionSignal, course.id);
      else await deletePrivateCourse(supabase, owner, sessionSignal, course.id, request.signal);
      if (request.signal.aborted || sessionSignal.aborted) return;
      clearRouteHistory(sessionSignal,course.id);
      remember(undefined);
      navigate('/routes', {replace:true});
    } catch {
      if (request.signal.aborted || sessionSignal.aborted) return;
      deletion.current = undefined;
      setRemoving(false);
      if (local) {
        setError('Entwurf konnte nicht entfernt werden. Versuche es erneut.');
        return;
      }
      // The server may have committed the deletion. Discard the old version
      // and confirmation, but keep session times until a positive receipt.
      setConfirm(false);
      setRemote([]);
      setError('Löschung nicht bestätigt. Prüfe, ob die Strecke noch verfügbar ist.');
    }
  }

  const exit = useRef<HTMLDialogElement>(null);
  const destination = useRef('');
  const exitTitle = useId();
  const exitDescription = useId();
  // Guard only this editor’s back arrow and dock. Do not intercept new
  // tabs, map credits, auth redirects or the confirmed save navigation.
  function requestExit(event: MouseEvent<HTMLElement>) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
        event.defaultPrevented || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('.rt-titlebar a, .aero-dock a');
    if (!link || link.origin !== location.origin || link.target || link.hasAttribute('download')) return;
    const state = event.currentTarget.querySelector('.rt-editor')?.getAttribute('data-exit');
    if (!state) return;
    event.preventDefault();
    event.stopPropagation();
    if (state === 'saving' || sessionSignal.aborted) return;
    destination.current = link.pathname + link.search + link.hash;
    link.focus({preventScroll:true});
    exit.current?.showModal();
  }

  const notice = storage === 'failed' ? <>
    <p role="alert">Private Strecken konnten nicht geladen werden.</p>
    <button className="aero-button" onClick={()=>retry(n=>n+1)}>Erneut versuchen</button>
  </> : directoryOffline ? <p role="status">Offline. Deine privaten Strecken laden wir, sobald du wieder online bist.</p>
    : storage === 'loading' ? <p role="status">Private Strecken laden …</p>
    : storage === 'unavailable' ? <p>Privater Speicher ist noch nicht verfügbar.</p> : null;

  return <main className="aero-page rt-page account-routes" data-route-view={view} onClickCapture={editing ? requestExit : undefined}
    data-can-share={communityEnabled && view==='detail' && !local || undefined}>
    <div className="aero-wrap st-stack">
      <Suspense fallback={<p role="status">Streckenansicht lädt …</p>}>
        {!local && (removing || error) ? <section className="aero-glass st-box rt-sharing rt-disconnected">
          {removing ? <p role="status">Strecke wird gelöscht …</p> : <>
            <p role="alert">{error}</p>
            <button type="button" className="aero-cta" onClick={()=>{
              setError('');
              setStorage('loading');
              retry(n=>n+1);
            }}>Strecke erneut prüfen</button>
            <Link className="aero-button" to="/routes">Meine Strecken</Link>
          </>}
        </section> : id !== null && !course ? <>
          {local || storage === 'ready' ? <h1>Strecke nicht verfügbar</h1> : notice}
          {view==='detail' && (local || storage!=='loading') && <UnavailableTraining id={id} session={sessionSignal}/>}
          <Link className="aero-button" to="/routes">Meine Entwürfe</Link>
        </> : training && course ? <Training course={course} visit={visit} userId={owner} sessionSignal={sessionSignal}
          beginAccountMutation={beginAccountMutation} reviewOnReturn={review} verifyAccess={!review ? undefined : async signal => {
            // The owner may have removed this version on a second device
            // while reading the safety notice or waiting for a slot.
            try {
              if (await review(signal)) return true;
            } catch {
              if (!signal.aborted && !sessionSignal.aborted) setStorage('failed');
            }
            if (!signal.aborted && !sessionSignal.aborted) setRemote([]);
            return false;
          }}/>
        : editing ? <Editor userId={owner} course={course} sessionSignal={sessionSignal}
          accountStorage={storage} retryStorage={() => retry(n=>n+1)}
          saveRoute={storage === 'ready' ? writePrivate : undefined}
          checkSave={storage === 'ready' ? writePrivate.confirm : undefined}
          saveLocal={(name,points,parent) => saveDraft(sessionSignal, name, points, parent)}/>
        : course ? <>
          <CourseHeading course={course} visibility={local?'Entwurf':'Eigene Version'} editable/>
          {local && <p className="rt-retention rt-draft-note">
            <strong>Entwurf verfällt beim App-Neustart oder Abmelden.</strong> Weg vor Ort prüfen.
          </p>}
          <RouteMap userId={owner} points={course.points} stops={stops} requireMapConsent sessionSignal={sessionSignal} />
          <AccountCourseHistory course={course} userId={owner} sessionSignal={sessionSignal}/>
          <Elevation points={course.points} sessionSignal={sessionSignal}/>
          {!local && <p className="rt-retention">In deinem RUNNIT-Konto. Prüfe den Weg vor Ort.</p>}
          {Publication && !local && !confirm && <Publication course={course} userId={owner}
            sessionSignal={sessionSignal} beginAccountMutation={beginAccountMutation}/>}
          {confirm ? <section role="group" aria-label={local?'Entwurf löschen':'Version löschen'} className="aero-glass st-box">
            <p>{local?'Nur diesen Entwurf unwiderruflich löschen?':'Diese Version und ihre Freigabe unwiderruflich löschen?'}</p>
            <button type="button" className="aero-button" disabled={removing} onClick={()=>{setConfirm(false);setError('')}}>Behalten</button>
            <button type="button" className="aero-button" disabled={removing} onClick={remove}>Endgültig löschen</button>
            {error && <p role="alert">{error}</p>}
          </section> : <button type="button" className="aero-button" onClick={()=>setConfirm(true)}><Trash2 size={18}/> {local?'Entwurf löschen':'Version löschen'}</button>}
        </> : <CourseDirectory cards={cards} sessionSignal={sessionSignal} partial={!!next} discover={communityEnabled && storage==='ready'}
          restore={restore} remember={remember}
          waiting={!cards.length && (storage==='loading'||storage==='failed') ? notice : null}>
          {!!cards.length && notice}
          {!cards.length && storage==='unavailable' && notice}
          {storage === 'ready' && !directory.length && <p>Wähle beim Speichern „Privat“, um eine Strecke in deinem Konto zu sichern.</p>}
          {!!courses.length && <p>Entwürfe gehen beim App-Neustart oder Abmelden verloren.</p>}
          {next && <div className="rt-older">
            {paging === 'failed' && <p role="alert">Ältere Strecken konnten nicht geladen werden.</p>}
            <button type="button" className="aero-button" disabled={paging === 'loading'} onClick={loadOlder}>
              {paging === 'loading' ? 'Lädt …' : paging === 'failed' ? 'Erneut versuchen' : 'Ältere Strecken laden'}
            </button>
          </div>}
        </CourseDirectory>}
      </Suspense>
    </div>
    {editing && <dialog ref={exit} className="rt-exit" aria-labelledby={exitTitle} aria-describedby={exitDescription}>
      <h2 id={exitTitle}><Route size={23} aria-hidden/> Planung verlassen?</h2>
      <p id={exitDescription}>Deine Änderungen gehen verloren. Bisher gespeicherte Strecken bleiben erhalten.</p>
      <button type="button" className="aero-cta" onClick={()=>exit.current?.close()}>Weiterplanen</button>
      <button type="button" className="aero-button" onClick={()=>{
        exit.current?.close();
        if (!sessionSignal.aborted && destination.current) navigate(destination.current);
      }}>Änderungen verwerfen</button>
    </dialog>}
    {!training && <Nav userId={owner} account />}
  </main>;
}
