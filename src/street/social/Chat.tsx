import { PRIVATE_START_WINDOW_MS, type SprintPlan } from '../privatePlan'
import { km } from '../courseUnits';
import { formatRaceClock } from '../../lib/raceTimeDisplay';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, CalendarClock, Flag, Play, Send, UserPlus, UsersRound, Route, MapPin, LockKeyhole, MessageSquare, Dna, ChevronRight } from 'lucide-react';
import { api } from '../api';
import { Badge, Screen, Tabs, socialDistance, distanceLabels, modeName, profilePath, sec, stamp, useSocial,
  type Action,type Inbox,type Mode,type Person,type Post,type Result,type Thread } from './shared';
import Voice from './Voice';
import RunnerLookup from './RunnerLookup';
import Runner from '../motion/Runner';

const resultTime=(run:Result)=>run.mode==='route'?formatRaceClock(run.ms):sec(run.ms);

function FinishLabel({run}:{run:Result}){
  return <span>
    <b>{modeName[run.mode]} · {km(run.distance)}</b>
    <strong>{resultTime(run)}</strong>
    {(run.eligible===false||run.eligible===0)&&<small>Persönlich</small>}
  </span>;
}

type ShareKind='result'|'challenge';
function GhostLabel({run}:{run:{ms:number,distance:number}}){
  return <b>Ghost · {km(run.distance)}<strong>{sec(run.ms)}</strong></b>;
}

function ShareRun({room,title,direct,busy,send}:{
  room:string,title:string,direct:boolean,busy:boolean,send:(kind:ShareKind,data:{run:string})=>void
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const request=useRef<AbortController>();
  const [kind,setKind]=useState<ShareKind>('result');
  const [run,setRun]=useState<Result>();
  const [error,setError]=useState('');
  const heading=useId();
  const description=useId();
  const ghost=kind==='challenge';
  function dismiss(){
    request.current?.abort();
    request.current=undefined;
    dialog.current?.close();
    setRun(undefined);
  }
  useLayoutEffect(()=>{
    const modal=dialog.current!;
    const tray=modal.closest('details')!;
    const hide=()=>{if(document.hidden||!tray.open)dismiss()};
    document.addEventListener('visibilitychange',hide);
    tray.addEventListener('toggle',hide);
    window.addEventListener('pagehide',dismiss);
    return ()=>{
      request.current?.abort();
      modal.close();
      document.removeEventListener('visibilitychange',hide);
      tray.removeEventListener('toggle',hide);
      window.removeEventListener('pagehide',dismiss);
    };
  },[]);
  async function open(next:ShareKind){
    const modal=dialog.current;
    if(!modal||request.current||busy||document.hidden)return;
    const c=new AbortController();
    request.current=c;
    setKind(next);
    setRun(undefined);
    setError('');
    modal.showModal();
    try{
      const result=await api<Result|null>('social.share-preview',{room,kind:next},c.signal);
      if(c.signal.aborted)return;
      if(result)setRun(result);
      else setError(next==='challenge'?'Für einen Ghost fehlt ein vollständig aufgezeichneter Sprint.':'Noch kein teilbarer Lauf.');
    }catch{
      if(!c.signal.aborted)setError('Vorschau nicht verfügbar. Bitte versuche es erneut.');
    }
  }
  return <>
    <button className="aero-button" disabled={busy} onClick={()=>open('result')}>Letztes Ergebnis</button>
    <button className="aero-button" disabled={busy} onClick={()=>open('challenge')}>Sprint-Ghost teilen</button>
    <dialog className="soc-share aero-glass" ref={dialog} aria-labelledby={heading} aria-describedby={description}
      onCancel={e=>{e.preventDefault();dismiss()}}>
      <div className="soc-share-body">
        <h2 id={heading}>{ghost?'Sprint-Ghost':'Ergebnis teilen'}</h2>
        <p className="soc-share-to">{direct?<LockKeyhole size={17}/>:<UsersRound size={19}/>}An <bdi>{title}</bdi></p>
        {run?ghost?<div className="soc-share-ghost"><GhostLabel run={run}/></div>:
          <div className="soc-finish" data-mode={run.mode}><FinishLabel run={run}/></div>:
          <p role="status">{error||'Vorschau wird geladen …'}</p>}
        <p id={description}>{ghost?'Du teilst Zeit und Distanzverlauf ohne Standort. Andere können gegen deinen Ghost laufen.':
          'Geteilt werden Zeit, Distanz und Modus. Dein Standort bleibt privat.'}</p>
      </div>
      <footer>
        <button className="aero-button" onClick={dismiss}>Abbrechen</button>
        <button className="aero-cta" disabled={busy||!run} onClick={()=>{
          if(!run||!request.current||document.hidden||busy)return;
          const tray=dialog.current?.closest('details');
          dismiss();
          if(tray){
            tray.open=false;
            tray.querySelector('summary')?.focus({preventScroll:true});
          }
          send(kind,{run:run.id});
        }}>{ghost?'Ghost freigeben':'Ergebnis senden'}</button>
      </footer>
    </dialog>
  </>;
}

export default function Chat({me,room}:{me:string,room:string}) {
  const [query]=useSearchParams();
  const [tab,setTab]=useState(query.has('duel')?'Rennen':query.has('route')?'Route':'Chat');
  const marker=Number(query.get('post'));
  const target=Number.isSafeInteger(marker)&&marker>0&&marker<Number.MAX_SAFE_INTEGER?marker:undefined;
  const [before,setBefore]=useState<number|undefined>(target ? target+1 : undefined);
  const {value:t,status,accessLost,act,busy,setFeedback}=useSocial<Thread>('thread',{room,before},before?15000:2500);
  const [message,setMessage]=useState('');
  const [muted,setMuted]=useState<boolean>();
  const nav=useNavigate();
  const portrait=useId();
  const last=t?.posts[t.posts.length-1]?.id;
  // Keep one unconfirmed draft per tool, scoped to this room and account.
  // Voice owns its own ID so discarding a recording releases the audio.
  const retries=useRef(new Map<string,{key:string,nonce:string}>());
  const seen=useRef(0);
  const displayed=useRef(0);
  const [unread,setUnread]=useState(false);
  // A thread refresh is a sliding window. Its first row can disappear
  // while a runner is reading, including on iOS without scroll anchoring.
  const reading=useRef<{id:string,offset:number}|null>(null);
  const log=useRef<HTMLDivElement>(null);
  const linked=!!target && before===target+1;
  useLayoutEffect(()=>{
    // The thread page ends at the requested post. Scroll only the log and
    // only on arrival. Reading an older plan never marks newer replies seen.
    const list=log.current;
    if(!list || tab!=='Chat' || !linked || !last)return;
    const item=list.firstElementChild?.lastElementChild;
    if(!item)return;
    const viewport=list.getBoundingClientRect();
    const top=item.getBoundingClientRect().top-viewport.top-4;
    // A linked 1v1 can be taller than the entire log. Keep the decision
    // and its map button in view, without moving the page or newer posts.
    const action=item.querySelector('.soc-poll[data-decided] .soc-tools');
    const end=action? action.getBoundingClientRect().bottom-viewport.bottom+8 : top;
    list.scrollTop+=Math.max(top,end);
  },[tab,linked,last]);
  useEffect(()=>{
    if(!accessLost)return;
    retries.current.clear();
    setMessage('');
    setTab('Chat');
    seen.current=0;
    displayed.current=0;
    reading.current=null;
    setUnread(false);
  },[accessLost]);
  const showLatest=()=>{
    reading.current=null;
    setUnread(false);
    setTab('Chat');setBefore(undefined);
    if(log.current) log.current.scrollTop=log.current.scrollHeight;
  };
  useLayoutEffect(()=>{
    const list=log.current;
    if(!list||tab!=='Chat'||!last||before||accessLost)return;
    const c=new AbortController();
    let pending=false;
    const markRead=()=>{
      if(document.hidden||reading.current)return;
      displayed.current=Math.max(displayed.current,last);
      if(pending||seen.current>=last)return;
      pending=true;
      api('social.seen',{room,post:last},c.signal).then(()=>{
        if(!c.signal.aborted)seen.current=last;
      }).catch(()=>{}).finally(()=>{pending=false});
    };
    const remember=()=>{
      if(list.scrollHeight-list.clientHeight-list.scrollTop<=4){
        reading.current=null;
        setUnread(false);
        markRead();
        return;
      }
      for(const row of list.querySelectorAll<HTMLElement>('[data-message]')){
        if(row.offsetTop+row.offsetHeight>list.scrollTop){
          reading.current={id:row.dataset.message!,offset:row.offsetTop-list.scrollTop};
          break;
        }
      }
    };
    const restore=()=>{
      if(document.hidden)return;
      const anchor=reading.current;
      if(anchor){
        const row=list.querySelector<HTMLElement>('[data-message="'+anchor.id+'"]');
        list.scrollTop=row?row.offsetTop-anchor.offset:0;
        setUnread(last>displayed.current);
      }else{
        list.scrollTop=list.scrollHeight;
        markRead();
      }
    };
    restore();
    // Changes above the viewport (votes, voice player, rotation) do not
    // necessarily change the last ID. Watch the window, not every post.
    const sizes=new ResizeObserver(restore);
    sizes.observe(list);
    if(list.firstElementChild)sizes.observe(list.firstElementChild);
    list.addEventListener('scroll',remember,{passive:true});
    document.addEventListener('visibilitychange',restore);
    return ()=>{
      c.abort();
      sizes.disconnect();
      list.removeEventListener('scroll',remember);
      document.removeEventListener('visibilitychange',restore);
    };
  },[room,last,before,tab,accessLost]);
  useEffect(()=>{
    const c=new AbortController();
    api<Inbox>('social.inbox',{},c.signal).then(v=>setMuted(!!v.rooms.find(r=>r.id===room)?.muted)).catch(()=>{});
    return ()=>c.abort();
  },[room]);
  // Revoking an unconfirmed post ends this intent even if the cancellation
  // was confirmed by a refresh instead of the original request.
  useEffect(()=>{
    if(!retries.current.size)return;
    for(const post of t?.posts??[]){
      if(post.revokedNonce && retries.current.get(post.kind)?.nonce===post.revokedNonce)
        retries.current.delete(post.kind);
    }
  },[t]);
  const send=(kind:string,data:object={},done?:()=>void,clipId?:string)=>{
    if(busy||accessLost)return;
    const pending=retries.current.get(kind);
    const key=clipId??JSON.stringify(data);
    const nonce=clipId??(pending?.key===key?pending.nonce:crypto.randomUUID());
    if(!clipId)retries.current.set(kind,{key,nonce});
    return act('send',{room,kind,...data,nonce},()=>{
      if(retries.current.get(kind)?.nonce===nonce)retries.current.delete(kind);
      if(kind==='text')setMessage('');
      done?.();
      showLatest();
    });
  };
  const control:Action=(name,data,done)=>act(name,{...data,room},done);
  return <Screen title={t?.title || 'Chat'} scene="chat" team={!!t&&!t.direct} back="/rivals" caption={t&&(
    t.direct ? <><LockKeyhole size={15}/> Privater Chat</> :
      <><UsersRound size={17}/> {t.people.filter(m=>m.joined).length} in der Crew</>
  )}>
    {accessLost?<section className="aero-glass soc-locked">
      <LockKeyhole size={32} aria-hidden="true"/>
      <h2>Chat nicht verfügbar</h2>
      {status}
      <Link to="/rivals" className="aero-cta"><MessageSquare size={18}/> Zur Inbox</Link>
    </section>:status}
    {!t&&!status&&<p role="status">Chat wird geladen …</p>}
    {t&&<>
      <Tabs options={['Chat','Rennen','Route','Info']} current={tab} set={setTab}/>
      {t.pending&&<section className="aero-glass">Anfrage gesendet. Sobald sie angenommen wurde, könnt ihr euch schreiben.</section>}
      {tab==='Chat'&&!t.pending&&<section className="aero-glass soc-conversation">
        {/* One shared portrait instance, even when the thread has 50 posts. */}
        <svg width="0" height="0" aria-hidden="true" className="soc-symbols">
          <defs><symbol id={portrait} viewBox="0 0 40 40"><Runner userId={me} head/></symbol></defs>
        </svg>
        <div ref={log} className="soc-log" role="log" aria-label="Nachrichten" data-linked={linked && last===target || undefined}>
          <div className="soc-window">
            {t.posts.length===50&&<button className="aero-button" onClick={()=>setBefore(t.posts[0].id)}>Frühere Nachrichten</button>}
            {t.posts.map(p=><Bubble direct={t.direct} portrait={portrait} key={p.id} room={room} p={p} me={me} act={control} report={()=>setFeedback('Meldung lokal für die Moderation erfasst.')}/>)}
            {linked && last!==target ? <p role="status">Dieser Beitrag ist nicht mehr verfügbar.</p> :
              !last&&<div className="soc-hello"><MessageSquare size={34}/><b>Noch keine Nachrichten.</b><span>Schlag eine Strecke vor oder plane ein Rennen.</span></div>}
          </div>
        </div>
        {before?<button className="aero-button" onClick={showLatest}>Zum aktuellen Chat</button>:<>
          <form className="soc-tools soc-compact" onSubmit={e=>{e.preventDefault();send('text',{text:message})}}>
            {unread&&<button type="button" className="soc-new" aria-label="Neue Nachrichten" onClick={showLatest}>
              <ArrowDown size={18} aria-hidden/>Neu
            </button>}
            <input maxLength={1000} value={message} disabled={busy} onChange={e=>setMessage(e.target.value)}
              placeholder={unread?'Antwort …':'Nachricht schreiben …'} aria-label="Nachricht"/>
            <button disabled={busy||!message.trim()} className="aero-cta" aria-label="Senden"><Send size={20} fill="currentColor"/></button>
          </form>
          <details><summary>Sprachnachricht, Profil oder Ergebnis</summary>
            <Voice busy={busy} send={(voice,nonce,done)=>send('voice',{voice},done,nonce)}/>
            <div className="soc-tools"><button className="aero-button" disabled={busy} onClick={()=>send('profile')}>Mein Profil teilen</button>
              <ShareRun key={t.title} room={room} title={t.title} direct={t.direct} busy={busy} send={send}/></div>
          </details>
        </>}
      </section>}
      {(tab==='Rennen'||tab==='Route')&&!t.pending&&<Proposal key={JSON.stringify([tab,query.get('route')])} sharing={tab==='Route'} routeId={query.get('route')} send={send} busy={busy} crew={!t.direct}/>}
      {tab==='Info'&&<section className="aero-glass">
        <h2><UsersRound size={22}/>{t.direct?'Privater Chat':'Mitglieder'}</h2>
        {t.people.map(m=><div key={m.id} className="soc-line">
          <Badge name={m.name}/><Link className="soc-grow" to={profilePath(m.id)}>{m.name}{!m.joined?' · eingeladen':''}</Link>
          {t.owner===me&&m.id!==me&&!t.direct&&<button className="aero-button" onClick={()=>control('kick',{id:m.id})}>Entfernen</button>}
        </div>)}
        {!t.direct&&t.owner===me&&<>
          <p>Neue Mitglieder sehen den bisherigen Verlauf.</p>
          <RunnerLookup busy={busy}>{(peer,clear)=>
            <button className="aero-cta" disabled={busy} onClick={()=>control('invite',{id:peer.id},clear)}>
              <UserPlus size={16}/> <span>{peer.name} einladen</span>
            </button>}
          </RunnerLookup>
          <label className="soc-line"><input type="checkbox" checked={t.listed} disabled={busy}
            onChange={e=>control('team-listing',{listed:e.target.checked})}/> Crew-Name und Teamwertung veröffentlichen</label>
        </>}
        <div className="soc-tools">
          {muted!==undefined&&<button className="aero-button" onClick={()=>control('mute',{muted:!muted},()=>setMuted(!muted))}>{muted?'Hinweise aktivieren':'Stummschalten'}</button>}
          <button className="aero-button" onClick={()=>{if(confirm('Chat verlassen? Als Gründer löschst du diesen Chat für alle.')) control('leave',{},()=>nav('/rivals'))}}>Verlassen</button>
        </div>
      </section>}
      {tab==='Chat'&&!t.pending&&<div className="soc-tools soc-pair">
        {!t.direct&&t.owner===me&&<button className="aero-button" onClick={()=>setTab('Info')}><UserPlus size={19}/>Freunde einladen</button>}
        <button className="aero-cta" onClick={()=>setTab('Rennen')}><CalendarClock size={18}/> Rennen planen</button>
      </div>}
    </>}
  </Screen>;
}
function Bubble({p,room,me,act,report,portrait,direct}:{direct:boolean,portrait:string,p:Post,room:string,me:string,act:Action,report:()=>void}) {
  const [voice,setVoice]=useState('');
  const [audioFailed,setAudioFailed]=useState(false);
  const mine=p.author===me;
  const {result,times,distance}=p.body;
  const mode=p.body.mode || (p.body.route?'route':'duel');
  const start=mode==='duel'?'/map?distance='+distance:mode==='route' ? p.route&&'/routes?run='+encodeURIComponent(p.route.id)+'&duel=1':'/ghost-run?mode='+mode+'&distance='+distance;
  const privateDuel=direct&&Boolean(times)&&mode==='duel'
  const legacy=privateDuel&&p.body.mode!=='duel'
  const reply=privateDuel?p.votes.find(v=>v.id!==p.author):undefined
  const proposed=privateDuel?p.votes.find(v=>v.id===p.author):undefined
  const slot=reply&&(!proposed||proposed.choice===reply.choice)?times?.[reply.choice]:undefined
  const invite:SprintPlan|undefined=!legacy&&slot&&distance&&reply?{
    post:p.id,room,slot,host:p.author,peer:reply.id,name:mine?reply.name:p.name,distance
  }:undefined
  const wait=slot?slot-Date.now():0
  const plan=times&&<div className="soc-poll" data-private={privateDuel||undefined} data-decided={!!invite||reply?.choice===-1||undefined}>
    {privateDuel&&<div className="soc-matchup">
      <small><LockKeyhole size={13} aria-hidden/> Privat · 1v1</small><strong>{distance} m</strong>
    </div>}
    <b><CalendarClock size={18}/>{!privateDuel&&<>{modeName[mode]}{distance?' · '+distance+' m':''} · </>}{p.cancelled?'Abgesagt':'Startzeit'}</b>
    {!p.cancelled&&<>
      <div className="soc-slots">{times.map((time,i)=><button key={time} className="aero-button" disabled={legacy||time<=Date.now()}
        aria-pressed={p.votes.some(v=>v.id===me&&v.choice===i)} onClick={()=>act('vote',{post:p.id,choice:i})}>
        <time dateTime={new Date(time).toISOString()}>{stamp(time)}</time>
        <small><UsersRound size={14} aria-hidden/>{p.votes.filter(v=>v.choice===i).length}</small></button>)}</div>
      {p.votes.map(v=><small key={v.id}>{v.name} · {v.choice===-1?'abgelehnt':stamp(times[v.choice])}</small>)}
      {privateDuel&&<div className="soc-private"><LockKeyhole size={17} aria-hidden/>
        <span>{legacy?'Dieser ältere Termin hat keinen Rennmodus. Plant ein neues Duell.':!slot?reply?.choice===-1?'Termin abgelehnt':reply?'Wählt dieselbe Startzeit.':mine?'Warte auf Zusage':'Tippe zur Zusage auf die Uhrzeit.':
          wait<=-PRIVATE_START_WINDOW_MS?'Termin vorbei':wait>=PRIVATE_START_WINDOW_MS?'Privater Start ab '+stamp(slot-PRIVATE_START_WINDOW_MS):
          mine?distance+' m · Startpunkt nur für euch.':distance+' m · '+p.name+' legt den Startpunkt fest.'}</span></div>}
      <div className="soc-tools">
        {mine?<button onClick={()=>act('cancel',{post:p.id})}>Absagen</button>:<button onClick={()=>act('vote',{post:p.id,choice:-1})}>Ablehnen</button>}
        {privateDuel?invite&&Math.abs(wait)<PRIVATE_START_WINDOW_MS&&
          <Link className="aero-cta" state={{plan:invite}} to={start+'&private=1'+(mine?'':'&view=list')}>
            {mine?'Zur Karte':'Zum Duell'}
          </Link>:start&&<Link className="aero-cta" to={start}>{mode==='duel'?'Offene Karte':mode==='route'?'Zur Streckenlobby':'Lauf öffnen'}</Link>}
      </div>
    </>}
  </div>;
  return <article data-message={p.id} className={mine?'soc-post own':'soc-post'}>
    <Link to={profilePath(p.author)}>
      {mine?<svg className="soc-badge" aria-hidden="true" viewBox="0 0 40 40"><use href={'#'+portrait}/></svg>:<Badge name={p.name}/>}
      <b>{p.name}</b> <time dateTime={new Date(p.at).toISOString()}>{stamp(p.at)}</time></Link>
    <div className={'soc-text'+(p.kind==='text'?' soc-message':'')}>
      {p.body.text}
      {p.kind==='voice'&&(voice?audioFailed?<span role="status">Diese Sprachnachricht lässt sich hier nicht abspielen.</span>:
        <audio controls aria-label={'Sprachnachricht von '+p.name} src={voice} onError={()=>setAudioFailed(true)}/>:<button onClick={()=>act('voice',{post:p.id},r=>setVoice(r.voice))}><Play size={16}/> Audio laden</button>)}
      {p.kind==='profile'&&<Link to={profilePath(p.author)}><Dna size={20}/>Runner DNA ansehen ›</Link>}
      {result&&<Link className="soc-finish" data-mode={result.mode} to={profilePath(p.author)}>
        <FinishLabel run={result}/>
        <ChevronRight size={20} aria-hidden/>
      </Link>}
      {p.body.challenge&&(p.cancelled?<small>Ghost zurückgezogen</small>:<>
        <Link className="soc-share-ghost" aria-label={'Ghost · '+km(p.body.challenge.distance)+' · '+sec(p.body.challenge.ms)+' öffnen'} to={'/ghost-run?mode=ghost&distance='+p.body.challenge.distance+'&room='+encodeURIComponent(room)+'&post='+p.id}>
          <GhostLabel run={p.body.challenge}/>
        </Link>
        {mine&&<button className="aero-button" onClick={()=>act('cancel',{post:p.id})}>Freigabe zurückziehen</button>}
      </>)}
      {p.body.route&&(p.route?<SharedCourse course={p.route}/>:'Strecke nicht verfügbar')}
      {plan}
    </div>
    {!mine&&<button className="soc-report" aria-label="Nachricht melden" onClick={()=>{
      const reason=prompt('Meldung an lokale Moderation · Grund?');
      if(reason)act('report',{post:p.id,reason},report);
    }}><Flag size={14}/></button>}
  </article>;
}
type SharedRoute=Person & {meters:number}
function SharedCourse({course}:{course:SharedRoute}) {
  return <Link className="soc-route-post" to={'/routes?id='+encodeURIComponent(course.id)}>
    <MapPin size={20} aria-hidden/><span>{course.name}<br/><b>{km(course.meters)} ›</b></span>
  </Link>;
}
function Proposal({sharing,routeId,send,busy,crew}:{sharing:boolean,routeId:string|null,send:(kind:string,data:object)=>void,busy:boolean,crew:boolean}) {
  const [routes,setRoutes]=useState<SharedRoute[]>();
  const [route,setRoute]=useState(routeId||'');
  const [query]=useSearchParams();
  const [distance,setDistance]=useState<number>(()=>socialDistance(query));
  const [mode,setMode]=useState<Mode>('duel');
  const [times,setTimes]=useState(['']);
  const [failed,setFailed]=useState(false);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    const c=new AbortController();
    api<(SharedRoute&{public:number})[]>('routes.list',{forShare:true,selected:routeId},c.signal)
      .then(rows=>{if(!c.signal.aborted)setRoutes(rows.filter(r=>r.public===1))})
      .catch(()=>{if(!c.signal.aborted)setFailed(true)});
    return ()=>c.abort();
  },[routeId,attempt]);
  const selected=routes?.find(r=>r.id===route);
  const missing=!!route&&!selected;
  const loading=!routes&&!failed;
  // A stale link must never turn into an implicit sprint or an invisible
  // route submission. The server checks visibility again on send.
  const disabled=busy||missing||(sharing&&!selected);
  return <section className="aero-glass soc-proposal" data-share={sharing||undefined}>
    <h2>{sharing?<Route size={23}/>:<CalendarClock size={22}/>}{sharing?'Strecke teilen':crew?'Crew-Termin':'Rennanfrage'}</h2>
    <form onSubmit={e=>{
      e.preventDefault();
      if(!disabled)send(sharing?'route':'plan',{mode,distance,route,times:times.map(t=>Date.parse(t))})
    }}>
      {sharing&&selected&&<SharedCourse course={selected}/>}
      <label>{sharing?'Öffentliche Strecke':'Strecke'}<select value={route} onChange={e=>setRoute(e.target.value)}>
        {missing&&<option disabled value={route}>{loading?'Strecke wird geprüft …':'Strecke nicht verfügbar'}</option>}
        <option value="">{sharing?'Strecke auswählen':'Sprint'}</option>
        {routes?.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
      </select></label>
      {failed?<div role="alert"><p>Strecken konnten nicht geladen werden.</p>
        <button type="button" className="aero-button" onClick={()=>{setFailed(false);retry(n=>n+1)}}>Erneut laden</button>
      </div>:
        loading?<p role="status">Öffentliche Strecken laden …</p>:
        missing?<p role="alert">Die verlinkte Strecke ist nicht verfügbar. Wähle eine andere.</p>:
        !routes?.length&&sharing&&<p role="status">Noch keine öffentlichen Strecken.</p>}
      <Link className="soc-discover" to="/routes">Öffentliche Strecken entdecken ›</Link>
      {!sharing&&<>
        {!route&&<>
          <label>Modus<select value={mode} onChange={e=>setMode(e.target.value as Mode)}>
            <option value="duel">1v1</option><option value="solo">Solo</option><option value="ghost">Ghost</option>
          </select></label>
          <Tabs options={distanceLabels} current={distance+' m'} set={t=>setDistance(parseInt(t))}/>
        </>}
        <p>{!route&&mode==='duel'?crew?'Der Termin bleibt in der Crew. Die Sprintkarte ist offen für alle.':'Nach der Zusage legst du den Startpunkt nur für euch beide fest.':crew?'Gemeinsam planen und einzeln oder zu zweit laufen.':'Wähle einen Termin oder stimme über mehrere Uhrzeiten ab.'}</p>
        {times.map((time,i)=><label key={i}>Startzeit {i+1}<input required type="datetime-local" value={time} onChange={e=>setTimes(times.map((v,j)=>j===i?e.target.value:v))}/></label>)}
      </>}
      <div className="soc-tools">
        {!sharing&&times.length<4&&<button type="button" className="aero-button" onClick={()=>setTimes([...times,''])}>+ Termin</button>}
        {times.length>1&&<button type="button" onClick={()=>setTimes(times.slice(0,-1))}>Entfernen</button>}
        <button className="aero-cta" disabled={disabled}>{sharing?'Strecke teilen':'Anfrage senden'}</button>
      </div>
    </form>
  </section>;
}
