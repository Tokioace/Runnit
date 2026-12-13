import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronsRight, RotateCcw, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { getMusicPreferences, setMusicPreferences } from '../../lib/backgroundMusic';
import Sprinter, { animateSprinter, type Rig } from './Sprinter';
import { getLook, writePref, type Identity, type Look } from './settings';
import { openTrack } from './introTrack';
import './intro.css';

// The ninth shot holds until the player taps. The first eight follow the
// storyboard's 0, 2, 4, 6, 8, 9, 11, 12, 14-second edit points.
const shots = [
  [2000, 'RUNNIT'],
  [2000, 'Zak und Zoe'],
  [2000, 'Auf die Plätze'],
  [2000, 'Der Sprint'],
  [1000, 'Kopf an Kopf'],
  [2000, 'Im Ziel'],
  [1000, ''],
  [2000, 'RUNNIT'],
  [0, 'Start your run'],
] as const;
const finalShot = shots.length - 1;
const reduced = '(prefers-reduced-motion: reduce)';
const motionOff = () => window.matchMedia?.(reduced).matches ?? false;

function Wordmark() {
  return <div className="run-brand">
    <img className="run-logo" src="/street/wordmark.svg" alt="" />
    <i className="run-spark" />
    <span>Real runs. Real rivals.</span>
  </div>;
}

function Sprint({shot,look,visible,elapsed}:{
  shot:number;look:Look;visible:boolean;elapsed:React.MutableRefObject<number>;
}) {
  const stage=useRef<HTMLDivElement>(null);
  const surface=useRef<HTMLCanvasElement>(null);
  const track=useRef<ReturnType<typeof openTrack>>(null);
  const [backup,fallback]=useState(false);
  // Prepare the track while the camera is on the starting line. No simulation
  // is running at this point. Device motion and the race clock are not involved.
  useEffect(()=>{
    const canvas=surface.current!;
    const lost=()=>fallback(true);
    canvas.addEventListener('webglcontextlost',lost);
    try { track.current=openTrack(canvas,look); } catch { track.current=null; }
    if(!track.current)fallback(true);
    return ()=>{
      canvas.removeEventListener('webglcontextlost',lost);
      track.current?.close();
      track.current=null;
    };
  },[look]);
  useEffect(()=>{
    if(!visible||shot===4||(backup&&shot!==3))return;
    const start=performance.now()-elapsed.current;
    const canvas=surface.current!;
    const resize=()=>{
      const scale=Math.min(1.6,window.devicePixelRatio || 1,940/stage.current!.clientHeight);
      canvas.width=Math.round(stage.current!.clientWidth*scale);
      canvas.height=Math.round(stage.current!.clientHeight*scale);
    };
    resize();
    window.addEventListener('resize',resize);
    const rigs=stage.current!.querySelectorAll<Rig>('.stride');
    let frame=0,lastPaint=-Infinity;
    const paint=(now:number)=>{
      const t=Math.max(0,now-start)/1000;
      // Only animate the visible part of each edit. Retain the same context
      // between the start, aerial finish and the silhouettes in the flash.
      if(shot===5&&t>1.17)return;
      if((shot!==2||t>=1.49)&&now-lastPaint>=1000/30-1){
        if(!backup)track.current?.paint(shot,t);
        else rigs.forEach((rig,n)=>animateSprinter(rig,t/[.49,.51,.5][n]+[.09,.62,.22][n],0,Math.max(0,1-t*.7)));
        lastPaint=now;
      }
      frame=requestAnimationFrame(paint);
    };
    paint(performance.now());
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener('resize',resize);
    };
  },[shot,visible,backup,elapsed]);
  return <div className="run-camera" ref={stage} data-fallback={backup}>
    <div className="run-coast" />
    <canvas ref={surface}/>
    {backup && <div className="run-shadowplay">
      {(['Zak','Zoe',look] as const).map((athlete,n)=>
        <div key={n}><Sprinter athlete={athlete}/></div>)}
    </div>}
    <div className="run-streaks"/>
    <div className="run-streaks run-near"/>
    <div className="run-sun"/>
  </div>;
}

function Finish(){
  return <>
    <div className="run-print" />
    <div className="run-tape"><i/><i/></div>
    <div className="run-confetti">{Array.from({length:28},(_,i)=>
      <i key={i} style={{left:(i*31%100)+'%',top:(i*17%76)+'%',['--stagger' as string]:((i*7%25)*.012)+'s'}}/>
    )}</div>
    <div className="run-flare"/>
  </>;
}

export default function Intro({ userId }: Identity) {
  const go = useNavigate();
  const [reduce, setReduce] = useState(motionOff);
  const [shot, cut] = useState(() => reduce ? finalShot : 0);
  const [visible, show] = useState(() => !document.hidden);
  const [music, setMusic] = useState(getMusicPreferences);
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
  useEffect(()=>{
    // One edit ahead, no image queue on the normal (non-intro) home page.
    const still=['cast','marks','flight','duel','finish','hero'][shot];
    if(visible && still){
      const image=new Image();
      image.decoding='async';
      image.src='/street/intro-'+still+'.webp';
    }
  },[shot,visible]);
  useEffect(() => {
    const duration=shots[shot][0];
    if (!visible || !duration) return;
    const start=performance.now()-elapsed.current;
    const timeout = window.setTimeout(() => {
      elapsed.current=0;
      cut(shot + 1);
    }, Math.max(0,duration-elapsed.current));
    return () => {
      window.clearTimeout(timeout);
      if(document.hidden)elapsed.current=Math.max(0,performance.now()-start);
    };
  }, [shot, visible]);
  const home = () => go('/', {replace:true});
  return <main className={`run-film shot-${shot}`} aria-label="RUNNIT Intro" data-paused={!visible}>
    <div className="run-frame" aria-hidden="true">
      {shot===0 && <>
        <div className="run-avenue"/>
        <div className="run-scan"/>
        <Wordmark/>
        <svg className="run-orbit" viewBox="0 0 400 240" fill="none">
          <path pathLength="1" d="M296 42C174 30 3 133 11 179Q17 225 233 170T383 64" />
          <path pathLength="1" d="M44 145Q171 25 366 37" />
        </svg>
      </>}
      {shot===1 && <><div className="run-print"/><div className="run-cast"><b>Zak</b><b>Zoe</b></div></>}
      {shot>=2 && shot<=6 && <Sprint shot={shot} look={look} visible={visible} elapsed={elapsed}/>}
      {shot===2 && <><div className="run-print"/><div className="run-lights"><i/><i/><i/></div></>}
      {shot===4 && <><div className="run-print"/><i className="run-spark"/></>}
      {(shot===5||shot===6) && <Finish/>}
      {shot>=7 && <>
        <div className="run-print" />
        <div className="run-arc" />
        <div className="run-glints">{[18,38,86,7,90,54,30,73,4,95].map((x,i)=>
          <i key={x} style={{left:x+'%',top:65+(i*29%30)+'%',animationDelay:i*.085+'s'}}/>)}</div>
        <Wordmark/>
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
      <>
        {!reduce && <button className="aero-button run-skip" aria-label="Intro wiederholen" onClick={()=>{elapsed.current=0;cut(0)}}><RotateCcw size={16}/> Intro</button>}
        <button className="aero-cta run-start" onClick={home}>Start your run <ChevronsRight /></button>
      </>}
  </main>;
}
