import { primeStadium } from './Celebration';
import { sprintSelection, rememberSprint } from './sprintSelection';
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { X, ArrowLeft, ChevronRight, ChevronsRight, Crosshair, Ghost, Map as MapIcon, Play, ShieldCheck, MapPin, Route, UserRound, UsersRound, Zap } from 'lucide-react';
import { SprintNumber, Wordmark } from './Home';
import { subscribeVisibleRefresh } from '../../lib/visibleRefresh'
import { getSprintGhost, ghostKey } from '../../lib/sprintGhost'
import { formatRaceTime } from '../../lib/runnerHistory'
import { useRouteSave } from '../useRouteSave';
import { streetAuthPulse } from '../sessionPulse';
import SprintPicker from './SprintPicker';
import { type SprintDistance as Distance } from '../../lib/sprintDistance';
import { cityMode } from '../city/mode'
import { nearbyTracks, sprintFinish, type Track } from './sprintLocations';
import './races.css';

const CityTarget = lazy(() => import('../city/CityTarget'))
const TrackMap = lazy(() => import('./TrackMap').catch(() => ({
  default: () => <p role="status">Kartenvorschau nicht verfügbar.</p>,
})));
const modes = [
  { id:'solo', name:'Solo', icon:UserRound, art:'skyline-sprint', title:'Solo Run', hint:'Lauf auf Zeit. Setze deine Bestmarke.' },
  { id:'ghost', name:'Ghost', icon:Ghost, art:'ghost-trace', title:'Ghost Run', hint:'Miss dich mit deiner besten Zeit.' },
  { id:'live', name:'1v1', icon:UsersRound, art:'duel', title:'1v1 Duell', hint:'Finde oder erstelle ein Duell auf der Karte.' },
];

function awayLabel(meters:number){
  return meters<50?'unter 50 m':meters<1000?'ca. '+Math.round(meters/10)*10+' m':
    'ca. '+(meters/1000).toFixed(1).replace('.',',')+' km'
}

function TrackDetail({ track, distance, dismiss, userId }: {
  track: Track; distance: Distance; dismiss: () => void; userId?: string;
}) {
  const navigate = useNavigate();
  const saveRoute = useRouteSave(userId);
  const [checked, confirm] = useState(false);
  const [mapped, setMapped] = useState(false);
  const [status, setStatus] = useState('');
  const [saving,setSaving]=useState(false);
  const request = useRef<AbortController>();
  useEffect(() => () => request.current?.abort(), []);
  async function save() {
    if (!userId || !mapped || !checked || request.current) return;
    const controller = request.current = new AbortController();
    setSaving(true);
    setStatus('Speichern …');
    try {
      const {id} = await saveRoute({
        name:(distance+' m · '+track.name).slice(0,64), public:false,
        points:[track.start,sprintFinish(track,distance)],
      },controller.signal);
      if (!controller.signal.aborted) navigate('/routes?id='+encodeURIComponent(id));
    } catch (reason) {
      if (!controller.signal.aborted) setStatus(reason instanceof Error ? reason.message : 'Speicherung unklar. Prüfe deine Street Routes.');
    } finally {
      if(!controller.signal.aborted) setSaving(false);
      if(request.current===controller)request.current = undefined;
    }
  }
  return <article className="sr-loc-detail">
    <h3>{track.name}</h3>
    <p>{awayLabel(track.away)} · {track.surface} · {track.flat ? 'Als flach kartiert' : 'Steigung unbekannt'}</p>
    <div className="sr-lane-key">
      <strong>A → B · {distance} m</strong>
      <span>Auslauf ca. {Math.floor(track.length-distance)} m</span>
    </div>
    <Suspense fallback={<p>Karte wird geladen …</p>}><TrackMap track={track} distance={distance} onReady={setMapped} /></Suspense>
    <p>Ungeprüfte Bahn. Prüfe vor Ort, wie viel Platz zum Bremsen bleibt.</p>
    <div className="sr-loc-tools">
      <a href={'https://www.openstreetmap.org/way/'+track.id} target="_blank" rel="noreferrer">OSM-Details</a>
      <a href={'https://www.openstreetmap.org/note/new#map=18/'+track.start[1]+'/'+track.start[0]} target="_blank" rel="noreferrer">OSM-Fehler melden</a>
      <button onClick={dismiss}>Ausblenden</button>
    </div>
    {userId && mapped && <>
      <label><input type="checkbox" checked={checked} onChange={event => confirm(event.target.checked)} />
        Vor Ort geprüft – Zugang, Belag, freie Bahn und ausreichend Auslauf.</label>
      <button className="aero-button" disabled={!checked || saving} onClick={save}>Privat für Streckenrekorde speichern</button>
      {status && <p role="status">{status}</p>}
      <p>Streckenzeiten zählen in Street Routes. Der normale Sprint ist ortsunabhängig.</p>
    </>}
  </article>;
}

function Locations({distance,userId}: {distance:Distance;userId?:string}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,show]=useState(false);
  const [tracks, setTracks] = useState<Track[]>();
  const [selected, select] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hidden, hide] = useState<number[]>([]);
  const request = useRef<AbortController>();
  const away = useRef(false);
  const resumeAt = useRef(0);
  useLayoutEffect(() => {
    // A one-shot GPS callback cannot be cancelled. Retire the entire search,
    // including any in-flight Overpass request, before accepting another tap.
    const retire = () => {
      resumeAt.current = Date.now();
      if (!request.current) return;
      request.current.abort();
      request.current = undefined;
      setBusy(false);
      setError('Suche pausiert. Starte sie bei Bedarf erneut.');
    };
    const visibility = () => {
      if (document.visibilityState !== 'visible') retire();
      else resumeAt.current = Date.now();
    };
    const leave = () => { away.current = true; retire(); };
    const restore = () => {
      if (away.current) resumeAt.current = Date.now();
      away.current = false;
    };
    const account = (event:StorageEvent) => { if (event.key === streetAuthPulse) retire(); };
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',leave);
    window.addEventListener('pageshow',restore);
    window.addEventListener('storage',account);
    return () => {
      request.current?.abort();
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',leave);
      window.removeEventListener('pageshow',restore);
      window.removeEventListener('storage',account);
    };
  }, []);
  function closeSearch() {
    request.current?.abort();
    request.current = undefined;
    setBusy(false);
    show(false);
    dialog.current?.close();
  }
  async function search() {
    if (request.current || away.current || document.visibilityState !== 'visible') return;
    const controller = request.current = new AbortController();
    setBusy(true);
    if(!dialog.current?.open)dialog.current?.showModal();
    show(true);
    setTracks(undefined);
    setError('');
    try {
      const result = await nearbyTracks(controller.signal,resumeAt.current);
      if (!controller.signal.aborted) { setTracks(result); select(undefined); }
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason?.code === 1
        ? 'Standort gesperrt. Erlaube den Zugriff in den Einstellungen deines Browsers.'
        : reason?.code === 2 || reason?.code === 3
          ? 'Keine Position empfangen. Versuche es unter freiem Himmel erneut.'
          : 'Standort oder Kartendaten nicht verfügbar. Prüfe deine Verbindung.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      if(request.current===controller)request.current = undefined;
    }
  }
  const eligible = tracks?.filter(t => t.length >= distance+20 && !hidden.includes(t.id));
  const track = eligible?.find(t => t.id===selected) ?? eligible?.[0];
  return <section className="aero-glass sr-loc">
    <h2 className="aero-title"><MapPin aria-hidden /><span>Sprint-Locations</span><span>Bahnen ab {distance+20} m</span></h2>
    <p><span>Gerade ab {distance+20} m. </span>Gerundeter Standort geht an OSM Overpass.</p>
    <button className="aero-button" onClick={search} aria-haspopup="dialog">
      <Crosshair size={19} aria-hidden />In der Nähe suchen
    </button>
    <dialog ref={dialog} className="sr-search" aria-labelledby="sr-search-title"
      onCancel={closeSearch} onClose={()=>{ if (!dialog.current?.open) closeSearch(); }}>
      <header>
        <h2 className="aero-title" id="sr-search-title"><MapPin aria-hidden/>{distance} m · Laufbahnen</h2>
        <button type="button" className="aero-button" aria-label="Suche schließen" onClick={closeSearch}><X size={20}/></button>
      </header>
      <div role="status">{busy?'Suche Bahnen mit mindestens '+(distance+20)+' m Länge …':error || (tracks && !track ? 'Keine passenden Kartendaten für '+distance+' m. Nutze nur eine dir bekannte freie Bahn.' : '')}</div>
      {busy&&<button className="aero-button" onClick={closeSearch}>Suche abbrechen</button>}
      {!busy&&!track&&<>
        <button className="aero-button" onClick={search}><Crosshair size={18}/>Erneut suchen</button>
        <Link className="sr-race-alt" to="/routes?create=1"><Route aria-hidden />Eigene Street Route planen<ChevronRight aria-hidden /></Link>
      </>}
    {open && track && <>
      {eligible.length>1&&<label>Bahn wählen
        <select value={track.id} onChange={event => select(Number(event.target.value))}>
          {eligible.map(t => <option key={t.id} value={t.id}>{t.name} · {awayLabel(t.away)}</option>)}
        </select>
      </label>}
      <TrackDetail key={track.id+'-'+distance} track={track} distance={distance} userId={userId} dismiss={() => hide(ids => [...ids,track.id])} />
    </>}
    </dialog>
  </section>;
}

// The local training ghost can change in another tab without a server
// event. Refresh only the matching record and never cache it across owners.
function useGhostTime(userId:string|undefined,distance:Distance){
  const [revision,update] = useState(0)
  useEffect(()=>{
    if(cityMode || !userId)return
    const refresh=()=>update(n=>n+1)
    const key=ghostKey(userId,distance)
    const changed=(e:StorageEvent)=>{
      if(e.key===null||e.key===key)refresh()
    }
    const stop=subscribeVisibleRefresh(refresh,window,document)
    window.addEventListener('storage',changed)
    return ()=>{
      stop()
      window.removeEventListener('storage',changed)
    }
  },[userId,distance])
  return useMemo(()=>!cityMode&&userId ? getSprintGhost(userId,distance)?.timeMs : undefined,[userId,distance,revision])
}

export default function Races({ userId }: { userId?:string }) {
  const [params, setParams] = useSearchParams();
  const {distance,mode:selected}=sprintSelection(params.toString(),60)
  const mode = modes.find(item => item.id === selected.id) ?? modes[0];
  // A tour visit previews each discipline. Only the runner's own selections
  // should affect Home. A manual selection replaces this history state.
  const previewOnly=useLocation().state?.tourPreview===true;
  useEffect(()=>{
    if(!previewOnly)rememberSprint('distance='+distance+'&mode='+mode.id);
  },[distance,mode.id,previewOnly]);
  const map = '/map?distance='+distance;
  const localTime = useGhostTime(userId,distance)
  const firstSolo = !cityMode && !!userId && mode.id==='ghost' && !localTime
  const live = mode.id==='live'
  const solo = mode.id==='solo'
  let href = live ? map : '/ghost-run?mode='+(firstSolo?'solo':mode.id)+'&distance='+distance
  let label = live ? 'Zur Duellkarte' : mode.name+' starten'
  let hint: React.ReactNode = mode.hint
  if(cityMode){
    if(!live)href='/demo?distance='+distance+(solo?'&view=stadium&start=1':'&duel=1')
    label='Demo · '+(live?'Duellkarte':solo?'Sprint starten':'Ghost-Duell')
    hint=live?'Wähle einen Treffpunkt auf der Demo-Karte.':solo?'Sieh dir den Sprint im Stadion an.':'Schlag den Ghost mit deinem Reaktionsstart.'
  }else if(!userId&&!live){
    hint=solo?'Sieh dir den Sprint ohne GPS an.':'Teste deinen Start gegen den Demo-Ghost.'
  }else if(firstSolo){
    hint='Speichere zuerst einen Solo-Lauf als Ghost.'
    label='Solo für Ghost starten'
  }else if(!live&&localTime){
    hint=<><Ghost size={17} aria-hidden/>Ghost auf diesem Gerät <b>{formatRaceTime(localTime)}</b></>
  }
  // Guests can try Solo in the stadium or challenge a demo ghost.
  // A real 1v1 always routes through sign-in before the map.
  const start = <Link className={userId||live?'aero-cta':'sr-demo-link'} to={userId ? href : '/login?next='+encodeURIComponent(href)}>
    <Play size={18} fill="currentColor" aria-hidden /> {userId ? label : 'Zum Rennen anmelden'} <ChevronsRight aria-hidden />
  </Link>;
  const preview = <div className="sr-practice">
    <Link className={!userId&&mode.id==='ghost'?'aero-cta':'sr-demo-link'} to={'/demo?distance='+distance+'&duel=1'} state={{fromPicker:true}}>
      <Zap size={18} fill="currentColor" aria-hidden/> <span><span>Ghost-Duell</span><small>Reaktionstest</small></span>
    </Link>
    <Link onClick={primeStadium} className={!userId&&solo?'aero-cta':'sr-demo-link'} to={'/demo?distance='+distance+'&view=stadium'} state={{fromPicker:true}} aria-label="Rennvorschau ohne GPS">
      <Play size={16}/> <span>Vorschau<small>Ohne GPS</small></span>
    </Link>
  </div>;
  return <main className="aero-page sr-races" data-city={cityMode || undefined}>
    <div className="aero-wrap">
      <header>
        <Link to="/" className="aero-glass" aria-label="Zur Startseite"><ArrowLeft aria-hidden /></Link>
        <h1 className="sr-only">Rennen</h1>
        <Wordmark />
        <Link to={userId?map:'/login?next='+encodeURIComponent(map)} className="aero-glass" aria-label="Duellkarte öffnen"><MapIcon aria-hidden /></Link>
      </header>
      <nav className="aero-glass sr-race-tabs" aria-label="Rennart">
        <span aria-current="page"><Zap fill="currentColor" aria-hidden />Sprint</span>
        <Link to="/routes"><Route aria-hidden />Street Routes</Link>
      </nav>
      <div className="sr-race-layout">
        <section className="aero-glass sr-race-card">
          <div className="sr-race-hero" data-mode={mode.id}>
            <img className="sr-mode-art" key={mode.id} alt="" src={'/street/'+mode.art+'.webp'}/>
            <h2 className="aero-title">{mode.title}</h2>
            <SprintNumber distance={distance}/>
            <SprintPicker distance={distance} select={d => setParams({distance:String(d),mode:mode.id},{replace:true})}/>
          </div>
          <div className="sr-race-setup">
            <h2 className="sr-only">Rennmodus</h2>
            <div className="sr-race-picks" role="group" aria-label="Rennmodus">
              {modes.map(m => <button key={m.id} aria-pressed={mode===m} onClick={() => setParams({distance:String(distance),mode:m.id},{replace:true})}>
                <m.icon size={24} aria-hidden />{m.name}
              </button>)}
            </div>
            <p aria-live="polite"><span>{hint}</span></p>
            {cityMode?<>{start}<Link className="sr-demo-link" to={'/start?distance='+distance}>Reaktionsstart trainieren</Link></>:userId?<>{start}{preview}</>:<>{preview}{start}</>}
            <p><ShieldCheck size={18} aria-hidden /> {cityMode?'Simulation · Ohne GPS und Wertung':'Prüfe Bahn und Auslauf vor dem Start.'}</p>
          </div>
        </section>
        {cityMode?<Suspense fallback={<div className="sr-city-targets" role="status">Rangliste wird geladen …</div>}><CityTarget distance={distance}/></Suspense>:<Locations key={userId ?? 'guest'} userId={userId} distance={distance} />}
      </div>
    </div>
  </main>;
}
