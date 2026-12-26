import { ArrowLeft, ArrowRight, ChevronRight, Ghost, Route, UserRound, UsersRound, Zap, RotateCcw, Vibrate, Volume2, VolumeX, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SprintGuidance } from '../ui/AccountRaces';
import Mascot from './Mascot';
import { readPref, writePref, type Identity } from './settings';
import { useCoachSettings } from './useCoachSettings';
import { coachDelay } from './announcer'
import { narrate } from './voice';
import { unlockRaceAudio } from '../../lib/arcadeRaceAudio';
import './motion.css';

const TourSocial = import.meta.env.MODE==='street' ? lazy(() => import('./TourSocial').catch(() => ({
  default: () => <div role="status">Beispiel nicht geladen. Du kannst mit „Weiter“ fortfahren.</div>
}))) : null;

const steps = [
  ['/coach', 'Willkommen', ''],
  ['/races', 'Sprint', 'Wähle 50, 60 oder 100 Meter. Prüfe vor Ort die freie Strecke und plane genug Platz zum Bremsen ein.'],
  ['/routes', 'Street Routes', 'Lege Start, Wegpunkte und Ziel fest. Speichere sensible Strecken privat.'],
  ['/races?mode=solo', 'Solo', 'Im Solo-Modus läufst du ohne Gegner. Warte vor dem Start auf guten GPS-Empfang.'],
  ['/races?mode=ghost', 'Ghost', 'Miss dich mit einer aufgezeichneten Leistung. Vergleiche nur Läufe über dieselbe Distanz.'],
  ['/races?mode=live', '1v1 auf der Karte', 'Finde ein Duell auf der Karte. Sobald beide bereit sind, startet der gemeinsame Countdown.'],
  ['/rivals', 'Rivalen', 'Verabrede dich im Chat mit deiner Crew zu einem Lauf.'],
  ['/leaderboard', 'Ranglisten', 'Vergleiche Zeiten in deiner Stadt und weltweit. Achte immer auf die gewählte Distanz.'],
  ['/profile', 'Profil', 'Deine Läufe, Einstellungen und dein Profil findest du hier.'],
  ['/runner', 'Runner Creator', 'Gestalte deinen Runner. Speichere dein Outfit, damit es dich auf diesem Gerät begleitet.'],
];
const disciplines = [
  {step:1, name:'Sprint', detail:'50 · 60 · 100 m', Icon:Zap},
  {step:2, name:'Street Routes', detail:'Eigene Strecken', Icon:Route},
  {step:3, name:'Solo Run', detail:'Gegen die Uhr', Icon:UserRound},
  {step:4, name:'Ghost Run', detail:'Deine Bestzeit', Icon:Ghost},
  {step:5, name:'1v1-Duell', detail:'Gegen Rivalen', Icon:UsersRound},
] as const;

function ModeMenu({jump}:{jump:(index:number)=>void}) {
  return <nav className="tour-modes" aria-label="Kapitel zu den Rennmodi">
    <div><img src="/street/wordmark.svg" alt="RUNNIT"/><strong>Die Rennmodi</strong></div>
    {disciplines.map(({step,name,detail,Icon})=>{
      const label=<><Icon size={28} aria-hidden/><span>{name}<small>{detail}</small></span></>;
      if(step===1)return <div key={step} className="tour-discipline" data-lesson={step} aria-current="step">{label}</div>;
      return <button key={step} className="tour-discipline" data-lesson={step}
        aria-label={name+' erklären'} onClick={()=>jump(step)}>
        {label}<ChevronRight aria-hidden/>
      </button>;
    })}
  </nav>;
}

const contextual: Record<string, string> = {
  '/races':'Wähle eine Distanz und prüfe die Strecke vor Ort.',
  '/routes':'Prüfe die Wege und halte private Startorte geheim.',
  '/races?mode=solo':'Warte auf guten GPS-Empfang.',
  '/races?mode=ghost':'Ein Ghost braucht eine passende Aufzeichnung.',
  '/races?mode=live':'Öffne nur an einem sicheren Ort ein Duell.',
  '/rivals':'Finde andere Runner über ihren Namen und vereinbare ein Duell.',
  '/leaderboard':'Vergleiche Zeiten über dieselbe Distanz.',
};

type CoachProps = Identity & { hintsReady?: boolean; sprint?: SprintGuidance };
export default function Coach(props: CoachProps) {
  return <Guide key={props.userId} {...props} />;
}

type HintVoice = {key:string; playing:boolean; dismiss:VoidFunction; onEnd?:VoidFunction};

function Guide({ userId, hintsReady = true, sprint }: CoachProps) {
  const { pathname, search } = useLocation();
  const go = useNavigate();
  const home = import.meta.env.MODE==='street' ? '/' : '/home';
  const welcome = pathname===home && !search;
  // The committed menu knows the saved mode, validated Ghost and duel
  // availability. Keep separate lesson keys even when two modes share audio.
  const menu = pathname==='/races' && sprint?.userId===userId && !sprint?.sessionSignal?.aborted ? sprint : undefined;
  const tipKey = menu ? '/races?mode='+menu.mode : pathname;
  const allowTip = hintsReady && (pathname==='/races' ? !!menu && (menu.mode!=='live' || menu.ready) : !search);
  // Regular contacts are previous opponents. Only the standalone Street
  // directory has a lookup by name. Reuse a matching recorded hint here.
  const cueKey = menu?.mode==='solo' || (menu?.mode==='ghost' && menu.ready) ? '/races'
    : import.meta.env.MODE!=='street' && tipKey==='/rivals' ? '/leaderboard' : tipKey;
  const [step, setStep] = useState<number | null>(null);
  const { coach, audio, haptic, hapticLabel, notice, store, chooseCoach, toggleAudio, toggleHaptics } = useCoachSettings(userId);
  const greeting = `Hey, ich bin ${coach}! Ich zeige dir, wie du dein erstes Rennen startest. Mit wem möchtest du trainieren?`;
  const [repeat, replay] = useState(0);
  const [voiceNotice, voiceError] = useState('');
  const [hint, showHint] = useState('');
  const hintVoice = useRef<HintVoice>();
  const inTour = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);

  const jumped = useRef(false);
  const completedHere = useRef(false);
  const returnTo = useRef<number>();
  // Show these lessons over the public race menu. Guests must not enter
  // private screens, trigger login redirects or read another session.
  function lesson(index:number) {
    const path=steps[index]?.[0];
    return !userId && import.meta.env.MODE!=='street' && (path==='/routes' || path==='/rivals')
      ? '/races' : path;
  }
  function onLessonPage(index:number) {
    return (index===0 && welcome) || lesson(index)===pathname+search;
  }
  function move(index: number, fromMenu=false) {
    returnTo.current=index===1&&jumped.current?step:undefined;
    jumped.current=fromMenu;
    const done = index < 0 || index >= steps.length;
    if (audio && !done) void unlockRaceAudio();
    store('tour', done ? 'done' : String(index));
    inTour.current = !done;
    completedHere.current = done;
    setStep(done ? null : index);
    // Keep an already mounted Home underneath the automatic welcome.
    // Leaving and remounting it would fetch the same profile twice.
    if (!done && index===0 && userId && welcome) return;
    if (!done) go(lesson(index), {replace:true,state:{tourPreview:true}});
    else if (pathname==='/coach') go(import.meta.env.MODE==='street'?'/':'/home',{replace:true});
    else if (pathname==='/races') go('/races',{replace:true});
  }
  useEffect(() => {
    if (inTour.current) {
      // Retire if browser history, a redirect or sign-out bypassed tour controls.
      if (step !== null && !onLessonPage(step)) { inTour.current = false; setStep(null); }
      return;
    }
    const progress = readPref(userId, 'tour');
    if (pathname === '/coach') { move(0); return; }
    if (!userId) return;
    const resume = steps[Number(progress)] ? Number(progress) : 0;
    if (!completedHere.current && progress !== 'done' && (welcome || steps[resume][0] === pathname + search)) {
      move(resume);
      return;
    }
  }, [pathname, search, userId]);

  // Retire the previous dismissal callback before cancelling its audio.
  // A different recording gets a new timeout, a distance change alone does not.
  useEffect(() => {
    showHint('');
    if (inTour.current || !userId) return;
    if (allowTip && Object.prototype.hasOwnProperty.call(contextual, cueKey) && !readPref(userId, 'tip:' + tipKey)) {
      showHint(tipKey);
      // Mark a hint seen only once it has actually been displayed.
      const dismiss = () => {
        if (hintVoice.current !== voice) return;
        release();
        writePref(userId, 'tip:' + tipKey, 'seen');
        showHint('');
      };
      // A late download or the announcer hand-off must not cut off the
      // last words. A stalled request still has a bounded lifetime.
      const voice:HintVoice = {key:tipKey,playing:false,dismiss};
      hintVoice.current = voice;
      let timeout = window.setTimeout(() => {
        if (!voice.playing) { dismiss(); return; }
        voice.onEnd = dismiss;
        timeout = window.setTimeout(dismiss, 4500);
      }, 4500);
      window.addEventListener('scroll', dismiss, { once:true, capture:true });
      function release(){
        hintVoice.current = undefined;
        voice.onEnd = undefined;
        window.clearTimeout(timeout);
        window.removeEventListener('scroll', dismiss, true);
      }
      return release;
    }
  }, [tipKey, cueKey, allowTip, userId]);

  const open = step !== null;
  useEffect(() => {
    const modal = dialog.current;
    if (!open || !modal) return;
    if (!modal.open) modal.showModal();
    return () => modal.close();
  }, [open]);
  // A chapter tap can precede both the router update and the lazy page.
  // Leave navigation available and narrate only the chapter that made it on screen.
  const clip = step !== null
    ? (hintsReady && onLessonPage(step) ? String(step) : '')
    : (hint === tipKey && allowTip ? cueKey.replace(/^\/races\?mode=|^\//, '') : '');
  useEffect(() => {
    if (content.current) content.current.scrollTop = 0;
    if (jumped.current) content.current?.querySelector('h2')?.focus({preventScroll:true});
    else if (returnTo.current) dialog.current?.querySelector<HTMLButtonElement>(
      'button[data-lesson="'+returnTo.current+'"]')?.focus({preventScroll:true});
  }, [step]);
  useEffect(() => {
    voiceError('');
    if (!clip || !audio) return;
    const voice = step === null && hintVoice.current?.key === hint ? hintVoice.current : undefined;
    if (step === null && !voice) return;
    if (voice) voice.playing = true;
    const finished = () => {
      if (!voice) return;
      voice.playing = false;
      voice.onEnd?.();
    };
    const play = () => narrate(coach,clip,voiceError,finished);
    const delay = coachDelay();
    if (!delay) return play();
    let cancel: (() => void) | undefined;
    const timer = setTimeout(() => { cancel = play(); }, delay);
    return () => { clearTimeout(timer); if (cancel) cancel(); else finished(); };
  }, [clip, audio, userId, coach, repeat]);

  if (step === null) {
    if (!hint || hint !== tipKey || !allowTip) return null;
    const tip = <aside className="run-tip aero-glass" role="status" data-view={pathname}>
      <Mascot name={coach} className="run-tip-coach" pointing/>
      {contextual[cueKey]}
      <button aria-label="Hinweis schließen" onClick={()=>hintVoice.current?.dismiss()}><X size={18}/></button>
    </aside>;
    // Large text can grow the race header without covering the controls below.
    return menu ? createPortal(tip,menu.slot) : tip;
  }
  const [, title, text] = steps[step];
  const example = !!TourSocial && !userId && (step===6 || step===7);
  return <dialog ref={dialog} className="run-coach" data-welcome={step===0} data-modes={step===1||example||undefined} onCancel={e => {e.preventDefault(); move(-1);}} aria-label="Tutorial">
    {step===0 && <img className="tour-logo" src="/street/wordmark.svg" alt="RUNNIT"/>}
    <div className="tour-stage">
      {example && <Suspense fallback={<div role="status">Beispiel wird geladen …</div>}>
        <TourSocial ranking={step===7}/>
      </Suspense>}
      {step===1&&<ModeMenu jump={index=>move(index,true)}/>}
      <div className="tour-cast" aria-hidden="true">
        <Mascot key={coach} name={coach} className="run-guide" pointing={step!==0}/>
        <i className="tour-trail"/>
      </div>
      {step===0 && <svg className="tour-lane" viewBox="0 0 560 200" aria-hidden="true">
        <defs>
          <linearGradient id="tour-shine" x2="1" y2=".2">
            <stop stopColor="#0d97ff" stopOpacity=".4"/>
            <stop offset=".23" stopColor="#dfffff"/>
            <stop offset=".5" stopColor="#45edff"/>
            <stop offset=".85" stopColor="#238afb" stopOpacity=".1"/>
          </linearGradient>
        </defs>
        <path fill="url(#tour-shine)" d="M-20 174 Q115 46 434 33 Q145 41 -20 137Z"/>
        <path stroke="#bcfaff" fill="none" strokeWidth="2" d="M-20 121 Q109 47 379 35"/>
        <path fill="#cbff16" d="M-20 179 Q80 107 203 73 Q78 117 -20 196Z"/>
        <path fill="white" d="M109 56l3 28 31 3-31 3-3 28-3-28-30-3 30-3Z"/>
      </svg>}
      <section className="aero-glass">
        <i aria-hidden className="tour-spark"/>
        <header>
          <strong>{coach}</strong>
          <button aria-label="Tutorial überspringen" onClick={() => move(-1)}><X/></button>
        </header>
        <div ref={content} aria-live="polite" aria-atomic="true" tabIndex={0}>
          <h2 tabIndex={-1}>{title}</h2>
          <p>{step===0?greeting:text}</p>
          {step===6&&import.meta.env.MODE!=='street'&&<small>
            {userId?'Deine Bilanz siehst du hier. Zur Crew kommst du über Home.':'Melde dich für Duelle und den Crew-Chat an.'}
          </small>}
          {step === 0 && (
            <div className="run-names">
              {(['Zak','Zoe'] as const).map(name => <button key={name} aria-pressed={name === coach} onClick={() => {
                if (audio) { void unlockRaceAudio(); replay(n => n+1); }
                chooseCoach(name);
              }}>{name}</button>)}
            </div>
          )}
          <div className="tour-audio">
            <button className="tour-listen" aria-label={audio ? 'Nochmal' : 'Stimme an'} onClick={() => {
              void unlockRaceAudio();
              if (!audio) toggleAudio();
              else replay(n => n+1);
            }}>
              {audio ? <RotateCcw size={18}/> : <Volume2 size={20}/>}
              {audio ? 'Nochmal' : 'Stimme an'}
            </button>
            {audio && <button aria-label="Audio-Coach" title="Stimme ausschalten" onClick={toggleAudio}><VolumeX size={20}/></button>}
            {hapticLabel && <button aria-pressed={haptic} aria-label={hapticLabel}
              onClick={toggleHaptics}><Vibrate size={20}/></button>}
          </div>
          {notice && <small role="status">{notice}</small>}
          {voiceNotice && <small role="status">{voiceNotice}</small>}
        </div>
        <div className="tour-progress" aria-label={`Schritt ${step+1} von ${steps.length}`} role="img">
          {steps.map(([,label],i)=><i key={label} data-on={step>=i}/>)}
          <span>{step+1} / {steps.length}</span>
        </div>
        <footer>
          {step > 0 && <button aria-label="Zurück" onClick={() => move(jumped.current ? 1 : step - 1)}><ArrowLeft/></button>}
          <button className="aero-cta" onClick={() => move(step + 1)}>
            {!step ? 'Los geht’s' : step === steps.length - 1 ? 'Loslegen' : 'Weiter'} <ArrowRight size={18}/>
          </button>
        </footer>
      </section>
    </div>
  </dialog>;
}
