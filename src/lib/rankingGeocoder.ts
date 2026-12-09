import { normalizeRankingRegion, type RankingRegion } from './leaderboardRegion.ts';
import { withRequestDeadline } from './requestDeadline.ts';

export type RegionHit = { region:RankingRegion; context:string };
interface RankingGeocoder {
 search(query:string,countryCode?:string,signal?:AbortSignal,scope?:'city'|'country'):Promise<RegionHit[]>;
 locate(lat:number,lon:number,signal?:AbortSignal):Promise<RegionHit|null>;
}
const text=(v:unknown)=>typeof v==='string'?v.trim().slice(0,120):'';
export function parsePhotonRegions(payload:unknown):RegionHit[]{
 if(!payload||typeof payload!=='object'||!Array.isArray((payload as {features?:unknown}).features))throw new Error('Invalid geocoder response');
 const hits:RegionHit[]=[];
 const seen=new Set<string>();
 for(const feature of (payload as {features:unknown[]}).features.slice(0,40)){
  if(!feature||typeof feature!=='object')continue;
  const props=(feature as {properties?:unknown}).properties;
  if(!props||typeof props!=='object')continue;
  const p=props as Record<string,unknown>;
  const countryCode=text(p.countrycode).toUpperCase(), countryName=text(p.country)||(p.type==='country'?text(p.name):'');
  const isCity=p.type==='city'||(p.osm_key==='place'&&['city','town','village','municipality'].includes(String(p.osm_value)));
  const isCountry=p.type==='country'||(p.osm_key==='place'&&p.osm_value==='country');
  if(!isCity&&!isCountry)continue;
  if(isCity&&(/^VVG\b|^Verwaltungsgemeinschaft\b|^Gemeindeverwaltungsverband\b|^Samtgemeinde\b|^Verbandsgemeinde\b/i.test(text(p.name))))continue;
  const osmType=String(p.osm_type), osmId=String(p.osm_id);
  if(isCity&&(!/^[NWR]$/.test(osmType)||!/^\d{1,18}$/.test(osmId)))continue;
  const region=normalizeRankingRegion({countryCode,countryName,cityId:isCity?'osm:'+osmType+':'+osmId:null,cityName:isCity?text(p.name):null});
  if(!region)continue;
  const key=region.countryCode+':'+(region.cityId??'country');
  if(seen.has(key))continue;
  seen.add(key);
  hits.push({region,context:[text(p.state),text(p.county)].filter(Boolean).join(' · ')});
 }
 return hits;
}

/** Explicit lookup or caller-authorized automatic lookup; no polling or persistent location cache. */
export function createPhotonGeocoder(fetcher:typeof fetch=fetch):RankingGeocoder{
 const cache=new Map<string,{expires:number;hits:RegionHit[]}>();
 let lastRequest=0;
 let busy=false;
 async function request(path:string,params:URLSearchParams,signal?:AbortSignal):Promise<RegionHit[]>{
  if(signal?.aborted)throw new Error('Location request cancelled');
  const key=path+'?'+params.toString();
  const cached=cache.get(key);
  if(cached&&cached.expires>Date.now())return cached.hits;
  if(busy||Date.now()-lastRequest<1000)throw new Error('Bitte kurz warten und erneut suchen.');
  busy=true;lastRequest=Date.now();
  try{
   const hits=await withRequestDeadline(async requestSignal=>{
    const response=await fetcher('https://photon.komoot.io/'+key,{signal:requestSignal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error'});
    if(requestSignal.aborted)throw new Error('Location request cancelled');
    if(!response.ok)throw new Error('Ortssuche momentan nicht verfügbar');
    const payload=await response.json();
    if(requestSignal.aborted)throw new Error('Location request cancelled');
    return parsePhotonRegions(payload);
   },8000,signal);
   // A retired transport cannot publish into the shared cache.
   if(signal?.aborted)throw new Error('Location request cancelled');
   if(cache.size>=64)cache.delete(cache.keys().next().value!);
   cache.set(key,{expires:Date.now()+300000,hits});
   return hits;
  }finally{busy=false;}
 }
 return {
  async search(query,countryCode,signal,scope){
   const q=query.trim();
   if(q.length<2||q.length>100)return [];
   if(countryCode&&!/^[A-Z]{2}$/.test(countryCode))throw new Error('Invalid country code');
   const p=new URLSearchParams({q,limit:'10'});
   if(scope!=='country')p.append('layer','city');if(scope!=='city')p.append('layer','country');
   if(countryCode)p.set('countrycode',countryCode);
   const hits=await request('api/',p,signal);
   return hits.filter(h=>(!countryCode||h.region.countryCode===countryCode)&&(!scope||(scope==='city')===(h.region.cityId!==null)));
  },
  async locate(lat,lon,signal){
   if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw new Error('Invalid coordinates');
   // Approximate coordinates only; no street/house lookup or persistent GPS storage.
   const p=new URLSearchParams({lat:lat.toFixed(3),lon:lon.toFixed(3),limit:'5'});
   p.append('layer','city');p.append('layer','country');
   const hits=await request('reverse',p,signal);
   return hits.find(h=>h.region.cityId!==null)??hits[0]??null;
  }
 };
}
