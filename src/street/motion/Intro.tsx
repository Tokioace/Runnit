import { cityMode } from '../city/mode'
import { announcerEnabled, letsRace } from './announcer'
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChartNoAxesColumn, ChevronsRight, RotateCcw, Route, Trophy, Zap, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { raceSoundAllowed, sharedRaceAudioContext } from '../../lib/arcadeRaceAudio';
import { getMusicPreferences, setMusicPreferences } from '../../lib/backgroundMusic';
import type {TrackAthlete} from './studio/teamStadium';
import {openSavedAthlete} from './studio/savedAthlete';
import { profileLook, matchesArt, writePref, type Identity, type Look } from './settings';
import { openTrack } from './introTrack';
import { openingTrack, prepareFans, entrance } from './openingAudio'
import { hearCut, hearLogo } from './introSound';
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
const cutTimes=shots.map((_,i)=>shots.slice(0,i).reduce((sum,shot)=>sum+shot[0],0));
const finalShot = shots.length - 1;
const reduced = '(prefers-reduced-motion: reduce)';
const motionOff = () => window.matchMedia?.(reduced).matches ?? false;

// Safari requires resume() within the tap. The score shares the race audio
// context, but its volume is independent of the effects slider.
function unlockScore() {
  if (document.hidden) return;
  const ctx = sharedRaceAudioContext();
  try {
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch { /* The next gesture can retry. */ }
}

function Wordmark() {
  return <div className="run-brand">
    <img className="run-logo" src="/street/wordmark.svg" alt="" />
    <i className="run-spark" />
    <span>Real runs. Real rivals.</span>
  </div>;
}

// Both pieces of the compact start monogram use the same artwork as the
// title. A silhouette mask isolates the R and star from the full lockup.
function Monogram(){
  return <svg className="run-sigil" viewBox="0 0 347 228" fill="none">
    <defs>
      <clipPath id="intro-r">
        <path d="M0 49L155 37L183 34L193 16L192 34L210 34L227 52L195 107L132 117L298 216V222H0Z"/>
      </clipPath>
      <clipPath id="intro-star">
        <path d="M691 60H748L796 1L791 61L840 62L786 102L774 172L738 133L668 172L719 101L694 66Z"/>
      </clipPath>
    </defs>
    <image href="/street/wordmark.svg" width="840" height="216" clipPath="url(#intro-r)" />
    <g transform="translate(-290 20) scale(.75)">
      <image href="/street/wordmark.svg" width="840" height="216" clipPath="url(#intro-star)" />
    </g>
  </svg>
}

function Sprint({shot,look,visible,elapsed}:{
  shot:number;look:Look|undefined;visible:boolean;elapsed:React.MutableRefObject<number>;
}) {
  const stage=useRef<HTMLDivElement>(null);
  const surface=useRef<HTMLCanvasElement>(null);
  const track=useRef<ReturnType<typeof openTrack>>(null);
  const athlete=useRef<TrackAthlete>();
  const [armed,setArmed]=useState(false);
  const [backup,fallback]=useState(true);
  // The film retains its edit points. The athlete comes from the same
  // profile as the race. Keep the original scenic plate until a real draw.
  useEffect(()=>{
    const canvas=surface.current;
    if(!canvas||!look)return;
    let request:AbortController|undefined;
    function stop(){
      request?.abort()
      athlete.current?.close()
      athlete.current=undefined
      track.current?.close()
      track.current=null
      setArmed(false)
      fallback(true)
    }
    function lost(event:Event){event.preventDefault();stop()}
    function prepare(){
      stop()
      const active=new AbortController()
      request=active
      try{track.current=openTrack(canvas,look)}catch{return}
      if(!track.current)return
      void openSavedAthlete(canvas,look,active).then(runner=>{
        if(active.signal.aborted){runner?.close();return}
        if(!runner)return
        athlete.current=runner
        setArmed(true)
      }).catch(()=>{if(!active.signal.aborted)stop()})
    }
    canvas.addEventListener('webglcontextlost',lost);
    canvas.addEventListener('webglcontextrestored',prepare);
    prepare()
    return ()=>{
      canvas.removeEventListener('webglcontextlost',lost);
      canvas.removeEventListener('webglcontextrestored',prepare);
      stop()
    };
  },[look]);
  useEffect(()=>{
    if(!visible||shot===4||!armed)return;
    const start=performance.now()-elapsed.current;
    const canvas=surface.current,scene=stage.current;
    if(!scene||!canvas)return;
    let active=true;
    // Assigning either canvas dimension clears the WebGL framebuffer,
    // even if its value is unchanged. Resize only at the next actual draw.
    let resizePending=true;
    const resize=()=>{resizePending=true};
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(resize);
    observer?.observe(scene);
    window.addEventListener('resize',resize);
    let frame=0,lastPaint=-Infinity;
    const paint=(now:number)=>{
      // A frame may already be queued when React removes this shot. Stop
      // before measuring the retired stage or scheduling a successor.
      if(!active||stage.current!==scene||surface.current!==canvas)return;
      const t=Math.max(0,now-start)/1000;
      // Only animate the visible part of each edit. Retain the same context
      // between the start, aerial finish and the silhouettes in the flash.
      if(shot===5&&t>1.17)return;
      if((shot!==2||t>=1.49)&&now-lastPaint>=1000/30-1){
        if(athlete.current&&track.current){
          if(resizePending){
            const {clientWidth:w,clientHeight:h}=scene;
            const scale=Math.min(1.6,window.devicePixelRatio||1,940/h,1320/w);
            const width=Math.round(w*scale),height=Math.round(h*scale);
            if(canvas.width!==width)canvas.width=width;
            if(canvas.height!==height)canvas.height=height;
            resizePending=false;
          }
          try{track.current.paint(shot,t,undefined,athlete.current)}
          catch{fallback(true);return}
          fallback(!athlete.current.live)
          if(!athlete.current.live)return
        }
        lastPaint=now;
      }
      frame=requestAnimationFrame(paint);
    };
    paint(performance.now());
    return ()=>{
      active=false;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize',resize);
    };
  },[shot,visible,armed,elapsed]);
  return <div className="run-camera" ref={stage} data-fallback={backup}>
    <div className="run-coast" />
    <canvas ref={surface} style={{visibility:backup?'hidden':'visible'}}/>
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
  const voice = announcerEnabled() && raceSoundAllowed();
  const audible = (music.enabled && music.volume > 0) || (voice && shot < finalShot);
  const track=useMemo(openingTrack,[]);
  const logoStop=useRef<(()=>void)|undefined>();
  useEffect(()=>{
    if (raceSoundAllowed()) prepareFans();
    return track.stop;
  },[track]);
  const elapsed = useRef(0);
  const started = useRef(0);
  const [blocked, setBlocked] = useState(false);
  const [look,wear]=useState(()=>profileLook(userId));
  useEffect(()=>{
    const sync=()=>{
      const next=profileLook(userId)
      wear(current=>current&&matchesArt(current,next,null)?current:next)
    }
    sync()
    window.addEventListener('runnit:outfit',sync)
    window.addEventListener('storage',sync)
    window.addEventListener('pageshow',sync)
    return ()=>{
      window.removeEventListener('runnit:outfit',sync)
      window.removeEventListener('storage',sync)
      window.removeEventListener('pageshow',sync)
    }
  },[userId]);
  useEffect(() => {
    if(!cityMode)writePref(undefined, 'intro', 'seen');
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
    started.current=performance.now()-elapsed.current;
    const duration=shots[shot][0];
    if (!visible || !duration) return;
    const start=started.current;
    const playing=track.position();
    const drift=playing===undefined?0:playing-cutTimes[shot]-elapsed.current;
    const compensation=Math.min(duration*.5,Math.max(-duration*.2,drift));
    const timeout = window.setTimeout(() => {
      elapsed.current=0;
      cut(shot + 1);
    }, Math.max(0,duration-elapsed.current-compensation));
    return () => {
      window.clearTimeout(timeout);
      if(document.hidden)elapsed.current=Math.max(0,performance.now()-start);
    };
  }, [shot, visible, track]);
  useEffect(()=>{
    if(!visible || reduce || !audible){
      track.stop();
      return;
    }
    return hearCut(shot,started.current,setBlocked,track,cutTimes[shot]);
  },[shot,visible,reduce,music,audible,track]);
  // The title call belongs to the reveal. Changing the music mid-word
  // must neither restart it nor cut it off.
  // Let the last syllable ring into the start screen if the audio clock
  // lags the visual cut. A replay, reduced motion or leaving stops it.
  useEffect(()=>()=>logoStop.current?.(),[]);
  useEffect(()=>{
    if (shot===finalShot && voice && !reduce) return;
    logoStop.current?.();
    logoStop.current=shot===7 && voice && !reduce
      ? hearLogo(started.current,track,cutTimes[shot]) : undefined;
  },[shot,voice,reduce,track]);
  const home = () => go(import.meta.env.MODE==='street'?'/':'/home', {replace:true});
  return <main className={`run-film shot-${shot}`} aria-label="RUNNIT Intro" data-paused={!visible}
    onClickCapture={event=>{
      if (audible && blocked && !(event.target as Element).closest('button,a')) unlockScore();
    }}>
    <div className="run-frame" aria-hidden="true">
      {shot===0 && <>
        <div className="run-avenue"/>
        <div className="run-scan"/>
        <Monogram/>
        <svg className="run-orbit" viewBox="0 0 400 240" fill="none">
          <path pathLength="1" d="M298 29C177 13 3 125 15 166Q27 208 193 185" />
          <path pathLength="1" d="M47 135C191 2 423 6 355 81" />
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
        if(next.enabled && next.volume) unlockScore();
        setMusicPreferences(next);
        setMusic(next);
      }}>{music.enabled ? <Volume2 size={20}/> : <VolumeX size={20}/>}</button>
    {shot < finalShot && blocked && audible &&
      <button className="aero-button run-listen" data-quiet onClick={unlockScore}>
        <Volume2 size={18} aria-hidden/> Ton aktivieren
      </button>}
    {shot < finalShot ? <button className="aero-button run-skip" onClick={home}>Überspringen <SkipForward size={15}/></button> :
      <>
        {!reduce && <button className="aero-button run-skip" aria-label="Intro wiederholen" onClick={()=>{
          if(audible||voice)unlockScore();
          track.stop();
          elapsed.current=0;
          cut(0);
        }}><RotateCcw size={16}/> Intro</button>}
        <button className="aero-cta run-start" data-quiet onClick={()=>{
          track.stop();
          try { entrance(); } catch { /* Audio must never block the entrance. */ }
          home();
        }}>Start your run <ChevronsRight /></button>
        <nav className="run-shortcuts" aria-label="Direkteinstieg">
          <Link to="/races" onClick={letsRace} replace><Zap aria-hidden/>Sprint</Link>
          <Link to="/routes" replace><Route aria-hidden/>Street Routes</Link>
          <Link to="/rivals" replace><Trophy aria-hidden/>Rivals</Link>
          <Link to="/leaderboard" replace><ChartNoAxesColumn aria-hidden/>Rankings</Link>
        </nav>
      </>}
  </main>;
}
