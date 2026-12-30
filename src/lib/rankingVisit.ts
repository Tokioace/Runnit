import {createContext,createElement,useContext,useEffect,useRef,type ReactNode,type MutableRefObject} from 'react';
import type {RankingRegion} from './leaderboardRegion.ts';

type City = RankingRegion & {cityId:string;cityName:string};
export type Area = {scope:'global';place?:RankingRegion}|{scope:'country';place:RankingRegion}|{scope:'city';place:City};
type Visit = {area?:Area; recent:Area[]};
const VisitContext=createContext<MutableRefObject<Visit>|null>(null);

// The two ranking screens are separate routes within the same menu.
// Discard this handoff on leaving the menu or changing accounts. Neither
// the URL nor browser history contains the selected area.
export function RankingVisit({children,session}:{children:ReactNode;session?:AbortSignal}){
  const visit=useRef<Visit>({recent:[]});
  useEffect(()=>{
    const clear=()=>{visit.current={recent:[]};};
    if(session?.aborted)clear();
    session?.addEventListener('abort',clear);
    return ()=>session?.removeEventListener('abort',clear);
  },[session]);
  return createElement(VisitContext.Provider,{value:visit},children);
}

export function useRankingVisit(){
  const local=useRef<Visit>({recent:[]});
  return useContext(VisitContext)??local;
}

export function rememberArea(visit:Visit,area:Area){
  visit.area=area;
  if(area.scope==='global')return;
  visit.recent=[area,...visit.recent.filter(item=>item.scope!==area.scope ||
    item.place?.countryCode!==area.place.countryCode ||
    (area.scope==='city' && item.place?.cityId!==area.place.cityId))].slice(0,4);
}
