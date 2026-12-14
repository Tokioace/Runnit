import {useEffect, useRef, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {Copy, Ticket} from 'lucide-react';

// Capacitor's local origin is not a shareable website. Only the retired-on-
// withdrawal public UUID crosses devices. A code is never an access grant.
export function CopyCourseCode({id,session}:{id:string;session:AbortSignal}){
  const [state,setState]=useState<'idle'|'busy'|'copied'|'manual'>('idle');
  const mounted=useRef(false);
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;};
  },[]);
  async function copy(){
    if(state==='busy'||session.aborted||document.visibilityState!=='visible')return;
    setState('busy');
    try{
      await navigator.clipboard.writeText(id);
      if(mounted.current&&!session.aborted)setState('copied');
    }catch{
      if(mounted.current&&!session.aborted)setState('manual');
    }
  }
  return <>
    <button type="button" className="aero-button" disabled={state==='busy'} onClick={copy}>
      <Copy size={18}/> Streckencode kopieren
    </button>
    {state==='manual'&&<textarea rows={2} className="rt-code" aria-label="Streckencode zum Kopieren" readOnly
      value={id} onFocus={e=>e.currentTarget.select()}/>}
    {(state==='copied'||state==='manual')&&<p role="status">
      {state==='copied'?'Code kopiert.':'Markiere und kopiere den Code.'} Mitglieder können ihn in den Community-Strecken eingeben.
    </p>}
  </>;
}

export function OpenCourseCode({session}:{session:AbortSignal}){
  const navigate=useNavigate();
  const [error,warn]=useState(false);
  return <details className="rt-invite">
    <summary><Ticket size={18}/> Streckencode eingeben</summary>
    <form onSubmit={event=>{
      event.preventDefault();
      if(session.aborted||document.visibilityState!=='visible')return;
      const input=event.currentTarget.elements.namedItem('code') as HTMLTextAreaElement;
      const id=input.value.trim().toLowerCase();
      if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)){
        warn(true);
        return;
      }
      input.value='';
      navigate('/routes?id=shared-'+id);
    }}>
      <textarea rows={2} className="rt-code" name="code" aria-label="Streckencode" autoComplete="off" autoCapitalize="none"
        spellCheck={false} maxLength={80} placeholder="Code hier einfügen" onChange={()=>warn(false)}/>
      {error&&<p role="alert">Prüfe den vollständigen Code mit Bindestrichen.</p>}
      <button type="submit" className="aero-button">Strecke öffnen</button>
    </form>
  </details>;
}
