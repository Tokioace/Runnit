import { useEffect, useState } from 'react';
import { Compass, Satellite } from 'lucide-react';
import type { RouteTrainingState } from '../lib/accountRouteTraining';
import { screenHeading, startDirection } from '../lib/routeStartGuide';

type Access = 'off'|'asking'|'enabled'|'unavailable';

function useStartCompass(hasPosition:boolean) {
  const [access,setAccess] = useState<Access>(typeof window.DeviceOrientationEvent==='function' ? 'off' : 'unavailable');
  const [heading,setHeading] = useState<number|null>(null);
  async function enable() {
    setAccess('asking');
    try {
      const sensor = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {
        requestPermission?:(absolute:boolean)=>Promise<PermissionState>;
      };
      // iOS requires the request to originate in a tap, before any await.
      const granted = !sensor.requestPermission || await sensor.requestPermission(true)==='granted';
      setAccess(granted?'enabled':'unavailable');
    } catch { setAccess('unavailable'); }
  }

  useEffect(()=>{
    if (access!=='enabled' || !hasPosition) return;
    let timer:number;
    function clear() {
      window.clearTimeout(timer);
      setHeading(null);
    }
    function read(event:DeviceOrientationEvent) {
      // Some engines send a relative event in parallel with absolute ones.
      if (event.type==='deviceorientation' && !event.absolute && !('webkitCompassHeading' in event)) return;
      const value = screenHeading(event,window.screen.orientation?.angle ?? window.orientation ?? 0);
      if (value===null || document.visibilityState!=='visible') return clear();
      window.clearTimeout(timer);
      setHeading(Math.round(value));
      timer = window.setTimeout(clear,2500);
    }
    const absolute = (event:Event)=>read(event as DeviceOrientationEvent);
    window.addEventListener('deviceorientation',read);
    window.addEventListener('deviceorientationabsolute',absolute);
    window.addEventListener('orientationchange',clear);
    return ()=>{
      window.removeEventListener('deviceorientation',read);
      window.removeEventListener('deviceorientationabsolute',absolute);
      window.removeEventListener('orientationchange',clear);
      clear();
    };
  },[access,hasPosition]);
  return {access,enable,heading};
}

const ticks = Array.from({length:48},(_,i)=>
  <path key={i} transform={'rotate('+7.5*i+')'} d={i%3?'M0 -130v4':'M0 -130v10'}
    stroke={i%3?'#7fcadd':'#efffff'} strokeWidth={i%3?1.4:2.5}/>);

function StartDial({angle,heading}:{angle:number;heading:number|null}) {
  const north = -(heading ?? 0);
  return <svg className="rt-start-dial" viewBox="-156 -156 312 312" aria-hidden="true">
    <circle r="132" fill="#02254c" fillOpacity=".53" stroke="#90d5ff" strokeOpacity=".7"/>
    <circle r="108" fill="none" stroke="#73e8ff" strokeOpacity=".55" strokeDasharray="2 5"/>
    <circle r="65" fill="none" stroke="#73e8ff" strokeOpacity=".32"/>
    <g transform={'rotate('+north+')'}>
      {ticks}
      {['N','O','S','W'].map((label,i)=>
        <text key={label} transform={'rotate('+i*90+') translate(0 -144) rotate('+(-north-i*90)+')'}
          y="6" fill={i?'#ddf8ff':'#6afaff'} fontSize="18">{label}</text>)}
    </g>
    <g transform={'rotate('+angle+')'}>
      {heading===null ?
        <path d="M0 -32V-68" stroke="#ceff24" strokeWidth="5" strokeDasharray="7 4"/> :
        <path d="M-5 -14V-52H-16L0 -71L16 -52H5V-14Z" fill="#ceff24" stroke="#002847" strokeWidth="2"/>}
      <g transform={'translate(0 -94) rotate('+-angle+')'}>
        <circle r="23" fill="#d0ff22" stroke="#f8ffc8" strokeWidth="2"/>
        <text y="9" fill="#03284c" fontSize="26">A</text>
      </g>
    </g>
    <circle r="29" fill="#08bdff" fillOpacity=".24" stroke="#57ebff"/>
    <circle r="22" fill="#0062a8" stroke="#dbffff" strokeWidth="3"/>
    <text y="6" fill="#fff" fontSize="17">DU</text>
  </svg>;
}

export default function RouteStartGuide({approach}:{approach:RouteTrainingState['approach']}) {
  const {access,enable,heading} = useStartCompass(!!approach);
  if (!approach) return <div className="rt-pregame aero-glass rt-start-guide rt-start-pending">
    <Satellite size={46} aria-hidden/>Warte auf deinen Standort …
  </div>;
  const {angle,cue} = startDirection(approach.bearingDeg,heading);
  const northUp = heading===null;
  return <div className="rt-pregame aero-glass rt-start-guide">
    <div className="rt-start-info">
      <div className="rt-brief-title"><small>START A</small>
        <strong>{approach.distanceM} m</strong><span>Luftlinie</span>
      </div>
      <b role="status">{cue}</b>
    </div>
    <div className="rt-start-face"><StartDial angle={angle} heading={heading}/></div>
    <div className="rt-start-options">
      {northUp && <span>Norden oben</span>}
      {access==='off' || access==='asking' ?
        <button type="button" className="aero-button" disabled={access==='asking'} onClick={enable}>
          <Compass size={19} aria-hidden/>Kompass aktivieren
        </button> :
        <span>{access==='unavailable' ? 'Kein Kompass' : northUp ? 'Handy flach halten' : 'Handy flach halten · A nach oben ausrichten'}</span>}
    </div>
  </div>;
}
