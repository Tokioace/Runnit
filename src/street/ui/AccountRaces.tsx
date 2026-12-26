import { flushSync } from 'react-dom';
import { locationPermission } from '../../lib/locationPermission';
import { primeStadium } from './Celebration';
import { sprintSelection, rememberSprint, sprintMenuDistance } from './sprintSelection';
import { lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { X, RefreshCw, ArrowLeft, ChevronRight, ChevronsRight, Crosshair, Ghost, Map as MapIcon, Play, ShieldCheck, MapPin, Route, Trash2, UserRound, UsersRound, Zap } from 'lucide-react';
import { SprintNumber, Wordmark } from './Home';
import { useLocalGhost } from '../../hooks/useLocalGhost'
import { removeAccountGhost, sameSprintGhost, type SprintGhost, type SprintOpponent } from '../../lib/sprintGhost'
import { trainingTime } from '../../lib/raceTimeDisplay'
import type { SoloComparison } from '../../hooks/useSoloComparison'
import { streetAuthPulse } from '../sessionPulse';
import SprintPicker from './SprintPicker';
import { type SprintDistance as Distance } from '../../lib/sprintDistance';
import { useSprintCheck } from '../../hooks/useSprintCheck';
import { legacySprint60 } from '../../lib/legacySprint60';
import { focusAfterSessionCheck } from '../../lib/authPageCache';
import { raceSessionKey } from '../../lib/authSessionLifetime';
import { saveTrackDraft } from '../../lib/trackDraft';
import { hasSprintRunout, MIN_RUNOUT_M, nearbyTracks, type Track } from './sprintLocations';
import './races.css';

const TrackMap = lazy(() => import('./TrackMap').catch(() => ({
  default: () => <p role="status">Kartenvorschau nicht verfügbar.</p>,
})));
const modes = [
  { id:'solo', name:'Solo', icon:UserRound, art:'skyline-sprint', title:'Solo Run', hint:'Lauf auf Zeit. Setze deine Bestmarke.' },
  { id:'ghost', name:'Ghost', icon:Ghost, art:'ghost-trace', title:'Ghost Run', hint:'Miss dich mit deiner besten Zeit.' },
  { id:'live', name:'1v1', icon:UsersRound, art:'duel', title:'1v1 Duell', hint:'Finde oder erstelle ein Duell auf der Karte.' },
] as const;

function awayLabel(meters:number){
  return meters<50?'unter 50 m':meters<1000?'ca. '+Math.round(meters/10)*10+' m':
    'ca. '+(meters/1000).toFixed(1).replace('.',',')+' km'
}

export type TrackActionProps = {track:Track; distance:Distance; userId:string; mapped:boolean};
type TrackAction = React.ComponentType<TrackActionProps>;
type Choice = {userId?:string; distance:Distance; mode:typeof modes[number]};
export type SprintChoice = Choice & {start:React.ReactNode};
type Preview = {
  trackAction:TrackAction;
  describe:(choice:Choice)=>{href?:string;label?:string;hint:string} | undefined;
  actions:(choice:SprintChoice)=>React.ReactNode;
  cityTarget?:(distance:Distance)=>React.ReactNode;
};

// Mounted only after explicit map consent and a fully loaded track. Losing
// that view also clears the inspection checkbox. No account write here.
function TrackDraft({track,distance,session}:{track:Track;distance:Distance;session:AbortSignal}) {
  const navigate=useNavigate();
  const [checked,confirm]=useState(false);
  const [error,warn]=useState('');
  const submitted=useRef(false);
  const open=()=>{
    if(!checked || session.aborted || submitted.current || document.visibilityState!=='visible')return;
    submitted.current=true;
    try {
      const {id}=saveTrackDraft(session,track,distance);
      navigate('/routes?id='+encodeURIComponent(id));
    }catch{
      submitted.current=false;
      warn('Entwurf konnte nicht angelegt werden. Prüfe die Bahn erneut.');
    }
  };
  return <>
    <label><input type="checkbox" checked={checked} onChange={event=>confirm(event.target.checked)}/>
      Vor Ort geprüft – Zugang, Belag, freie Bahn und ausreichend Auslauf.</label>
    <button type="button" className="aero-button" disabled={!checked} onClick={open}>
      <Route size={18} aria-hidden/>Als Entwurf öffnen
    </button>
    {error && <p role="alert">{error}</p>}
    <p>Street Routes · Entwurf bis zum App-Neustart oder Abmelden. Im Editor kannst du die Strecke privat speichern.</p>
  </>;
}

function TrackDetail({ track, distance, dismiss, userId, action:Action, sessionSignal }: {
  track: Track; distance: Distance; dismiss: () => void; userId?: string; action?: TrackAction; sessionSignal?: AbortSignal;
}) {
  const [mapped, setMapped] = useState(false);
  const [loadMap, consent] = useState(!!Action);
  return <article className="sr-loc-detail">
    <h3>{track.name}</h3>
    <p>{awayLabel(track.away)} · {track.surface} · {track.flat ? 'Als flach kartiert' : 'Steigung unbekannt'}</p>
    <div className="sr-lane-key">
      <strong>A → B · {distance} m</strong>
      <span>Auslauf ca. {Math.floor(track.length-distance)} m</span>
    </div>
    {loadMap ? <Suspense fallback={<p>Karte wird geladen …</p>}><TrackMap track={track} distance={distance} onReady={setMapped} sessionSignal={sessionSignal} /></Suspense> :
      <><p>OpenFreeMap erhält deine IP-Adresse und den Kartenausschnitt der Bahn.</p>
        <button type="button" className="aero-button" onClick={()=>consent(true)}>Karte laden</button></>}
    <p>Ungeprüfte Bahn. Prüfe vor Ort, wie viel Platz zum Bremsen bleibt.</p>
    <div className="sr-loc-tools">
      <a href={'https://www.openstreetmap.org/way/'+track.id} target="_blank" rel="noreferrer">OSM-Details</a>
      <a href={'https://www.openstreetmap.org/note/new#map=18/'+track.start[1]+'/'+track.start[0]} target="_blank" rel="noreferrer">OSM-Fehler melden</a>
      <button onClick={dismiss}>Ausblenden</button>
    </div>

    {!Action && mapped && userId && sessionSignal && !sessionSignal.aborted &&
      <TrackDraft track={track} distance={distance} session={sessionSignal}/>}
    {Action && userId && <Action userId={userId} track={track} distance={distance} mapped={mapped} />}
  </article>;
}

function Locations({distance,userId,action,sessionSignal}: {distance:Distance;userId?:string;action?:TrackAction;sessionSignal?:AbortSignal}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const closeButton=useRef<HTMLButtonElement>(null);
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
    // The distance is relative to the original search fix. Drop completed
    // results too, including the map permission and the on-site check.
    const retire = () => {
      resumeAt.current = Date.now();
      // The separate preview can be saving a track to its test server.
      if (!request.current && (action || !dialog.current?.open)) return;
      request.current?.abort();
      request.current = undefined;
      setTracks(undefined);
      select(undefined);
      setBusy(false);
      setError(previous => previous || 'Suche pausiert. Prüfe deinen Standort erneut.');
      closeButton.current?.focus({preventScroll:true});
    };
    // Remove the consented map before a cached page can resume its
    // pending resize work. Do not force a render for a closed search.
    const hideSearch = () => {
      if (!action && dialog.current?.open) flushSync(retire);
      else retire();
    };
    const visibility = () => {
      if (document.visibilityState !== 'visible') hideSearch();
      else resumeAt.current = Date.now();
    };
    const leave = () => { away.current = true; hideSearch(); };
    const restore = () => {
      if (away.current) resumeAt.current = Date.now();
      away.current = false;
    };
    const account = (event:StorageEvent) => { if (event.key === streetAuthPulse) retire(); };
    sessionSignal?.addEventListener('abort',retire);
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',leave);
    window.addEventListener('pageshow',restore);
    window.addEventListener('storage',account);
    return () => {
      request.current?.abort();
      sessionSignal?.removeEventListener('abort',retire);
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',leave);
      window.removeEventListener('pageshow',restore);
      window.removeEventListener('storage',account);
    };
  }, [sessionSignal,action]);
  function closeSearch() {
    request.current?.abort();
    request.current = undefined;
    setBusy(false);
    setTracks(undefined);
    show(false);
    dialog.current?.close();
  }
  async function search() {
    if (sessionSignal?.aborted || request.current || away.current || document.visibilityState !== 'visible') return;
    const controller = request.current = new AbortController();
    setBusy(true);
    if(!dialog.current?.open)dialog.current?.showModal();
    else closeButton.current?.focus({preventScroll:true});
    show(true);
    setTracks(undefined);
    setError('');
    try {
      const result = await nearbyTracks(controller.signal,resumeAt.current);
      if (!controller.signal.aborted) { setTracks(result); select(undefined); }
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason?.code === 1
        ? 'Standort gesperrt. ' + locationPermission().detail
        : reason?.code === 2 || reason?.code === 3
          ? 'Keine Position empfangen. Versuche es unter freiem Himmel erneut.'
          : 'Standort oder Kartendaten nicht verfügbar. Prüfe deine Verbindung.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      if(request.current===controller)request.current = undefined;
    }
  }
  const trackNotice=useId();
  const eligible = tracks?.filter(t => hasSprintRunout(t.length,distance) && !hidden.includes(t.id));
  const track = eligible?.find(t => t.id===selected) ?? eligible?.[0];
  return <section className="aero-glass sr-loc">
    <h2 className="aero-title"><MapPin aria-hidden /><span>Sprint-Locations</span><span>+ {MIN_RUNOUT_M} m Auslauf</span></h2>
    <p id={trackNotice}><span>{distance} m + {MIN_RUNOUT_M} m Auslauf. </span>Gerundeter Standort geht an OSM Overpass.</p>
    <button className="aero-button" onClick={search} aria-describedby={trackNotice} aria-haspopup="dialog">
      <Crosshair size={19} aria-hidden />Laufbahn suchen
    </button>
    <dialog ref={dialog} className="sr-search" aria-labelledby="sr-search-title"
      onCancel={closeSearch} onClose={()=>{ if (!dialog.current?.open) closeSearch(); }}>
      <header>
        <h2 className="aero-title" id="sr-search-title"><MapPin aria-hidden/>{distance} m · Laufbahnen</h2>
        <button ref={closeButton} type="button" className="aero-button" aria-label="Suche schließen" onClick={closeSearch}><X size={20}/></button>
      </header>
      <div role="status">{busy?'Suche Bahnen für '+distance+' m Sprint und mindestens '+MIN_RUNOUT_M+' m Auslauf …':error || (tracks && !track ? 'Keine passenden Kartendaten für '+distance+' m. Nutze nur eine dir bekannte freie Bahn.' : '')}</div>
      {busy&&<button className="aero-button" onClick={closeSearch}>Suche abbrechen</button>}
      {!busy&&!track&&<>
        <p id="sr-retry-location">Gerundeter Standort geht an OSM Overpass.</p>
        <button className="aero-button" aria-describedby="sr-retry-location" onClick={search}><Crosshair size={18} aria-hidden/>Erneut suchen</button>
        <Link className="sr-race-alt" to="/routes?create=1"><Route aria-hidden />Eigene Street Route planen<ChevronRight aria-hidden /></Link>
      </>}
    {open && track && <>
      {eligible.length>1&&<label>Bahn wählen
        <select value={track.id} onChange={event => select(Number(event.target.value))}>
          {eligible.map(t => <option key={t.id} value={t.id}>{t.name} · {awayLabel(t.away)}</option>)}
        </select>
      </label>}
      <TrackDetail key={track.id+'-'+distance} track={track} distance={distance} userId={userId} action={action} sessionSignal={sessionSignal} dismiss={() => hide(ids => [...ids,track.id])} />
    </>}
    </dialog>
  </section>;
}

function GhostReplayEntry({run,userId,distance,session,verify,refresh,hint}:{
  run:SprintGhost|null;userId:string;distance:Distance;session:AbortSignal;verify:()=>boolean
  refresh:()=>void;hint:React.ReactNode
}){
  const trigger=useRef<HTMLButtonElement>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  const notice=useRef<HTMLParagraphElement>(null)
  const pending=useRef<SprintOpponent|null>(null)
  const away=useRef(false)
  const [removal,report]=useState<ReturnType<typeof removeAccountGhost>>()
  const [selected,select]=useState<SprintGhost|null>(null)
  const [failed,fail]=useState(false)
  const [Player,loaded]=useState<typeof import('./SprintReplay').default|null>(null)
  // Keep playback when returning to the same trace. A replacement with
  // identical finish time but different splits must retire the old view.
  const current=selected && sameSprintGhost(selected,run) ? selected : null
  useLayoutEffect(()=>{
    const dismiss=()=>{
      pending.current=null
      dialog.current?.close()
    }
    const hide=()=>{away.current=true;dismiss()}
    const restore=()=>{away.current=false}
    const changed=()=>{if(document.visibilityState!=='visible')dismiss()}
    window.addEventListener('pagehide',hide)
    window.addEventListener('pageshow',restore)
    document.addEventListener('visibilitychange',changed)
    session.addEventListener('abort',dismiss)
    return ()=>{
      dismiss()
      window.removeEventListener('pagehide',hide)
      window.removeEventListener('pageshow',restore)
      document.removeEventListener('visibilitychange',changed)
      session.removeEventListener('abort',dismiss)
    }
  },[session])
  useLayoutEffect(()=>{
    if(pending.current&&!sameSprintGhost(pending.current.run,run)){
      pending.current=null
      dialog.current?.close()
      report('changed')
    }
    if(run&&removal==='removed')report(undefined)
  },[run,removal])
  useLayoutEffect(()=>{
    if(removal&&!run)notice.current?.focus({preventScroll:true})
  },[removal,run])
  function remove(){
    const confirmed=pending.current
    pending.current=null
    if(!dialog.current?.open)return
    dialog.current.close()
    if(!confirmed||away.current||session.aborted||document.visibilityState!=='visible')return
    report(removeAccountGhost(userId,distance,session,confirmed))
    refresh()
  }
  useLayoutEffect(()=>{
    if(!current && selected){
      select(null)
      focusAfterSessionCheck(trigger.current,session)
    }
  },[current,selected,session])
  useEffect(()=>{
    if(!current||Player)return
    let active=true
    import('./SprintReplay').then(module=>{
      if(!active||session.aborted)return
      if(document.activeElement!==trigger.current)return select(null)
      loaded(()=>module.default)
    },()=>{
      if(active){fail(true);select(null)}
    })
    return ()=>{active=false}
  },[current,Player,session])
  const loading=!!current&&!Player
  const message=removal==='failed'?'Entfernen nicht bestätigt. Prüfe den Gerätespeicher.':
    removal==='changed'?'Ghost hat sich geändert. Bitte prüfe deine Auswahl.':null
  if(!run&&!removal&&hint===null)return null
  if(!run)return <p ref={notice} role="status" tabIndex={-1} aria-live="polite"><span>
    {removal==='removed'?'Lokaler Ghost entfernt. Deine Rekorde bleiben erhalten.':message??hint}
  </span></p>
  const localLabel=trainingTime(run.timeMs)
  return <>
    <div className="sr-ghost-actions">
      <button ref={trigger} type="button" className="sr-ghost-replay" aria-haspopup="dialog"
        aria-label={loading?'Laden abbrechen':'Ghost-Replay ansehen'} aria-describedby="ghost-summary"
        onClick={event=>{
          if(loading)return select(null)
          if(!verify())return
          event.currentTarget.focus({preventScroll:true})
          fail(false)
          select(run)
        }}>
        <Ghost aria-hidden size={18}/>
        <span id="ghost-summary">{hint===null?'Ghost · nur lokal':'Lokaler Ghost'} <b>{localLabel}</b></span>
        <strong>{loading?<><X aria-hidden size={15}/>Abbrechen</>:<><Play aria-hidden size={14} fill="currentColor"/>Replay</>}</strong>
      </button>
      <button type="button" className="sr-ghost-remove aero-glass" disabled={loading}
        aria-label="Lokalen Ghost entfernen" aria-describedby="ghost-summary" aria-haspopup="dialog"
        onClick={event=>{
          if(away.current||document.visibilityState!=='visible'||!verify())return
          event.currentTarget.focus({preventScroll:true})
          fail(false)
          report(undefined)
          pending.current={owner:userId,distance,session,run}
          dialog.current?.showModal()
        }}>
        <Trash2 aria-hidden size={19}/>
      </button>
    </div>
    <dialog ref={dialog} className="sr-ghost-confirm" aria-labelledby="ghost-confirm-title"
      aria-describedby="ghost-confirm-detail" onClose={event=>{if(!event.currentTarget.open)pending.current=null}}>
      <h3 id="ghost-confirm-title">Ghost von diesem Gerät entfernen?</h3>
      <p id="ghost-confirm-detail"><b><Ghost size={18} aria-hidden/>{distance} m · {localLabel}</b>
        Deine Rekorde und Statistiken bleiben erhalten. Diese lokale Spur kannst du danach nicht wiederherstellen.</p>
      <div>
        <button type="button" className="aero-button" onClick={()=>dialog.current?.close()}>Abbrechen</button>
        <button type="button" onClick={remove}>Ghost entfernen</button>
      </div>
    </dialog>
    {message&&<p role="alert">{message}</p>}
    {failed&&<p role="status">Replay konnte nicht geladen werden. Bitte erneut versuchen.</p>}
    {current&&Player&&<Player mode="ghost" label="Auf diesem Gerät" userId={userId} distance={distance}
      preciseTraining={current.timeMs%10!==0} points={current.points} ms={current.timeMs} onGhostClose={()=>select(null)}/>}
  </>
}

export function practiceActions({userId, distance, mode, start}:SprintChoice, fromDemoSolo=false) {
  const solo = mode.id === 'solo';
  const startFirst = !!userId || fromDemoSolo;
  const preview = <div className="sr-practice">
    <Link className={!userId&&mode.id==='ghost'?'aero-cta':'sr-demo-link'} to={'/demo?distance='+distance+'&duel=1'} state={{fromPicker:true}}>
      <Zap size={18} fill="currentColor" aria-hidden/> <span><span>Reaktionstest</span><small>Ohne GPS</small></span>
    </Link>
    <Link onClick={primeStadium} className={!startFirst&&solo?'aero-cta':'sr-demo-link'} to={'/demo?distance='+distance+'&view=stadium'}
      state={{fromPicker:true,fromSoloPicker:solo&&startFirst}} aria-label="Rennvorschau ohne GPS">
      <Play size={16}/> <span>Vorschau<small>Ohne GPS</small></span>
    </Link>
  </div>;
  return startFirst ? <>{start}{preview}</> : <>{preview}{start}</>;
}

export type SprintGuidance = {
  userId:string; sessionSignal?:AbortSignal;
  mode:typeof modes[number]['id']; ready:boolean; slot:HTMLDivElement;
};

export type SprintMenuProps = {
  comparison?:SoloComparison;
  userId?:string;sessionSignal?:AbortSignal;reportSprint?:(choice:SprintGuidance|undefined)=>void;
};

export default function AccountRaces(props:SprintMenuProps) {
  const session=props.userId?{id:props.userId,sessionSignal:props.sessionSignal}:null;
  return <SprintMenu key={raceSessionKey(session)} {...props}/>;
}

export function SprintMenu({userId,sessionSignal,preview,reportSprint,comparison}:SprintMenuProps & {preview?:Preview}) {
  const cityMode=!!preview?.cityTarget;
  const [params, setParams] = useSearchParams();
  const {distance,mode:selected}=sprintSelection(params.toString(),sprintMenuDistance);
  const mode = modes.find(item => item.id === selected.id) ?? modes[0];
  // A tour visit previews each discipline. Only the runner's own selections
  // should affect Home. A manual selection replaces this history state.
  const {state}=useLocation();
  const previewOnly=state?.tourPreview===true;
  // Keep the guest's entry point while exploring modes. Only Solo uses its invitation.
  const fromGuestDemo=!preview && !userId && state?.fromDemoSolo===true;
  const fromDemoSolo=fromGuestDemo && mode.id==='solo';
  const pickerNavigation={replace:true,preventScrollReset:true,
    state:fromGuestDemo?{inPageChoice:true,fromDemoSolo:true}:{inPageChoice:true}};
  useEffect(()=>{
    if(!previewOnly)rememberSprint('distance='+distance+'&mode='+mode.id);
  },[distance,mode.id,previewOnly]);

  const map = '/map?distance='+distance;
  const {run,verify,refresh} = useLocalGhost(cityMode ? undefined : userId,distance,preview?'street':'account',sessionSignal);
  const localTime = run?.timeMs;
  const firstSolo = !cityMode && !!userId && mode.id==='ghost' && !localTime;
  const live = mode.id==='live';
  const [activated,activate] = useState(false);
  const localOnly = !preview && !activated && legacySprint60(distance);
  // Report the actual selection, including a restored mode. Changing just
  // the distance must not restart the same lesson or its recording.
  const ready = live ? !localOnly : !firstSolo;
  const reportable = !cityMode && !previewOnly && !sessionSignal?.aborted;
  const coachSlot = useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const slot = coachSlot.current;
    if(!slot || !reportSprint || !userId || !reportable)return;
    reportSprint({userId,sessionSignal,mode:mode.id,ready,slot});
    return ()=>reportSprint(undefined);
  },[reportSprint,userId,sessionSignal,reportable,mode.id,ready]);
  const solo=!preview && !localOnly && mode.id==='solo' && comparison?.distance===distance ? comparison : undefined;
  const {phase,check} = useSprintCheck(localOnly && live, sessionSignal, activate);
  const checking = phase === 'checking';
  const duelHint = checking ? 'Prüfe 60 m für dein Duell …' :
    phase === 'offline' ? 'Offline. Wir prüfen 60 m bei Verbindung erneut.' :
    phase === 'unconfirmed' ? 'Noch keine Freigabe für 60 m. Solo und Ghost bleiben verfügbar.' :
    'Der Server hat das 60-m-Duell noch nicht bestätigt.';
  const localHint = live ? duelHint :
    firstSolo ? '60 m ohne Kontoeintrag. Wähle beim Solo, ob der Ghost auf diesem Gerät bleibt.' :
    '60 m ohne Kontoeintrag. Der schnellste Ghost bleibt nur auf Wunsch auf diesem Gerät.';
  const choice = {userId,mode,distance};
  const description = preview?.describe(choice);
  const href = description?.href ?? (live ? map : '/ghost-run?mode='+(firstSolo?'solo':mode.id)+'&distance='+distance);
  const prepare = !preview && !live && !!userId;
  const label = prepare ? (firstSolo ? 'Zum Solo-Lauf' : mode.name+' vorbereiten')
    : description?.label ?? (live ? 'Zur Duellkarte' : firstSolo ? 'Solo für Ghost starten' : mode.name+' starten');
  const hint = description?.hint ?? (fromDemoSolo ? 'Mach deine erste Zeit zum nächsten Ziel.' :
    firstSolo ? 'Speichere zuerst einen Solo-Lauf als Ghost.' :
    !live && localTime ? <><Ghost size={17} aria-hidden/>Ghost auf diesem Gerät <b>{trainingTime(localTime)}</b></> :
    solo ? 'Vergleiche dein Ergebnis im Ziel.' : mode.hint);
  const start = localOnly && live ?
    <button type="button" className="aero-cta" aria-describedby="sr-local-sprint"
      aria-busy={checking} disabled={checking || phase === 'offline'} onClick={check}>
      <RefreshCw size={18} aria-hidden/> {checking ? 'Wird geprüft …' : phase === 'offline' ? 'Warte auf Netz' : 'Serverstatus prüfen'}
    </button> : <Link className={userId||live||fromDemoSolo?'aero-cta':'sr-demo-link'} to={userId ? href : '/login?next='+encodeURIComponent(href)}
    onClick={solo?.start} aria-describedby={localOnly?'sr-local-sprint':solo?'sr-solo-comparison':fromDemoSolo?'sr-demo-goal':undefined}>
    {prepare ? <Crosshair size={18} aria-hidden /> : <Play size={18} fill="currentColor" aria-hidden />}
    {userId ? label : fromDemoSolo ? 'Für Solo anmelden' : 'Zum Rennen anmelden'} <ChevronsRight aria-hidden />
  </Link>;
  return <main className="aero-page sr-races" data-city={cityMode || undefined}>
    <div className="aero-wrap">
      <header>
        <Link to={preview?'/':fromDemoSolo?'/home?distance='+distance:'/home'} className="aero-glass" aria-label="Zur Startseite"><ArrowLeft aria-hidden /></Link>
        <h1 className="sr-only">Rennen</h1>
        <div className="sr-coach-slot" ref={coachSlot}/>
        <Wordmark />
        {localOnly ? <span aria-hidden style={{width:44}}/> :
          <Link to={userId?map:'/login?next='+encodeURIComponent(map)} className="aero-glass" aria-label="Duellkarte öffnen"><MapIcon aria-hidden /></Link>}
      </header>
      <nav className="aero-glass sr-race-tabs" aria-label="Rennart">
        <span aria-current="page"><Zap fill="currentColor" aria-hidden />Sprint</span>
        <Link to="/routes"><Route aria-hidden />Street Routes</Link>
      </nav>
      <div className="sr-race-layout">
        <section className="aero-glass sr-race-card">
          <div className="sr-race-hero" data-mode={mode.id}>
            <img className="sr-mode-art" key={mode.id} alt="" src={'/street/'+mode.art+'.webp'}/>
            <h2 className="aero-title">
              {solo ? <>
                <span id="sr-solo-comparison">Vergleich · <span>{trainingTime(solo.ms)}</span></span>
                <button type="button" className="sr-clear-time" onClick={solo.clear} aria-label="Vergleich entfernen">
                  <X size={20} strokeWidth={3} aria-hidden/>
                </button>
              </> : mode.title}
            </h2>
            <SprintNumber distance={distance}/>
            <SprintPicker distance={distance} select={d => {
              if(!(solo||fromDemoSolo) || d!==distance)setParams({distance:String(d),mode:mode.id},pickerNavigation);
            }}/>
          </div>
          <div className="sr-race-setup">
            <h2 className="sr-only">Rennmodus</h2>
            <div className="sr-race-picks" role="group" aria-label="Rennmodus">
              {modes.map(m => <button key={m.id} aria-pressed={mode===m} onClick={() => {
                if(!(solo||fromDemoSolo) || mode!==m)setParams({distance:String(distance),mode:m.id},pickerNavigation);
              }}>
                <m.icon size={24} aria-hidden />{m.name}
              </button>)}
            </div>
            {localOnly && <p id="sr-local-sprint" role="status" aria-live="polite"><span>{localHint}</span></p>}
            {!preview && !live && userId && sessionSignal && !sessionSignal.aborted ?
              <GhostReplayEntry key={raceSessionKey({id:userId,sessionSignal})+mode.id+distance}
                userId={userId} session={sessionSignal} distance={distance} run={run} verify={verify} refresh={refresh} hint={localOnly?null:hint}/> :
              !localOnly && <p id={fromDemoSolo?'sr-demo-goal':undefined} aria-live="polite"><span>{hint}</span></p>}
            {preview ? preview.actions({...choice,start}) : practiceActions({...choice,start},fromDemoSolo)}
            <p><ShieldCheck size={18} aria-hidden /> {cityMode ? 'Simulation · Ohne GPS und Wertung'
              : 'Mindestens '+(distance+MIN_RUNOUT_M)+' m freie Bahn einplanen.'}</p>
          </div>
        </section>
        {preview?.cityTarget ? preview.cityTarget(distance) :
          <Locations key={userId ?? 'guest'} userId={userId} distance={distance} sessionSignal={sessionSignal} action={preview?.trackAction}/>}
      </div>
    </div>
  </main>;
}
