import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {Map as GLMap} from 'maplibre-gl';
import type {GuidedRouteState} from '../lib/guidedRouteTraining';
import type {MapStride} from '../lib/mapRunnerMotion';
import type {Point} from '../street/geometry';
import {onCameraOverride} from '../lib/mapFollow';
import {approachView,placeStart} from '../lib/routeApproachView';
import MapRunner from '../components/map/MapRunner';
import Runner from '../street/motion/Runner';
import RouteMap from '../street/RouteMap';

type Props={
  points:Point[];
  state:GuidedRouteState;
  userId:string;
  stride?:MapStride;
  session:AbortSignal;
  onEnter:()=>void;
};

function ArrivalLayer({map,state,points,userId,onEnter,stride}:Props & {map?:GLMap}){
  const field=useRef<HTMLDivElement>(null);
  const [anchor,setAnchor]=useState<HTMLSpanElement|null>(null);
  const [{width,height},resize]=useState({width:320,height:300});
  const sample=state.sample;
  const runner=useMemo<Point|undefined>(()=>sample && [sample.longitude,sample.latitude],
    [sample?.longitude,sample?.latitude]);
  const start=points[0];
  const view=useMemo(()=>approachView(start,runner,width,height),[start,runner,width,height]);
  const first=useRef<GLMap>();
  const [following,follow]=useState(true);
  useLayoutEffect(()=>{
    follow(true);
    if(map)return onCameraOverride(map,()=>follow(false));
  },[map]);
  useLayoutEffect(()=>{
    const node=field.current!;
    const size=()=>resize({width:node.clientWidth,height:node.clientHeight});
    size();
    const observer=new ResizeObserver(size);
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  const [projection,update]=useState<{map:GLMap;start:{x:number;y:number};feet?:{x:number;y:number}}>();
  useLayoutEffect(()=>{
    if(!map){first.current=undefined;return;}
    const draw=()=>{
      const {lng}=map.getCenter();
      const project=([x,y]:Point)=>map.project([x+360*Math.round((lng-x)/360),y]);
      update({map,start:project(start),feet:runner && project(runner)});
    };
    const camera={center:view.center,zoom:view.zoom};
    if(following){
      if(first.current!==map||window.matchMedia('(prefers-reduced-motion: reduce)').matches)map.jumpTo(camera);
      else if(runner)map.easeTo({...camera,duration:360});
    }
    first.current=map;
    draw();
    map.on('move',draw);
    map.on('resize',draw);
    map.on('idle',draw);
    return ()=>{map.off('move',draw);map.off('resize',draw);map.off('idle',draw)};
  },[map,runner,start,view,following]);
  const geo=map && projection?.map===map ? projection : undefined;
  const ground=geo?.start??view.project(start);
  const feet=runner && (geo?.feet??view.project(runner));
  const pin=placeStart(ground,feet,width,height);
  const sketch=useMemo(()=>map?'':points.map(point=>{
    const {x,y}=view.project(point);
    return x+','+y;
  }).join(' '),[map,points,view]);
  const visible=ground.x>=0&&ground.x<=width&&ground.y>=0&&ground.y<=height;
  const active=state.stage==='map'&&state.near;
  return <div ref={field} className="rt-start-field" data-sketch={!map||undefined}>
    <svg aria-hidden="true" width="100%" height="100%">
      {sketch && <g strokeLinejoin="round" fill="none">
        <polyline stroke="#031e41" strokeWidth="10" points={sketch}/>
        <polyline stroke="#c7ff00" strokeWidth="5" points={sketch}/>
      </g>}
      {visible && <g stroke="#012d56" strokeWidth="5">
        <line x1={ground.x} y1={ground.y} x2={pin.x} y2={pin.y}/>
        <line stroke="#dcff50" strokeWidth="2" x1={ground.x} y1={ground.y} x2={pin.x} y2={pin.y}/>
        <ellipse fill="#caff23" rx="8" ry="5" cx={ground.x} cy={ground.y} strokeWidth="3"/>
      </g>}
    </svg>
    {feet && <span ref={setAnchor} className="rt-start-runner" style={{left:feet.x,top:feet.y}}>
      {map && anchor && sample ? <MapRunner userId={userId} map={map} anchor={anchor} stride={stride}
        accuracyMeters={sample.accuracyM} location={{lng:sample.longitude,lat:sample.latitude}}/> :
        !map && <Runner userId={userId}/>}
    </span>}
    {visible && <button className="rt-start-pin" type="button" aria-label="Startlobby öffnen" disabled={!active}
      style={{left:pin.x,top:pin.y}} onClick={onEnter}><span>A</span></button>}
    {map && !following && <button type="button" className="rt-start-center" onClick={()=>follow(true)}>Start A zeigen</button>}
    {state.stage==='map' && !state.near && state.approach && <div className="rt-start-distance">
      {state.approach.distanceM} m<small>bis A · Luftlinie</small>
    </div>}
  </div>;
}

export default function RouteStartGuide(props:Props){
  return <div className="rt-start-guide" data-near={props.state.near||undefined}>
    <RouteMap userId={props.userId} points={props.points} showLocation={false} requireMapConsent sessionSignal={props.session}
      approachOverlay={map=><ArrivalLayer {...props} map={map}/>}/>
  </div>;
}
