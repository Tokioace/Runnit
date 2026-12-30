import {MercatorCoordinate,type Map as GLMap} from 'maplibre-gl';
import {airways,flightAt,type AirRoute} from './mapAirways.ts';
import {mapNight} from './mapSolar.ts';
import {skylineProjection} from './mapSkyline.ts';

type Pixel={x:number;y:number};
type Flight={id:string;from:Pixel;to:Pixel;ground:Pixel;scale:number;paint:number;alpha:number};
const colors=['#27f9ff','#ff67c9','#ffb749','#3afefa','#7e93ff','#d0ff44'];
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const wrap=(v:number)=>v-Math.floor(v);

// Project in the same Mercator space as the roofs. The moving props are
// decorative only. They are never MapLibre features, route pins or racers.
export function flightScene(routes:AirRoute[],seconds:number,project:(p:[number,number],z:number)=>Pixel|undefined,
                            width:number,height:number,zoom:number){
  const flights:Flight[]=[];
  const altitudeScale=Math.min(1,2**(17.25-zoom));
  for(const road of routes){
    const count=Math.max(1,Math.min(24,Math.round(road.length/(road.main?78:133))));
    for(let i=0;i<count;i++){
      const direction=(i+road.seed)%2?1:-1;
      const paint=(road.seed+i*37)%colors.length;
      const speed=(road.main?16:11)+(road.seed%19)*.24;
      const travel=seconds*speed/road.length;
      const phase=(i+.16+.68*wrap(road.seed*.000113+i*.627))/count+direction*travel;
      const distance=road.length*wrap(phase);
      const alpha=clamp(Math.min(distance,road.length-distance)/10);
      const altitude=((road.main?16:9)+(direction<0?5:0)+paint*.7)*altitudeScale;
      const here=flightAt(road,distance);
      const from=project(here,altitude);
      if(!from||from.y<0||from.y>height+22||from.x< -24||from.x>width+24)continue;
      const to=project(flightAt(road,distance+direction*3),altitude);
      const ground=project(here,0);
      if(!ground||!to||Math.hypot(to.x-from.x,to.y-from.y)<.2)continue;
      const scale=Math.min(1.55,Math.max(.35,Math.hypot(ground.x-from.x,ground.y-from.y)/altitude*.29));
      const id=road.seed+'-'+i+'-'+Math.floor(phase);
      flights.push({id,from,to,ground,scale,paint,alpha});
    }
  }
  return flights.sort((a,b)=>a.ground.y-b.ground.y).slice(-34);
}

// The compositor interpolates the projected trajectory at display refresh
// rate. The waypoints describe bends and perspective, not individual frames.
// Start a separate track on each lap so no vehicle jumps across the screen.
const windowMs=8000,interval=125;
type Track={car:Flight;frames:Keyframe[];angle:number;last:number};
export function flightTracks(at:(seconds:number)=>Flight[],startMs:number){
  const tracks:Track[]=[];
  const running=new Map<string,Track>();
  for(let t=0;t<=windowMs;t+=interval){
    for(const car of at((startMs+t)/1000)){
      const {id,from,to,scale,alpha}=car;
      let angle=Math.atan2(to.y-from.y,to.x-from.x);
      let track=running.get(id);
      if(!track||track.last!==t-interval){
        if(tracks.length>=56)continue;
        track={car,frames:[],angle,last:t};
        tracks.push(track);
        running.set(id,track);
      }
      angle+=Math.round((track.angle-angle)/(2*Math.PI))*2*Math.PI;
      const transform='translate3d('+from.x.toFixed(3)+'px,'+from.y.toFixed(3)+'px,0) rotate('+angle.toFixed(5)+'rad) scale('+scale.toFixed(4)+')';
      const offset=t/windowMs;
      if(!track.frames.length&&t>0){
        track.frames.push({offset:0,transform,opacity:0},{offset:(t-interval)/windowMs,transform,opacity:0});
      }
      track.frames.push({offset,transform,opacity:alpha});
      track.last=t;track.angle=angle;
    }
  }
  for(const {frames,last} of tracks){
    if(last===windowMs)continue;
    const transform=frames[frames.length-1].transform;
    frames.push({offset:(last+interval)/windowMs,transform,opacity:0},{offset:1,transform,opacity:0});
  }
  return tracks;
}

function drawCar(ctx:CanvasRenderingContext2D,car:Flight,night:number,sprite=false){
  const {from,to,scale:s,paint,alpha}=car;
  const color=colors[paint];
  const angle=Math.atan2(to.y-from.y,to.x-from.x);
  const length=25;
  ctx.save();
  if(sprite)ctx.translate(34,14);
  else {
    ctx.translate(from.x,from.y);
    ctx.rotate(angle);
    ctx.scale(s,s);
  }
  const opacity=sprite?1:alpha;
  ctx.globalAlpha=opacity;
  const jet=ctx.createLinearGradient(-length-4,0,-4,0);
  jet.addColorStop(0,color+'00');jet.addColorStop(.8,color);jet.addColorStop(1,'#fbffff');
  ctx.fillStyle=jet;
  for(const y of [-2.2,2.2]){
    ctx.beginPath();ctx.moveTo(-length-4,y);ctx.lineTo(-4,y-1.1);ctx.lineTo(-4,y+1.1);ctx.fill();
  }
  const flare=ctx.createRadialGradient(-4,0,1,-4,0,13);
  flare.addColorStop(0,color+'dd');flare.addColorStop(1,color+'00');
  ctx.fillStyle=flare;ctx.globalAlpha=opacity*(.22+.62*night);ctx.fillRect(-18,-13,28,26);
  ctx.globalAlpha=opacity;
  const hull=ctx.createLinearGradient(0,-4,0,4);
  hull.addColorStop(0,'#ffffff');hull.addColorStop(.27,paint===2?color:'#c6f7ff');
  hull.addColorStop(.55,color);hull.addColorStop(1,'#163475');
  ctx.fillStyle=hull;ctx.strokeStyle='#041331';ctx.lineWidth=1.1;
  ctx.beginPath();ctx.moveTo(-6,-3.3);ctx.lineTo(1,-3);ctx.lineTo(6,-1.7);
  ctx.quadraticCurveTo(8,0,6,1.7);ctx.lineTo(1,3);ctx.lineTo(-6,3.3);ctx.lineTo(-4,0);ctx.closePath();
  ctx.fill();ctx.stroke();
  ctx.fillStyle='#063464';
  ctx.beginPath();ctx.ellipse(.5,0,3.8,1.95,0,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#8deaff';ctx.fillRect(.3,-1.45,2.3,.75);
  for(const y of [-1,1]){
    ctx.fillStyle='#ffeef5';ctx.fillRect(4.9,y*1.5-.6,1.5,1.2);
    ctx.fillStyle='#fff';ctx.fillRect(-6,y*2.1-.7,1.8,1.4);
  }
  ctx.restore();
}

export function startAirTraffic(map:GLMap){
  const canvas=document.createElement('canvas');
  canvas.className='map-air-traffic';
  canvas.setAttribute('aria-hidden','true');
  Object.assign(canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none'});
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const flights=document.createElement('div');
  flights.className='map-flight-paths';
  flights.setAttribute('aria-hidden','true');
  Object.assign(flights.style,{position:'absolute',inset:'0',pointerEvents:'none',overflow:'hidden',contain:'strict'});
  map.getCanvas().after(canvas,flights);
  const sprites=new Map<string,HTMLCanvasElement>();
  // Each tiny hull is rasterised once per palette. Only transform and
  // opacity animate, keeping WebGL and the JS thread out of steady flight.
  function craft(car:Flight){
    const key=car.paint+'-'+Math.round(night*12);
    let source=sprites.get(key);
    if(!source){
      source=document.createElement('canvas');
      source.width=144;source.height=84;
      const ink=source.getContext('2d');
      if(!ink)return;
      ink.scale(3,3);
      drawCar(ink,car,night,true);
      sprites.set(key,source);
    }
    const node=document.createElement('canvas');
    node.width=source.width;node.height=source.height;
    node.getContext('2d')?.drawImage(source,0,0);
    Object.assign(node.style,{position:'absolute',left:'-34px',top:'-14px',width:'48px',height:'28px',
      transformOrigin:'34px 14px',willChange:'transform, opacity',pointerEvents:'none'});
    return node;
  }
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let refreshTimer=0,frame=0,active=true,inView=true,retired=false,night=0;
  let routes:AirRoute[]=[];
  let width=0,height=0;
  function visible(){
    return !retired && active && inView && !document.hidden && map.getPitch()>15 && map.getZoom()>=15;
  }
  let signature='';
  function clearFlights(){
    signature='';
    clearTimeout(refreshTimer);
    flights.replaceChildren();
  }
  function stop(){
    clearFlights();
    cancelAnimationFrame(frame);
    frame=0;
    ctx!.clearRect(0,0,width,height);
  }
  function draw(now:number){
    frame=0;
    if(!visible()||!routes.length){stop();return;}
    const m=skylineProjection(map);
    if(!m){stop();return;}
    const unit=MercatorCoordinate.fromLngLat(map.getCenter()).meterInMercatorCoordinateUnits();
    const terrain=map.getTerrain();
    function project(point:[number,number],meters:number){
      const {x,y}=MercatorCoordinate.fromLngLat(point);
      const z=(meters+(terrain?map.queryTerrainElevation(point)??0:0))*unit;
      const w=m[3]*x+m[7]*y+m[11]*z+m[15];
      if(!(w>0))return;
      return {x:(1+(m[0]*x+m[4]*y+m[8]*z+m[12])/w)*width/2,
        y:(1-(m[1]*x+m[5]*y+m[9]*z+m[13])/w)*height/2};
    }
    const zoom=map.getZoom();
    const scene=(seconds:number)=>flightScene(routes,seconds,project,width,height,zoom);
    ctx!.clearRect(0,0,width,height);
    if(motion.matches || map.isMoving() || !flights.animate){
      if(signature||flights.childElementCount)clearFlights();
      for(const car of scene(motion.matches?0:now/1000))drawCar(ctx!,car,night);
      if(!motion.matches)paint();
      return;
    }
    const key=[width,height,night,zoom,...Array.from(m),...routes.map(r=>r.seed)].join('/');
    if(key===signature)return;
    const tracks=flightTracks(scene,now);
    clearFlights();
    signature=key;
    for(const {car,frames} of tracks){
      const node=craft(car);
      if(!node)continue;
      flights.append(node);
      const flight=node.animate(frames,{duration:windowMs,easing:'linear',fill:'both'});
      flight.startTime=now;
    }
    refreshTimer=window.setTimeout(()=>{signature='';paint()},windowMs-1500);
  }
  function paint(){
    if(!frame && visible() && routes.length)frame=requestAnimationFrame(draw);
  }
  function refresh(){
    if(!visible()){stop();return;}
    const node=map.getCanvas();
    const dpr=Math.min(2,window.devicePixelRatio||1);
    width=node.clientWidth;height=node.clientHeight;
    if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){
      canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
      ctx!.setTransform(dpr,0,0,dpr,0,0);
    }
    routes=airways(map);
    night=mapNight(map);
    if(routes.length)paint();else stop();
  }
  function pause(){active=false;stop()}
  function heights(event:{sourceId?:string}){if(event.sourceId && event.sourceId===map.getTerrain()?.source)signature=''}
  function resume(){active=true;refresh()}
  const observer=new IntersectionObserver(([entry])=>{inView=entry.isIntersecting;refresh()});
  observer.observe(canvas);
  document.addEventListener('visibilitychange',refresh);
  document.addEventListener('pause',pause);
  document.addEventListener('resume',resume);
  window.addEventListener('pagehide',pause);
  window.addEventListener('pageshow',resume);
  motion.addEventListener('change',refresh);
  map.on('idle',refresh);
  map.on('terrain',refresh);
  map.on('sourcedata',heights);
  map.on('move',paint);
  map.on('moveend',refresh);
  map.on('resize',refresh);
  refresh();
  return ()=>{
    retired=true;
    stop();
    observer.disconnect();
    document.removeEventListener('visibilitychange',refresh);
    document.removeEventListener('pause',pause);
    document.removeEventListener('resume',resume);
    window.removeEventListener('pagehide',pause);
    window.removeEventListener('pageshow',resume);
    motion.removeEventListener('change',refresh);
    map.off('idle',refresh);map.off('move',paint);
    map.off('terrain',refresh);map.off('sourcedata',heights);
    map.off('moveend',refresh);map.off('resize',refresh);
    canvas.remove();flights.remove();
  };
}
