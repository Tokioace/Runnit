import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, ChevronsRight, Crosshair, Flag, Ghost, MapPin, Route, UserRound, UsersRound, Zap } from 'lucide-react';
import { api } from '../api';
import { distances, nearbyTracks, sprintFinish, type Distance, type Track } from './sprintLocations';
import './races.css';

const TrackMap = lazy(() => import('./TrackMap'));
const modes = [
  { id:'solo', name:'Solo', icon:UserRound, hint:'Dein Lauf gegen die Uhr.' },
  { id:'ghost', name:'Ghost', icon:Ghost, hint:'Wähle einen aufgezeichneten Lauf als Gegner.' },
  { id:'live', name:'1v1', icon:UsersRound, hint:'Finde oder erstelle ein Live-Duell.' },
];

function TrackDetail({ track, distance, dismiss, userId }: {
  track: Track; distance: Distance; dismiss: () => void; userId?: string;
}) {
  const navigate = useNavigate();
  const [checked, confirm] = useState(false);
  const [status, setStatus] = useState('');
  const request = useRef<AbortController>();
  useEffect(() => () => request.current?.abort(), []);
  async function save() {
    if (!userId || !checked || request.current) return;
    const controller = request.current = new AbortController();
    setStatus('Speichern …');
    try {
      const {id} = await api<{ id:string }>('routes.save', {
        name:(distance+' m · '+track.name).slice(0,64), public:false,
        points:[track.start,sprintFinish(track,distance)],
      },controller.signal);
      if (!controller.signal.aborted) navigate('/routes?id='+encodeURIComponent(id));
    } catch {
      if (!controller.signal.aborted) setStatus('Speicherung unklar. Prüfe deine Street Routes.');
    } finally { request.current = undefined; }
  }
  return <article className="sr-loc-detail">
    <h3>{track.name}</h3>
    <p>{track.surface} · {track.flat ? 'Als flach kartiert' : 'Steigung unbekannt'} · ca. {Math.floor(track.length-distance)} m Auslauf</p>
    <Suspense fallback={<p>Karte wird geladen …</p>}><TrackMap track={track} distance={distance} /></Suspense>
    <p><b>A → B</b> · {distance} m, danach Auslauf gestrichelt. Unbestätigter Vorschlag ohne Sicherheitsgarantie.</p>
    <div className="sr-loc-tools">
      <a href={'https://www.openstreetmap.org/way/'+track.id} target="_blank" rel="noreferrer">Bei OSM prüfen / melden ↗</a>
      <button onClick={dismiss}>Ausblenden</button>
    </div>
    {userId && <>
      <label><input type="checkbox" checked={checked} onChange={event => confirm(event.target.checked)} />
        Vor Ort geprüft – Zugang, Belag, freie Bahn und ausreichend Auslauf.</label>
      <button className="aero-button" disabled={!checked || !!status} onClick={save}>Privat für Streckenrekorde speichern</button>
      {status && <p role="status">{status}</p>}
      <p>Streckenzeiten zählen in Street Routes. Der normale Sprint ist ortsunabhängig.</p>
    </>}
  </article>;
}

function Locations({distance,userId}: {distance:Distance;userId?:string}) {
  const [tracks, setTracks] = useState<Track[]>();
  const [selected, select] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hidden, hide] = useState<number[]>([]);
  const request = useRef<AbortController>();
  useEffect(() => () => request.current?.abort(), []);
  async function search() {
    if (request.current) return;
    const controller = request.current = new AbortController();
    setBusy(true);
    setTracks(undefined);
    setError('');
    try {
      const result = await nearbyTracks(controller.signal);
      if (!controller.signal.aborted) { setTracks(result); select(undefined); }
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason?.code === 1 ? 'Standortzugriff verweigert.' : 'Standort oder Kartendaten nicht verfügbar.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      request.current = undefined;
    }
  }
  const eligible = tracks?.filter(t => t.length >= distance+20 && !hidden.includes(t.id));
  const track = eligible?.find(t => t.id===selected) ?? eligible?.[0];
  return <section className="aero-glass sr-loc">
    <h2 className="aero-title"><MapPin aria-hidden /> Sprint-Locations</h2>
    <p>Öffentliche Laufbahnen mit mindestens {distance+20} m Gerade. Die Suche sendet deinen gerundeten Standort an OSM Overpass.</p>
    <button className="aero-button" disabled={busy} onClick={search}>
      <Crosshair size={19} aria-hidden />{busy ? 'Suche läuft …' : 'In der Nähe suchen'}
    </button>
    <div role="status">{error || (tracks && !track ? 'Keine passenden Kartendaten für '+distance+' m. Nutze nur eine dir bekannte freie Bahn.' : '')}</div>
    {(error || (tracks && !track)) && <Link className="sr-race-alt" to="/routes?create=1"><Route aria-hidden />Eigene Street Route planen<ChevronRight aria-hidden /></Link>}
    {track && <>
      <label>Bahn wählen
        <select value={track.id} onChange={event => select(Number(event.target.value))}>
          {eligible.map(t => <option key={t.id} value={t.id}>{t.name} · ca. {(t.away/1000).toFixed(1)} km</option>)}
        </select>
      </label>
      <TrackDetail key={track.id+'-'+distance} track={track} distance={distance} userId={userId} dismiss={() => hide(ids => [...ids,track.id])} />
    </>}
  </section>;
}

export default function Races({ userId }: { userId?:string }) {
  const [params, setParams] = useSearchParams();
  const distance = distances.find(d => String(d) === params.get('distance')) ?? 60;
  const [mode, choose] = useState(modes[0]);
  const href = mode.id === 'live' ? '/map?distance='+distance : '/ghost-run?mode='+mode.id+'&distance='+distance;
  return <main className="aero-page sr-races">
    <div className="aero-wrap">
      <header>
        <Link to="/" className="aero-glass" aria-label="Zur Startseite"><ArrowLeft aria-hidden /></Link>
        <h1 className="aero-title">Rennen</h1>
        <Flag aria-hidden />
      </header>
      <nav className="aero-glass sr-race-tabs" aria-label="Rennart">
        <span aria-current="page"><Zap fill="currentColor" aria-hidden />Sprint</span>
        <Link to="/routes"><Route aria-hidden />Street Routes</Link>
      </nav>
      <div className="sr-race-layout">
        <section className="aero-glass sr-race-card">
          <div className="sr-race-hero">
            <h2 className="aero-title">Sprintdistanz</h2>
            <div className="sr-race-number">{distance} <small>m</small></div>
            <div className="sr-race-picks" role="group" aria-label="Sprintdistanz">
              {distances.map(d => <button key={d} aria-pressed={distance===d}
                onClick={() => setParams({distance:String(d)},{replace:true})}>{d} m</button>)}
            </div>
          </div>
          <div className="sr-race-setup">
            <h2 className="aero-title">Dein Modus</h2>
            <div className="sr-race-picks" role="group" aria-label="Rennmodus">
              {modes.map(m => <button key={m.id} aria-pressed={mode===m} onClick={() => choose(m)}>
                <m.icon size={24} aria-hidden />{m.name}
              </button>)}
            </div>
            <p aria-live="polite">{mode.hint}</p>
            <Link className="aero-cta" to={userId ? href : '/login?next='+encodeURIComponent(href)}>
              {userId ? mode.name+' starten' : 'Zum Rennen anmelden'} <ChevronsRight aria-hidden />
            </Link>
            <p>Prüfe Strecke und Auslauf vor Ort. Starte nur bei freier Bahn.</p>
          </div>
        </section>
        <Locations key={userId ?? 'guest'} userId={userId} distance={distance} />
      </div>
    </div>
  </main>;
}
