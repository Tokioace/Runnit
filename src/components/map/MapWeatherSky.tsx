import { useEffect, useId, useRef, type CSSProperties } from 'react';
import './mapWeatherSky.css';
import {stormAtHorizon} from '../../lib/mapLightning';
import type {WeatherKind} from '../../lib/mapWeather';

type Weather = {
  kind:WeatherKind;
  quiet?:boolean;
  night:number;
  wind:number;
};

// Each sheet travels exactly one repeat of its small tile, including the
// horizontal wind component. No frame loop, canvas or per-particle motion.
function Shower({kind,wind,far=false}:Pick<Weather,'kind'|'wind'> & {far?:boolean}){
  const id=useId();
  const snow=kind==='snow',mist=kind==='drizzle';
  const height=far?139:184;
  const drift=Math.round(height*(.035+wind*(snow ? .006 : .004)));
  const speed=snow?43:mist?196:kind==='storm'?571:385;
  const seconds=height/(speed*(far ? .61 : 1)*(1+wind*.006));
  const style={'--fall':height+'px','--drift':drift+'px',animationDuration:seconds+'s'} as CSSProperties;
  return <svg className="map-weather-drops" style={style} data-far={far||undefined} focusable="false">
    <defs>
      <pattern id={id} width={far?157:179} height={height} patternUnits="userSpaceOnUse"
        patternTransform={`matrix(1 0 ${drift/height} 1 0 0)`} viewBox="0 0 179 184" preserveAspectRatio="none">
        {snow?<g fill="#fff" stroke="#aaeaff" strokeWidth=".55">
          <circle cx="17" cy="12" r="1.7"/><circle cx="119" cy="28" r="1.1"/>
          <circle cx="67" cy="49" r="2.4"/><circle cx="157" cy="86" r="1.9"/>
          <circle cx="32" cy="107" r="1.25"/><circle cx="105" cy="113" r="2"/>
          <circle cx="12" cy="156" r="2.2"/><circle cx="72" cy="152" r="1.4"/>
          <circle cx="135" cy="176" r="1.2"/>
        </g>:<g fill="none" strokeLinecap="round" strokeWidth={mist?1:1.28}>
          <path stroke="#f4ffff" d={mist?'M11 9v4M67 47v5M126 88v3M32 111v5M158 144v4M80 166v3'
            :'M11 9v15M88 8v7M145 27v18M67 47v11M39 78v17M126 88v12M97 102v7M32 121v13M158 144v15M80 166v9'}/>
          {!mist&&<path stroke="#7eeaff" d="M53 29v7M114 57v9M168 92v18M69 118v14M11 163v12"/>}
        </g>}
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id})`}/>
  </svg>;
}

export default function MapWeatherSky({kind,night,wind,quiet}:Weather){
  const host=useRef<HTMLDivElement>(null);
  const bolt=useRef<SVGSVGElement>(null);
  const clear=kind==='clear';
  useEffect(()=>{
    const node=host.current;
    if(!node||clear)return;
    let active=true,inView=true;
    const storm=!quiet&&kind==='storm'&&bolt.current?stormAtHorizon(bolt.current):null;
    const sync=()=>{
      const paused=document.hidden||!active||!inView;
      node.toggleAttribute('data-paused',paused);
      storm?.pause(paused);
    };
    const pause=()=>{active=false;sync();};
    const resume=()=>{active=true;sync();};
    const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{
      inView=entry.isIntersecting;sync();
    }):undefined;
    observer?.observe(node);
    document.addEventListener('visibilitychange',sync);
    document.addEventListener('pause',pause);
    document.addEventListener('resume',resume);
    window.addEventListener('pagehide',pause);
    window.addEventListener('pageshow',resume);
    sync();
    return ()=>{
      storm?.dispose();
      observer?.disconnect();
      document.removeEventListener('visibilitychange',sync);
      document.removeEventListener('pause',pause);
      document.removeEventListener('resume',resume);
      window.removeEventListener('pagehide',pause);
      window.removeEventListener('pageshow',resume);
    };
  },[clear,kind,quiet]);
  if(clear)return null;
  const gust=Number.isFinite(wind)?Math.max(0,Math.min(wind,75)):0;
  const dusk=Number.isFinite(night)?Math.max(0,Math.min(night,1)):0;
  const style={'--weather-night':dusk,'--cloud-time':(38/(1+gust*.045))+'s'} as CSSProperties;
  const wet=kind==='rain'||kind==='storm'||kind==='snow';
  return <div ref={host} className="map-weather-sky" data-kind={kind} aria-hidden="true" style={style}>
    <div className="map-weather-bank"/>
    {kind==='storm'&&<svg ref={bolt} className="map-weather-bolt" viewBox="0 0 160 160" focusable="false"
      fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path stroke="#a9bbff" strokeWidth="6" opacity=".34" d="M104 9 90 28 93 37 78 52 79 60 62 81 71 78 64 94 61 95 55 116 47 127 45 140"/>
      <path stroke="#fff" strokeWidth="1.9" d="M104 9 90 28 93 37 78 52 79 60 62 81 71 78 64 94 61 95 55 116 47 127 45 140"/>
      <path stroke="#dcfaff" strokeWidth="1" d="M91 27 81 31 76 41 59 51 58 57 42 65 34 80M77 40 59 43 53 39 39 42M73 67 83 73 86 79 99 82 107 99 114 104 119 117M102 89 114 91 117 97 136 101M58 105 52 110 44 108 31 115 26 124M89 42 98 50 108 50 123 61"/>
    </svg>}
    {(wet||kind==='drizzle')&&<Shower kind={kind} wind={gust}/>}
    {wet&&<Shower kind={kind} wind={gust} far/>}
  </div>;
}
