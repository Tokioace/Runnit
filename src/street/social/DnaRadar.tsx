import { useState } from 'react';

const axes = [
  {key:'speed',label:'Tempo',factor:3.6,unit:'km/h'},
  {key:'acceleration',label:'Beschleunigung',factor:1,unit:'m/s²'},
  {key:'reaction',label:'Reaktion',factor:.001,unit:'s'},
  {key:'endurance',label:'Ausdauer',factor:.001,unit:'km'},
  {key:'consistency',label:'Konstanz',factor:.001,unit:'s Streuung'},
  {key:'competition',label:'Wettkampf',factor:100,unit:'% Siege'},
] as const;

type Key = typeof axes[number]['key'];
type Metrics = Record<Key,number|null>;
export type Comparison = {current:Metrics,baseline:Metrics};

const angle = (axis:number) => (axis*Math.PI/3)-Math.PI/2;
const point = (axis:number,ratio:number) => [160+Math.cos(angle(axis))*80*ratio,111+Math.sin(angle(axis))*80*ratio];
const label = (n:number|null,axis:typeof axes[number]) => n===null?'Keine Messung':`${(n*axis.factor).toLocaleString('de-DE',{maximumFractionDigits:2})} ${axis.unit}`;
function strength(value:number|null,axis:Key) {
  if(value===null) return null;
  // Consistency and reaction are durations, where smaller values are better.
  return axis==='consistency'||axis==='reaction'?1/Math.max(1,value):value;
}

export default function DnaRadar({comparison}:{comparison:Comparison}) {
  const [selected,select]=useState<Key>('speed');
  const axis=axes.find(a=>a.key===selected)!;
  const plot=(period:keyof Comparison)=>axes.map(({key},i)=>{
    const value=strength(comparison[period][key],key);
    if(value===null) return null;
    const reference=Math.max(strength(comparison.current[key],key)??0,strength(comparison.baseline[key],key)??0);
    return point(i,reference?value/reference:0);
  });
  return <section className="aero-glass soc-radar">
    <h2>DNA-Vergleich</h2>
    <p className="soc-note">Freigegebene Messwerte der letzten 28 Tage und der 28 Tage davor. Jeder Strahl nutzt den stärkeren Wert der beiden Zeiträume als Maßstab.</p>
    <svg viewBox="0 0 320 222" aria-hidden="true">
      {[.25,.5,.75,1].map(r=><polygon key={r} points={axes.map((_,i)=>point(i,r).join(',')).join(' ')} className="soc-radar-grid"/>)}
      {axes.map(({key,label},i)=>{
        const [x,y]=point(i,1);
        const [labelX,labelY]=point(i,1.22);
        return <g key={key} className={key===selected?'soc-radar-active':undefined}>
          <line x1="160" y1="111" x2={x} y2={y} className="soc-radar-grid"/>
          <text x={labelX} y={labelY} dominantBaseline="middle" textAnchor={i===0||i===3?'middle':i<3?'start':'end'}>{label}</text>
        </g>;
      })}
      {(['baseline','current'] as const).map(period=>{
        const points=plot(period);
        return <g className={'soc-radar-'+period} key={period}>{points.map((p,i)=>{
          if(!p) return null;
          const next=points[(i+1)%points.length];
          return <g key={axes[i].key}>{next&&<line x1={p[0]} y1={p[1]} x2={next[0]} y2={next[1]}/>}
            <circle cx={p[0]} cy={p[1]} r={axes[i].key===selected?5:3}/></g>;
        })}</g>;
      })}
    </svg>
    <div className="soc-tabs aero-glass" aria-label="DNA-Messwerte">
      {axes.map(a=><button type="button" key={a.key} aria-pressed={a.key===selected} onClick={()=>select(a.key)}>{a.label}</button>)}
    </div>
    <dl className="soc-metrics" aria-live="polite">
      <div><dt><i className="soc-key-current"/>Letzte 28 Tage</dt><dd>{label(comparison.current[selected],axis)}</dd></div>
      <div><dt><i className="soc-key-baseline"/>Zeitraum davor</dt><dd>{label(comparison.baseline[selected],axis)}</dd></div>
    </dl>
  </section>;
}
