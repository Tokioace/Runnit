import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Activity, Flame, Medal, MessageCircle, Swords, Trophy } from 'lucide-react';
import { SPRINT_DISTANCES } from '../../lib/sprintDistance';
import RunnerAvatar from '../motion/Runner';
import { Badge, Login, Screen, Tabs, distanceLabels, sec, stamp, useSocial, type Account, type Person, type Result } from './shared';
import DnaRadar, { type Comparison } from './DnaRadar';

type Award = {id:string,name:string,description:string,earned:boolean,xp:number};
type Runner = Person & {
  private?:boolean, listed:boolean, city:string, country:string, level:number, xp:number,
  dna:{speed:number|null,acceleration:number|null,endurance:number|null,spread:number|null,wins:number,duels:number,streak:number},
  records:Record<number,number>, h2h:{wins:number,losses:number,n:number}, distance:number, form:number[],
  medals:Award[], recent:(Result & {eligible:boolean,routeId?:string})[], comparison:Comparison,
};
const number = (value:number|null, unit:string, factor=1) => value===null ? 'Offen' : `${(value*factor).toLocaleString('de-DE',{maximumFractionDigits:2})} ${unit}`;
const modes:Record<string,string> = {duel:'1v1',solo:'Solo',ghost:'Ghost',route:'Street Route'};

export default function CommunityProfile({userId}:Account) {
  const {id}=useParams();
  return userId ? <Profile key={userId+id} id={id||userId} me={userId}/> : <Login/>;
}
function Profile({id,me}:{id:string,me:string}) {
  const [tab,setTab]=useState('Runner DNA');
  const [distance,setDistance]=useState(60);
  const {value:p,status,act,busy,setFeedback}=useSocial<Runner>('profile',{id,distance},15000);
  const own=id===me;
  return <Screen title={own?'Deine Runner DNA':'Runner-Profil'} back={own?'/profile':'/leaderboard'}>
    {status}
    {!p&&!status&&<p role="status">Profil wird geladen …</p>}
    {p&&<>
      <section className={'soc-hero aero-glass'+(p.level>=3?' soc-award-rim':'')}>
        <div className="soc-profile-head">{own?<RunnerAvatar userId={me} head className="soc-avatar"/>:<Badge name={p.name}/>}<div>
          <h2 className="aero-title">{p.name}</h2>
          <p>{p.private?'Privates Profil':[p.city,p.country].filter(Boolean).join(', ') || (own&&!p.listed?'Nur für dich sichtbar':'Street Runner')}</p>
        </div></div>
        {own?<Link to="/rivals?tab=privacy" className="aero-button">Freigaben verwalten</Link>:<div className="soc-tools">
          <Link className="aero-cta" to={'/rivals?duel&to='+encodeURIComponent(id)}><Swords size={19}/> Herausfordern</Link>
          <Link className="aero-button" to={'/rivals?to='+encodeURIComponent(id)}><MessageCircle size={19}/> Chat</Link>
          <button disabled={busy} className="soc-plain" onClick={()=>{
            if(confirm(p.name+' blockieren? Gemeinsame Chats werden getrennt.')) act('block',{id},()=>setFeedback('Runner blockiert.'));
          }}>Blockieren</button>
        </div>}
      </section>
      {!p.private&&<>
        <Tabs options={['Runner DNA','Verlauf','Belohnungen']} current={tab} set={setTab}/>
        {tab==='Runner DNA'&&<>
          <section className="aero-glass">
            <h2><Activity size={21}/> Aktuelle Form</h2>
            <Tabs options={distanceLabels} current={distance+' m'} set={t=>setDistance(parseInt(t))}/>
            <FormGraph form={p.form}/>
            <p className="soc-note">Bis zu zehn {own?'gespeicherte':'freigegebene'} Zeiten über {distance} m in den letzten 28 Tagen. Eine kürzere Zeit ist schneller.</p>
          </section>
          <DnaRadar comparison={p.comparison}/>
          <section className="aero-glass"><h2>Leistungsprofil</h2>
            <dl className="soc-metrics"><div><dt>Tempo</dt><dd>{number(p.dna.speed,'km/h',3.6)}</dd></div>
              <div><dt>Beschleunigung</dt><dd>{number(p.dna.acceleration,'m/s²')}</dd></div>
              <div><dt>Konstanz</dt><dd>{number(p.dna.spread,'s',.001)}</dd></div>
              <div><dt>Längste Route</dt><dd>{number(p.dna.endurance,'km',.001)}</dd></div>
              <div><dt>Reaktion</dt><dd>Offen</dd></div>
              <div><dt>Duellsiege</dt><dd>{p.dna.duels?`${p.dna.wins}/${p.dna.duels}`:'Offen'}</dd></div>
            </dl>
            <p className="soc-note">Konstanz misst die Streuung ab drei Läufen. Für Reaktion fehlen bestätigte Messwerte.</p>
          </section>
          <section className="aero-glass"><h2><Trophy size={21}/> Bestzeiten</h2><dl className="soc-metrics">
            {[...SPRINT_DISTANCES,...(p.records[75]?[75]:[])].map(d=><div key={d}><dt>{d} m{d===75?' · Archiv':''}</dt><dd>{sec(p.records[d])}</dd></div>)}
          </dl></section>
          {!own&&<section className="aero-glass"><h2><Swords size={21}/> Direkte Duelle</h2>
            {p.h2h.n ? <p>{p.name} {p.h2h.wins} · {p.h2h.losses} Du<br/>{p.h2h.n} abgeschlossene Duelle{p.h2h.n>p.h2h.wins+p.h2h.losses?' inklusive Unentschieden':''}</p> : <p>Ihr habt noch kein gemeinsames Ergebnis.</p>}
            {p.dna.streak>0&&<p className="soc-line"><Flame size={18}/>{p.dna.streak} {p.dna.streak===1?'Sieg':'Siege'} in Folge</p>}
            <Link to={'/rivals?duel&to='+encodeURIComponent(id)} className="aero-cta">{p.h2h.n?'Revanche planen':'Rennen planen'}</Link>
          </section>}
        </>}
        {tab==='Verlauf'&&<section className="aero-glass"><h2>Letzte Läufe</h2>
          {!p.recent.length&&<p>Hier erscheinen deine abgeschlossenen Läufe.</p>}
          {p.recent.map(r=><div className="soc-line" key={r.id}>
            <div className="soc-grow"><b>{modes[r.mode]||'Sprint'} · {Math.round(r.distance)} m</b><small>{stamp(r.created)}{own&&!r.eligible?' · Persönlich':''}</small></div>
            <strong>{sec(r.ms)}</strong>
            {r.routeId&&<Link to={'/routes?id='+encodeURIComponent(r.routeId)} aria-label="Strecke ansehen">›</Link>}
          </div>)}
          {own&&<Link className="aero-button" to="/stats">Laufstatistik öffnen</Link>}
        </section>}
        {tab==='Belohnungen'&&<section className="aero-glass">
          <h2><Medal size={22}/> Level {p.level}</h2>
          <p>{p.xp} XP gesamt · {100-p.xp%100} XP bis Level {p.level+1}</p>
          <progress aria-label="XP bis zum nächsten Level" max={100} value={p.xp%100}/>
          <p className="soc-note">Jede Medaille vergibt ihre XP einmal. Deine Wettkampfwertung bleibt unabhängig.</p>
          {p.medals.map(a=><div key={a.id} className={'soc-line'+(a.earned?' soc-earned':'')}>
            <Medal size={23}/><div className="soc-grow"><b>{a.name}</b><small>{a.description}</small></div>
            <small>{a.earned?'+':'Noch offen · '}{a.xp} XP</small>
          </div>)}
          {p.level>=3&&<p className="soc-award-rim">Cyan-Profilrahmen freigeschaltet</p>}
        </section>}
      </>}
    </>}
  </Screen>;
}
function FormGraph({form}:{form:number[]}) {
  if(!form.length) return <p>In diesem Zeitraum gibt es keine Zeiten über diese Distanz.</p>;
  const slow=Math.max(...form),fast=Math.min(...form);
  const span=slow-fast||1;
  return <div className="soc-form" aria-label={'Zeiten in chronologischer Reihenfolge: '+form.map(sec).join(', ')} role="img">
    {form.map((ms,i)=><div key={i} style={{'--soc-bar-height':(32+68*(slow-ms)/span)+'%'} as React.CSSProperties}
      title={sec(ms)}><span/><small>{sec(ms)}</small></div>)}
  </div>;
}
