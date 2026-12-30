import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Compass } from 'lucide-react';
import type { Map as GLMap } from 'maplibre-gl';
import { attachSkylineRunner } from '../../lib/mapSkyline';
import { mapNight } from '../../lib/mapSolar';
import { attachGpsCircle } from '../../lib/mapGpsCircle';
import { runnerYaw, type MapStride } from '../../lib/mapRunnerMotion';
import { screenHeading } from '../../lib/routeStartGuide';
import Runner, { useSavedOutfit } from '../../street/motion/Runner';
import { mapCanvasSize } from './mapSun';
import './mapRunner.css';

type Props={
  map:GLMap;
  anchor:HTMLElement;
  location:{lat:number;lng:number};
  accuracyMeters?:number;
  userId:string;
  stride?:MapStride;
  warning?:boolean;
  compass?:boolean;
};
type Access='off'|'asking'|'enabled'|'denied';

export default function MapRunner({map,anchor,location,accuracyMeters,userId,stride,warning,compass}:Props){
  // The fallback Runner subscribes to portrait changes separately.
  const {saved}=useSavedOutfit(userId,'map');
  const canvas=useRef<HTMLCanvasElement>(null);
  // Only the rendering layer receives the marker anchor. GPS and routing
  // continue to use the original fix, even when it falls inside a building.
  const {lng,lat}=location;
  useEffect(()=>{
    if(!warning && accuracyMeters!=null)return attachGpsCircle(map,lng,lat,accuracyMeters);
  },[map,lng,lat,accuracyMeters,warning]);
  useEffect(()=>{
    const node=canvas.current;
    if(node)return attachSkylineRunner(map,[lng,lat],node);
  },[map,lng,lat]);
  const [access,setAccess]=useState<Access>('off');
  const [receiving,setReceiving]=useState(false);
  const heading=useRef<number|null>(null);
  const movement=useRef(stride);
  const wake=useRef<VoidFunction>();
  const [version,restart]=useState(0);
  // The portal reuses its canvas. Hide the last pose in the render that
  // switches outfits, before passive cleanup retires the old device.
  const [painted,show]=useState<typeof saved>();
  const drawn=!!saved && painted===saved;
  const enabled=compass&&access==='enabled'&&!warning;
  useEffect(()=>{
    movement.current=warning?undefined:stride;
    wake.current?.();
  },[stride,warning]);

  async function toggleCompass(){
    if(access==='enabled'){setAccess('off');return;}
    setAccess('asking');
    try{
      const sensor=window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {
        requestPermission?:(absolute:boolean)=>Promise<PermissionState>;
      };
      const allowed=!sensor.requestPermission||await sensor.requestPermission(true)==='granted';
      setAccess(allowed?'enabled':'denied');
    }catch{setAccess('denied');}
  }

  useEffect(()=>{
    if(!enabled)return;
    let timer:number;
    function clear(){
      window.clearTimeout(timer);
      heading.current=null;
      setReceiving(false);
      wake.current?.();
    }
    function read(event:DeviceOrientationEvent){
      if(event.type==='deviceorientation'&&!event.absolute&&!('webkitCompassHeading' in event))return;
      const value=screenHeading(event,window.screen.orientation?.angle??window.orientation??0);
      if(value===null||document.hidden){if(heading.current!==null)clear();return;}
      window.clearTimeout(timer);
      timer=window.setTimeout(clear,2500);
      if(heading.current===null||Math.abs(value-heading.current)>2){
        heading.current=value;
        setReceiving(true);
        wake.current?.();
      }
    }
    const absolute=(event:Event)=>read(event as DeviceOrientationEvent);
    window.addEventListener('deviceorientation',read);
    window.addEventListener('deviceorientationabsolute',absolute);
    window.addEventListener('orientationchange',clear);
    document.addEventListener('visibilitychange',clear);
    return ()=>{
      window.removeEventListener('deviceorientation',read);
      window.removeEventListener('deviceorientationabsolute',absolute);
      window.removeEventListener('orientationchange',clear);
      document.removeEventListener('visibilitychange',clear);
      clear();
    };
  },[enabled]);

  useEffect(()=>{
    const node=canvas.current;
    show(undefined);
    if(!node||!saved)return;
    const controller=new AbortController();
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let device:Awaited<ReturnType<typeof import('./mapAthlete').openMapAthlete>>;
    let frame=0,timer=0,cycle=0,last=0;
    const surface=map.getCanvasContainer();
    let visible=true,paused=false;
    let night=mapNight(map);
    function stop(){
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame=timer=0;
    }
    function release(){
      stop();
      controller.abort();
      device?.close();
      device=undefined;
      show(undefined);
    }
    function draw(now:number){
      frame=0;
      if(!device||paused||!visible||document.hidden||controller.signal.aborted)return;
      const step=movement.current;
      const running=step&&Date.now()<=step.expires?step:undefined;
      const bearing=map.getBearing();
      const yaw=runnerYaw(heading.current??running?.course??null,bearing);
      const dt=Math.max(0,Math.min(.1,(now-last)/1000));
      last=now;
      if(running)cycle=(cycle+dt*Math.min(2.55,.65+running.speed*.25))%1;
      try{
        device.draw(yaw,cycle,!reduced.matches&&running?running.speed:0,reduced.matches?0:Math.sin(now*.00195),bearing,map.getPitch(),night);
      }catch{release();return;}
      show(saved);
      if(!reduced.matches)timer=window.setTimeout(schedule,running?26:110);
    }
    function schedule(){
      window.clearTimeout(timer);
      if(!paused&&!document.hidden&&visible&&device&&!frame)frame=requestAnimationFrame(draw);
    }
    function relight(){
      night=mapNight(map);
      schedule();
    }
    function visibility(){
      if(document.hidden)stop();else relight();
    }
    function pause(){paused=true;stop();}
    function resume(){paused=false;relight();}
    function restore(){restart(n=>n+1);}
    function lost(event:Event){event.preventDefault();release();}
    const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      if(visible)schedule();else stop();
    }):undefined;
    observer?.observe(node);
    wake.current=schedule;
    reduced.addEventListener('change',schedule);
    surface.addEventListener('runnit:twilight',relight);
    document.addEventListener('visibilitychange',visibility);
    document.addEventListener('pause',pause);
    document.addEventListener('resume',resume);
    node.addEventListener('webglcontextlost',lost);
    node.addEventListener('webglcontextrestored',restore);
    map.on('rotate',schedule);
    map.on('pitch',schedule);
    map.on('resize',schedule);
    void import('./mapAthlete').then(async({openMapAthlete})=>{
      if(controller.signal.aborted)return;
      const opened=await openMapAthlete(node!,saved,controller.signal);
      if(controller.signal.aborted){opened?.close();return;}
      device=opened;
      schedule();
    }).catch(()=>{
      // A retired load can reject after the new look has already drawn.
      if(!controller.signal.aborted)release();
    });
    return ()=>{
      wake.current=undefined;
      reduced.removeEventListener('change',schedule);
      surface.removeEventListener('runnit:twilight',relight);
      document.removeEventListener('visibilitychange',visibility);
      document.removeEventListener('pause',pause);
      document.removeEventListener('resume',resume);
      node.removeEventListener('webglcontextlost',lost);
      node.removeEventListener('webglcontextrestored',restore);
      observer?.disconnect();
      map.off('rotate',schedule);
      map.off('pitch',schedule);
      map.off('resize',schedule);
      release();
    };
  },[map,saved,version]);

  const label=access==='denied'?'Kompass nicht verfügbar. Erneut anfragen':
    enabled?(receiving?'Blickrichtung ausschalten':'Kein Kompasssignal. Handy flach halten oder Kompass ausschalten'):
    'Runner mit dem Kompass ausrichten';
  return <>
    {createPortal(<span className="map-athlete" data-live={drawn||undefined} aria-hidden="true">
      {!drawn&&<Runner userId={userId} renderMissing={false}/>}
      <canvas ref={canvas} width={mapCanvasSize} height={mapCanvasSize}/>
    </span>,anchor)}
    {compass&&!warning&&typeof window.DeviceOrientationEvent==='function'&&
      <button type="button" className="map-compass" onClick={toggleCompass}
        title={label} aria-label={label} aria-pressed={enabled} disabled={access==='asking'}
        data-receiving={receiving||undefined}>
        <Compass size={23} aria-hidden/>
        {access==='denied'&&<small>!</small>}
        {enabled&&!receiving&&<small>?</small>}
      </button>}
  </>;
}
