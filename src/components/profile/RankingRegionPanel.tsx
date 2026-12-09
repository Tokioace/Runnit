import { useEffect, useRef, useState } from 'react';
import { createMeasurementLifetime } from '../../lib/measurementLifetime';
import { withRequestDeadline } from '../../lib/requestDeadline';
import { confirmMutationIdentity } from '../../lib/accountMutationGuard';
import { supabase } from '../../lib/supabaseClient';
import { createPhotonGeocoder, type RegionHit } from '../../lib/rankingGeocoder';
import { parseRankingMembership, type RankingMembership, type RankingRegion } from '../../lib/leaderboardRegion';
export default function RankingRegionPanel({userId}:{userId:string}) {
 const [query,setQuery]=useState('');
 const [hits,setHits]=useState<RegionHit[]>([]);
 const [selected,setSelected]=useState<RankingRegion|null>(null);
 const [membership,setMembership]=useState<RankingMembership|null>(null);
 const [readRevision,setReadRevision]=useState(0);
 const [loading,setLoading]=useState(true);
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const [lifetime]=useState(()=>createMeasurementLifetime());
 const lock=useRef(false);
 const pending=useRef<AbortController|null>(null);
 const [geocoder]=useState(()=>createPhotonGeocoder());
 useEffect(()=>{
  lifetime.open();lock.current=false;setBusy(false);
  let cancelled=false;
  const controller=new AbortController();
  setLoading(true);setReady(false);setError('');
  void (async()=>{
   try {
    const {data,error}=await withRequestDeadline(signal=>supabase.from('runner_ranking_regions').select('user_id,country_code,city_id,city_name').eq('user_id',userId).abortSignal(signal).maybeSingle(),15000,controller.signal);
    if(error)throw error;
    if(!cancelled){setMembership(parseRankingMembership(data,userId));setReady(true);}
   }catch{if(!cancelled)setError('Region konnte nicht geladen werden. Bitte erneut laden.');}
   finally{if(!cancelled)setLoading(false);}
  })();
  return ()=>{cancelled=true;lifetime.close();pending.current?.abort();controller.abort();};
 },[userId,lifetime,readRevision]);
 async function run(action:()=>Promise<void>){
  if(lock.current||!ready||!lifetime.isActive())return;
  const current=lifetime.capture();
  lock.current=true;setBusy(true);setError('');setMessage('');
  try{await action();}catch{if(current())setError('Vorgang fehlgeschlagen. Bitte erneut versuchen.');}
  finally{if(current()){lock.current=false;setBusy(false);}}
 }
 async function search(){
  const current=lifetime.capture();
  setSelected(null);setHits([]);
  const controller=new AbortController();pending.current=controller;
  try{
   const rows=await geocoder.search(query,undefined,controller.signal);
   if(current()&&!controller.signal.aborted){setHits(rows);if(!rows.length)setMessage('Keine passenden Orte gefunden.');}
  }finally{if(pending.current===controller)pending.current=null;}
 }
 async function locate(){
  const current=lifetime.capture();
  setSelected(null);setHits([]);
  if(!navigator.geolocation)throw new Error('Location unavailable');
  const controller=new AbortController();pending.current=controller;
  try{
   const position=await withRequestDeadline(()=>new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:10000,maximumAge:60000})),15000,controller.signal);
   if(!current()||controller.signal.aborted)return;
   const hit=await geocoder.locate(position.coords.latitude,position.coords.longitude,controller.signal);
   if(current()&&!controller.signal.aborted){setHits(hit?[hit]:[]);if(!hit)setMessage('Kein Ort erkannt. Bitte manuell suchen.');}
  }finally{if(pending.current===controller)pending.current=null;}
 }
 async function save(region:RankingRegion|null){
  const current=lifetime.capture();
  await confirmMutationIdentity(userId,()=>{if(!current())throw new Error('Session changed');},async()=>{
   const {data,error}=await supabase.auth.getUser();
   return error?null:data.user?.id??null;
  });
  if(!current())return;
  try{
   // Observe exactly one dispatched mutation; timeout must never release the lock.
   const write=Promise.resolve(region
    ?supabase.from('runner_ranking_regions').upsert({user_id:userId,country_code:region.countryCode,city_id:region.cityId,city_name:region.cityName},{onConflict:'user_id'}).select('user_id,country_code,city_id,city_name').single()
    :supabase.from('runner_ranking_regions').delete().eq('user_id',userId).select('user_id').maybeSingle());
   void withRequestDeadline(()=>write.then(()=>undefined,()=>undefined),15000).catch(()=>{
    if(current())setError('Speicherbestätigung steht noch aus. Weitere Änderungen sind gesperrt.');
   });
   const {data,error}=await write;
   if(!current())return;
   if(error)throw error;
   if(region){
    const confirmed=parseRankingMembership(data,userId);
    if(!confirmed||confirmed.country_code!==region.countryCode||confirmed.city_id!==region.cityId||confirmed.city_name!==region.cityName)throw new Error('Unexpected saved region');
    setMembership(confirmed);setMessage('Region gespeichert.');
   }else{
    // An empty DELETE representation is not confirmation (e.g. RLS or concurrent removal).
    if(data?.user_id!==userId)throw new Error('Unconfirmed withdrawal');
    setMembership(null);setMessage('Regionale Teilnahme entfernt.');
   }
   setError('');setSelected(null);setHits([]);
  }catch{
   if(current()){
    setReady(false);
    setError('Änderung konnte nicht bestätigt werden. Bitte erneut laden.');
   }
  }
 }
 const button='min-h-10 rounded-xl border border-violet-300/25 bg-violet-500/15 px-3 text-xs font-bold text-violet-100 disabled:opacity-50';
 return <section className="mt-5 space-y-3 border-t border-white/10 pt-5" aria-label="Ranglistenregion">
  <h3 className="text-sm font-bold text-white">Ranglistenregion</h3>
  <p className="text-xs text-white/70">{loading?'Lädt …':!ready?'Nicht verfügbar':membership?(membership.city_name?membership.city_name+' · ':'')+membership.country_code:'Keine regionale Teilnahme'}</p>
  <p className="text-xs text-white/60">Freiwillig. Deine Region ist bei öffentlicher Ranglistenteilnahme sichtbar. Global bleibt deine Wertung gleich.</p>
  {!loading&&!ready&&!busy&&error&&<button type="button" className={button+' w-full'} onClick={()=>setReadRevision(revision=>revision+1)}>Erneut laden</button>}
  {ready&&<>
   <label htmlFor="ranking-region-query" className="block text-xs font-semibold">Stadt oder Land suchen</label>
   <div className="flex gap-2">
    <input id="ranking-region-query" value={query} maxLength={100} disabled={busy} onChange={e=>{setQuery(e.target.value);setSelected(null);setHits([]);}} className="min-w-0 flex-1 rounded-xl border border-white/20 bg-[#101322] px-3 text-sm text-white" />
    <button type="button" className={button} disabled={busy||query.trim().length<2} onClick={()=>{void run(search);}}>Suchen</button>
   </div>
   <button type="button" className={button+' w-full'} disabled={busy} onClick={()=>{void run(locate);}}>Mein Standort</button>
   <p className="text-[11px] text-white/50">Photon / © OpenStreetMap-Mitwirkende. Standortabfrage überträgt gerundete Koordinaten an Photon. Speicherung nur nach Bestätigung.</p>
   {hits.map(({region,context})=><button type="button" key={region.countryCode+':'+(region.cityId??'country')} aria-pressed={selected===region} disabled={busy} onClick={()=>setSelected(region)} className={button+' w-full text-left'}><span className="block font-bold">{region.cityName??region.countryName}{selected===region?' ✓':''}</span>{region.cityName&&<span className="block text-xs opacity-75">{region.countryName}{context?' · '+context:''}</span>}</button>)}
   {selected&&<button type="button" className={button+' w-full'} disabled={busy} onClick={()=>{void run(()=>save(selected));}}>Ausgewählte Region bestätigen</button>}
   {membership&&<button type="button" className={button+' w-full'} disabled={busy} onClick={()=>{void run(()=>save(null));}}>Regionale Teilnahme entfernen</button>}
  </>}
  {busy&&<p role="status" className="text-xs">Bitte warten …</p>}
  {message&&<p role="status" className="text-xs text-emerald-200">{message}</p>}
  {error&&<p role="alert" className="text-xs text-rose-200">{error}</p>}
 </section>;
}
