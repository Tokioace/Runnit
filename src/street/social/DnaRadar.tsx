import { useId, useState, type ReactNode } from 'react';
import { Dna, Gauge, Zap, Timer, Mountain, Activity, Swords, CircleHelp } from 'lucide-react';
import './dna.css';

const axes = [
  {key:'speed',name:'Tempo',label:'Tempo',icon:Gauge,factor:3.6,unit:'km/h'},
  {key:'acceleration',name:'Antritt',label:'Beschleunigung',icon:Zap,factor:1,unit:'m/s²'},
  {key:'reaction',name:'Reaktion',label:'Reaktion',icon:Timer,factor:.001,unit:'s'},
  {key:'endurance',name:'Ausdauer',label:'Ausdauer',icon:Mountain,factor:.001,unit:'km'},
  {key:'consistency',name:'Konstanz',label:'Zeitstreuung',icon:Activity,factor:.001,unit:'s'},
  {key:'competition',name:'Duell',label:'Siegquote',icon:Swords,factor:100,unit:'%'},
] as const;

type Axis = typeof axes[number];
type Metrics = Record<Axis['key'],number|null>;
export type Comparison = {current:Metrics,baseline:Metrics,viewer?:Metrics};

function label(n:number|null,axis:Axis) {
  return n===null?'Keine Messung':(n*axis.factor).toLocaleString('de-DE',{maximumFractionDigits:2})+' '+axis.unit;
}
function strength(value:number|null,axis:Axis['key']) {
  if(value===null) return null;
  // Consistency and reaction are durations, where smaller values are better.
  return axis==='consistency'||axis==='reaction'?1/Math.max(1,value):value;
}

// Compare the values at display precision. Never declare a lead when the
// visible numbers agree, or when either measurement is missing.
function advantage(mine:number|null,theirs:number|null,axis:Axis){
  if(mine===null||theirs===null)return 'Vergleich offen';
  if(label(mine,axis)===label(theirs,axis))return 'Gleichauf';
  const lower=axis.key==='consistency'||axis.key==='reaction';
  return ((mine<theirs)===lower)?'Du liegst vorn':'Du liegst zurück';
}

// From top left, clockwise. The two columns of controls sit on the
// extensions of their axes and never cover a data point.
function point(i:number,radius:number) {
  const angle=(i-2)*Math.PI/3;
  return [Math.cos(angle)*radius,Math.sin(angle)*radius];
}
type RadarProps={privateHistory?:boolean,comparison?:Comparison,children:ReactNode,rival?:{name:string,versus:boolean,toggle:()=>void}};
export default function DnaRadar({comparison:source,children,rival,privateHistory}:RadarProps) {
  const versus=rival?.versus;
  // Never label a previous period as the viewer if comparison data is missing.
  const comparison=versus ? source?.viewer && {current:source.current,baseline:source.viewer} : source;
  const [selected,select]=useState(0);
  const [explain,toggle]=useState(false);
  const id=useId();
  const axis=axes[selected];
  const empty=comparison&&axes.every(({key})=>comparison.current[key]===null&&comparison.baseline[key]===null);
  const unpaired=versus&&comparison&&axes.every(({key})=>comparison.current[key]===null||comparison.baseline[key]===null);
  const plot=(period:'current'|'baseline')=>!comparison?[]:axes.map(({key},i)=>{
    const value=strength(comparison[period][key],key);
    if(value===null || (versus && (comparison.current[key]===null || comparison.baseline[key]===null))) return null;
    const reference=Math.max(strength(comparison.current[key],key)??0,strength(comparison.baseline[key],key)??0);
    return point(i,reference?84*value/reference:0);
  });
  return <section className="aero-glass soc-radar" aria-busy={!source} data-versus={versus}>
    <div className="soc-lens">{rival?<button className="soc-vs-toggle" type="button" onClick={rival.toggle}
      aria-label={'Mit '+rival.name+' vergleichen'} aria-pressed={versus}>
      <Swords size={19}/>Mit mir<span aria-hidden="true"/>
    </button>:<h2><Dna size={22}/>DNA-Vergleich</h2>}{children}</div>
    <div className="soc-orbit" role="group" aria-label="DNA-Messwerte">
      <svg viewBox="-116 -116 232 232" aria-hidden="true">
        <defs>
          <radialGradient gradientUnits="userSpaceOnUse" cx="0" cy="0" r="84" id={id+'-fill'}>
            <stop stopColor="#d1ff0b" stopOpacity=".04"/>
            <stop offset="1" stopColor="#c0ff00" stopOpacity=".44"/>
          </radialGradient>
        </defs>
        <g className="soc-graduations">
          <circle r="102" pathLength="300" strokeDasharray=".6 1.9" strokeWidth="5"/>
          <circle r="104" pathLength="300" strokeDasharray="1 9" strokeWidth="10"/>
          <circle r="111" pathLength="300" strokeDasharray="17 33" strokeWidth="2"/>
          {[21,42,63,84,95].map(r=><circle key={r} r={r}/>)}
        </g>
        {axes.map(({key},i)=>{
          const [x,y]=point(i,99);
          return <g key={key} className="soc-spoke" data-active={i===selected}>
            <path d={'M0 0 L'+x+' '+y+' H'+(x<0?-116:116)}/>
            <circle cx={x} cy={y} r={3.5}/>
          </g>;
        })}
        {(['current','baseline'] as const).map(period=>{
          const points=plot(period);
          return <g className={'soc-radar-'+period} key={period}>{points.map((p,i)=>{
            if(!p) return null;
            const next=points[(i+1)%points.length];
            return <g key={axes[i].key}>
              {next&&<>
                {period==='current'&&<polygon points={'0,0 '+p+' '+next} fill={'url(#'+id+'-fill)'}/>}
                <line x1={p[0]} y1={p[1]} x2={next[0]} y2={next[1]}/>
              </>}
              <path d={'M0 0 L'+p.join(' ')}/>
              <circle cx={p[0]} cy={p[1]} r={i===selected?6:4}/>
            </g>;
          })}</g>;
        })}
      </svg>
      {!comparison?<span role="status" className="soc-no-data">{source?'Nicht verfügbar':'Lädt …'}</span>:(empty||unpaired)&&
        <span className="soc-no-data"><Dna size={24}/>{versus?'Vergleich offen':'Noch keine Wertung'}</span>}
      {axes.map((a,i)=>{
        const Icon=a.icon;
        const current=comparison?.current[a.key];
        return <button type="button" key={a.key} aria-pressed={i===selected}
          aria-label={a.name===a.label?a.label:a.name+' · '+a.label} aria-describedby={id+'-'+a.key}
          onClick={()=>select(i)}>
          <span><Icon size={14} aria-hidden="true"/>{a.name}</span>
          <strong id={id+'-'+a.key}>{!comparison?'–':current==null?'Offen':label(current,a)}</strong>
        </button>;
      })}
    </div>
    <div className="soc-dna-legend">
      <dl aria-live="polite" aria-atomic="true">
        <div><dt><span className="sr-only">{axis.label} · </span>{versus?rival.name:'Letzte 28 Tage'}</dt>
          <dd>{comparison?label(comparison.current[axis.key],axis):'–'}</dd></div>
        <div><dt>{versus?'Du':'28 Tage davor'}</dt><dd>{comparison?label(comparison.baseline[axis.key],axis):'–'}</dd></div>
      </dl>
      <button type="button" aria-label="So liest du den Vergleich" aria-expanded={explain}
        aria-controls={id+'-info'} onClick={()=>toggle(!explain)}><CircleHelp size={22}/></button>
    </div>
    {versus&&<p className="soc-vs-period" aria-live="polite">
      <span>{axis.label} · 28 Tage</span>
      {comparison&&<strong>{advantage(comparison.baseline[axis.key],comparison.current[axis.key],axis)}</strong>}
    </p>}
    <div id={id+'-info'} className="soc-note" hidden={!explain}>
      <p>{versus?'Die Felder am Rand zeigen die Werte von '+rival.name+'. Wähle einen Wert für den direkten Vergleich. Das Netz zeigt nur Achsen mit zwei Messungen. Private Routen sind ausgenommen.':'Wähle einen Wert, um die letzten 28 Tage mit den 28 Tagen davor zu vergleichen.'}
      {' '}{privateHistory?'Es zählen deine abgeschlossenen Läufe im geladenen Verlauf.':'Es zählen freigegebene Wettkampfwerte.'} Der stärkere Wert liegt außen. Bei Reaktion und Zeitstreuung ist der kleinere Wert besser.</p>
      <p>Tempo, Antritt und Konstanz beziehen sich auf die gewählte Distanz. Konstanz zeigt die Zeitstreuung ab drei Läufen.
      {privateHistory?'Reaktion und Ausdauer liegen für diese Sprints nicht vor. Duell zeigt die Siegquote über alle Distanzen.':'Ausdauer zeigt die längste Strecke, Duell die Siegquote über alle Distanzen.'} Ohne Messung bleibt der Wert offen.</p>
    </div>
  </section>;
}
