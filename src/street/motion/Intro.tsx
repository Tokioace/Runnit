import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronsRight, RotateCcw, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { getMusicPreferences, setMusicPreferences } from '../../lib/backgroundMusic';
import Runner from './Runner';
import Mascot from './Mascot';
import Sprinter, { animateSprinter, type Rig } from './Sprinter';
import { getLook, writePref, type Identity, type Look } from './settings';
import './motion.css';
import './intro.css';

const shots = [
  [1200, 'RUNNIT'],
  [1850, 'Zak und Zoe'],
  [1650, 'Auf die Plätze'],
  [2550, 'Der Sprint'],
  [1350, 'Kopf an Kopf'],
  [2200, 'Im Ziel'],
  [620, ''],
  [1450, 'RUNNIT'],
  [0, 'Start your game'],
] as const;
const finalShot = shots.length - 1;
const reduced = '(prefers-reduced-motion: reduce)';
const motionOff = () => window.matchMedia?.(reduced).matches ?? false;

function Wordmark() {
  return <div className="run-brand">
    <i className="run-orbit" />
    <img className="run-logo" src="/runnit-metal-logo.svg" alt="" />
    <i className="run-spark" />
    <span>Run · Race · Compete</span>
  </div>;
}

function Lineup({look}: {look: Look}) {
  return <>
    <div className="run-arch"><div/></div>
    <div className="run-halo"/>
    <div className="run-team">
      <Mascot name="Zak" className="run-zak"/>
      <Mascot name="Zoe" className="run-zoe"/>
      <Runner look={look} className="run-player"/>
    </div>
    <div className="run-sweep"/>
    <div className="run-ribbon"/>
    <Wordmark/>
  </>;
}

function Rivals({names}:{names:boolean}) {
  return <div className="run-versus">
    <div><Mascot name="Zak"/>{names&&<b>Zak</b>}</div>
    <div><Mascot name="Zoe"/>{names&&<b>Zoe</b>}</div>
    <i className="run-divider"/>
    <i className="run-spark"/>
  </div>;
}

function Race({shot, look}:{shot:number, look:Look}) {
  return <>
    <div className="run-track-camera">
      <div className="run-coast"/>
      <div className="run-ground"/>
      <div className="run-streaks"/>
      {shot===5 && <div className="run-post"><b>Finish</b></div>}
      {(['Zak', 'Zoe', look] as const).map((athlete, n) =>
        <div key={n} className={'run-lane lane-' + n}>
          <div className="run-shadow"/>
          <div className="run-wake"><i/><i/></div>
          <Sprinter athlete={athlete}/>
        </div>)}
      {shot===5 && <div className="run-tape"><i/><i/></div>}
      <div className="run-foreground"/>
    </div>
    {shot===2 && <div className="run-call"><b>Ready?</b><i/><i/><i/></div>}
    {shot===5 && <div className="run-confetti">{Array.from({length:32},(_,i)=>
      <i key={i} style={{left:(i*31%100)+'%',top:(i*17%68)+'%',animationDelay:(.98+(i*7%25)*.017)+'s'}}/>
    )}</div>}
  </>;
}

export default function Intro({ userId }: Identity) {
  const go = useNavigate();
  const [reduce, setReduce] = useState(motionOff);
  const [shot, cut] = useState(() => reduce ? finalShot : 0);
  const [visible, show] = useState(() => !document.hidden);
  const [music, setMusic] = useState(getMusicPreferences);
  const frame = useRef<HTMLDivElement>(null);
  const elapsed = useRef(0);
  const look = useMemo(() => getLook(userId), [userId]);
  useEffect(() => {
    writePref(undefined, 'intro', 'seen');
    const onVisibility = () => show(!document.hidden);
    const media = window.matchMedia?.(reduced);
    const onMotion = () => {
      setReduce(!!media?.matches);
      if (media?.matches) cut(finalShot);
    };
    media?.addEventListener?.('change', onMotion);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      media?.removeEventListener?.('change', onMotion);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  useEffect(() => {
    const duration=shots[shot][0];
    if (!visible || !duration) return;
    const start=performance.now()-elapsed.current;
    const rigs=frame.current!.querySelectorAll<Rig>('.stride');
    const timeout = window.setTimeout(() => {
      elapsed.current=0;
      cut(shot + 1);
    }, Math.max(0,duration-elapsed.current));
    let render=0;
    // Run the articulated figures only during the two moving race shots. The
    // other shots use compositor animations with the same visibility gate.
    if(rigs.length && shot!==2){
      let lastPaint=-Infinity;
      const paint = (now:number) => {
        if(now-lastPaint >= 1000/45) {
          const t=Math.max(0,now-start)/1000;
          const ready=shot===3?Math.max(0,1-t*3.5):0;
          // Time stretches as the tape tears.
          const seconds=shot===5?Math.min(t,1.05)+Math.max(t-1.05,0)*.32:t;
          rigs.forEach((rig,n)=>{
            const phase=seconds/[.526,.535,.512][n]+[.09,.62,.22][n];
            animateSprinter(rig,phase,ready,shot===3?Math.max(0,1-t*.7):0);
          });
          lastPaint=now;
        }
        render=requestAnimationFrame(paint);
      };
      paint(performance.now());
    }
    return () => {
      window.clearTimeout(timeout);
      cancelAnimationFrame(render);
      if(document.hidden)elapsed.current=Math.max(0,performance.now()-start);
    };
  }, [shot, visible]);
  const home = () => go('/', {replace:true});
  return <main className={`run-film shot-${shot}`} aria-label="RUNNIT Intro" data-paused={!visible}>
    <div key={Math.min(shot,7)} className="run-frame" ref={frame} aria-hidden="true">
      {shot===0 && <><div className="run-scan"/><Wordmark/></>}
      {(shot===1 || shot===4) && <Rivals names={shot===1}/>}
      {(shot===2 || shot===3 || shot===5) && <Race shot={shot} look={look}/>}
      {shot===6 && <><div className="run-flare"/><div className="run-team"><Mascot name="Zak" className="run-zak"/><Mascot name="Zoe" className="run-zoe"/><Runner look={look} className="run-player"/></div></>}
      {shot>=7 && <Lineup look={look}/>}
    </div>
    <h1 className="sr-only">{shots[shot][1]}</h1>
    <button className="aero-button run-music" aria-label="Hintergrundmusik" aria-pressed={music.enabled}
      onClick={() => {
        const next = { ...music, enabled: !music.enabled };
        setMusicPreferences(next);
        setMusic(next);
      }}>{music.enabled ? <Volume2 size={20}/> : <VolumeX size={20}/>}</button>
    {shot < finalShot ? <button className="aero-button run-skip" onClick={home}>Überspringen <SkipForward size={15}/></button> :
      <>
        {!reduce && <button className="aero-button run-skip" aria-label="Intro wiederholen" onClick={()=>{elapsed.current=0;cut(0)}}><RotateCcw size={16}/> Intro</button>}
        <button className="aero-cta run-start" onClick={home}>START YOUR GAME <ChevronsRight /></button>
      </>}
  </main>;
}
