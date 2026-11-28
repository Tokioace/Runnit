import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { createPhotonGeocoder, type RegionHit } from '../../lib/rankingGeocoder';
import type { RankingRegion } from '../../lib/leaderboardRegion';

type Membership = {country_code:string;city_id:string|null;city_name:string|null};
export default function RankingRegionPanel({userId}:{userId:string}) {
 const [query,setQuery]=useState('');
 const [hits,setHits]=useState<RegionHit[]>([]);
 const [selected,setSelected]=useState<RankingRegion|null>(null);
 const [membership,setMembership]=useState<Membership|null>(null);
 const [loading,setLoading]=useState(true);
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const active=useRef(false);
 const lock=useRef(false);
 const pending=useRef<AbortController|null>(null);
 const [geocoder]=useState(()=>createPhotonGeocoder());
 useEffect(()=>{
  active.current=true;
  let cancelled=false;
  setLoading(true);setReady(false);
  void (async()=>{
   try {
    const {data,error}=await supabase.from('runner_ranking_regions').select('country_code,city_id,city_name').eq('user_id',userId).maybeSingle();
    if(error)throw error;
    if(!cancelled){setMembership(data);setReady(true);}
   }catch{if(!cancelled)setError('Region konnte nicht geladen werden. Bitte Einstellungen erneut öffnen.');}
   finally{if(!cancelled)setLoading(false);}
  })();
  return ()=>{cancelled=true;active.current=false;pending.current?.abort();};
 },[userId]);
 async function run(action:()=>Promise<void>){
  if(lock.current||!ready)return;
  lock.current=true;setBusy(true);setError('');setMessage('');
  try{await action();}catch{if(active.current)setError('Vorgang fehlgeschlagen. Bitte erneut versuchen.');}
  finally{lock.current=false;if(active.current)setBusy(false);}
 }
 async function search(){
  setSelected(null);setHits([]);
  const controller=new AbortController();pending.current=controller;
  try{
   const rows=await geocoder.search(query,undefined,controller.signal);
   if(active.current&&!controller.signal.aborted){setHits(rows);if(!rows.length)setMessage('Keine passenden Orte gefunden.');}
  }finally{if(pending.current===controller)pending.current=null;}
 }
 async function locate(){
  setSelected(null);setHits([]);
  if(!navigator.geolocation)throw new Error('Location unavailable');
  const controller=new AbortController();pending.current=controller;
  try{
   const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:10000,maximumAge:60000}));
   if(!active.current||controller.signal.aborted)return;
   const hit=await geocoder.locate(position.coords.latitude,position.coords.longitude,controller.signal);
   if(active.current&&!controller.signal.aborted){setHits(hit?[hit]:[]);if(!hit)setMessage('Kein Ort erkannt. Bitte manuell suchen.');}
  }finally{if(pending.current===controller)pending.current=null;}
 }
 async function save(region:RankingRegion|null){
  const {data:identity,error:authError}=await supabase.auth.getUser();
  if(authError||identity.user?.id!==userId||!active.current)throw new Error('Session changed');
  if(region){
   const {data,error}=await supabase.from('runner_ranking_regions').upsert({user_id:userId,country_code:region.countryCode,city_id:region.cityId,city_name:region.cityName},{onConflict:'user_id'}).select('country_code,city_id,city_name').single();
   if(error||!data)throw new Error('Save failed');
   if(active.current){setMembership(data);setMessage('Region gespeichert.');}
  }else{
   const {error}=await supabase.from('runner_ranking_regions').delete().eq('user_id',userId);
   if(error)throw error;
   if(active.current){setMembership(null);setMessage('Regionale Teilnahme entfernt.');}
  }
  if(active.current){setSelected(null);setHits([]);}
 }
 const button='min-h-10 rounded-xl border border-violet-300/25 bg-violet-500/15 px-3 text-xs font-bold text-violet-100 disabled:opacity-50';
 return <section className="mt-5 space-y-3 border-t border-white/10 pt-5" aria-label="Ranglistenregion">
  <h3 className="text-sm font-bold text-white">Ranglistenregion</h3>
  <p className="text-xs text-white/70">{loading?'Lädt …':!ready?'Nicht verfügbar':membership?(membership.city_name?membership.city_name+' · ':'')+membership.country_code:'Keine regionale Teilnahme'}</p>
  <p className="text-xs text-white/60">Freiwillige Ortsangabe. Bei öffentlicher Ranglistenteilnahme ist deine Zuordnung über regionale Ranglisten erkennbar. Die globale Wertung bleibt gleich.</p>
  {ready&&<>
   <label htmlFor="ranking-region-query" className="block text-xs font-semibold">Stadt oder Land suchen</label>
   <div className="flex gap-2">
    <input id="ranking-region-query" value={query} maxLength={100} disabled={busy} onChange={e=>{setQuery(e.target.value);setSelected(null);setHits([]);}} className="min-w-0 flex-1 rounded-xl border border-white/20 bg-[#101322] px-3 text-sm text-white" />
    <button type="button" className={button} disabled={busy||query.trim().length<2} onClick={()=>{void run(search);}}>Suchen</button>
   </div>
   <button type="button" className={button+' w-full'} disabled={busy} onClick={()=>{void run(locate);}}>Meinen Standort vorschlagen</button>
   <p className="text-[11px] text-white/50">Suche und Standortvorschlag nutzen Photon / © OpenStreetMap-Mitwirkende. Beim Standortvorschlag werden gerundete Koordinaten an Photon übertragen. Es wird nichts automatisch gespeichert.</p>
   {hits.map(({region,context})=><button type="button" key={region.countryCode+':'+(region.cityId??'country')} aria-pressed={selected===region} disabled={busy} onClick={()=>setSelected(region)} className={button+' w-full text-left'}>{region.cityName?region.cityName+' · ':''}{region.countryName}{context?' · '+context:''}{selected===region?' ✓':''}</button>)}
   {selected&&<button type="button" className={button+' w-full'} disabled={busy} onClick={()=>{void run(()=>save(selected));}}>Ausgewählte Region bestätigen</button>}
   {membership&&<button type="button" className={button+' w-full'} disabled={busy} onClick={()=>{void run(()=>save(null));}}>Regionale Teilnahme entfernen</button>}
  </>}
  {busy&&<p role="status" className="text-xs">Bitte warten …</p>}
  {message&&<p role="status" className="text-xs text-emerald-200">{message}</p>}
  {error&&<p role="alert" className="text-xs text-rose-200">{error}</p>}
 </section>;
}
