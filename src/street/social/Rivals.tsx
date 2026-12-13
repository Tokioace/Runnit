import { km } from '../courseUnits';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BellOff, CalendarClock, ChevronRight, Crown, Dna, LockKeyhole, Mail as Envelope, MessageCircle, Plus, UserRoundPlus, UsersRound } from 'lucide-react';
import { Badge, Login, Screen, Tabs, eventPath, socialDistance, modeName, profilePath, noticeTime, stamp, planTime, useSocial,
  planClock,type Event,type Account,type Action,type Inbox,type Person,type Settings } from './shared';
import Chat from './Chat';
import RunnerLookup from './RunnerLookup';

const day=new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'2-digit'});
function Appointment({event:e}:{event:Event}) {
  const status=e.startUntil?planTime(e):e.agreed?'Privat vereinbart':e.voted?'Deine Stimme':'Offener Vorschlag';
  return <Link className="soc-line soc-appointment" to={eventPath(e)}
    data-choice={e.startUntil?'window':e.agreed?'agreed':e.voted?'voted':'open'}>
    <time dateTime={new Date(e.time).toISOString()}>
      <small>{day.format(e.time)}</small>
      <strong>{planClock(e)}</strong>
    </time>
    <div className="soc-grow">
      <b>{e.title}</b>
      <small>{modeName[e.mode]}{e.distance?' · '+e.distance+' m':''}</small>
      <small>{e.privateDuel&&<LockKeyhole size={13} aria-label="Privat"/>}
        {status}{e.muted&&<BellOff size={14} aria-label="Stummgeschaltet"/>}</small>
    </div>
    <ChevronRight size={18} aria-hidden />
  </Link>;
}

export default function Rivals({userId}:Account) {
  const [query]=useSearchParams();
  if(!userId) return <Login/>;
  const room=query.get('room');
  return room?<Chat key={JSON.stringify([userId,room,query.get('post')])} me={userId} room={room}/>:<Mail key={userId+query.toString()} me={userId}/>;
}
function Mail({me}:{me:string}) {
  const [query]=useSearchParams();
  const to=query.get('to');
  const duel=query.has('duel');
  const [tab,setTab]=useState(to?'Runner':query.get('tab')==='privacy'?'Privat':query.get('tab')==='crew'?'Crew':'Inbox');
  const [crew,setCrew]=useState('');
  const nav=useNavigate();
  const {value,status,act,busy,setFeedback}=useSocial<Inbox>('inbox',{},5000);
  // The last inbox can remain visible offline. Expire reminders on the
  // device even when the next server snapshot cannot be read.
  const [wake,expire]=useState(0);
  const now=Date.now();
  const events=value?.events.filter(e=>(e.startUntil??e.time)>now)??[];
  const next=value?.next && (value.next.startUntil??value.next.time)>now ? value.next : null;
  const deadline=Math.min(...events.map(e=>e.startUntil??e.time),next?.startUntil??next?.time??Infinity);
  useEffect(()=>{
    if(!Number.isFinite(deadline))return;
    const timer=window.setTimeout(()=>expire(n=>n+1),Math.min(2147483647,Math.max(0,deadline-Date.now()+1)));
    return ()=>window.clearTimeout(timer);
  },[deadline,wake]);
  const target=(id:string)=>{
    const params=new URLSearchParams(query);
    params.set('room',id);params.delete('to');
    return '/rivals?'+params;
  };
  const open=({id}:Person)=>nav(target(id));
  return <Screen title={tab==='Crew'?'Crew':'Rivals'} scene={tab==='Crew'?'crew':'rivals'}
    caption={<>
      <Link to={profilePath(me)}><Dna size={19}/>Meine DNA</Link>
      <Link to="/leaderboard"><Crown size={19}/>Ranglisten</Link>
    </>}>
    <Tabs options={['Inbox','Termine','Runner','Crew','Privat']} current={tab} set={setTab}/>
    {status}
    {!value&&!status&&<p role="status">Posteingang wird geladen …</p>}
    {value && tab==='Inbox'&&<>
      {query.has('route')&&<p>Chat wählen, um deine öffentliche Strecke zu teilen.</p>}
      {next&&<section className="aero-glass"><h2><CalendarClock size={20}/> {next.privateDuel?'Privates 1v1':'Nächster Termin'}</h2>
        <Link className="soc-line" to={eventPath(next)}>{next.title} · {planTime(next)}<ChevronRight/></Link>
      </section>}
      {value.notices.length>0&&<section className="aero-glass"><h2><Crown size={20}/> Rekordwechsel</h2>
        {value.notices.map(n=><div className="soc-takeover" key={n.id}>
          <Link className="soc-holder" to={profilePath(n.runner)}><Badge name={n.name}/><b>{n.name}</b></Link>
          <button disabled={busy} className="aero-button" onClick={()=>act('dismiss',{run:n.id})}>Gelesen</button>
          <Link className="soc-target" to={n.route?'/routes?id='+encodeURIComponent(n.route):'/leaderboard?distance='+n.distance+'&all=1'}>
            <span>{n.route?'Streckenrekord':'Rangliste'} · {km(n.distance)}</span>
            <strong>{noticeTime(n)}</strong><ChevronRight aria-hidden size={18}/>
          </Link>
        </div>)}
      </section>}
      {value.invites.length>0&&<section className="aero-glass"><h2><Envelope size={20}/>Einladungen</h2>
        {value.invites.map(r=><div key={r.id}>
          <p><b>{r.inviter}</b> · {r.direct?'Privater Chat':r.name}</p>
          <div className="soc-tools">
            <button disabled={busy} className="aero-cta" onClick={()=>act('accept',{room:r.id},()=>open(r))}>Annehmen</button>
            <button disabled={busy} className="aero-button" onClick={()=>act('leave',{room:r.id})}>Ablehnen</button>
          </div>
        </div>)}
      </section>}
      <section className="aero-glass soc-mail">
        <h2><MessageCircle size={21}/>Nachrichten</h2>
        {value.rooms.map(r=><Link className="soc-line" key={r.id} to={target(r.id)}>
          {r.direct?<Badge name={r.name}/>:<span className="soc-crew-badge"><UsersRound size={23}/></span>}
          <div className="soc-grow"><b>{r.name}</b>
            <small>{r.pending?'Anfrage gesendet':stamp(r.activity)}</small></div>
          {r.muted?<BellOff size={16}/>:!!value.settings.notices&&r.unread>0&&<strong>{r.unread} neu</strong>}<ChevronRight size={16}/>
        </Link>)}
        {!value.rooms.length&&<p>Noch keine Chats. Finde einen Runner über seinen Namen oder lade Freunde in deine Crew ein.</p>}
        <div className="soc-tools soc-pair">
          <button className="aero-cta" onClick={()=>setTab('Runner')}><Plus size={18}/> Chat starten</button>
          <button className="aero-button" onClick={()=>setTab('Crew')}><UsersRound size={18}/> Neue Crew</button>
        </div>
      </section></>}
    {tab==='Termine'&&value&&<section className="aero-glass">
      <h2><CalendarClock size={20}/> Geplante Läufe</h2>
      {!events.length&&<>
        <p>Rennanfragen und Crew-Termine erscheinen hier.</p>
        <button className="aero-cta" onClick={()=>setTab('Inbox')}><MessageCircle size={19}/> Im Chat planen</button>
      </>}
      {events.map(e=><Appointment key={e.id} event={e}/>)}
    </section>}
    {tab==='Runner'&&<section className="aero-glass">
      <h2><UserRoundPlus size={20}/>{duel?'Duell anfragen':'Runner finden'}</h2>
      {to?<Recipient id={to} duel={duel} distance={socialDistance(query)} busy={busy} request={()=>act('create',{peer:to},open)}/>
        :<RunnerLookup busy={busy}>{runner=><>
          <p>Nach der Annahme könnt ihr euch schreiben und Rennen planen.</p>
          <button className="aero-cta" disabled={busy} onClick={()=>act('create',{peer:runner.id},open)}>Chat anfragen oder öffnen</button>
        </>}</RunnerLookup>}
    </section>}
    {tab==='Crew'&&<section className="aero-glass">
      <h2><UsersRound size={22}/>Deine Crew gründen</h2><p>Plant Läufe im privaten Chat. Neue Mitglieder können auch frühere Nachrichten lesen.</p>
      <form className="soc-tools soc-compact" onSubmit={e=>{e.preventDefault();act('create',{title:crew},open)}}>
        <input required placeholder="Crew-Name" aria-label="Crew-Name" maxLength={48} value={crew} onChange={e=>setCrew(e.target.value)}/>
        <button className="aero-cta" disabled={busy}>Erstellen</button>
      </form>
      {value?.rooms.filter(r=>!r.direct).map(r=><Link className="soc-line" key={r.id} to={target(r.id)}><UsersRound size={18}/><b className="soc-grow">{r.name}</b><ChevronRight size={18}/></Link>)}
    </section>}
    {tab==='Privat'&&value&&<Preferences value={value} act={act} done={()=>setFeedback('Gespeichert.')}/>}
  </Screen>;
}
function Recipient({id,duel,distance,busy,request}:{id:string,duel:boolean,distance:number,busy:boolean,request:()=>void}) {
  const {value,status}=useSocial<Person>('profile',{id,distance});
  if(!value)return status||<p role="status">Runner wird geladen …</p>;
  return <>
    <Link to={profilePath(id)+'?distance='+distance} className="soc-line">
      <Badge name={value.name}/><b className="soc-grow">{value.name}</b>
      {duel&&<strong>1v1 · {distance} m</strong>}<ChevronRight size={18}/>
    </Link>
    <p>{duel?'Im privaten Chat schlagt ihr eine Startzeit vor. Die Rennanfrage sendest du dort separat.':'Nach der Annahme könnt ihr euch schreiben.'}</p>
    <button className="aero-cta" disabled={busy} onClick={request}>Chat anfragen oder öffnen</button>
  </>;
}
function Preferences({value,act,done}:{value:Inbox,act:Action,done:()=>void}) {
  const [prefs,setPrefs]=useState<Settings>(()=>({...value.settings,listed:!!value.settings.listed,notices:!!value.settings.notices,accepts:!!value.settings.accepts}));
  return <section className="aero-glass">
    <h2><LockKeyhole size={21}/>Freigaben</h2>
    {([['accepts','Chat- und Crew-Anfragen erlauben'],['notices','Hinweise im Posteingang'],['listed','Runner-Profil und Zeiten veröffentlichen']] as const)
      .map(([key,title])=><label key={key} className="soc-line"><input type="checkbox" checked={prefs[key]} onChange={e=>setPrefs({...prefs,[key]:e.target.checked})}/>{title}</label>)}
    <p className="soc-note">Die Freigabe zeigt Name, Zeiten, DNA, Verlauf und freiwillige Region in der Testumgebung. Keine GPS-Daten.</p>
    <div className="soc-tools soc-region">
      <input placeholder="Stadt (optional)" aria-label="Stadt" maxLength={40} value={prefs.city} onChange={e=>setPrefs({...prefs,city:e.target.value})}/>
      <input placeholder="Land (optional)" aria-label="Land" maxLength={40} value={prefs.country} onChange={e=>setPrefs({...prefs,country:e.target.value})}/>
      <button className="aero-cta" onClick={()=>act('settings',prefs,done)}>Speichern</button>
    </div>
    {value.blocked.map(p=><button key={p.id} className="aero-button" onClick={()=>act('unblock',{id:p.id})}>{p.name} freigeben</button>)}
  </section>;
}
