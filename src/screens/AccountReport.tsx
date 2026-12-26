import { useLayoutEffect, useRef, useState } from 'react';
import { Flag } from 'lucide-react';
import type { RivalReportReason } from '../db/rivalReporting';
import '../styles/accountReport.css';

type Props={text:string;crew?:boolean;group?:{name:string;at:string};busy?:boolean;cancel:()=>void;submit:(reason:RivalReportReason)=>void};
export default function AccountReport({text,crew=false,group,busy=false,cancel,submit}:Props){
  const [reason,select]=useState<RivalReportReason|''>('');
  const section=useRef<HTMLElement>(null);
  const grouped=!!group;
  useLayoutEffect(()=>{
    if((!crew && !grouped) || !section.current)return;
    section.current.focus({preventScroll:true});
    section.current.scrollIntoView({block:'start'});
  },[crew,grouped]);
  return <section className="aero-glass ar-report" ref={section} tabIndex={-1}>
    <h2><Flag size={21} aria-hidden/> {crew?'Crew-Namen melden':'Nachricht melden'}</h2>
    {group&&<div className="ar-author"><bdi>{group.name}</bdi>
      <time dateTime={group.at}>{new Date(group.at).toLocaleString('de-DE')}</time></div>}
    <blockquote className="soc-text" dir="auto">{text}</blockquote>
    <label>Meldegrund
      <select aria-label="Meldegrund" value={reason} onChange={event=>select(event.target.value as RivalReportReason|'')}>
        <option value="" disabled>Bitte auswählen</option>
        <option value="spam">Spam oder Betrug</option>
        <option value="abuse">Belästigung oder Beleidigung</option>
        <option value="threat">Bedrohung</option>
        <option value="other">Sonstiges</option>
      </select>
    </label>
    <p>Die Moderation erhält {crew?'den Crew-Namen':'diese Nachricht'}, den Grund und eure Kontokennungen. Die Meldung wird für bis zu 30 Tage zur Prüfung gespeichert.</p>
    {crew?<p>Du sperrst die Leitung und verlässt ihre Crews. Euer direkter Chat wird für euch beide gelöscht. Duelle und Ranglisten bleiben sichtbar.</p>:
      group?<p>Du sperrst den Absender. Ihr könnt dadurch die Crew-Mitgliedschaft verlieren. Euer direkter Chat wird für euch beide gelöscht.</p>:
      <p>Du sperrst den Kontakt. Der Chat wird für euch beide gelöscht. Duelle und Ranglisten bleiben sichtbar. Gemeinsame Crew-Zugänge können enden.</p>}
    <div className="soc-tools">
      <button className="aero-button" onClick={cancel}>Abbrechen</button>
      <button className="aero-cta" disabled={busy||!reason} onClick={()=>{if(!busy&&reason) submit(reason);}}>Melden und sperren</button>
    </div>
  </section>;
}
