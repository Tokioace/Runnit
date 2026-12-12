import { useEffect, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronsRight, SkipForward } from 'lucide-react';
import AnimatedRunner from '../../components/ui/AnimatedRunner';
import Runner from './Runner';
import Mascot from './Mascot';
import { choices, getLook, writePref, type Identity } from './settings';
import './motion.css';

const shots = [
  [1600, 'RUNNIT'],
  [1800, 'Zak und Zoe'],
  [1900, 'Auf die Plätze'],
  [2000, 'Der Sprint'],
  [1100, 'Kopf an Kopf'],
  [1800, 'Im Ziel'],
  [900, ''],
  [1600, 'RUNNIT'],
  [0, 'Start your game'],
] as const;
export default function Intro({ userId }: Identity) {
  const go = useNavigate();
  const [shot, cut] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 8 : 0);
  const [visible, show] = useState(() => !document.hidden);
  useEffect(() => {
    writePref(undefined, 'intro', 'seen');
    const onVisibility = () => show(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  useEffect(() => {
    if (!visible || !shots[shot][0]) return;
    const timeout = window.setTimeout(() => cut(shot + 1), shots[shot][0]);
    return () => window.clearTimeout(timeout);
  }, [shot, visible]);
  const look = getLook(userId);
  const home = () => go('/', {replace:true});
  return <main className={`run-film shot-${shot}`} aria-label="RUNNIT Intro">
    <div key={shot >= 7 ? 7 : shot} className="run-frame" aria-hidden="true">
      {shot === 0 && <img className="run-mark" src="/runnit-runner-mark.svg" alt="" />}
      {(shot === 1 || shot === 4 || shot >= 7) && <>
        <Mascot name="Zak" className="run-zak"/>
        <Mascot name="Zoe" className="run-zoe"/>
      </>}
      {shot === 1 && <div className="run-vs"><span>Zak</span><span>Zoe</span></div>}
      {shot === 2 && <strong>Ready?</strong>}
      {(shot === 3 || shot === 5) && <>
        {shot === 5 && <div className="run-flag" />}
        {[0,1,2].map(n => <div key={n} className={'run-lane lane-' + n}
          style={{'--suit': n === 1 ? choices.fabric[look.fabric] : '#182440',
            '--kit': n === 1 ? choices.accent[look.accent] : n === 0 ? '#00dcff' : '#f746db',
            '--skin': n === 1 ? choices.skin[look.skin] : n === 0 ? '#ef9d55' : '#ae4b29'} as CSSProperties}>
          <AnimatedRunner moving cycleMs={286 + n * 9} />
        </div>)}
      </>}
      {shot >= 7 && <>
        <Runner userId={userId} className="run-player" portrait />
        <img className="run-logo" src="/runnit-metal-logo.svg" alt="" />
      </>}
    </div>
    <h1 className="sr-only">{shots[shot][1]}</h1>
    {shot < 8 ? <button className="aero-button run-skip" onClick={home}>Überspringen <SkipForward size={15}/></button> :
      <button className="aero-cta run-start" onClick={home}>Start your game <ChevronsRight /></button>}
  </main>;
}
