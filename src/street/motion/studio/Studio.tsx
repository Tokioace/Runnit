import TeamStudio, {StudioStatus} from './TeamStudio';
import {teamModel} from './teamLook';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type {Frame} from '../Runner';
import { rememberLookArt, type Identity, type Look } from '../settings';
import { prepareHeads } from './athleteModel';
import { preparePortrait } from './garments';
import { frameFor, renderer, studioAngle, type Lens, type StudioFrame, type CataloguePart } from './renderer';

export type StudioProps = Identity & { look:Look; frame:StudioFrame; hairTool:boolean; covered:boolean; uncovered:boolean; onAvailable:(enabled:boolean)=>void; onTeamLoading:(loading:boolean)=>void };
type Device = ReturnType<typeof renderer>;
export type Capture = { ready:()=>boolean; sample:(field:CataloguePart,look:Look)=>Promise<string|undefined>|undefined; remember:()=>void; rotate:()=>void; center:(frame:'body'|'welcome')=>void; thumbnail:()=>string|undefined };

type Viewpoint={frame:StudioFrame,yaw:number,hair?:number,adjusted:boolean};
function animate(canvas:HTMLCanvasElement,gpu:Device,resume?:Viewpoint){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let hair=resume?.hair, adjusted=resume?.adjusted??false;
  let visible=true,uncovered=false,covered=false,stopped=false;
  let frame:StudioFrame=resume?.frame??'body', lens:Lens, target:Lens;
  let dragging=false, from=0, yaw=resume?.yaw??studioAngle(frame,hair), targetYaw=yaw, pending=0, previous=0;
  function render(time:number){
    gpu.preview(lens,yaw,reduced.matches?0:time/1000,frame==='shoes',uncovered);
  }
  function paint(time:number) {
    pending=0;
    if(stopped||covered||document.hidden||!visible||!target)return;
    const dt=Math.max(0,Math.min(50,time-previous));
    const moving=Math.abs(yaw-targetYaw)>.001 || Math.abs(target.height-lens.height)>.01 || Math.abs(target.y-lens.y)>.01;
    if(frame!=='shoes'&&!moving&&dt<32&&!reduced.matches){wake();return;}
    previous=time;
    const ease=reduced.matches||!moving?1:1-Math.exp(-dt/(dragging?36:89));
    for(const prop of Object.keys(target) as (keyof Lens)[]) lens[prop]+=(target[prop]-lens[prop])*ease;
    yaw+=(targetYaw-yaw)*ease;
    render(time);
    if(!reduced.matches&&(moving||frame!=='shoes'))wake();
  }
  function wake(){
    if(!stopped&&!pending&&!covered&&!document.hidden&&visible) pending=requestAnimationFrame(paint);
  }
  const fitted=()=>frameFor(frame,canvas.width/canvas.height);
  function resize() {
    if(stopped)return;
    const {clientWidth:w,clientHeight:h}=canvas;
    if(!w||!h)return;
    // Reserve room for the portrait readback, scaling BOTH axes together.
    // Separate minimum dimensions would flatten the face on short screens.
    const density=Math.max(184/w,384/h,Math.min(2,window.devicePixelRatio||1));
    // ResizeObserver also delivers the initial size. Reassigning even
    // the same value clears WebGL's buffer. A restored camera still
    // needs its first lens even if the original dimensions survived.
    const width=Math.round(w*density),height=Math.round(h*density);
    if(target&&lens&&canvas.width===width&&canvas.height===height)return;
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    target=fitted(); lens={...target}; wake();
  }
  function down(event:PointerEvent){
    if(!event.isPrimary)return;
    dragging=true;
    canvas.setPointerCapture(event.pointerId);
    from=event.clientX;
  }
  function drag(event:PointerEvent){
    if(!event.isPrimary||!dragging)return;
    if(event.clientX!==from)adjusted=true;
    targetYaw+=(event.clientX-from)*Math.PI*1.63/canvas.clientWidth;
    from=event.clientX;
    wake();
  }
  function up(event:PointerEvent){ if(event.isPrimary)dragging=false; }
  function rotate(step=1){adjusted=true;targetYaw+=step*Math.PI/4;wake();}
  function defaultAngle(){
    const angle=studioAngle(frame,hair);
    targetYaw=angle+Math.round((targetYaw-angle)/(2*Math.PI))*2*Math.PI;
    adjusted=false;
  }
  function key(event:KeyboardEvent){
    if(event.key==='ArrowRight'||event.key==='ArrowLeft'){
      event.preventDefault();
      rotate(event.key==='ArrowRight'?1:-1);
    }
    if(event.key==='Home'){
      event.preventDefault();
      defaultAngle();
      wake();
    }
  }
  canvas.addEventListener('pointerdown',down);
  canvas.addEventListener('pointermove',drag);
  canvas.addEventListener('pointerup',up);
  canvas.addEventListener('pointercancel',up);
  canvas.addEventListener('keydown',key);
  const size=new ResizeObserver(resize);
  size.observe(canvas);
  const visibility=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;wake();});
  visibility.observe(canvas);
  document.addEventListener('visibilitychange',wake);
  reduced.addEventListener('change',wake);
  resize();
  return {
    wake,rotate,
    viewpoint:():Viewpoint=>({frame,yaw:targetYaw,hair,adjusted}),
    cover(next:boolean){
      covered=next;
      if(covered && pending){cancelAnimationFrame(pending);pending=0;}
      if(!covered)wake();
    },
    ready:()=>!covered&&visible&&!dragging&&!!target&&Math.abs(yaw-targetYaw)<.02&&Math.abs(target.height-lens.height)<1,
    restore(){render(previous);},
    aim(next:StudioFrame,center=false,showFace=false,nextHair?:number) {
      uncovered=showFace;
      // Keep the user's chosen angle for side-by-side hair comparisons,
      // resetting only when entering or leaving the hair tools.
      const inspect=(hair===undefined)!==(nextHair===undefined);
      const reframe=inspect||(!adjusted&&hair!==nextHair);
      hair=nextHair;
      if(next!==frame||center||reframe){
        const switchProduct=next==='welcome'||frame==='welcome'||next==='shoes'||frame==='shoes';
        frame=next;
        defaultAngle();
        target=fitted();
        if(switchProduct){lens={...target};yaw=targetYaw-(frame==='shoes'?.57:0);}
      }
      wake();
    },
    stop(){
      stopped=true;
      size.disconnect();
      visibility.disconnect();
      document.removeEventListener('visibilitychange',wake);
      reduced.removeEventListener('change',wake);
      canvas.removeEventListener('pointerdown',down);
      canvas.removeEventListener('pointermove',drag);
      canvas.removeEventListener('pointerup',up);
      canvas.removeEventListener('pointercancel',up);
      canvas.removeEventListener('keydown',key);
      if(pending)cancelAnimationFrame(pending);
    },
  };
}

const ModularStudio=forwardRef<Capture,StudioProps>(function Studio({frame,look,hairTool,userId,onAvailable,uncovered,covered},ref){
  const canvas=useRef<HTMLCanvasElement>(null);
  const device=useRef<Device>();
  const camera=useRef<ReturnType<typeof animate>>();
  // A fast loss and restoration can be batched. Track the new device
  // itself so fitting and framing run even if availability stays true.
  const [rendererInUse,setRenderer]=useState<Device>();
  const [failed,setFailed]=useState(false);
  const [attempt,retry]=useState(0);
  // The portrait and head asset enable the full-body fit in Studio. One
  // unavailable model must not disable a successfully decoded sibling.
  const active=!!rendererInUse?.hasFittedHead(look.model);
  useEffect(()=>{if(rendererInUse)camera.current?.cover(covered||!active);},[rendererInUse,covered,active]);
  useEffect(()=>{onAvailable(active);},[active,onAvailable]);
  useEffect(()=>{
    const surface=canvas.current;
    let resume:Viewpoint|undefined;
    let generation=0;
    let request:AbortController|undefined;
    function stop(){
      generation++;
      request?.abort();
      camera.current?.stop();
      camera.current=undefined;
      device.current?.dispose();
      device.current=undefined;
    }
    async function start(){
      if(device.current)return;
      const token=++generation;
      setFailed(false);
      // A context loss or cleanup invalidates this attempt across a remount.
      request?.abort();
      request=new AbortController();
      try{
        const [portraitsReady,heads]=await Promise.all([
          Promise.all([0,1].map(preparePortrait)),prepareHeads(request)
        ]);
        if(token!==generation)return;
        device.current=heads.some((head,id)=>head&&portraitsReady[id])
          ?renderer(surface,portraitsReady,false,undefined,heads):null;
        if(device.current)camera.current=animate(surface,device.current,resume);
        setRenderer(device.current);
        setFailed(!device.current);
      }catch{
        if(token!==generation)return;
        stop();setRenderer(undefined);setFailed(true);
      }
    }
    function lost(event:Event){
      event.preventDefault();
      resume=camera.current?.viewpoint();
      stop();
      setRenderer(undefined);
      setFailed(true);
    }
    surface.addEventListener('webglcontextlost',lost);
    surface.addEventListener('webglcontextrestored',start);
    void start();
    return ()=>{
      surface.removeEventListener('webglcontextlost',lost);
      surface.removeEventListener('webglcontextrestored',start);
      stop();
    };
  },[attempt]);
  const stance=frame==='welcome'?'welcome':'idle';
  useEffect(()=>{
    const gpu=rendererInUse;
    if(!active||!gpu||gpu!==device.current)return;
    gpu.fit(look,stance);
    camera.current.wake();
  },[rendererInUse,look,stance,active]);
  const haircut=hairTool&&frame==='portrait'?look.hair:undefined;
  useEffect(()=>{
    if(active)camera.current?.aim(frame,false,uncovered,haircut);
  },[rendererInUse,frame,uncovered,haircut,active]);
  function capture(frame:Frame,width:number,height:number){
    const target=document.createElement('canvas');
    target.width=width;target.height=height;
    // A pose is a camera preview, never a thirteenth saved preference.
    if(stance==='welcome')device.current.fit(look);
    device.current.copy(target,frame,-.44);
    return target.toDataURL('image/webp',.94);
  }
  function restore(){
    if(stance==='welcome')device.current?.fit(look,stance);
    camera.current?.restore();
  }
  useImperativeHandle(ref,()=>({
    ready:()=>active&&!!camera.current?.ready(),
    sample(field,kit){
      if(!active||!device.current?.hasFittedHead(kit.model))return;
      try { return device.current?.sample(field,kit); }
      catch { return undefined; }
    },
    center:target=>camera.current?.aim(target,true),
    thumbnail(){
      if(!device.current||!active)return;
      try { return capture('body',176,376); }
      catch { return undefined; }
      finally { restore(); }
    },
    rotate:()=>camera.current?.rotate(),
    remember(){
      const gpu=device.current;
      if(!gpu||!active)return;
      // Cache art locally, keyed to this exact appearance. Lists and races
      // consume only the resulting portrait, with no extra WebGL context.
      try {
        rememberLookArt(userId,look,gpu.hasFittedHead(look.model),()=>({
          body:capture('body',176,376),
          portrait:capture('portrait',160,160),
          head:capture('head',144,144)
        }));
      }catch{ /* Artwork is an optional cache. The preference has already been saved. */ }
      finally{ restore(); }
    }
  }));
  return <div className="kit-preview" data-frame={frame==='welcome'?(active?'top':'body'):frame} data-uncovered={uncovered||undefined}>
    <div className="kit-shadow" aria-hidden/>
    <canvas key={attempt} className="kit-canvas" style={{visibility:active?"visible":"hidden"}} tabIndex={active?0:-1} role="img"
      aria-label={(frame==='shoes'?'Schuh':'Persönlicher Runner')+' in 3D. Zum Drehen wischen oder Pfeiltasten verwenden.'} ref={canvas}/>
    {!active&&<StudioStatus failed={failed||!!rendererInUse} retry={()=>{
      setRenderer(undefined);setFailed(false);retry(n=>n+1);
    }}/>}
  </div>;
});
export default forwardRef<Capture,StudioProps>(function StudioChoice(props,ref){
  const id=teamModel(props.look);
  return id===undefined?<ModularStudio ref={ref} {...props}/>:<TeamStudio key={id} id={id} ref={ref} {...props}/>;
});
