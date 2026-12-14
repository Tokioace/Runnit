import { RECORDED_DISTANCES, type RecordedDistance } from '../lib/sprintDistance.ts';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, BarChart3, Crown, Flame, Gauge, RefreshCw, ShieldAlert, Swords, Timer, Trophy, UserRound, Users, Zap } from 'lucide-react';
import BottomNav from '../components/ui/BottomNav';
import { useRunnerHistory } from '../hooks/useRunnerHistory';
import { formatRaceTime } from '../lib/runnerHistory';
import { summarizeRivals } from '../lib/competition';
import { supabase } from '../lib/supabaseClient';
import { assertLeaderboardRows, currentLeaderboardSnapshot } from '../lib/leaderboardSnapshot';
import { withRequestDeadline } from '../lib/requestDeadline';
import { subscribeVisibleRefresh } from '../lib/visibleRefresh';
import { rankingQuery, emptyRegionSelection, detectRankingRegion, browseRankingRegion, returnToCurrentRegion, type RankingScope } from '../lib/leaderboardRegion';
import { createPhotonGeocoder, type RegionHit } from '../lib/rankingGeocoder';

type PageTab = 'rivals' | 'ladder' | 'records';
type Metric = 'times' | 'speed' | 'acceleration' | 'wins' | 'streak' | 'duels';
type Distance = RecordedDistance;
const eloEnabled = import.meta.env.VITE_BETA_ELO_ENABLED === 'true';
const regionsEnabled = import.meta.env.VITE_BETA_REGIONS_ENABLED === 'true';
type EloRow = { rank_position:number; user_id:string; username:string; rating:number; races_count:number; wins_count:number; upset_wins:number };
type BoardRow = { rank_position:number; user_id:string; username:string; value:number; races_count:number; wins_count:number; upset_wins?:number };
type PublicRow = { rank_position:number; user_id:string; username:string; best_time_ms:number|null; races_count:number; wins_count:number };
type RecordRow = { rank_position:number; user_id:string; username:string; metric_value:number|null; races_count:number; wins_count:number };
const tabs = [
 { id:'rivals',label:'RIVALEN',Icon:Users },{ id:'ladder',label:'WERTUNG',Icon:BarChart3 },{ id:'records',label:'REKORDE',Icon:Trophy },
] as const;
const metrics = [
 { id:'times',label:'BESTZEITEN',Icon:Timer },
 { id:'speed',label:'TOP SPEED',Icon:Gauge },
 { id:'acceleration',label:'BESCHLEUN.',Icon:Zap },
 { id:'wins',label:'SIEGE',Icon:Trophy },
 { id:'streak',label:'SIEGESSERIE',Icon:Flame },
 { id:'duels',label:'DUELLE',Icon:Swords },
] as const;

function metricLabel(metric:Metric):string { return metrics.find(m=>m.id===metric)?.label ?? 'REKORDE'; }
function valueText(value:number,metric:Metric):string {
 if(!Number.isFinite(value))return '—';
 if(metric==='times')return formatRaceTime(value);
 if(metric==='speed')return (value*3.6).toFixed(1).replace('.',',')+' km/h';
 if(metric==='acceleration')return value.toFixed(2).replace('.',',')+' m/s²';
 return String(Math.round(value));
}
function countLabel(count:number,singular:string,plural:string):string {
 return String(count)+' '+(count===1?singular:plural);
}
function Avatar({large=false}:{large?:boolean}) {
 return <span className={'arena-avatar'+(large?' arena-avatar--large':'')}><UserRound aria-hidden="true"/></span>;
}
function SectionBar({icon,children}:{icon:ReactNode;children:ReactNode}) {
 return <div className="arena-section-bar"><span aria-hidden="true">{icon}</span><strong>{children}</strong><span className="arena-section-sky" aria-hidden="true"/></div>;
}
function Board({title,rows,metric,userId,loading,error,refresh,scopeLabel='GLOBAL'}:{scopeLabel?:string;title:string;rows:readonly BoardRow[];metric:Metric;userId?:string|null;loading:boolean;error:string|null;refresh:()=>void}) {
 const own=userId?rows.find(r=>r.user_id===userId):undefined;
 return <section className="arena-board arena-live-board" aria-label={'Echte Top 10: '+title} aria-busy={loading}>
  <h2 className="arena-board-title"><BarChart3 aria-hidden="true"/> TOP 10 · {title} <em>{scopeLabel}</em></h2>
  <div className="arena-board-head" aria-hidden="true"><span>#</span><span>SPIELER</span><span>DUELLE</span><span>WERT</span></div>
  {loading?<p className="arena-live-message" role="status">ERGEBNISSE LADEN …</p>:
   error?<div className="arena-live-message" role="alert"><p>{error}</p><button type="button" onClick={refresh}><RefreshCw size={15}/> NOCHMAL</button></div>:
   rows.length===0?<p className="arena-live-message" role="status">Noch keine freigegebenen Ergebnisse in dieser Wertung.</p>:
   <ol className="arena-board-list">{rows.filter(row=>row.rank_position<=10).slice(0,10).map(row=>
    <li key={row.user_id} className={'arena-board-row'+(row.rank_position===1?' is-first':'')+(row.user_id===userId?' is-current':'')}>
     <span className="arena-board-rank">{row.rank_position===1?<Crown aria-label="Platz 1"/>:'#'+row.rank_position}</span>
     <Avatar/><strong className="arena-board-name" title={row.username}>{row.username}{row.user_id===userId?' · DU':''}</strong>
     <span className="arena-board-level">{row.races_count}</span>
     <strong className="arena-board-value">{valueText(row.value,metric)}</strong>
    </li>)}</ol>}
  {!loading&&!error&&own&&own.rank_position>10&&<div className="arena-own-overflow">DEIN RANG <b>#{own.rank_position}</b> · {valueText(own.value,metric)}</div>}
 </section>;
}

export default function LeaderboardScreen({userId,displayName,sessionSignal}:{userId?:string|null;displayName?:string|null;sessionSignal?:AbortSignal}) {
 const location = useLocation();
 const [tab,setTab]=useState<PageTab>(() => new URLSearchParams(location.search).get('tab') === 'records' ? 'records' : 'rivals');
 const [metric,setMetric]=useState<Metric>('times');
 const [distance,setDistance]=useState<Distance>(() => {
   const query = new URLSearchParams(location.search).get('distance');
   return RECORDED_DISTANCES.find(d=>String(d)===query) ?? 50;
 });
 const [board,setBoard]=useState<{key:string;rows:BoardRow[];error:string|null}|null>(null);
 const [consentResult,setConsentResult]=useState<{key:string;value:boolean|null}|null>(null);
 const [revision,setRevision]=useState(0);
 const [regionState,setRegionState]=useState(emptyRegionSelection);
 const [scope,setScope]=useState<RankingScope>('city');
 const [regionOpen,setRegionOpen]=useState(false);
 const [regionInput,setRegionInput]=useState('');
 const [regionHits,setRegionHits]=useState<RegionHit[]>([]);
 const [regionBusy,setRegionBusy]=useState(false);
 const [regionMessage,setRegionMessage]=useState('');
 const autoRegionKey='runnit:legends:auto-region:v1';
 const [autoRegion,setAutoRegion]=useState(()=>{try{return localStorage.getItem(autoRegionKey)==='yes';}catch{return false;}});
 const autoAttempted=useRef(false);
 const [autoNeedsPermission,setAutoNeedsPermission]=useState(false);
 const autoPending=useRef(false);
 const changeAutoRegion=(enabled:boolean)=>{
  if(!enabled&&autoPending.current)regionPending.current?.abort();
  try{if(enabled)localStorage.setItem(autoRegionKey,'yes');else localStorage.removeItem(autoRegionKey);}catch{/* session-only preference */}
  autoAttempted.current=false;
  setAutoNeedsPermission(false);
  setAutoRegion(enabled);
 };
 const [geocoder]=useState(()=>createPhotonGeocoder());
 const regionPending=useRef<AbortController|null>(null);
 const regionActive=useRef(false);
 const regional=regionsEnabled&&(tab==='records'||(tab==='ladder'&&eloEnabled));
 const query=rankingQuery(regionState,scope);
 const effectiveRegion=regionState.browsing??regionState.detected;
 const scopeLabel=!regional||scope==='global'?'GLOBAL':scope==='country'?(effectiveRegion?.countryName??'LAND'):effectiveRegion?.cityName??'STADT';
 const regionArgs=query?{p_scope:query.scope,p_country:query.scope==='global'?null:query.countryCode,p_city:query.scope==='city'?query.cityId:null}:null;
 const boardKey=JSON.stringify([userId??null,tab,metric,distance,revision,regional?query:null]);
 useEffect(()=>{
  regionActive.current=true;
  return()=>{regionActive.current=false;regionPending.current?.abort();};
 },[]);
 const locateRegion=useCallback(async(automatic=false)=>{
  if(regionPending.current)return;
  if(!navigator.geolocation){if(automatic)setAutoNeedsPermission(true);else setRegionMessage('Standort nicht verfügbar. Bitte manuell suchen.');return;}
  const controller=new AbortController();regionPending.current=controller;autoPending.current=automatic;
  setRegionBusy(true);setRegionMessage('');
  try{
   if(automatic){
    // Never trigger a browser permission prompt from an automatic lookup.
    // Safari may not expose Permissions API; provide an explicit fallback.
    try {
     const permission=await withRequestDeadline(()=>Promise.resolve(navigator.permissions?.query({name:'geolocation'})),15000,controller.signal);
     if(!permission||permission.state!=='granted'){
      if(!controller.signal.aborted&&regionActive.current)setAutoNeedsPermission(true);
      return;
     }
    } catch {
     if(!controller.signal.aborted&&regionActive.current)setAutoNeedsPermission(true);
     return;
    }
   }
   if(controller.signal.aborted)return;
   const pos=await withRequestDeadline(()=>new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:10000,maximumAge:60000})),15000,controller.signal);
   if(controller.signal.aborted)return;
   const hit=await geocoder.locate(pos.coords.latitude,pos.coords.longitude,controller.signal);
   if(!controller.signal.aborted&&regionActive.current){
    if(hit){
     setAutoNeedsPermission(false);
     setRegionState(prev=>detectRankingRegion(automatic?prev:returnToCurrentRegion(prev),hit.region));
     setScope(previous=>previous==='city'&&!hit.region.cityId?'country':previous);
     if(!automatic){setRegionOpen(false);setRegionHits([]);}
    }
    else setRegionState(prev=>detectRankingRegion(prev,null));
    if(!hit){if(automatic)setAutoNeedsPermission(true);else setRegionMessage('Kein Ort erkannt. Bitte manuell suchen.');}
   }
  }catch{if(regionActive.current&&!controller.signal.aborted){if(automatic)setAutoNeedsPermission(true);else setRegionMessage('Standort nicht verfügbar. Bitte manuell suchen.');}}
  finally{if(regionPending.current===controller){regionPending.current=null;autoPending.current=false;if(regionActive.current)setRegionBusy(false);}}
 },[geocoder]);
 useEffect(()=>{
  // Route changes or tab changes retire all pending location requests.
  setRegionOpen(false);setRegionHits([]);setRegionMessage('');
  if(regionPending.current){if(autoPending.current)autoAttempted.current=false;regionPending.current.abort();}
 },[location.key,tab]);
 // Automatic lookup is opt-in, only with previously granted OS permission.
 useEffect(()=>{
  if(!regional||!autoRegion||scope==='global'||regionState.browsing||regionBusy||autoAttempted.current)return;
  autoAttempted.current=true;
  void locateRegion(true);
 },[regional,autoRegion,scope,regionState.browsing,regionBusy,locateRegion]);
 // No location transmission without explicit lookup or automatic opt-in.
 const searchRegion=async()=>{
  if(regionPending.current||regionInput.trim().length<2)return;
  const controller=new AbortController();regionPending.current=controller;
  setRegionBusy(true);setRegionMessage('');setRegionHits([]);
  try{
   const hits=await geocoder.search(regionInput,undefined,controller.signal,scope==='global'?undefined:scope);
   if(regionActive.current&&!controller.signal.aborted){setRegionHits(hits);if(!hits.length)setRegionMessage('Keine passenden Orte gefunden.');}
  }catch{if(regionActive.current&&!controller.signal.aborted)setRegionMessage('Ortssuche nicht verfügbar. Bitte erneut versuchen.');}
  finally{if(regionPending.current===controller){regionPending.current=null;if(regionActive.current)setRegionBusy(false);}}
 };
 const closeRegion=useCallback(()=>{
  if(!autoPending.current)regionPending.current?.abort();
  setRegionOpen(false);setRegionHits([]);setRegionMessage('');
 },[]);
 useEffect(()=>{
  if(!regionOpen)return;
  const escape=(event:globalThis.KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();closeRegion();}};
  document.addEventListener('keydown',escape);
  return()=>document.removeEventListener('keydown',escape);
 },[regionOpen,closeRegion]);
 const regionControls=regional?<div>
  <div className="arena-distance" role="group" aria-label="Ranglistenregion">
   {(['city','country','global'] as const).map((item,i)=><button key={item} type="button" aria-pressed={scope===item} className={scope===item?'is-active':''} onClick={()=>{if(autoPending.current)autoAttempted.current=false;regionPending.current?.abort();setScope(item);setRegionOpen(false);setRegionHits([]);setRegionMessage('');}}>{['STADT','LAND','GLOBAL'][i]}</button>)}
  </div>
  {scope!=='global'&&<div className="arena-scope-note">
   <button type="button" aria-expanded={regionOpen} onClick={()=>{if(regionOpen)closeRegion();else setRegionOpen(true);}}>{scopeLabel} · ORT WÄHLEN ›</button>
   {autoRegion&&autoNeedsPermission&&<p className="text-xs text-white/70" role="status">Automatische Ortung nicht verfügbar. Über „Ort wählen“ und „Mein Standort“ erneut versuchen.</p>}
   {regionOpen&&createPortal(<div role="dialog" aria-modal="true" aria-label="Ort auswählen" className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 p-4 normal-case not-italic tracking-normal" onClick={closeRegion}><div className="w-full max-w-sm max-h-[70dvh] overflow-y-auto overscroll-contain rounded-2xl border border-cyan-300/60 bg-[#101629] p-4 space-y-3 text-left text-sm text-white" onClick={e=>e.stopPropagation()}><div className="flex items-center justify-between"><strong>Ort auswählen</strong><button type="button" aria-label="Schließen" onClick={closeRegion}>✕</button></div>
    <p className="text-xs text-white/70">Nur Anzeige. Deine Profilregion bleibt gleich.</p>
    <label htmlFor="legends-region-search">{scope==='country'?'Land suchen':'Stadt suchen'}</label>
    <div className="flex gap-2"><input id="legends-region-search" className="min-w-0 flex-1 bg-black/30 text-white text-base" value={regionInput} maxLength={100} disabled={regionBusy} onChange={e=>{setRegionInput(e.target.value);setRegionHits([]);setRegionMessage('');}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();if(!regionBusy)void searchRegion();}}}/><button type="button" disabled={regionBusy||regionInput.trim().length<2} onClick={()=>void searchRegion()}>SUCHEN</button></div>
    <button type="button" disabled={regionBusy} onClick={()=>void locateRegion()}>MEIN STANDORT</button>
    <label className="flex items-center gap-2"><input type="checkbox" checked={autoRegion} onChange={e=>changeAutoRegion(e.target.checked)}/> Standort beim Öffnen automatisch erkennen</label>
    <p>Photon / © OpenStreetMap-Mitwirkende. Bei Standortabfrage werden gerundete Koordinaten an Photon übertragen. Automatisch nur mit deiner Zustimmung und erteilter Standortberechtigung. Die Einstellung gilt für dieses Gerät.</p>
    {regionHits.map(({region,context})=><button className="block w-full min-w-0 rounded-lg border border-cyan-300/30 px-3 py-2 text-left [overflow-wrap:anywhere]" key={region.countryCode+':'+(region.cityId??'country')} type="button" disabled={regionBusy} onClick={()=>{setRegionState(prev=>browseRankingRegion(prev,region));setScope(region.cityId?'city':'country');setRegionOpen(false);setRegionHits([]);}}>{region.cityName?region.cityName+' · ':''}{region.countryName}{context?' · '+context:''}</button>)}
    {regionBusy&&<p role="status">LÄDT …</p>}{regionMessage&&<p role="status">{regionMessage}</p>}
   </div></div>,document.body)}
  </div>}
 </div>:null;
 const consentKey=JSON.stringify([userId??null,revision]);
 const currentBoard=currentLeaderboardSnapshot(board,boardKey);
 const rows=currentBoard?.rows??[];
 const error=currentBoard?.error??null;
 const loading=tab!=='rivals'&&!currentBoard;
 const consent=currentLeaderboardSnapshot(consentResult,consentKey)?.value??null;
 const contentRef=useRef<HTMLDivElement>(null);
 const history=useRunnerHistory(userId, false, sessionSignal);
 const rivals=useMemo(()=>summarizeRivals(history.races),[history.races]);
 const finished=useMemo(()=>history.races.filter(r=>r.completed).slice(0,5),[history.races]);
 const currentName=displayName?.trim()||'DU';
 const refresh=useCallback(()=>setRevision(n=>n+1),[]);
 const resetScroll=()=>{if(contentRef.current)contentRef.current.scrollTop=0;};

 useEffect(()=>{
  if(tab==='rivals'){setBoard(null);return;}
  let active=true;setBoard(null);
  if(regional&&!regionArgs){setBoard({key:boardKey,rows:[],error:'Bitte eine Stadt oder ein Land auswählen.'});return;}
  const controller=new AbortController();
  async function load(){
   try {
    if(tab==='ladder'&&eloEnabled){
     const response=await withRequestDeadline(signal=>(regional?supabase.rpc('list_beta_runnit_regional_elo',{p_limit:10,...regionArgs}):supabase.rpc('list_beta_runnit_elo',{p_limit:10})).abortSignal(signal),15000,controller.signal);
     if(!active)return;
     if(response.error||!Array.isArray(response.data))throw response.error||new Error('Invalid ELO response');
     assertLeaderboardRows(response.data as EloRow[],10,userId);
     const normalized:BoardRow[]=(response.data as EloRow[]).map(r=>{
      if(!Number.isSafeInteger(r.rating)||!Number.isSafeInteger(r.upset_wins)||r.upset_wins<0||r.upset_wins>r.wins_count)throw new Error('Invalid ELO row');
      return {rank_position:r.rank_position,user_id:r.user_id,username:r.username,value:r.rating,races_count:r.races_count,wins_count:r.wins_count,upset_wins:r.upset_wins};
     });
     if(active)setBoard({key:boardKey,rows:normalized.sort((a,b)=>a.rank_position-b.rank_position),error:null});
     return;
    }
    const response=await withRequestDeadline(signal=>(tab==='ladder'
     ?supabase.rpc('list_beta_duel_leaderboard',{p_target_distance_m:null,p_limit:100})
     :regional?supabase.rpc('list_beta_runnit_regional_records',{p_metric:metric,p_distance_m:distance,p_limit:10,...regionArgs}):supabase.rpc('list_beta_runnit_records',{p_metric:metric,p_distance_m:distance,p_limit:100})).abortSignal(signal),15000,controller.signal);
    if(!active)return;
    // Only a confirmed list can establish an empty public ranking.
    if(response.error||!Array.isArray(response.data))throw response.error||new Error('Invalid leaderboard response');
    assertLeaderboardRows(response.data as (PublicRow|RecordRow)[],regional?10:100,regional?userId:undefined);
    const normalized:BoardRow[]=tab==='ladder'
      ?(response.data as PublicRow[]).map(r=>({rank_position:r.rank_position,user_id:r.user_id,username:r.username,value:r.wins_count,races_count:r.races_count,wins_count:r.wins_count}))
      :(response.data as RecordRow[]).filter(r=>{
        const value=r.metric_value;
        if(value===null)return false;
        if(typeof value!=='number'||!Number.isFinite(value)||value<0||
          ((metric==='times'||metric==='speed'||metric==='acceleration')&&value===0)||
          (metric==='wins'&&value!==r.wins_count)||
          (metric==='duels'&&value!==r.races_count)||
          (metric==='streak'&&(!Number.isSafeInteger(value)||value>r.wins_count)))throw new Error('Invalid record value');
        return true;
      }).map(r=>({rank_position:r.rank_position,user_id:r.user_id,username:r.username,value:r.metric_value!,races_count:r.races_count,wins_count:r.wins_count}));
    if(active)setBoard({key:boardKey,rows:normalized,error:null});
   }catch{if(active)setBoard({key:boardKey,rows:[],error:'Wertung konnte nicht geladen werden.'});}
  }
  void load();return()=>{active=false;controller.abort();};
 },[tab,metric,distance,boardKey]);
 useEffect(()=>{
  if(!userId){setConsentResult(null);return;}
  let active=true;setConsentResult(null);
  const controller=new AbortController();
  async function loadConsent(){
   try{
    const {data,error}=await withRequestDeadline(signal=>supabase.from('users').select('leaderboard_opt_in').eq('id',userId!).abortSignal(signal).maybeSingle(),15000,controller.signal);
    if(active)setConsentResult({key:consentKey,value:error||typeof data?.leaderboard_opt_in!=='boolean'?null:data.leaderboard_opt_in});
   }catch{if(active)setConsentResult({key:consentKey,value:null});}
  }
  void loadConsent();
  return()=>{active=false;controller.abort();};
 },[userId,consentKey]);
 useEffect(()=>{
  return subscribeVisibleRefresh(refresh, window, document);
 },[userId,refresh]);

 const selectTab=(next:PageTab)=>{setTab(next);resetScroll();};
 const onKey=(e:KeyboardEvent<HTMLButtonElement>,i:number)=>{
  const index=e.key==='ArrowRight'?(i+1)%tabs.length:e.key==='ArrowLeft'?(i+tabs.length-1)%tabs.length:e.key==='Home'?0:e.key==='End'?tabs.length-1:-1;
  if(index<0)return;e.preventDefault();selectTab(tabs[index].id);
  e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[index]?.focus();
 };
 const rival=rivals[0],champ=rows[0];
 const ownLadderRow=tab==='ladder'&&userId&&consent===true?rows.find(r=>r.user_id===userId):undefined;

 return <main className="arena-screen runnit-competition runnit-legends" aria-label="RUNNIT Legends">
  <div className="arena-stage">
   <header className="arena-hero" aria-label="RUNNIT LEGENDS">
    <span className="legends-hero-crown" aria-hidden="true"><Crown /></span>
    <h1>LEGENDS</h1>
    <p className="arena-hero-bottom"><span>RIVALEN</span> · <b>WERTUNG</b> · <em>REKORDE</em></p>
   </header>
   <nav className="arena-tabs" role="tablist" aria-label="Ranglistenbereiche">
    {tabs.map(({id,label,Icon},i)=><button key={id} role="tab" id={'competition-tab-'+id}
      type="button" aria-selected={tab===id} aria-controls="competition-panel"
      tabIndex={tab===id?0:-1} className={tab===id?'is-active':''}
      onClick={()=>selectTab(id)} onKeyDown={e=>onKey(e,i)}><Icon aria-hidden="true"/><span>{label}</span></button>)}
   </nav>
   <div ref={contentRef} className="arena-content" role="tabpanel" id="competition-panel" aria-labelledby={'competition-tab-'+tab}>
    {tab==='rivals'?<div className="arena-rivals arena-panel-area">
     <SectionBar icon={<Swords/>}>RIVALEN <em>// 1V1</em></SectionBar>
     {!userId?<div className="arena-live-message"><Users size={30}/>
       <p>Melde dich an, um echte Rivalen und eure Duellbilanz zu sehen.</p>
       <Link to="/login?next=%2Fleaderboard">ANMELDEN <ArrowRight size={16}/></Link></div>:
      history.loading?<div role="status" className="arena-live-message">DUELLE LADEN …</div>:
      history.error?<div role="alert" className="arena-live-message">{history.error}<button onClick={history.refresh} type="button">NOCHMAL</button></div>:
      <>
       <section className="arena-showdown" aria-label="Deine meistgespielte Rivalität">
        <span className="legends-showdown-art legends-showdown-art--left" aria-hidden="true"/>
        <span className="legends-showdown-art legends-showdown-art--right" aria-hidden="true"/>
        {rival?<div className="arena-showdown-people">
         <div className="arena-showdown-person"><Avatar large/><strong>{currentName}</strong><span>{countLabel(rival.wins,'SIEG','SIEGE')}</span></div>
         <div className="arena-versus"><strong>VS</strong><small>DUELL-BILANZ</small><b>{rival.wins} : {rival.losses}</b></div>
         <div className="arena-showdown-person"><Avatar large/><strong>{rival.name}</strong><span>{countLabel(rival.losses,'SIEG','SIEGE')}</span></div>
        </div>:<div className="arena-rivals-empty">Noch keine vollständig gespeicherten Duelle gegen andere Spieler.</div>}
        <Link className="arena-rematch" to="/map">» NEUES DUELL</Link>
       </section>
       <div className="arena-duel-grid">
        <section className="arena-duel-panel"><h2><Users aria-hidden="true"/> DEINE RIVALEN</h2>
         {rivals.length?rivals.slice(0,5).map(r=>
          <div key={r.userId} className="arena-mini-row"><Avatar/><span title={r.name}>{r.name}</span><b>{r.wins}:{r.losses}</b></div>
         ):<p className="arena-mini-empty">Keine Rivalen erfasst.</p>}
        </section>
        <section className="arena-duel-panel arena-duel-panel--magenta"><h2><Trophy aria-hidden="true"/> LETZTE DUELLE</h2>
         {finished.length?finished.map(r=>
          <div key={r.id} className="arena-mini-row">
           <span title={r.opponentName||'Runner'}>{r.opponentName||'RUNNER'}</span>
           <b>{r.outcome==='won'?'SIEG':r.outcome==='lost'?'NIED.':'REMIS'}</b>
          </div>):<p className="arena-mini-empty">Noch keine Ergebnisse.</p>}
        </section>
       </div>
       <div className="arena-self-strip" aria-label="Gespeicherte Duellbilanz">
        <span className="legends-summary"><strong>{history.totals.completedDuels}</strong><small>DUELLE</small></span>
        <span className="legends-summary"><strong>{history.totals.wins}</strong><small>SIEGE</small></span>
        <span className="legends-summary"><strong>{history.totals.losses}</strong><small>NIED.</small></span>
       </div>
      </>}
    </div>:tab==='ladder'?<div className="arena-ladder arena-panel-area">
     <SectionBar icon={<BarChart3/>}>RANGLISTE <em>{eloEnabled?'// ELO BETA':'// SIEGE'}</em></SectionBar>
     {regionControls}<p className="arena-scope-note">{scopeLabel} · FREIGEGEBENE ERGEBNISSE</p>
     <div className="arena-ladder-grid">
      <Board title={eloEnabled?"ELO":"DUELLSIEGE"} rows={rows} metric="wins" userId={userId} loading={loading} error={error} refresh={refresh} scopeLabel={scopeLabel}/>
      <aside className="arena-live-personal" aria-label="Deine Wettkampfbilanz">
       <UserRound size={18} aria-hidden="true"/><strong>{userId?currentName:'GAST'}</strong>
       <span>{userId?(countLabel(history.totals.wins,'SIEG','SIEGE')+' · '+countLabel(history.totals.completedDuels,'DUELL','DUELLE')):'ANMELDEN FÜR DEINE BILANZ'}</span>
       {ownLadderRow&&<b>RANG #{ownLadderRow.rank_position}</b>}
       {eloEnabled&&ownLadderRow&&<span>{ownLadderRow.value} ELO · {ownLadderRow.upset_wins} SIEGE GEGEN STÄRKERE</span>}
       {userId&&consent===false&&<Link to="/profile">RANGLISTE FREIGEBEN ›</Link>}
      </aside>
     </div>
    </div>:<div className="arena-legends arena-panel-area">
     <SectionBar icon={<Trophy/>}>REKORDE <em>// BETA</em></SectionBar>
     {regionControls}<div className="arena-metrics" role="group" aria-label="Rekordkategorie">
      {metrics.map(({id,label,Icon})=><button type="button" key={id}
       aria-pressed={metric===id} className={'arena-metric'+(metric===id?' is-active':'')}
       onClick={()=>{setMetric(id);resetScroll();}}><Icon aria-hidden="true"/><span>{label}</span></button>)}
     </div>
     <div className="arena-champion" aria-label="Bester öffentlich freigegebener Datensatz">
      {metric==='times'&&<div className="arena-distance" role="group" aria-label="Renndistanz">
       {RECORDED_DISTANCES.map(d=><button key={d} type="button" aria-pressed={distance===d}
        className={distance===d?'is-active':''} onClick={()=>{setDistance(d);resetScroll();}}>{d} M{d===75?'*':''}</button>)}
      </div>}
      <div className="arena-champion-main">
       <div className="arena-champion-avatar"><Crown aria-hidden="true"/><Avatar large/></div>
       <div className="arena-champion-name"><strong>{loading?'WIRD GELADEN':champ?.username||'NOCH OFFEN'}</strong><span>{metricLabel(metric)}</span></div>
       <strong className="arena-champion-score">{!loading&&champ?valueText(champ.value,metric):'—'}</strong>
      </div>
     </div>
     <Board title={metricLabel(metric)+(metric==='times'?' · '+distance+' M'+(distance===75?' (ARCHIV)':''):'')}
      rows={rows} metric={metric} userId={userId} loading={loading} error={error} refresh={refresh} scopeLabel={scopeLabel}/>
    </div>}
   </div>
   <div className="arena-beta-note" role="note"><ShieldAlert size={12} aria-hidden="true"/>
    BETA · DUELLE · NOCH NICHT MANIPULATIONSSICHER
   </div>
  </div>
  <BottomNav/>
 </main>;
}
