import Runner from '../../street/motion/Runner';
import RaceCrest from '../../street/ui/RaceCrest';
import { MapPin, RotateCcw } from 'lucide-react';
import { duelComparison } from '../../lib/raceTimeDisplay';
import { isSprintDistance } from '../../lib/sprintDistance';
import { FinishHero, FinishMetrics, FinishPair } from '../../street/ui/FinishBoard';
import { Celebration } from '../../street/ui/Celebration';
import ResultCard from '../../street/ui/ResultCard';

type Props = {
  userId:string; distance:number; ms:number; opponentMs:number; opponent:string;
  peakMps?:number|null; steps?:number|null; sound:boolean; onClose:()=>void; onRematch?:()=>void;
};

// Mounted only for a complete, validated server pair. Neither the export
// nor the artwork receives an opponent ID, raw trace or location.
export default function AccountDuelFinish({userId,distance,ms,opponentMs,opponent,peakMps,steps,sound,onClose,onRematch}:Props) {
  const {mine,rival,gap}=duelComparison(ms,opponentMs);
  const win=ms<opponentMs;
  const place=gap ? (win ? 1 : 2) : null;
  const speed=Number.isFinite(peakMps) && peakMps>0 ? peakMps*3.6 : null;
  const active=isSprintDistance(distance);
  return <section className="st-result" data-podium={win?'win':undefined}>
    <FinishHero owner={active?userId:undefined} mode="1v1" distance={distance} label={active?'Beta':'Archiv'} time={mine}
      headingId="duel-finish-title" heading={!gap?'Gleichstand':win?'Sieg!':'Niederlage'}
      win={win} compared place={place}
      focus={gap ? gap+(win?' Vorsprung':' Rückstand') : 'Auf die Millisekunde gleich'}>
      {win && <Celebration kind="win" userId={userId} repeatable race sound={sound}/>}
    </FinishHero>
    <div className="st-classification">
      <FinishPair ms={ms} opponentMs={opponentMs} opponent={opponent} label="Zeitvergleich"
        faces={[<Runner userId={userId} head preparePortrait={active}/>,<RaceCrest name={opponent}/>]}
        finishTime={value=>value===ms?mine:rival}/>
      {active && <FinishMetrics profile={'/dna?distance='+distance} speed={speed} peak={speed!==null}
        steps={Number.isSafeInteger(steps) && steps>0 ? steps : null} onExit={event=>{
          if(!event.defaultPrevented && event.button===0 && !event.ctrlKey && !event.metaKey &&
            !event.shiftKey && !event.altKey)onClose();
        }}/>}
    </div>
    <div className="st-duo">
      {active && <ResultCard duel event={'1V1  /  '+distance+' M'} time={mine} art={win?'finish':'duel'}/>}
      {active && onRematch ?
        <button type="button" className="aero-cta" onClick={onRematch}
          aria-label={'Revanche mit '+opponent+' über '+distance+' m planen'}><RotateCcw size={16} aria-hidden/>Revanche</button> :
        <button type="button" className="aero-cta" onClick={onClose}><MapPin size={18} aria-hidden/>Zur Karte</button>}
    </div>
  </section>;
}
