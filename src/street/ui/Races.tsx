import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { cityMode } from '../city/mode';
import { useRouteSave } from '../useRouteSave';
import { sprintFinish } from './sprintLocations';
import { SprintMenu, type SprintMenuProps, type TrackActionProps, practiceActions } from './AccountRaces';

const CityTarget = lazy(() => import('../city/CityTarget'));

function SaveTrack({userId,track,distance,mapped}:TrackActionProps) {
  const navigate = useNavigate();
  const saveRoute = useRouteSave(userId);
  const [checked, confirm] = useState(false);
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
  return mapped ? <>
      <label><input type="checkbox" checked={checked} onChange={event => confirm(event.target.checked)} />
        Vor Ort geprüft – Zugang, Belag, freie Bahn und ausreichend Auslauf.</label>
      <button className="aero-button" disabled={!checked || saving} onClick={save}>Privat für Streckenrekorde speichern</button>
      {status && <p role="status">{status}</p>}
      <p>Streckenzeiten zählen in Street Routes. Der normale Sprint ist ortsunabhängig.</p>
  </> : null;
}

export default function Races({userId,reportSprint}:Pick<SprintMenuProps,'userId'|'reportSprint'>) {
  return <SprintMenu userId={userId} reportSprint={reportSprint} preview={{
    trackAction:SaveTrack,
    actions:choice => cityMode ? <>{choice.start}<Link className="sr-demo-link" to={'/start?distance='+choice.distance}>Reaktionsstart trainieren</Link></> : practiceActions(choice),
    cityTarget:cityMode ? distance => <Suspense fallback={<div className="sr-city-targets" role="status">Rangliste wird geladen …</div>}><CityTarget distance={distance}/></Suspense> : undefined,
    describe({userId, mode, distance}) {
      const live = mode.id === 'live';
      const solo = mode.id === 'solo';
      if(cityMode)return {
        href: live ? undefined : '/demo?distance='+distance+(solo?'&view=stadium&start=1':'&duel=1'),
        label:'Demo · '+(live?'Duellkarte':solo?'Sprint starten':'Ghost-Duell'),
        hint:live?'Wähle einen Treffpunkt auf der Demo-Karte.':solo?'Sieh dir den Sprint im Stadion an.':'Schlag den Ghost mit deinem Reaktionsstart.',
      };
      if(!userId&&!live)return {hint:solo?'Sieh dir den Sprint ohne GPS an.':'Teste deinen Start gegen den Demo-Ghost.'};
    },
  }}/>;
}
