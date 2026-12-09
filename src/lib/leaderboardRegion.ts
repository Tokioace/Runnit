export type RankingRegion = Readonly<{ countryCode:string; countryName:string; cityId:string|null; cityName:string|null }>;
export type RankingScope = 'city'|'country'|'global';
type RegionSelection = Readonly<{ detected:RankingRegion|null; browsing:RankingRegion|null; membership:RankingRegion|null }>;
export const emptyRegionSelection:RegionSelection = {detected:null,browsing:null,membership:null};
export function normalizeRankingRegion(value:unknown):RankingRegion|null {
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const r=value as Record<string,unknown>;
 const clean=(v:unknown,max:number)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():null;
 const countryCode=clean(r.countryCode,2)?.toUpperCase(), countryName=clean(r.countryName,120);
 if(!countryCode||!/^[A-Z]{2}$/.test(countryCode)||!countryName)return null;
 const cityId=clean(r.cityId,160),cityName=clean(r.cityName,160);
 if((r.cityId!=null||r.cityName!=null)&&(!cityId||!cityName))return null;
 return {countryCode,countryName,cityId,cityName};
}
// Persisted membership has an owner and stricter OSM/null contracts than a browsing suggestion.
export type RankingMembership = {country_code:string;city_id:string|null;city_name:string|null};
export function parseRankingMembership(value:unknown,userId:string):RankingMembership|null {
 if(value===null)return null;
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid ranking membership');
 const row=value as Record<string,unknown>;
 if(row.user_id!==userId||!userId||(row.city_id===null)!==(row.city_name===null))throw new Error('Invalid ranking membership');
 const region=normalizeRankingRegion({countryCode:row.country_code,countryName:row.country_code,cityId:row.city_id,cityName:row.city_name});
 if(!region||region.countryCode!==row.country_code||region.cityId!==row.city_id||
    (region.cityName===null)!==(row.city_name===null)||
    (region.cityId!==null&&!/^osm:[NWR]:[0-9]{1,18}$/.test(region.cityId)))throw new Error('Invalid ranking membership');
 return {country_code:region.countryCode,city_id:region.cityId,city_name:region.cityName};
}
export function detectRankingRegion(state:RegionSelection,value:unknown):RegionSelection {
 return {...state,detected:normalizeRankingRegion(value)};
}
export function browseRankingRegion(state:RegionSelection,value:unknown):RegionSelection {
 const region=normalizeRankingRegion(value);
 return region?{...state,browsing:region}:state;
}
export function returnToCurrentRegion(state:RegionSelection):RegionSelection {
 return {...state,browsing:null};
}
export function confirmRankingMembership(state:RegionSelection,value:unknown):RegionSelection {
 if(value===null)return {...state,membership:null};
 const region=normalizeRankingRegion(value);
 return region?{...state,membership:region}:state;
}
type RankingQuery = {scope:'global'}|{scope:'country';countryCode:string}|{scope:'city';countryCode:string;cityId:string};
export function rankingQuery(state:RegionSelection,scope:RankingScope):RankingQuery|null {
 if(scope==='global')return {scope};
 const region=state.browsing??state.detected;
 if(!region)return null;
 if(scope==='country')return {scope,countryCode:region.countryCode};
 return region.cityId?{scope,countryCode:region.countryCode,cityId:region.cityId}:null;
}
