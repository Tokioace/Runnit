import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Crown } from 'lucide-react';
import { formatRaceSeconds } from '../../lib/raceTimeDisplay';
import './social.css';

// Keep the decimal places consistent within a photo finish. This is
// the stored difference, not a claim about sensor accuracy.
const thousandths=(ms:number)=>(ms/1000).toFixed(3).replace('.',',')+' s';
export function comparisonTime(ms:number,gap:number) {
  return gap>0&&gap<10 ? thousandths(ms) : sec(ms);
}
export const sec=(ms?:number)=>ms ? formatRaceSeconds(ms).replace('.',',')+' s' : '–';
export const boardMargin=(gap:number)=>gap%10===0 ? sec(gap) : gap<1000 ? gap+' ms' : thousandths(gap);
// A tie on the clock should never hide the reason for different places.
// Check the two neighbours on the sorted board, including equal-time groups.
export function boardClock(scores:{ms:number}[]){
  const close=new Set<number>();
  for(let i=1;i<scores.length;i++){
    const a=scores[i-1].ms,b=scores[i].ms;
    if(b>a&&b-a<10){close.add(a);close.add(b)}
  }
  return (ms:number,gap=0)=>close.has(ms)||gap%10!==0?thousandths(ms):sec(ms);
}

// On 951 the server breaks exact ties using a mixed, historical race count.
// Never invent new positions. Suppress only ambiguous ranks in this response.
export function tiedTimes(times:readonly number[]) {
  const seen=new Set<number>(), tied=new Set<number>();
  for (const ms of times) {
    if (seen.has(ms)) tied.add(ms);
    seen.add(ms);
  }
  return tied;
}

export function BoardRank({rank,tied,compact=false}:{rank:number;tied:boolean;compact?:boolean}) {
  if (tied) return <span className={compact?'sr-place':'soc-rank'} role="img" aria-label="Zeitgleich"
    title="Zeitgleich" style={compact?{color:'inherit'}:undefined}>=</span>;
  if (compact) return <span className="sr-place">{rank}</span>;
  return <b className="soc-rank">{rank===1 && <Crown size={19} aria-hidden/>}{rank}</b>;
}

type Scene = 'rivals' | 'crew' | 'standings' | 'identity' | 'chat';
type ScreenProps = {
  team?:boolean;
  className?:string;
  title:string;
  scene:Scene;
  back?:string;
  previous?:boolean;
  caption?:ReactNode;
  children:ReactNode;
};

export function Screen({title,scene,back='/',previous,caption,team,className,children}:ScreenProps) {
  const navigate=useNavigate();
  return <main className={'aero-page soc-scene soc-'+scene+(className?' '+className:'')}>
    <div className="aero-wrap soc">
      {scene==='chat'&&<img className="soc-brand" src="/street/wordmark.svg" alt="RUNNIT" width="840" height="216"/>}
      <header className="soc-head">
        <Link to={back} onClick={previous?event=>{event.preventDefault();navigate(-1);}:undefined} aria-label="Zurück" className="aero-glass"><ArrowLeft/></Link>
        {team&&<span className="soc-team-emblem" aria-hidden="true"/>}
        <div>
          <h1 className="aero-title">{title}</h1>
          {caption&&<div className="soc-caption">{caption}</div>}
        </div>
      </header>
      {children}
    </div>
  </main>;
}

export function Tabs({options,current,set}:{options:string[],current:string,set:(label:string)=>void}) {
  return <div className="soc-tabs aero-glass">{options.map(o=><button type="button" key={o} aria-pressed={o===current} onClick={()=>set(o)}>{o}</button>)}</div>;
}
