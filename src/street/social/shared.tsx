import RaceCrest from '../ui/RaceCrest';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Flag, Swords, MessageCircle, UserRoundPlus } from 'lucide-react';
import { cityMode } from '../city/mode';
import { api, StreetError } from '../api';
import { createFinishRefresh } from '../../lib/finishRefresh';
import { subscribeVisibleRefresh } from '../../lib/visibleRefresh';
import { formatRaceSeconds, formatRaceClock } from '../../lib/raceTimeDisplay';
import { SPRINT_DISTANCES, requestedSprint } from '../../lib/sprintDistance';
import './social.css';

export type Account = {userId?:string,name?:string};
export type Person = {id:string,name:string};
export type Room = Person & {owner:string,direct:boolean,pending:boolean,inviter:string,unread:number,muted:boolean,activity:number};
export type Settings = {accepts:boolean,listed:boolean,notices:boolean,city:string,country:string};
export type Event = {id:number,room:string,title:string,distance:number|null,time:number,startUntil?:number,voted:boolean,mode:Mode,privateDuel?:boolean,agreed?:boolean,muted?:boolean};
export type Notice = {id:string,name:string,runner:string,distance:number,route:string|null,ms:number};
export type Inbox = {rooms:Room[],invites:Room[],settings:Settings,blocked:Person[],events:Event[],next?:Event,notices:Notice[]};
export type Mode = 'duel'|'solo'|'ghost'|'route';
export const modeName:Record<Mode,string> = {duel:'1v1',solo:'Solo',ghost:'Ghost',route:'Street Route'};
export const distanceLabels=SPRINT_DISTANCES.map(distance=>`${distance} m`);
export type Post = {
  id:number,author:string,name:string,at:number,kind:string,cancelled:boolean,revokedNonce?:string|null,
  votes:(Person & {choice:number})[],route?:{id:string,name:string,meters:number},
  body:{challenge?:{ms:number,distance:number},text?:string,route?:string,distance?:number,times?:number[],result?:Result,mode?:Mode}
};
export type Result={id:string,distance:number,ms:number,mode:Mode,created:number,eligible?:boolean|number,shareable?:boolean};
export type Thread = {id:string,title:string,direct:boolean,pending:boolean,owner:string,listed:boolean,posts:Post[],people:(Person & {joined?:number})[]};
export type Action=(action:string,data?:object,done?:(result:any)=>void)=>void;
// Keep the decimal places consistent within a photo finish. This is
// the stored difference, not a claim about sensor accuracy.
const thousandths=(ms:number)=>(ms/1000).toFixed(3).replace('.',',')+' s';
export function comparisonTime(ms:number,gap:number) {
  return gap>0&&gap<10 ? thousandths(ms) : sec(ms);
}
export const sec=(ms?:number)=>ms ? formatRaceSeconds(ms).replace('.',',')+' s' : '–';
export const noticeTime=(n:{route?:string|null,ms:number})=>n.route?formatRaceClock(n.ms):sec(n.ms);
export const boardMargin=(gap:number)=>gap%10===0?sec(gap):gap+' ms';
// A tie on the clock should never hide the reason for different places.
// Check the two neighbours on the sorted board, including equal-time groups.
export function boardClock(scores:{ms:number}[]){
  const close=new Set<number>();
  for(let i=1;i<scores.length;i++){
    const a=scores[i-1].ms,b=scores[i].ms;
    if(b>a&&b-a<10){close.add(a);close.add(b)}
  }
  return (ms:number,gap=0)=>close.has(ms)?thousandths(ms):comparisonTime(ms,gap);
}
export const stamp=(n:number)=>new Date(n).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const clock=new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit'});
const zonedClock=new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
export function planClock({time,startUntil}:Pick<Event,'time'|'startUntil'>,end=false) {
  const changed=startUntil && new Date(time).getTimezoneOffset()!==new Date(startUntil).getTimezoneOffset();
  return (changed?zonedClock:clock).format(end&&startUntil?startUntil:time);
}
export const planTime=(event:Pick<Event,'time'|'startUntil'>)=>
  event.startUntil?'Bis '+planClock(event,true):stamp(event.time);
// Social views default to the 60 m table. Preserve a deliberate sprint choice
// from that table through the profile, request and race proposal.
export const socialDistance=(query:URLSearchParams)=>query.has('distance')?requestedSprint(query.toString()):60;
export const duelRequestPath=(id:string,distance:number)=>'/rivals?duel&to='+encodeURIComponent(id)+'&distance='+distance;
export function DuelLink({id,distance,label,board}:{id:string,distance:number,label:string,board?:{scope:string,season:boolean}}) {
  if(cityMode)return <Link className="aero-cta" to={'/demo?duel=1&distance='+distance} state={{fromPicker:true,cityRival:{id,...board}}}>
    <Flag size={17}/>Demo-Ghost · {distance} m</Link>;
  return <Link className="aero-cta" to={duelRequestPath(id,distance)}>
    <Swords size={18}/>{label}</Link>;
}
export const profilePath=(id:string)=>'/community-profile/'+encodeURIComponent(id);
export { eventPath } from '../privatePlan';
// A write may have reached the room even if its response was lost.
// Only ask for a receipt. A retry of the send itself is a runner action.
async function dispatch(name:string,payload:object,signal:AbortSignal){
  try{
    return await api('social.'+name,payload,signal);
  }catch(error){
    if(signal.aborted||name!=='send'||!(error instanceof StreetError)||error.status<500||
       !navigator.onLine||!('nonce' in payload)||!('room' in payload))throw error;
    const c=new AbortController();
    const cancel=()=>c.abort();
    signal.addEventListener('abort',cancel,{once:true});
    const timeout=setTimeout(cancel,2400);
    try{
      const receipt=await api<{id:number}|null>('social.receipt',
        {room:payload.room,nonce:payload.nonce},c.signal);
      if(!c.signal.aborted&&receipt?.id)return receipt;
    }catch{
      // Keep the draft and the original error if both requests failed.
    }finally{
      clearTimeout(timeout);
      signal.removeEventListener('abort',cancel);
    }
    throw error;
  }
}

export function useSocial<T>(action:string,data:object={},delay=0) {
  const args=JSON.stringify(data);
  const key=action+args;
  const [snapshot,setSnapshot]=useState<{key:string,value:T}>();
  const [error,setError]=useState('');
  const [accessLost,setAccessLost]=useState(false);
  const [feedback,setFeedback]=useState('');
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const request=useRef<AbortController>();
  const refresh=useRef(()=>{});
  useEffect(()=>{
    const controller=new AbortController();
    request.current=controller;
    lock.current=false;
    setBusy(false);
    setFeedback('');
    setError('');
    let denied=false;
    const queue=createFinishRefresh(async()=>{
      try {
        const value=await api<T>('social.'+action,JSON.parse(args),controller.signal);
        if(!controller.signal.aborted) {
          denied=false;
          setAccessLost(false);
          setSnapshot({key,value});
          setError('');
        }
      } catch(e) {
        if(!controller.signal.aborted) {
          // The local API also uses 400 for unavailable profiles and rooms.
          // Preserve the last successful read only across transient outages.
          if(e instanceof StreetError && [400,401,403,404,410].includes(e.status)){
            denied=true;
            setSnapshot(undefined);
            setAccessLost(true);
            setFeedback('');
          }
          setError((e as Error).message);
        }
      }
    },()=>{});
    refresh.current=()=>void queue.refresh(true);
    const stop=subscribeVisibleRefresh(refresh.current,window,document);
    const timer=delay?window.setInterval(()=>{
      if(!denied && document.visibilityState==='visible' && navigator.onLine) void queue.refresh();
    },delay):undefined;
    refresh.current();
    return ()=>{stop();controller.abort();queue.close();window.clearInterval(timer)};
  },[args,key,action,delay]);
  const act:Action=async(name,payload={},done)=>{
    const signal=request.current?.signal;
    if(lock.current || !signal || signal.aborted) return;
    lock.current=true;
    setBusy(true);
    setFeedback('');
    try {
      const result=await dispatch(name,payload,signal);
      if(!signal.aborted) { done?.(result); refresh.current(); }
    } catch(e) {
      if(!signal.aborted){
        setFeedback((e as Error).message);
        if(action==='thread' && e instanceof StreetError && e.status<500)refresh.current();
      }
    }
    finally { if(!signal.aborted) { setBusy(false);lock.current=false; } }
  };
  const status=error?<p role="alert">{error} <button className="aero-button" onClick={()=>refresh.current()}>Erneut laden</button></p>:
    feedback?<p role="alert">{feedback}</p>:null;
  return {value:snapshot?.key===key ? snapshot.value : undefined,lastValue:snapshot?.value,status,accessLost,act,busy,setFeedback};
}
type Scene = 'rivals' | 'crew' | 'standings' | 'identity' | 'chat';
type ScreenProps = {
  team?:boolean;
  title:string;
  scene:Scene;
  back?:string;
  caption?:ReactNode;
  children:ReactNode;
};

export function Screen({title,scene,back='/',caption,team,children}:ScreenProps) {
  return <main className={'aero-page soc-scene soc-'+scene}>
    <div className="aero-wrap soc">
      {scene==='chat'&&<img className="soc-brand" src="/street/wordmark.svg" alt="RUNNIT" width="840" height="216"/>}
      <header className="soc-head">
        <Link to={back} aria-label="Zurück" className="aero-glass"><ArrowLeft/></Link>
        {team&&<span className="soc-team-emblem" aria-hidden="true"/>}
        <div>
          <h1 className="aero-title">{title}</h1>
          {caption&&<div className="soc-caption">{caption}</div>}
        </div>
      </header>
      {children}
    </div>
  </main>;
}

export function Login({rankings=false}:{rankings?:boolean}) {
  const {search}=useLocation();
  const next=encodeURIComponent((rankings?'/leaderboard':'/rivals')+search);
  return <Screen title={rankings?'Street Rankings':'Rivals'} scene={rankings?'standings':'rivals'}>
    <section className="aero-glass soc-gate">
      <h2>{rankings?<Flag/>:<MessageCircle/>}{rankings?'Die Bestenliste':'Deine Crew wartet'}</h2>
      <p>{rankings?'Vergleiche freigegebene Wettkampfzeiten in deiner Stadt, im Land und weltweit.':'Plane Rennen im privaten Chat, lade deine Crew ein und fordere andere Runner heraus.'}</p>
      <Link to={'/login?next='+next} className="aero-cta">Anmelden <ChevronRight size={20}/></Link>
      <Link to={'/login?register=1&next='+next} className="aero-button"><UserRoundPlus size={19}/> Neues Testkonto</Link>
    </section>
  </Screen>;
}
export function Badge({name}:{name:string}) {
  if(cityMode&&/^(JonasM|TimK|ElenaR|MaiS|LeoB|NiaK|AlexJ)$/.test(name))
    return <img alt="" className="soc-badge" src={'/street/kit/city-'+name+'.webp'}/>;
  return <RaceCrest name={name} className="soc-badge"/>;
}
export function Tabs({options,current,set}:{options:string[],current:string,set:(label:string)=>void}) {
  return <div className="soc-tabs aero-glass">{options.map(o=><button type="button" key={o} aria-pressed={o===current} onClick={()=>set(o)}>{o}</button>)}</div>;
}
