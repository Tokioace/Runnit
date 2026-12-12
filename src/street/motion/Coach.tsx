import { ArrowLeft, ArrowRight, Vibrate, Volume2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Mascot from './Mascot';
import { getCoach, readPref, writePref, type Identity } from './settings';
import { pulse, speakLocally, localVoices } from './useRaceCoach';
import './motion.css';

const steps = [
  ['/', 'Willkommen', 'Wähle deinen Coach. Wir zeigen dir die wichtigsten Funktionen direkt in der App.'],
  ['/races', 'Sprint', 'Wähle 50, 60 oder 100 Meter. Prüfe vor Ort die freie Strecke und plane genug Platz zum Bremsen ein.'],
  ['/routes', 'Street Routes', 'Lege Start, Wegpunkte und Ziel fest. Speichere sensible Strecken privat.'],
  ['/races', 'Solo', 'Im Solo-Modus läufst du ohne Gegner. Warte vor dem Start auf guten GPS-Empfang.'],
  ['/races', 'Ghost', 'Miss dich mit einer aufgezeichneten Leistung. Vergleiche nur Läufe über dieselbe Distanz.'],
  ['/races', '1v1 auf der Karte', 'Finde ein Duell auf der Karte. Sobald beide bereit sind, startet der gemeinsame Countdown.'],
  ['/rivals', 'Rivalen', 'Verabrede dich im Chat mit deiner Crew zu einem Lauf.'],
  ['/leaderboard', 'Ranglisten', 'Vergleiche Zeiten in deiner Stadt und weltweit. Achte immer auf die gewählte Distanz.'],
  ['/profile', 'Profil', 'Deine Läufe, Einstellungen und dein Profil findest du hier.'],
  ['/runner', 'Runner Creator', 'Gestalte deinen Runner. Speichere dein Outfit, damit es dich auf diesem Gerät begleitet.'],
];
const contextual: Record<string, string> = {
  '/races':'Wähle eine Distanz und prüfe die Strecke vor Ort.',
  '/routes':'Prüfe die Wege und halte private Startorte geheim.',
  '/ghost-run':'Solo läuft ohne Gegner. Ein Ghost braucht eine passende Aufzeichnung.',
  '/map':'Öffne nur an einem sicheren Ort ein Duell.',
};

export default function Coach({ userId }: Identity) {
  const { pathname, search } = useLocation();
  const go = useNavigate();
  const [step, setStep] = useState<number | null>(null);
  const [coach, choose] = useState<'Zak'|'Zoe'>(() => getCoach(userId));
  const [audio, sound] = useState(() => readPref(userId, 'audio') === 'on');
  const [vibration, vibrate] = useState(() => readPref(userId, 'pulse') === 'on');
  const [voices, hasVoice] = useState(false);
  const [hint, showHint] = useState('');
  const [notice, warn] = useState('');
  const inTour = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);

  function store(key:string, value:string) {
    if (!writePref(userId, key, value)) warn('Einstellungen konnten nicht gespeichert werden.');
  }
  function move(index: number) {
    const done = index < 0 || index >= steps.length;
    store('tour', done ? 'done' : String(index));
    inTour.current = !done;
    setStep(done ? null : index);
    if (!done) go(steps[index][0], {replace:true});
  }
  useEffect(() => {
    const sync = () => hasVoice(Boolean(localVoices().length));
    sync();
    window.speechSynthesis?.addEventListener?.('voiceschanged', sync);
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', sync);
  }, []);
  useEffect(() => {
    showHint('');
    if (inTour.current) {
      // Retire if browser history, a redirect or sign-out bypassed tour controls.
      if (step !== null && steps[step]?.[0] !== pathname) { inTour.current = false; setStep(null); }
      return;
    }
    const progress = readPref(userId, 'tour');
    if (pathname === '/coach') { move(0); return; }
    if (!userId || search) return;
    if (pathname === '/' && progress !== 'done') {
      move(steps[Number(progress)] ? Number(progress) : 0);
      return;
    }
    if (Object.prototype.hasOwnProperty.call(contextual, pathname) && !readPref(userId, 'tip:' + pathname)) {
      showHint(pathname);
      store('tip:' + pathname, 'seen');
      const timeout = window.setTimeout(() => showHint(''), 4500);
      return () => window.clearTimeout(timeout);
    }
  }, [pathname, search, userId]);

  useEffect(() => {
    if (step === null) return;
    const modal = dialog.current;
    if (modal && !modal.open) modal.showModal();
    const stop = audio ? speakLocally(userId, steps[step][2]) : undefined;
    if (stop) document.addEventListener('visibilitychange', stop);
    return () => {
      if (stop) { stop(); document.removeEventListener('visibilitychange', stop); }
      modal?.close();
    };
  }, [step, audio, userId, coach]);

  if (step === null) return hint && hint === pathname && !search ?
    <aside className="run-tip aero-glass" role="status">{contextual[hint]}</aside> : null;
  const [, title, text] = steps[step];
  return <dialog ref={dialog} className="run-coach" onCancel={e => {e.preventDefault(); move(-1);}} aria-label="Tutorial">
    <Mascot name={coach} className="run-guide"/>
    <section className="aero-glass">
      <header>
        <strong>{coach} · {step + 1}/{steps.length}</strong>
        <button aria-pressed={audio} aria-label="Audio-Coach" onClick={() => {store('audio', audio ? 'off':'on'); sound(!audio);}}><Volume2 size={20}/></button>
        {'vibrate' in navigator && <button aria-pressed={vibration} aria-label="Haptik beim Rennen" onClick={() => {
          store('pulse', vibration ? 'off':'on'); vibrate(!vibration); if (!vibration) pulse(45);
        }}><Vibrate size={20}/></button>}
        <button aria-label="Tutorial überspringen" onClick={() => move(-1)}><X/></button>
      </header>
      <div key={step} aria-live="polite">
        <h2>{title}</h2>
        <p>{text}</p>
        {step === 0 && <>
          <div className="run-names">
            {(['Zak','Zoe'] as const).map(name => <button key={name} aria-pressed={name === coach} onClick={() => {
              store('coach', name); choose(name);
            }}>{name}</button>)}
          </div>
          <small>{audio ? (voices ? 'Lokale Gerätestimme und Rennsignale aktiv.' : 'Keine deutsche Gerätestimme. Rennsignale aktiv.') : 'Stimme und Rennhinweise aus.'}</small>
        </>}
        {notice && <small>{notice}</small>}
      </div>
      <footer>
        {step > 0 && <button aria-label="Zurück" onClick={() => move(step - 1)}><ArrowLeft/></button>}
        <button className="aero-cta" onClick={() => move(step + 1)}>
          {!step ? 'Los geht’s' : step === steps.length - 1 ? 'Loslegen' : 'Weiter'} <ArrowRight size={18}/>
        </button>
      </footer>
    </section>
  </dialog>;
}
