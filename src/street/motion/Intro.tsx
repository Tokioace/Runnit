import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronsRight, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { getMusicPreferences, setMusicPreferences } from '../../lib/backgroundMusic';
import Runner from './Runner';
import Mascot from './Mascot';
import Sprinter from './Sprinter';
import { getLook, writePref, type Identity } from './settings';
import './motion.css';
import './intro.css';

const shots = [
  [900, 'RUNNIT'],
  [1300, 'Zak und Zoe'],
  [1500, 'Auf die Plätze'],
  [2000, 'Der Sprint'],
  [1300, 'Kopf an Kopf'],
  [1800, 'Im Ziel'],
  [700, ''],
  [1250, 'RUNNIT'],
  [0, 'Start your game'],
] as const;
const finalShot = shots.length - 1;
const reduced = '(prefers-reduced-motion: reduce)';

export default function Intro({ userId }: Identity) {
  const go = useNavigate();
  const [shot, cut] = useState(() => window.matchMedia?.(reduced).matches ? finalShot : 0);
  const [visible, show] = useState(() => !document.hidden);
  const [music, setMusic] = useState(getMusicPreferences);
  const look = useMemo(() => getLook(userId), [userId]);
  useEffect(() => {
    writePref(undefined, 'intro', 'seen');
    const onVisibility = () => show(!document.hidden);
    const media = window.matchMedia?.(reduced);
    const onMotion = () => { if (media?.matches) cut(finalShot); };
    media?.addEventListener?.('change', onMotion);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      media?.removeEventListener?.('change', onMotion);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  useEffect(() => {
    if (!visible || !shots[shot][0]) return;
    const timeout = window.setTimeout(() => cut(shot + 1), shots[shot][0]);
    return () => window.clearTimeout(timeout);
  }, [shot, visible]);
  const home = () => go('/', {replace:true});
  return <main className={`run-film shot-${shot}`} aria-label="RUNNIT Intro" data-paused={!visible}>
    <div key={shot >= 7 ? 7 : shot} className="run-frame" aria-hidden="true">
      {shot === 0 && <img className="run-mark" src="/runnit-runner-mark.svg" alt="" />}
      {(shot === 1 || shot === 4 || shot >= 7) && <>
        <Mascot name="Zak" className="run-zak"/>
        <Mascot name="Zoe" className="run-zoe"/>
      </>}
      {shot === 1 && <div className="run-vs"><span>Zak</span><span>Zoe</span></div>}
      {(shot === 2 || shot === 3 || shot === 5) && <>
        <div className="run-tracks"/>
        {shot === 2 && <strong>Ready?</strong>}
        {shot === 5 && <div className="run-flag" />}
        {(['Zak', look, 'Zoe'] as const).map((athlete, n) =>
          <div key={n} className={'run-lane lane-' + n}><Sprinter athlete={athlete}/></div>)}
      </>}
      {shot === 4 && <div className="run-glint"/>}
      {shot >= 7 && <>
        <Runner look={look} className="run-player" portrait />
        <img className="run-logo" src="/runnit-metal-logo.svg" alt="" />
      </>}
    </div>
    <h1 className="sr-only">{shots[shot][1]}</h1>
    <button className="aero-button run-music" aria-label="Hintergrundmusik" aria-pressed={music.enabled}
      onClick={() => {
        const next = { ...music, enabled: !music.enabled };
        setMusicPreferences(next);
        setMusic(next);
      }}>{music.enabled ? <Volume2 size={20}/> : <VolumeX size={20}/>}</button>
    {shot < finalShot ? <button className="aero-button run-skip" onClick={home}>Überspringen <SkipForward size={15}/></button> :
      <button className="aero-cta run-start" onClick={home}>START YOUR GAME <ChevronsRight /></button>}
  </main>;
}
