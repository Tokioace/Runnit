import { useEffect } from 'react';
import { RotateCcw } from 'lucide-react';
import type { SprintDistance } from '../../lib/sprintDistance';
import { formatRaceSeconds, raceCentiseconds } from '../../lib/raceTimeDisplay';
import { raceSoundAllowed, sharedRaceAudioContext } from '../../lib/arcadeRaceAudio';
import { announce, announcerEnabled } from '../../street/motion/announcer';
import { FinishHero, FinishMetrics, FinishPair } from '../../street/ui/FinishBoard';
import { Celebration } from '../../street/ui/Celebration';
import ResultCard from '../../street/ui/ResultCard';

type Props = {
  userId:string; mode:'solo'|'ghost'; distance:SprintDistance; ms:number;
  completeTrace:boolean; ghostMs?:number; interrupted:boolean;
  peakMps:number|null; steps:number|null; saving:boolean; sound:boolean;
  guardExit:React.MouseEventHandler<HTMLAnchorElement>; reset:()=>void;
};

// A completed training time is independent of account storage. A Ghost
// comparison additionally requires an uninterrupted trace for this run.
export default function AccountSprintFinish({userId,mode,distance,ms,completeTrace,ghostMs,
  interrupted,peakMps,steps,saving,sound,guardExit,reset}:Props) {
  const opponent=mode==='ghost' && !interrupted && completeTrace &&
    Number.isSafeInteger(ghostMs) && ghostMs>0 ? ghostMs : null;
  const delta=opponent===null ? 0 : Math.abs(ms-opponent);
  const win=opponent!==null && ms<opponent;
  const kind=interrupted ? undefined : win ? 'win' : opponent===null ? 'finish' : undefined;
  const heading=opponent===null ? 'Im Ziel' : win ? 'Sieg!' : delta ? 'Niederlage' : 'Gleichstand';
  // Independent rounding of finish times can otherwise contradict the displayed margin.
  const precise=opponent!==null && delta>0 && (delta<10 ||
    Math.abs(raceCentiseconds(ms)-raceCentiseconds(opponent))!==raceCentiseconds(delta));
  const time=(value:number)=>(precise ? (value/1000).toFixed(3) : formatRaceSeconds(value)).replace('.',',')+' s';
  const margin=delta<10 ? delta+' ms' : time(delta);
  const focus=opponent===null ? '' : !delta ? 'Auf die Millisekunde gleich' :
    margin+(win?' Vorsprung':' Rückstand');
  const peak=peakMps!==null && Number.isFinite(peakMps) && peakMps>0;

  useEffect(()=>{
    if(opponent===null || win || !sound || document.hidden)return;
    let stop:(()=>void)|undefined;
    const timer=window.setTimeout(()=>{
      if(document.hidden || !announcerEnabled() || !raceSoundAllowed())return;
      const ctx=sharedRaceAudioContext();
      if(ctx?.state==='running')stop=announce(ctx,delta===0?'draw':'loss');
    },520);
    const cancel=()=>{clearTimeout(timer);stop?.();};
    document.addEventListener('visibilitychange',cancel);
    return ()=>{document.removeEventListener('visibilitychange',cancel);cancel();};
  },[opponent,win,sound,delta]);

  return <div>
    <section className="st-result" data-podium={kind}>
      <FinishHero mode={mode==='ghost'?'Ghost':'Solo'} distance={distance} label="Training"
        heading={heading} time={time(ms)} focus={focus} win={win} compared={opponent!==null}>
        {kind && <Celebration kind={kind} userId={userId} repeatable race sound={sound}/>}
      </FinishHero>
      <div className="st-classification">
        {opponent!==null && <FinishPair ms={ms} opponentMs={opponent} opponent="Ghost"
          label="Du vs. Ghost" finishTime={time}/>}
        <FinishMetrics profile={'/dna?distance='+distance} onExit={guardExit} peak={peak}
          speed={peak ? peakMps*3.6 : null} steps={steps}/>
      </div>
      <div className="st-duo">
        {!interrupted && <ResultCard training event={mode.toUpperCase()+'  /  '+distance+' M'}
          art={mode==='solo'?'skyline-sprint':opponent!==null && !win?'duel':'finish'} time={time(ms)}/>}
        <button type="button" className="aero-cta" disabled={saving} onClick={reset}>
          <RotateCcw size={16}/>Nochmal
        </button>
      </div>
    </section>
  </div>;
}
