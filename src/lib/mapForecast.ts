import {fetchWeather,weatherCell,type WeatherNow} from './mapWeather.ts';
import type {Map as GLMap} from 'maplibre-gl';

export type Forecast=WeatherNow|'loading'|'unavailable'|'overview';
const minute=60_000;
// Only the latest rounded cell is held, never a trail or device positions.
// No map polling on a hidden screen or while consent is off.
let recent:{owner:string;cell:string;result:WeatherNow;received:number}|undefined;
export function forgetWeather(){recent=undefined}

export function watchForecast(map:GLMap,owner:string,show:(state:Forecast)=>void,
                              permitted:()=>boolean,load=fetchWeather){
  let pending:AbortController|undefined;
  let cell:string|undefined;
  let paused=false,stopped=false;
  let timer:number|undefined;
  const cancel=()=>{
    window.clearTimeout(timer);
    pending?.abort();
    pending=undefined;
  };
  const enabled=()=>!stopped&&!paused&&!document.hidden&&permitted();
  function area(){
    const {lat,lng}=map.getCenter();
    return map.getZoom()>=11?weatherCell(lat,lng):undefined;
  }
  function schedule(delay:number){
    window.clearTimeout(timer);
    timer=window.setTimeout(update,delay);
  }
  function update(){
    if(!enabled())return;
    if(cell!==area())return changed();
    if(!cell)return;
    const now=Date.now();
    if(recent && recent.owner===owner && recent.cell===cell){
      const age=now-recent.result.at,elapsed=now-recent.received;
      if(age>=-2*minute && age<35*minute && elapsed>=0 && elapsed<15*minute){
        show(recent.result);
        schedule(Math.min(15*minute-elapsed,35*minute-age));
        return;
      }
    }
    if(!navigator.onLine){show('unavailable');return;}
    const request=pending=new AbortController();
    const requested=cell;
    // Keep a still-valid sky in place while refreshing the same cell.
    // A changed cell, owner or expired reading must never reuse it.
    if(!recent||recent.owner!==owner||recent.cell!==cell||
      now-recent.result.at>=35*minute||now-recent.result.at< -2*minute)show('loading');
    void load(requested,request.signal).then(result=>{
      if(!enabled()||request.signal.aborted)return;
      if(requested!==area()){changed();return}
      recent={owner,cell:requested,result,received:Date.now()};
      show(result);
      schedule(Math.max(minute,Math.min(15*minute,result.at+35*minute-Date.now())));
    },()=>{
      if(!enabled()||request.signal.aborted)return;
      show('unavailable');
      schedule(5*minute);
    });
  }
  function changed(){
    if(!enabled())return;
    const next=area();
    if(cell===next)return;
    cancel();
    cell=next;
    show(cell?'loading':'overview');
    // Settle after a gesture. A new GPS sample in the same grid square
    // must not defer an existing refresh or refetch the same observation.
    if(cell)schedule(1600);
  }
  function pause(){paused=true;cancel()}
  function resume(){paused=false;restart()}
  function restart(){
    cancel();
    if(!enabled())return;
    cell=area();
    if(cell)update();
    else show('overview');
  }
  function offline(){cancel();show('unavailable')}
  map.on('moveend',changed);
  document.addEventListener('visibilitychange',restart);
  document.addEventListener('pause',pause);
  document.addEventListener('resume',resume);
  window.addEventListener('pagehide',pause);
  window.addEventListener('pageshow',resume);
  window.addEventListener('offline',offline);
  window.addEventListener('online',restart);
  show('overview');
  changed();
  return ()=>{
    stopped=true;
    cancel();
    map.off('moveend',changed);
    document.removeEventListener('visibilitychange',restart);
    document.removeEventListener('pause',pause);
    document.removeEventListener('resume',resume);
    window.removeEventListener('pagehide',pause);
    window.removeEventListener('pageshow',resume);
    window.removeEventListener('offline',offline);
    window.removeEventListener('online',restart);
  };
}
