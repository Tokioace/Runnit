import type { ReactNode } from 'react';
import { sec } from './shared';

export default function FormGraph({form,caption}:{form:number[],caption?:ReactNode}) {
  if(!form.length) return <p>In diesem Zeitraum gibt es keine Zeiten über diese Distanz.</p>;
  const slow=Math.max(...form),fast=Math.min(...form);
  const span=slow-fast||1;
  const points=form.map((ms,i)=>[form.length===1 ? 150 : 8+284*i/(form.length-1), 82-72*(slow-ms)/span]);
  return <figure className="soc-form">
    <figcaption>{caption??<>{form.length} {form.length===1?'Lauf':'Läufe'} · Bestzeit <strong>{sec(fast)}</strong></>}</figcaption>
    <svg viewBox="0 0 300 96" role="img" aria-label={'Zeiten in chronologischer Reihenfolge: '+form.map(sec).join(', ')}>
      <defs><linearGradient id="soc-form-fill" x2="0" y2="1">
        <stop stopColor="#d0ff00" stopOpacity=".6"/><stop offset="1" stopColor="#82ff00" stopOpacity=".03"/>
      </linearGradient></defs>
      {points.length>1&&<>
        <polygon points={'8,96 '+points.join(' ')+' 292,96'} fill="url(#soc-form-fill)"/>
        <polyline points={points.join(' ')} stroke="var(--aero-lime)" strokeWidth="3" fill="none"/>
      </>}
      {points.map(([x,y],i)=><circle cx={x} cy={y} key={i} r="4" fill="white" stroke="var(--aero-lime)" strokeWidth="2"><title>{sec(form[i])}</title></circle>)}
    </svg>
    {!caption&&<details><summary>Alle Zeiten anzeigen</summary><ol>{form.map((ms,i)=><li key={i}>{sec(ms)}</li>)}</ol></details>}
  </figure>;
}
