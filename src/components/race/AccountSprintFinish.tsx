import { useEffect } from 'react';
import { ChevronsRight, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { SelectSolo } from '../../hooks/useSoloComparison';
import { isSprintDistance, type SprintDistance } from '../../lib/sprintDistance';
import { comparisonClock, comparisonSeconds, preciseTrainingTime, trainingTime } from '../../lib/raceTimeDisplay';
import { raceSoundAllowed, sharedRaceAudioContext } from '../../lib/arcadeRaceAudio';
import { announce, announcerEnabled } from '../../street/motion/announcer';
import { FinishHero, FinishMetrics, FinishPair } from '../../street/ui/FinishBoard';
import { Celebration } from '../../street/ui/Celebration';
import ResultCard from '../../street/ui/ResultCard';

type Props = {
  userId:string; mode:'solo'|'ghost'; distance:SprintDistance; ms:number;
  completeTrace:boolean; ghostMs?:number; comparisonMs?:number; withoutSave?:boolean; interrupted:boolean;
  privateGhost?:boolean; comparisonPending?:boolean;
  peakMps:number|null; steps:number|null; motionGaps:number; saving:boolean; exporting?:boolean; savedToAccount:boolean; sound:boolean;
  guardExit:React.MouseEventHandler<HTMLAnchorElement>; reset:()=>void;
};

// Only the confirmed runner's own time can become a new Solo reference.
// Preserve the free retry and use the same in-memory choice as history.
export function CompareTraining({distance,ms,comparisonMs,selectSolo,guardExit}:
  Pick<Props,'distance'|'ms'|'comparisonMs'|'guardExit'> & {selectSolo?:SelectSolo}) {
  if(!selectSolo || !isSprintDistance(distance) || !Number.isSafeInteger(ms) || ms<=0)return null;
  const to='/races?mode=solo&distance='+distance;
  const choose=(target:number)=>(event:React.MouseEvent<HTMLAnchorElement>)=>{
    guardExit(event);
    if(!event.defaultPrevented)selectSolo(event,distance,target);
  };
  if(Number.isSafeInteger(comparisonMs) && comparisonMs>0 && comparisonMs!==ms){
    const previous=trainingTime(comparisonMs), latest=trainingTime(ms);
    return <div className="st-next-solo" role="group" aria-label={'Nächstes Solo über '+distance+' m'}>
      <small aria-hidden="true">Nächstes Solo · {distance} m</small>
      <Link className="st-repeat-solo" to={to} onClick={choose(comparisonMs)}
        aria-label={'Ziel behalten '+previous+' für das nächste Solo über '+distance+' m'}>
        <span>Ziel behalten</span><strong>{previous}</strong>
      </Link>
      <Link className="st-repeat-solo" to={to} onClick={choose(ms)}
        aria-label={'Letzte Zeit '+latest+' als Ziel für das nächste Solo über '+distance+' m'}>
        <span>Letzte Zeit</span><strong>{latest}</strong>
      </Link>
    </div>;
  }
  return <Link className="st-repeat-solo" to={to} onClick={choose(ms)}>
    <span><small>Nächstes Solo · {distance} m</small>Zeit übernehmen</span>
    <strong>{trainingTime(ms)}</strong><ChevronsRight size={20} aria-hidden/>
  </Link>;
}

// A completed training time is independent of account storage. A Ghost
// comparison additionally requires an uninterrupted trace for this run.
export default function AccountSprintFinish({userId,mode,distance,ms,completeTrace,ghostMs,comparisonMs,comparisonPending,withoutSave,privateGhost,
  interrupted,peakMps,steps,motionGaps,saving,exporting,savedToAccount,sound,guardExit,reset}:Props) {
  const opponent=mode==='ghost' && !interrupted && completeTrace &&
    Number.isSafeInteger(ghostMs) && ghostMs>0 ? ghostMs : null;
  const delta=opponent===null ? 0 : Math.abs(ms-opponent);
  const win=opponent!==null && ms<opponent;
  const kind=interrupted ? undefined : win ? 'win' : opponent===null ? 'finish' : undefined;
  const heading=opponent===null ? 'Im Ziel' : win ? 'Sieg!' : delta ? 'Niederlage' : 'Gleichstand';
  // A missing receipt can hide the comparison, but the chosen goal is still known.
  const goal=mode==='solo' && !interrupted && isSprintDistance(distance) &&
    Number.isSafeInteger(comparisonMs) && comparisonMs>0 && Number.isSafeInteger(ms) && ms>0 ? comparisonMs : null;
  const pending=!savedToAccount && !withoutSave && (saving || comparisonPending) ? goal : null;
  const reference=!saving && (savedToAccount || (withoutSave && completeTrace)) ? goal : null;
  const confirmedSolo=mode==='solo' && savedToAccount && !saving && !interrupted;
  const freeSolo=confirmedSolo || reference!==null;
  // A confirmed Ghost can become the next Solo target. Display the same
  // saved measurement on the result, on the card and on that target.
  const time=privateGhost && mode==='ghost' && savedToAccount && !saving && !interrupted
    ? trainingTime : freeSolo || pending!==null
    ? comparisonClock(preciseTrainingTime(ms,goal ?? undefined)) : comparisonSeconds(ms,opponent);
  const change=reference===null ? 0 : Math.abs(ms-reference);
  const margin=delta<10 ? delta+' ms' : time(delta);
  const focus=reference!==null ? (change===0 ? 'Gleiche Messzeit wie im gewählten Lauf' :
    'GPS · '+(change<10 ? change+' ms' : time(change))+(ms<reference?' unter ':' über ')+time(reference)) :
    opponent===null ? '' : !delta ? 'Auf die Millisekunde gleich' :
    margin+(win?' Vorsprung':' Rückstand');
  const peak=peakMps!==null && Number.isFinite(peakMps) && peakMps>0;
  // Partial counts remain in the sensor details. A motion gap does not invalidate GPS.
  const totalSteps=!interrupted && motionGaps===0 && Number.isSafeInteger(steps) ? steps : null;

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
    <section className="st-result" data-podium={kind} data-confirmed-solo={confirmedSolo||undefined}>
      <FinishHero mode={mode==='ghost'?'Ghost':'Solo'} distance={distance} label="Training"
        pendingTarget={pending===null ? undefined : trainingTime(pending)}
        heading={heading} time={time(ms)} focus={focus} win={win} compared={opponent!==null}>
        {kind && <Celebration kind={kind} userId={userId} repeatable race sound={sound}/>}
      </FinishHero>
      <div className="st-classification">
        {opponent!==null && <FinishPair ms={ms} opponentMs={opponent} opponent="Ghost"
          label="Du vs. Ghost" finishTime={time}/>}
        <FinishMetrics profile={'/dna?distance='+distance} onExit={guardExit} peak={peak}
          cup={confirmedSolo}
          speed={peak ? peakMps*3.6 : null} steps={totalSteps}/>
      </div>
      <div className="st-duo">
        {!interrupted && <ResultCard training event={mode.toUpperCase()+'  /  '+distance+' M'}
          art={mode==='solo'?'skyline-sprint':opponent!==null && !win?'duel':'finish'} time={time(ms)}/>}
        <button type="button" className="aero-cta" disabled={saving || exporting} onClick={reset}
          aria-description={freeSolo?'Ohne Vergleichszeit vorbereiten':undefined}>
          <RotateCcw size={16} aria-hidden/>{freeSolo?'Freies Solo':'Nochmal'}
        </button>
      </div>
    </section>
  </div>;
}
