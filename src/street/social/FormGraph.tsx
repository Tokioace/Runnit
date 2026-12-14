import { useId, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatRaceTime as sec } from '../../lib/runnerHistory';

// Keep profile links and the history summary free of nested controls. Reset
// the detailed selection only when the sequence actually changes on refresh.
export default function FormGraph({form,caption}:{form:number[],caption?:ReactNode}) {
  if(!form.length||!form.every(ms=>Number.isSafeInteger(ms)&&ms>0))
    return <p>In diesem Zeitraum gibt es keine Zeiten über diese Distanz.</p>;
  return <Trace key={form.join(',')} form={form} caption={caption}/>;
}

function Trace({form,caption}:{form:number[],caption?:ReactNode}) {
  const gradient=useId();
  const [index,select]=useState(form.length-1);
  const slow=Math.max(...form),fast=Math.min(...form);
  // A 1 ms difference must not look like a sprint from the bottom to
  // the top of the plot. A minimum display span affects only geometry.
  const span=Math.max(slow-fast,fast*.01);
  const mid=(fast+slow)/2;
  const points=form.map((ms,i)=>[form.length===1 ? 150 : 8+284*i/(form.length-1), 48+72*(ms-mid)/span]);
  const interactive=caption===undefined&&form.length>1;
  const [x,y]=points[index];
  // Show stored precision consistently if two otherwise identical labels
  // can refer to distinct samples. Keep compact summaries in centiseconds.
  const precise=caption===undefined && form.some(ms=>ms%10!==0);
  const time=(ms:number)=>precise?(ms/1000).toFixed(3).replace('.',',')+' s':sec(ms);
  const current=form[index];
  const delta=index>0?current-form[index-1]:0;
  const gap=Math.abs(delta);
  const margin=gap%10===0?sec(gap):gap+' ms';
  const difference=index===0?'Erster Lauf im Diagramm':delta===0?'Gleich schnell wie zuvor':
    margin+(delta<0?' schneller':' langsamer')+' als zuvor';
  const label='Lauf '+(index+1)+' von '+form.length;
  return <figure className="soc-form" data-explore={interactive||undefined}>
    <figcaption>{caption??<>{form.length} {form.length===1?'Lauf':'Läufe'} · Bestzeit <strong>{time(fast)}</strong></>}</figcaption>
    <div className="soc-plot">
      <svg viewBox="0 0 300 96" role="img" aria-label={'Zeiten in chronologischer Reihenfolge: '+form.map(time).join(', ')}>
        <defs><linearGradient id={gradient} x2="0" y2="1">
          <stop stopColor="#d0ff00" stopOpacity=".6"/><stop offset="1" stopColor="#82ff00" stopOpacity=".03"/>
        </linearGradient></defs>
        {points.length>1&&<>
          <polygon points={'8,96 '+points.join(' ')+' 292,96'} fill={'url(#'+gradient+')'}/>
          <polyline points={points.join(' ')} stroke="var(--aero-lime)" strokeWidth="3" fill="none"/>
        </>}
        {interactive&&<path d={'M'+x+' 0V96'} stroke="#a3faff" strokeWidth="1.5" strokeDasharray="4 3"/>}
        {points.map(([cx,cy],i)=><circle cx={cx} cy={cy} key={i} r="4" fill="white" stroke="var(--aero-lime)" strokeWidth="2"><title>{time(form[i])}</title></circle>)}
        {interactive&&<circle cx={x} cy={y} r="6.5" stroke="white" strokeWidth="2.5" fill="#009ef9"/>}
      </svg>
      {interactive&&<input type="range" min={1} max={form.length} step={1} value={index+1}
        aria-label="Lauf im Diagramm" aria-valuetext={label+', '+time(current)+', '+difference}
        onChange={event=>select(event.currentTarget.valueAsNumber-1)}/>}
    </div>
    {interactive&&<div className="soc-lap">
      <button type="button" className="aero-glass" disabled={index===0} aria-label="Vorheriger Lauf"
        onClick={()=>select(index-1)}><ChevronLeft aria-hidden/></button>
      <div aria-live="polite" aria-atomic="true">
        <span>{label} <strong>{time(current)}</strong></span>
        <small>{difference}</small>
      </div>
      <button type="button" className="aero-glass" disabled={index===form.length-1} aria-label="Nächster Lauf"
        onClick={()=>select(index+1)}><ChevronRight aria-hidden/></button>
    </div>}
    {!caption&&<details><summary>Alle Zeiten anzeigen</summary><ol>{form.map((ms,i)=><li key={i}>{time(ms)}</li>)}</ol></details>}
  </figure>;
}
