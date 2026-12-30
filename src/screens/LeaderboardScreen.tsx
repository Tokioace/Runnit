import { preferenceKey, readPref } from '../street/motion/settings';
import { recordSpeedPrecision } from '../lib/recordSpeed';
import { RankingPodium, RankChange } from './RankingPodium.tsx';
import { RankingPanel } from './RankingPanel.tsx';
import { rememberArea, useRankingVisit } from '../lib/rankingVisit.ts';
import {legacySprint60} from '../lib/legacySprint60';
import { PersonalPlace, RankedResults, usePodiumSuspension, useRankingRows, type ListOrigin } from './AccountRankings';
import { podiumEnabled, sprintPages, recordPages, type RecordMetric, type RankedRecord } from '../db/sprintPages';
import type { PublicStandings } from '../db/homeStandings';
import { rankingMovement, recordMovement } from '../lib/rankingMovement';
import { recordDestinations, recordPath, recordSelection, type RecordTab as PageTab } from '../lib/recordNavigation';
import { SPRINT_DISTANCES } from '../lib/sprintDistance.ts';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BarChart3, Check, ChevronDown, MapPin, RefreshCw, SlidersHorizontal, Swords, Trophy, Users, X } from 'lucide-react';
import { boardClock, BoardRank, Screen, tiedTimes } from '../street/social/RankingUI';
import RaceCrest from '../street/ui/RaceCrest';
import Runner from '../street/motion/Runner';
import { pendingConsentWrite, rankingPrivacy } from '../lib/rankingPrivacy';
import '../street/ui/aero.css';
import '../styles/accountRankings.css';
import '../styles/recordOptions.css';
import { useRunnerHistory } from '../hooks/useRunnerHistory';
import { summarizeRivals } from '../lib/competition';
import { supabase } from '../lib/supabaseClient';
import { assertLeaderboardRows, currentLeaderboardSnapshot } from '../lib/leaderboardSnapshot';
import { withRequestDeadline } from '../lib/requestDeadline';
import { subscribeVisibleRefresh } from '../lib/visibleRefresh';
import { rankingQuery, emptyRegionSelection, detectRankingRegion, browseRankingRegion, returnToCurrentRegion, type RankingScope } from '../lib/leaderboardRegion';
import { createPhotonGeocoder, type RegionHit } from '../lib/rankingGeocoder';

type Metric = 'times' | RecordMetric;
const eloEnabled = import.meta.env.VITE_BETA_ELO_ENABLED === 'true';
const regionsEnabled = import.meta.env.VITE_BETA_REGIONS_ENABLED === 'true';
type EloRow = { rank_position:number; user_id:string; username:string; rating:number; races_count:number; wins_count:number; upset_wins:number };
type BoardRow = RankedRecord & {upset_wins?:number};
type PublicRow = { rank_position:number; user_id:string; username:string; best_time_ms:number|null; races_count:number; wins_count:number };
type RecordRow = { rank_position:number; user_id:string; username:string; metric_value:number|null; races_count:number; wins_count:number };
const tabs = [
 { id:'records',label:'Rekorde',Icon:Trophy },{ id:'ladder',label:'Wertung',Icon:BarChart3 },{ id:'rivals',label:'Rivalen',Icon:Users },
] as const;
const metrics = [
 { id:'times',label:'Bestzeiten' },
 { id:'speed',label:'Top Speed' },
 { id:'acceleration',label:'Beschleunigung' },
 { id:'wins',label:'Siege' },
 { id:'streak',label:'Siegesserie' },
 { id:'duels',label:'Duelle' },
] as const;

function metricLabel(metric:Metric):string { return metrics.find(m=>m.id===metric)?.label ?? 'REKORDE'; }
function valueText(value:number,metric:Exclude<Metric,'times'>,speedDigits:1|2=1):string {
 if(!Number.isFinite(value))return '—';
 if(metric==='speed')return (value*3.6).toFixed(speedDigits).replace('.',',')+' km/h';
 if(metric==='acceleration')return value.toFixed(2).replace('.',',')+' m/s²';
 return String(Math.round(value));
}
function countLabel(count:number,singular:string,plural:string):string {
 return String(count)+' '+(count===1?singular:plural);
}
function Board({title,rows,changes,metric,speedDigits=1,userId,showTotals=true,regional=false,limit,portraitOwner,loading,error,refresh,scopeLabel='GLOBAL'}:{speedDigits?:1|2;changes?:ReadonlyMap<string,number>;limit?:10|100;showTotals?:boolean;regional?:boolean;scopeLabel?:string;title:string;rows:readonly BoardRow[];metric:Metric;userId?:string|null;portraitOwner?:string|null;loading:boolean;error:string|null;refresh:()=>void}) {
 const own=userId?rows.find(r=>r.user_id===userId):undefined;
 // The extra regional row can disprove an outright tenth place. Beyond
 // the visible list a 951 personal time can lack either neighbour, so only
 // report a confirmed tie or the time itself there.
 const ownTimeOnly=!showTotals&&(regional||own?.rank_position===100);
 const ties=tiedTimes(!showTotals&&metric==='times'?rows.map(row=>row.value):[]);
 const format=metric==='times'?boardClock(rows.map(row=>({ms:row.value}))):(value:number)=>valueText(value,metric,speedDigits);
 // The regional and ELO endpoints can append a separate personal rank.
 // Keep it out of the continuous list and never invent the missing places.
 const field=limit===undefined?rows:rows.filter(row=>row.rank_position<=limit);
 // Null metrics may leave a gap. Never promote the next score into it, or
 // award a medal for an ambiguous tie on a legacy leaderboard.
 const first=field.slice(0,3);
 const stop=first.findIndex((row,index)=>row.rank_position!==index+1||ties.has(row.value));
 const leaders=first.slice(0,stop<0?first.length:stop).map(row=>({
   id:row.user_id,name:row.username,rank:row.rank_position,row,
 }));
 const crowned=!error&&!loading&&leaders.length>0;
 const {list,rows:rest}=useRankingRows<BoardRow,HTMLOListElement>(field,leaders.length,own?.rank_position);
 const range=limit===undefined?countLabel(field.length,'Platz','Plätze'):'Top '+limit;
 const heading=<header className={crowned?'sr-only':undefined}><h2>{title}</h2><span className="soc-standing">{scopeLabel} · {range}</span></header>;
 return <section className={'soc-league record-board '+(crowned?'ranking-board record-podium':'aero-glass')} aria-label={range+' · '+title} aria-busy={loading}>
  {crowned?<div className="ranking-crown">
   {heading}
   <RankingPodium leaders={leaders} changes={changes} mine={portraitOwner===userId?leaders.find(place=>place.row===own):undefined}
     time={place=>format(place.row.value)}
     detail={showTotals?place=>(place.row===own?'Du · ':'')+countLabel(place.row.races_count,'Duell','Duelle'):undefined}/>
  </div>:heading}
  {loading?<p role="status">Ergebnisse laden …</p>:
   error?<div role="alert"><p>{error}</p><button type="button" className="aero-button" onClick={refresh}><RefreshCw size={18} aria-hidden/>Erneut laden</button></div>:
   rows.length===0?<p role="status">Noch keine freigegebenen Ergebnisse in dieser Wertung.</p>:
   rest.length>0&&<ol ref={list} start={leaders.length+1}>{rest.map(row=>
    'offset' in row?<li key={'gap-'+row.offset} aria-hidden="true" style={{height:row.height}}/>:
    <li key={row.user_id} aria-posinset={row.rank_position} aria-setsize={field.length} className={'soc-row'+(row.user_id===userId?' soc-earned':'')}>
     <div className="soc-line" data-rank={ties.has(row.value)?'tie':row.rank_position}>
      <BoardRank rank={row.rank_position} tied={ties.has(row.value)}/>
      {row===own && portraitOwner && portraitOwner===userId ? <Runner userId={portraitOwner} head className="soc-badge"/> :
       <RaceCrest name={row.username} className="soc-badge"/>}
      <div className="soc-grow"><b><bdi>{row.username}</bdi></b>
       <small>{row.user_id===userId?'Du · ':''}{showTotals?countLabel(row.races_count,'Duell','Duelle'):
        ties.has(row.value)?<span aria-hidden="true">Zeitgleich</span>:'Bestzeit'}</small>
      </div>
      <RankChange delta={changes?.get(row.user_id)}/>
      <strong>{format(row.value)}</strong>
     </div>
    </li>)}</ol>}
  {!loading&&!error&&own&&!showTotals&&limit!==undefined&&own.rank_position>limit&&<p>{ties.has(own.value)?'Du · Zeitgleich':ownTimeOnly?'Deine Bestzeit':<>Dein Rang <b>#{own.rank_position}</b></>} · {format(own.value)}</p>}
 </section>;
}

export default function LeaderboardScreen({userId:account,displayName,sessionSignal}:{userId?:string|null;displayName?:string|null;sessionSignal?:AbortSignal}) {
 const location = useLocation();
 const expired=useSyncExternalStore(stop=>{
  sessionSignal?.addEventListener('abort',stop);
  return ()=>sessionSignal?.removeEventListener('abort',stop);
 },()=>!!sessionSignal?.aborted,()=>!!sessionSignal?.aborted);
 const userId=expired?undefined:account;
 // Only the current login can select a local wardrobe. A public row or
 // display name never supplies the account used to read a portrait.
 const portraitOwner=sessionSignal?userId:undefined;
 const navigate=useNavigate();
 const {tab,distance}=recordSelection(location.search);
 const destinations=recordDestinations(tab,distance);
 // The 951 server filters best times by distance, but its totals and
 // cross-distance categories still include retired sprints.
 const legacyTotals=legacySprint60(60);
 const personalOnly=legacyTotals && tab==='ladder';
 const [chosenMetric,setMetric]=useState<Metric>('times');
 const metric=legacyTotals?'times':chosenMetric;
 const [board,setBoard]=useState<{key:string;rows:BoardRow[];error:string|null;
   complete?:boolean; standings?:PublicStandings; changes?:ReadonlyMap<string,number>}|null>(null);
 const [selected,setSelected]=useState<{key:string;session?:AbortSignal;id:string;origin?:ListOrigin}>();
 const [consentResult,setConsentResult]=useState<{key:string;value:boolean|null}|null>(null);
 const [revision,setRevision]=useState(0);
 const [suspended,suspend]=usePodiumSuspension();
 const visit=useRankingVisit();
 const previousArea=podiumEnabled&&regionsEnabled&&!legacyTotals?visit.current.area:undefined;
 const [regionState,setRegionState]=useState(()=>browseRankingRegion(emptyRegionSelection,previousArea?.place));
 const optionsDialog=useRef<HTMLDialogElement>(null);
 const optionsButton=useRef<HTMLButtonElement>(null);
 const regionButton=useRef<HTMLButtonElement>(null);
 const previousScope=useRef<RankingScope>('global');
 const [regionOpen,setRegionOpen]=useState(false);
 const [regionInput,setRegionInput]=useState('');
 const [regionHits,setRegionHits]=useState<RegionHit[]>([]);
 const [regionBusy,setRegionBusy]=useState(false);
 const [regionMessage,setRegionMessage]=useState('');
 // A device-wide preference has no known owner. Never inherit it on a
 // shared phone, even when iOS already grants location to the app.
 const autoRegionKey=portraitOwner?preferenceKey(portraitOwner,'autoRegion'):undefined;
 const [autoOwner,setAutoOwner]=useState(()=>portraitOwner&&readPref(portraitOwner,'autoRegion')==='yes'?portraitOwner:undefined);
 const autoRegion=!!portraitOwner&&autoOwner===portraitOwner;
 const [scope,setScope]=useState<RankingScope>(()=>previousArea?.scope??(autoRegion?'city':'global'));
 const autoAttempted=useRef(false);
 const [autoNeedsPermission,setAutoNeedsPermission]=useState(false);
 const autoPending=useRef(false);
 const changeAutoRegion=(enabled:boolean)=>{
  if(!autoRegionKey||sessionSignal?.aborted)return;
  if(!enabled&&autoPending.current)regionPending.current?.abort();
  try{if(enabled)localStorage.setItem(autoRegionKey,'yes');else localStorage.removeItem(autoRegionKey);}catch{/* session-only preference */}
  autoAttempted.current=false;
  setAutoNeedsPermission(false);
  setAutoOwner(enabled?portraitOwner:undefined);
 };
 const [geocoder]=useState(()=>createPhotonGeocoder());
 const regionPending=useRef<AbortController|null>(null);
 const regionActive=useRef(false);
 const regional=!personalOnly&&regionsEnabled&&(tab==='records'||(tab==='ladder'&&eloEnabled));
 const query=rankingQuery(regionState,scope);
 const effectiveRegion=regionState.browsing??regionState.detected;
 useEffect(()=>{
  if(!regional||!podiumEnabled||legacyTotals||expired)return;
  const place=effectiveRegion??undefined;
  if(scope==='global')rememberArea(visit.current,{scope,place});
  if(scope==='country'&&place)rememberArea(visit.current,{scope,place});
  if(scope==='city'&&place?.cityId&&place.cityName)
    rememberArea(visit.current,{scope,place:{...place,cityId:place.cityId,cityName:place.cityName}});
 },[visit,regional,legacyTotals,expired,scope,effectiveRegion]);
 const scopeLabel=!regional||scope==='global'?'GLOBAL':scope==='country'?(effectiveRegion?.countryName??'LAND'):effectiveRegion?.cityName??'STADT';
 const regionArgs=query?{p_scope:query.scope,p_country:query.scope==='global'?null:query.countryCode,p_city:query.scope==='city'?query.cityId:null}:null;
 // A refresh replaces the results, but the rival is still a choice for
 // this exact competition. Never carry a time, rank or portrait across reads.
 const comparisonKey=JSON.stringify([userId??null,tab,metric,distance,legacyTotals,regional?query:null]);
 const boardKey=JSON.stringify([comparisonKey,revision]);
 useEffect(()=>{
  const retire=()=>{regionActive.current=false;regionPending.current?.abort();};
  regionActive.current=!sessionSignal?.aborted;
  sessionSignal?.addEventListener('abort',retire,{once:true});
  return()=>{sessionSignal?.removeEventListener('abort',retire);retire();};
 },[sessionSignal]);
 const locateRegion=useCallback(async(automatic=false)=>{
  if(!regionActive.current||regionPending.current)return;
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
  if(!regionActive.current||regionPending.current||regionInput.trim().length<2)return;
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
 const closeOptions=()=>{
  closeRegion();
  if(regional&&!query)setScope(previousScope.current);
  optionsDialog.current?.close();
  optionsButton.current?.focus({preventScroll:true});
 };
 useEffect(()=>{
  if(!regionOpen && optionsDialog.current?.open)regionButton.current?.focus({preventScroll:true});
 },[regionOpen]);
 const regionControls=regional?<div className="record-area">
  <div className="record-segments" role="group" aria-label="Ranglistenregion">
   {(['city','country','global'] as const).map((item,i)=><button key={item} type="button" aria-pressed={scope===item} onClick={()=>{
     if(scope===item)return;
     // Choosing a country can discard the city used when this dialog
     // opened. Cancel an unfinished search back to the last valid list.
     if(query)previousScope.current=scope;
     if(autoPending.current)autoAttempted.current=false;
     regionPending.current?.abort();
     setScope(item);
     setRegionOpen(!rankingQuery(regionState,item));
     setRegionHits([]);setRegionMessage('');
   }}>{['Stadt','Land','Global'][i]}</button>)}
  </div>
  {scope!=='global'&&<>
   <button ref={regionButton} className="record-place" type="button" aria-expanded={regionOpen}
     onClick={()=>{if(regionOpen)closeRegion();else setRegionOpen(true);}}>
    <MapPin size={18} aria-hidden/><span>{query&&<><bdi>{scopeLabel}</bdi> · </>}Ort wählen</span><ChevronDown size={18} aria-hidden/>
   </button>
   {autoRegion&&autoNeedsPermission&&<p role="status">Automatische Ortung nicht verfügbar. Über „Ort wählen“ und „Mein Standort“ erneut versuchen.</p>}
   {regionOpen&&<div className="record-search">
    <p>Nur Anzeige. Deine Profilregion bleibt gleich.</p>
    <label htmlFor="legends-region-search">{scope==='country'?'Land suchen':'Stadt suchen'}</label>
    <div className="record-search-input">
     <input id="legends-region-search" value={regionInput} maxLength={100} readOnly={regionBusy}
       onChange={e=>{setRegionInput(e.target.value);setRegionHits([]);setRegionMessage('');}}
       onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();if(!regionBusy)void searchRegion();}}}/>
     <button type="button" disabled={regionBusy||regionInput.trim().length<2} onClick={()=>void searchRegion()}>Suchen</button>
    </div>
    {regionBusy&&<p role="status">Suche läuft …</p>}{regionMessage&&<p role="status">{regionMessage}</p>}
    {regionHits.map(({region,context})=><button className="record-hit" key={region.countryCode+':'+(region.cityId??'country')}
      type="button" disabled={regionBusy} onClick={()=>{
        setRegionState(prev=>browseRankingRegion(prev,region));setScope(region.cityId?'city':'country');
        setRegionOpen(false);setRegionHits([]);
      }}><bdi>{region.cityName?region.cityName+' · ':''}{region.countryName}{context?' · '+context:''}</bdi></button>)}
    <button type="button" disabled={regionBusy} onClick={()=>void locateRegion()}>Mein Standort</button>
    {autoRegionKey&&<label className="record-auto"><input type="checkbox" checked={autoRegion} onChange={e=>changeAutoRegion(e.target.checked)}/> Standort beim Öffnen automatisch erkennen</label>}
    <p>Suchtext oder gerundeter Standort an Photon · © OpenStreetMap-Mitwirkende. {autoRegionKey?'Nur für dieses Konto auf diesem Gerät und mit Standortberechtigung.':'Standort nur auf Anfrage.'}</p>
   </div>}
  </>}
 </div>:null;
 const consentKey=JSON.stringify([userId??null,revision]);
 const currentBoard=currentLeaderboardSnapshot(board,boardKey);
 const rows=currentBoard?.rows??[];
 const error=currentBoard?.error??null;
 const skipBoard=personalOnly || (tab==='records' && metric==='times' && legacySprint60(distance));
 const loading=tab!=='rivals'&&!skipBoard&&!currentBoard;
 const consent=currentLeaderboardSnapshot(consentResult,consentKey)?.value??null;
 const contentRef=useRef<HTMLDivElement>(null);
 const history=useRunnerHistory(tab==='records'?undefined:userId, false, sessionSignal);
 const rivals=useMemo(()=>summarizeRivals(history.races),[history.races]);
 const finished=useMemo(()=>history.races.filter(r=>r.completed&&!r.archivedPersonal&&r.outcome!=='pending').slice(0,5),[history.races]);
 const currentName=displayName?.trim()||'DU';
 const refresh=useCallback(()=>{suspend(false);setRevision(n=>n+1);},[suspend]);
 const resetScroll=()=>{if(contentRef.current)contentRef.current.scrollTop=0;};
 useEffect(()=>{resetScroll();},[comparisonKey]);

 const chosen=selected?.key===comparisonKey && selected.session===sessionSignal ? selected.id : undefined;
 useEffect(()=>{
  if(!selected)return;
  if(chosen===undefined){setSelected(undefined);return;}
  // The new comparison may replace the unavailable message in this commit.
  const comparison=contentRef.current?.querySelector<HTMLElement>('.soc-match');
  comparison?.focus({preventScroll:true});
  comparison?.scrollIntoView({block:'start'});
 },[selected,chosen]);

 useEffect(()=>{
  if(tab==='rivals'||skipBoard){setBoard(null);return;}
  let active=true;setBoard(null);
  if(regional&&!regionArgs){setBoard({key:boardKey,rows:[],error:'Bitte eine Stadt oder ein Land auswählen.'});return;}
  const controller=new AbortController();
  async function load(){
   try {
    const pending=userId && pendingConsentWrite(sessionSignal);
    if(pending){await pending;if(!active||sessionSignal?.aborted)return;}
    if(podiumEnabled && !legacyTotals && tab==='records' && metric==='times'){
     const standings=await sprintPages(supabase,portraitOwner??undefined,distance,controller.signal,
       regional && regionArgs ? regionArgs : undefined,portraitOwner ? sessionSignal : undefined);
     if(!active || (portraitOwner && sessionSignal?.aborted)) return;
     const scopeKey=regional && query?.scope!=='global'?JSON.stringify(regionArgs):'global';
     const changes=rankingMovement(standings,distance,portraitOwner??undefined,sessionSignal,false,scopeKey);
     setBoard({key:boardKey,rows:[],error:null,standings,changes});
     return;
    }
    if(tab==='ladder'&&eloEnabled){
     const response=await withRequestDeadline(signal=>(regional?supabase.rpc('list_beta_runnit_regional_elo',{p_limit:10,...regionArgs}):supabase.rpc('list_beta_runnit_elo',{p_limit:10})).abortSignal(signal),15000,controller.signal);
     if(!active)return;
     if(response.error||!Array.isArray(response.data))throw response.error||new Error('Invalid ELO response');
     assertLeaderboardRows(response.data as EloRow[],10,userId);
     const normalized:BoardRow[]=(response.data as EloRow[]).map(r=>{
      if(!Number.isSafeInteger(r.rating)||!Number.isSafeInteger(r.upset_wins)||r.upset_wins<0||r.upset_wins>r.wins_count)throw new Error('Invalid ELO row');
      return {rank_position:r.rank_position,user_id:r.user_id,username:r.username,value:r.rating,races_count:r.races_count,wins_count:r.wins_count,upset_wins:r.upset_wins};
     });
     normalized.sort((a,b)=>a.rank_position-b.rank_position);
     if(normalized.some((row,i)=>i>0&&row.value>normalized[i-1].value))throw new Error('Invalid ELO order');
     const changes=recordMovement(normalized,'elo',regional?regionArgs:undefined,userId,sessionSignal);
     setBoard({key:boardKey,rows:normalized,error:null,changes});
     return;
    }
    // The reviewed paging contract includes the five distance-independent
    // categories. Keep ELO, the legacy scores and unmodified servers separate.
    const category=tab==='ladder'?'wins':metric;
    if(podiumEnabled && !legacyTotals && category!=='times'){
     const records=await recordPages(supabase,category,controller.signal,
       regional && regionArgs ? regionArgs : undefined,portraitOwner ? sessionSignal : undefined);
     if(!active || (portraitOwner && sessionSignal?.aborted))return;
     const changes=recordMovement(records,category,regional?regionArgs:undefined,userId,sessionSignal,true);
     setBoard({key:boardKey,rows:records,error:null,complete:true,changes});
     return;
    }
    // 951 breaks ties using mixed historic totals. Read one more result
    // to compare the cutoff without granting the eleventh runner a place.
    const lookAhead=regional&&legacyTotals&&metric==='times';
    const recordLimit=lookAhead?11:100;
    // The distance parameter is required even for cross-distance metrics.
    const response=await withRequestDeadline(signal=>(tab==='ladder'
     ?supabase.rpc('list_beta_duel_leaderboard',{p_target_distance_m:null,p_limit:100})
     :regional?supabase.rpc('list_beta_runnit_regional_records',{p_metric:metric,p_distance_m:metric==='times'?distance:50,p_limit:recordLimit,...regionArgs}):supabase.rpc('list_beta_runnit_records',{p_metric:metric,p_distance_m:metric==='times'?distance:50,p_limit:100})).abortSignal(signal),15000,controller.signal);
    if(!active)return;
    // Only a confirmed list can establish an empty public ranking.
    if(response.error||!Array.isArray(response.data))throw response.error||new Error('Invalid leaderboard response');
    assertLeaderboardRows(response.data as (PublicRow|RecordRow)[],recordLimit,regional?userId:undefined);
    const normalized:BoardRow[]=tab==='ladder'
      ?(response.data as PublicRow[]).map(r=>({rank_position:r.rank_position,user_id:r.user_id,username:r.username,value:r.wins_count,races_count:r.races_count,wins_count:r.wins_count}))
      :(response.data as RecordRow[]).filter(r=>{
        const value=r.metric_value;
        if(lookAhead&&!Number.isSafeInteger(value))throw new Error('Invalid regional time');
        if(value===null)return false;
        if(typeof value!=='number'||!Number.isFinite(value)||value<0||
          ((metric==='times'||metric==='speed'||metric==='acceleration')&&value===0)||
          (metric==='wins'&&value!==r.wins_count)||
          (metric==='duels'&&value!==r.races_count)||
          (metric==='streak'&&(!Number.isSafeInteger(value)||value>r.wins_count)))throw new Error('Invalid record value');
        return true;
      }).map(r=>({rank_position:r.rank_position,user_id:r.user_id,username:r.username,value:r.metric_value!,races_count:r.races_count,wins_count:r.wins_count}));
    normalized.sort((a,b)=>a.rank_position-b.rank_position);
    // The server assigns places, including tie-breaks. Check the same
    // ordering as the paged lists before displaying medals or rank changes.
    const fastest=tab==='records'&&metric==='times';
    if(normalized.some((row,i)=>i>0&&(fastest
      ? row.value<normalized[i-1].value : row.value>normalized[i-1].value)))
      throw new Error(regional?'Invalid regional order':'Invalid leaderboard order');
    // Legacy times can be ambiguous at the cutoff or on a tie.
    const competition=tab==='ladder'?'ladder':metric==='times'?distance:metric;
    const changes=legacyTotals?undefined:recordMovement(normalized,competition,
      regional?regionArgs:undefined,userId,sessionSignal);
    setBoard({key:boardKey,rows:normalized,error:null,changes});
   }catch{if(active)setBoard({key:boardKey,rows:[],error:'Wertung konnte nicht geladen werden.'});}
  }
  void load();return()=>{active=false;controller.abort();};
 },[tab,metric,distance,boardKey,sessionSignal,skipBoard]);
 useEffect(()=>{
  if(!userId){setConsentResult(null);return;}
  let active=true;setConsentResult(null);
  const controller=new AbortController();
  async function loadConsent(){
   try{
    const pending=pendingConsentWrite(sessionSignal);
    if(pending){await pending;if(!active||sessionSignal?.aborted)return;}
    const {data,error}=await withRequestDeadline(signal=>supabase.from('users').select('leaderboard_opt_in').eq('id',userId!).abortSignal(signal).maybeSingle(),15000,controller.signal);
    if(active)setConsentResult({key:consentKey,value:error||typeof data?.leaderboard_opt_in!=='boolean'?null:data.leaderboard_opt_in});
   }catch{if(active)setConsentResult({key:consentKey,value:null});}
  }
  void loadConsent();
  return()=>{active=false;controller.abort();};
 },[userId,consentKey,sessionSignal]);
 useEffect(()=>{
  return subscribeVisibleRefresh(refresh, window, document, {pageRestore:true,onSuspend:()=>suspend(true)});
 },[userId,refresh]);

 const selectTab=(next:PageTab)=>{
  if(tab!==next)navigate(recordPath(next,distance),{replace:true});
  resetScroll();
 };
 const onKey=(e:KeyboardEvent<HTMLButtonElement>,i:number)=>{
  const index=e.key==='ArrowRight'?(i+1)%tabs.length:e.key==='ArrowLeft'?(i+tabs.length-1)%tabs.length:e.key==='Home'?0:e.key==='End'?tabs.length-1:-1;
  if(index<0)return;e.preventDefault();selectTab(tabs[index].id);
  e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[index]?.focus();
 };
 const rival=rivals[0];
 const ownLadderRow=tab==='ladder'&&userId&&consent===true?rows.find(r=>r.user_id===userId):undefined;
 // A personal result can fall outside the loaded field. Never substitute a public position for a tied time
 // or an ambiguous last place on the legacy server.
 const own=tab!=='rivals'&&!skipBoard&&!currentBoard?.standings&&!error&&userId
   ?rows.find(row=>row.user_id===userId):undefined;
 const timeBoard=tab==='records'&&metric==='times';
 const ambiguous=own&&legacyTotals&&timeBoard&&(
   rows.some(row=>row!==own&&row.value===own.value) ||
   (own.rank_position>10&&(regional||own.rank_position===100)));
 const fieldLimit=currentBoard?.complete?undefined:legacyTotals||(tab==='ladder'&&eloEnabled)?10:100;
 const speedDigits=useMemo(()=>tab==='records'&&metric==='speed'?recordSpeedPrecision(rows):1,[tab,metric,rows]);
 const ownResult=own&&!ambiguous?(tab==='ladder'
   ? String(own.value)+(eloEnabled?' ELO':' '+(own.value===1?'Sieg':'Siege'))
   :metric==='times'?boardClock(rows.map(row=>({ms:row.value})))(own.value):valueText(own.value,metric,speedDigits)):undefined;
 const back='/leaderboard?distance='+distance;
 const historyScope='Private Bilanz aus bis zu 150 geladenen Verlaufseinträgen.';
 const historyNotice=history.loading?<p role="status">Duelle laden …</p>:history.error?
   <div role="alert">{history.error}<button className="aero-button" onClick={history.refresh} type="button">Erneut laden</button></div>:null;
 const hasFilters=tab==='records'||regional;
 const category=tab==='ladder'?'ELO':metricLabel(metric)+(metric==='times'?' · '+distance+' m':'');
 const area=scopeLabel==='GLOBAL'?'Global':scopeLabel;
 const filterName='Filter · '+category+' · '+area;
 return <Screen title="Street Rankings" scene="standings" className={currentBoard?.standings?'account-records account-rankings':'account-records'} back={back}
   caption={tab==='rivals'
    ? <span className="ranking-period"><Users size={16} aria-hidden/>Duellbilanz</span>
    : <>
      {hasFilters&&<button ref={optionsButton} type="button" className="record-filter"
        aria-haspopup="dialog" aria-label={filterName} onClick={()=>{
          previousScope.current=scope;
          setRegionOpen(regional&&!query);
          optionsDialog.current?.showModal();
        }}>
        <SlidersHorizontal size={18} aria-hidden/>
        <span><strong>{category}</strong><span>Filter · <bdi>{area}</bdi></span></span>
        <ChevronDown size={17} aria-hidden/>
      </button>}
      {!hasFilters&&!personalOnly&&<span className="ranking-period">{eloEnabled?'ELO':'Duellsiege'}</span>}
      <Link to={back} aria-label="Zeitvergleich" title="Zeitvergleich"><Swords size={19} aria-hidden/>{!hasFilters&&'Zeitvergleich'}</Link>
    </>}>
   <nav className="soc-tabs aero-glass record-tabs" role="tablist" aria-label="Ranglistenbereiche">
    {tabs.map(({id,label,Icon},i)=><button key={id} role="tab" id={'competition-tab-'+id}
      type="button" aria-selected={tab===id} aria-controls="competition-panel" tabIndex={tab===id?0:-1}
      onClick={()=>selectTab(id)} onKeyDown={e=>onKey(e,i)}><Icon size={17} aria-hidden/><span>{legacyTotals&&id==='ladder'?'Bilanz':label}</span></button>)}
   </nav>
   {hasFilters&&typeof document!=='undefined'&&createPortal(<dialog className="record-options" ref={optionsDialog}
     aria-labelledby="record-options-title" onCancel={event=>{event.preventDefault();closeOptions();}}
     onClick={event=>{if(event.target===event.currentTarget)closeOptions();}}>
    <div className="record-sheet">
     <header><h2 id="record-options-title">Rangliste filtern</h2>
      <button type="button" aria-label="Schließen" onClick={closeOptions}><X size={21} aria-hidden/></button>
     </header>
     {tab==='records'&&!legacyTotals&&<label className="record-picker">
      <span>Kategorie</span>
      <select value={metric} onChange={e=>{
        const next=metrics.find(item=>item.id===e.target.value);
        if(next)setMetric(next.id);
      }}>{metrics.map(({id,label})=><option key={id} value={id}>{label}</option>)}</select>
     </label>}
     {tab==='records'&&metric==='times'&&<div className="record-segments" role="group" aria-label="Renndistanz">
       {SPRINT_DISTANCES.map(d=><button key={d} type="button" aria-pressed={distance===d}
        onClick={()=>{if(d!==distance)navigate(recordPath(tab,d),{replace:true});}}>{d} m</button>)}
     </div>}
     {regionControls}
     <button className="record-done" type="button" disabled={regional&&!query} onClick={closeOptions}>
      <Check size={18} aria-hidden/>Ergebnisse anzeigen
     </button>
    </div>
   </dialog>,document.body)}
   <RankingPanel panel={contentRef} ranked={!!(currentBoard?.standings?.scores.length || rows.length)}
     role="tabpanel" tabIndex={0} id="competition-panel" aria-labelledby={'competition-tab-'+tab}>
    {tab==='rivals'?<>
     {!userId?<section className="aero-glass">
       <p>Melde dich an, um deine Rivalen und eure Duellbilanz zu sehen.</p>
       <Link className="aero-cta" to={destinations.login}>Anmelden</Link></section>:
      historyNotice??<>
       <section className="aero-glass record-showdown" aria-label={rival?'Deine meistgespielte Rivalität':'1v1-Duell'}>
        {rival?<div className="record-pair">
         <div>{portraitOwner ? <Runner userId={portraitOwner} head className="soc-badge"/> :
          <RaceCrest name={currentName} className="soc-badge"/>}<bdi>{currentName}</bdi><span>{countLabel(rival.wins,'Sieg','Siege')}</span></div>
         <div><strong>VS</strong><b>{rival.wins} : {rival.losses}</b></div>
         <div><RaceCrest name={rival.name} className="soc-badge"/><bdi>{rival.name}</bdi><span>{countLabel(rival.losses,'Sieg','Siege')}</span></div>
        </div>:<p>Im geladenen Verlauf fehlt ein 1v1 mit beiden Zielzeiten.</p>}
        <Link className="aero-cta" to={destinations.duel}><Swords aria-hidden size={18}/>Neues Duell</Link>
       </section>
       {history.totals.completedDuels>0?<dl className="aero-glass record-totals" aria-label="Gespeicherte Duellbilanz">
        <div><dt>Duelle</dt><dd>{history.totals.completedDuels}</dd></div>
        <div><dt>Siege</dt><dd>{history.totals.wins}</dd></div>
        <div><dt>Niederlagen</dt><dd>{history.totals.losses}</dd></div>
       </dl>:<Link className="aero-button" to="/stats?history=1">Meine Rennen</Link>}
       {!!rivals.length&&<section className="aero-glass soc-league">
        <header><h2>Deine Rivalen</h2><Link to="/rivals" className="aero-button">Alle anzeigen</Link></header>
        {rivals.slice(0,5).map(r=><div key={r.userId} className="soc-line">
          <RaceCrest name={r.name} className="soc-badge"/><bdi className="soc-grow">{r.name}</bdi><strong>{r.wins} : {r.losses}</strong>
        </div>)}
       </section>}
       {!!finished.length&&<section className="aero-glass soc-league">
        <header><h2>Letzte Duelle</h2></header>
        {finished.map(r=><div key={r.id} className="soc-line">
         <bdi className="soc-grow">{r.opponentName||'Runner'}</bdi>
         <strong>{r.outcome==='won'?'Sieg':r.outcome==='lost'?'Niederlage':'Remis'}</strong>
        </div>)}
       </section>}
      </>}
    </>:tab==='ladder'?<>
     {!personalOnly&&<Board changes={currentBoard?.changes} limit={fieldLimit} title={eloEnabled?'ELO':'Duellsiege'} rows={rows} metric="wins" userId={userId} portraitOwner={portraitOwner} loading={loading} error={error} refresh={refresh} scopeLabel={scopeLabel}/>}
     <aside className="aero-glass record-personal" aria-label="Deine Wettkampfbilanz">
      {userId?<><strong>Dein Verlauf · <bdi>{currentName}</bdi></strong>
       {historyNotice??(history.totals.completedDuels>0 ? <>
         <span>{countLabel(history.totals.wins,'Sieg','Siege')} · {countLabel(history.totals.completedDuels,'Duell','Duelle')}</span>
         <small>{historyScope}</small>
       </> : <small>Kein abgeschlossenes Duell im geladenen Verlauf (max. 150 Einträge).</small>)}
       {ownLadderRow&&<b>Öffentlicher Rang #{ownLadderRow.rank_position}</b>}
       {eloEnabled&&ownLadderRow&&<span>{ownLadderRow.value} ELO · {ownLadderRow.upset_wins} Siege gegen Stärkere</span>}
       <Link className="aero-button" to="/stats?history=1">Meine Rennen</Link>
       {consent===false&&<Link className="aero-button" to={rankingPrivacy(distance)}>Freigaben prüfen</Link>}
      </>:<Link className="aero-button" to={destinations.login}>Für deine Bilanz anmelden</Link>}
     </aside>
    </>:<>
     {skipBoard ? <div className="aero-glass soc-league">
       <p role="status">Die 60-m-Rangliste wartet auf die Bestätigung des Servers.</p>
       <Link className="aero-button" to="/leaderboard?distance=60">60 m · Serverstatus</Link>
       <Link className="aero-cta" to="/races?distance=60&mode=solo">Zum 60-m-Training</Link>
     </div> : currentBoard?.standings ? <RankedResults key={boardKey} board={currentBoard.standings}
       region={scopeLabel} distance={distance} signedIn={!!userId} changes={currentBoard.changes}
       regionArgs={regional&&regionArgs?regionArgs:undefined} suspended={suspended} sessionSignal={portraitOwner?sessionSignal:undefined}
       chosen={chosen} returnOrigin={chosen?selected?.origin:undefined}
       compare={(id,origin)=>setSelected({key:comparisonKey,session:sessionSignal,id,origin})}
       closeComparison={()=>setSelected(undefined)}/>
       : <Board changes={currentBoard?.changes} limit={fieldLimit} showTotals={!legacyTotals} regional={regional} title={metricLabel(metric)+(metric==='times'?' · '+distance+' m':'')}
      rows={rows} metric={metric} speedDigits={speedDigits} userId={userId} portraitOwner={portraitOwner} loading={loading} error={error} refresh={refresh} scopeLabel={scopeLabel}/>}
    </>}
    {personalOnly || currentBoard?.standings ? null : tab==='rivals'
     ? userId&&!historyNotice&&<p className="soc-note">{historyScope}</p>
     : <p className="soc-note">{fieldLimit!==undefined&&rows.length>=fieldLimit&&<>Top {fieldLimit} · </>}Öffentliche Rangliste aus freigegebenen 1v1-Ergebnissen. Beta · Noch nicht manipulationssicher.</p>}
    {own&&ownResult&&<PersonalPlace rank={own.rank_position} name={own.username} result={ownResult}
      userId={portraitOwner||undefined} delta={currentBoard?.changes?.get(own.user_id)} jump={fieldLimit===undefined||own.rank_position<=fieldLimit}/>}
   </RankingPanel>
 </Screen>;
}
