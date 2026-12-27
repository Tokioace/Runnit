import { Link } from 'react-router-dom';
import type { SelectSolo } from '../../hooks/useSoloComparison';
import { ChevronsRight, MapPin, RotateCcw } from 'lucide-react';
import { duelComparison, trainingTime } from '../../lib/raceTimeDisplay';
import { isSprintDistance } from '../../lib/sprintDistance';
import { FinishHero, FinishMetrics, FinishPair } from '../../street/ui/FinishBoard';
import { Celebration } from '../../street/ui/Celebration';
import ResultCard from '../../street/ui/ResultCard';

type Props = {
  userId:string; distance:number; ms:number; opponentMs:number; opponent:string;
  peakMps?:number|null; steps?:number|null; sound:boolean; onClose:()=>void; onRematch?:()=>void;
};

// Only take the runner's own confirmed time into the existing Solo flow.
// The address carries the public mode and distance, never a result or ID.
export function DuelSoloGoal({distance,ms,selectSolo}:Pick<Props,'distance'|'ms'> & {selectSolo?:SelectSolo}) {
  if(!selectSolo || !isSprintDistance(distance) || !Number.isSafeInteger(ms) || ms<=0)return null;
  return <Link className="st-repeat-solo duel-solo-goal" replace to={'/races?mode=solo&distance='+distance}
    onClick={event=>selectSolo(event,distance,ms)}>
    <span><small>Solo · {distance} m</small>Meine Zeit schlagen</span>
    <strong>{trainingTime(ms)}</strong><ChevronsRight size={20} aria-hidden/>
  </Link>;
}

// Mounted only for a complete, validated server pair. Neither the export
// nor the artwork receives an opponent ID, raw trace or location.
export default function AccountDuelFinish({userId,distance,ms,opponentMs,opponent,peakMps,steps,sound,onClose,onRematch}:Props) {
  if (!isSprintDistance(distance)) return null;
  const {mine,rival,gap}=duelComparison(ms,opponentMs);
  const win=ms<opponentMs;
  const place=gap ? (win ? 1 : 2) : null;
  const speed=Number.isFinite(peakMps) && peakMps>0 ? peakMps*3.6 : null;
  return <section className="st-result" data-podium={win?'win':undefined}>
    <FinishHero mode="1v1" distance={distance} label="Beta" time={mine}
      headingId="duel-finish-title" heading={!gap?'Gleichstand':win?'Sieg!':'Niederlage'}
      win={win} compared place={place}
      focus={gap ? gap+(win?' Vorsprung':' Rückstand') : 'Auf die Millisekunde gleich'}>
      {win && <Celebration kind="win" userId={userId} repeatable race sound={sound}/>}
    </FinishHero>
    <div className="st-classification">
      <FinishPair ms={ms} opponentMs={opponentMs} opponent={opponent} label="Zeitvergleich"
        finishTime={value=>value===ms?mine:rival}/>
      <FinishMetrics profile={'/dna?distance='+distance} speed={speed} peak={speed!==null}
        steps={Number.isSafeInteger(steps) && steps>0 ? steps : null} onExit={event=>{
          if(!event.defaultPrevented && event.button===0 && !event.ctrlKey && !event.metaKey &&
            !event.shiftKey && !event.altKey)onClose();
        }}/>
    </div>
    <div className="st-duo">
      <ResultCard duel event={'1V1  /  '+distance+' M'} time={mine} art={win?'finish':'duel'}/>
      {onRematch ?
        <button type="button" className="aero-cta" onClick={onRematch}
          aria-label={'Revanche mit '+opponent+' über '+distance+' m planen'}><RotateCcw size={16} aria-hidden/>Revanche</button> :
        <button type="button" className="aero-cta" onClick={onClose}><MapPin size={18} aria-hidden/>Zur Karte</button>}
    </div>
  </section>;
}
