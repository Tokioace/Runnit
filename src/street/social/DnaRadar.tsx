import { useState, type ReactNode } from 'react';
import { Dna, Gauge, Zap, Timer, Mountain, Activity, Swords } from 'lucide-react';

const icons = [Gauge,Zap,Timer,Mountain,Activity,Swords];
const short=['Tempo','Antritt','Reaktion','Ausdauer','Konstanz','Duell'];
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
const label = (n:number|null,axis:typeof axes[number],brief=false) => n===null?'Keine Messung':`${(n*axis.factor).toLocaleString('de-DE',{maximumFractionDigits:2})} ${brief?axis.unit.split(' ')[0]:axis.unit}`;
function strength(value:number|null,axis:Key) {
  if(value===null) return null;
  // Consistency and reaction are durations, where smaller values are better.
  return axis==='consistency'||axis==='reaction'?1/Math.max(1,value):value;
}

export default function DnaRadar({comparison,children}:{comparison?:Comparison,children:ReactNode}) {
  const [selected,select]=useState<Key>('speed');
  const axis=axes.find(a=>a.key===selected)!;
  const empty=comparison&&axes.every(({key})=>comparison.current[key]===null&&comparison.baseline[key]===null);
  const plot=(period:keyof Comparison)=>!comparison?[]:axes.map(({key},i)=>{
    const value=strength(comparison[period][key],key);
    if(value===null) return null;
    const reference=Math.max(strength(comparison.current[key],key)??0,strength(comparison.baseline[key],key)??0);
    return point(i,reference?value/reference:0);
  });
  return <section className="aero-glass soc-radar">
    <div className="soc-lens"><h2><Dna size={23}/>DNA-Vergleich</h2>{children}</div>
    <div className="soc-orbit" role="group" aria-label="DNA-Messwerte">
      <svg viewBox="0 0 320 222" aria-hidden="true">
        <g className="soc-graduations">
          <circle cx="160" cy="111" r="95" pathLength="300" strokeDasharray=".6 1.9" strokeWidth="5"/>
          <circle cx="160" cy="111" r="98" pathLength="300" strokeDasharray="1 9" strokeWidth="9"/>
          <circle cx="160" cy="111" r="104" pathLength="300" strokeDasharray="17 33" strokeWidth="2"/>
        </g>
        {[.2,.4,.6,.8,1,1.14].map(r=><circle key={r} cx={160} cy={111} r={80*r} className="soc-radar-grid"/>)}
        {axes.map(({key},i)=>{
          const [x,y]=point(i,1.2);
          return <g key={key} className={key===selected?'soc-radar-active':undefined}>
            <line x1="160" y1="111" x2={x} y2={y} className="soc-radar-grid"/>
            <path d={'M'+x+' '+y+' L'+point(i,1.43).join(' ')} className="soc-radar-spoke"/>
            <circle cx={x} cy={y} r={2.8} fill="white"/>
          </g>;
        })}
        {(['baseline','current'] as const).map(period=>{
          const points=plot(period);
          return <g className={'soc-radar-'+period} key={period}>{points.map((p,i)=>{
            if(!p) return null;
            const next=points[(i+1)%points.length];
            return <g key={axes[i].key}>{next&&<>
              <polygon points={'160,111 '+p+' '+next} fill="currentColor" fillOpacity=".2"/>
              <line x1={p[0]} y1={p[1]} x2={next[0]} y2={next[1]}/>
            </>}
              <line className="soc-stem" x1="160" y1="111" x2={p[0]} y2={p[1]}/>
              <circle cx={p[0]} cy={p[1]} r={axes[i].key===selected?5:3}/></g>;
          })}</g>;
        })}
      </svg>
      {!comparison?<span role="status" className="soc-no-data">Lädt …</span>:empty&&
        <span className="soc-no-data"><Dna size={30}/>Noch keine<br/>Wertung</span>}
      {axes.map((a,i)=>{
        const Icon=icons[i];
        const current=comparison?.current[a.key];
        return <button type="button" key={a.key} aria-pressed={a.key===selected} aria-label={a.label===short[i]?a.label:short[i]+' · '+a.label}
          onClick={()=>select(a.key)}>
          <span><Icon size={14} aria-hidden="true"/>{short[i]}</span>
          {current==null?<i>{empty?'–':'Offen'}</i>:<strong>{label(current,a,true)}</strong>}
        </button>;
      })}
    </div>
    <dl className="soc-metrics" aria-live="polite">
      <div><dt><i className="soc-key-current"/>Letzte 28 Tage</dt><dd>{comparison?label(comparison.current[selected],axis):'–'}</dd></div>
      <div><dt><i className="soc-key-baseline"/>Zeitraum davor</dt><dd>{comparison?label(comparison.baseline[selected],axis):'–'}</dd></div>
    </dl>
    <details><summary>So liest du den Vergleich</summary>
      <p className="soc-note">Antritt zeigt die Beschleunigung, Duell den Anteil der Siege. Offene Werte sind noch nicht messbar. Freigegebene Wettkampfwerte der letzten 28 Tage und der 28 Tage davor. Jeder Strahl nutzt den stärkeren Wert der beiden Zeiträume als Maßstab. Ohne Messung bleibt der Strahl leer.</p>
    </details>
  </section>;
}
