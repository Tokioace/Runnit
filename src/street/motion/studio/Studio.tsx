import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import Runner, {type Frame} from '../Runner';
import { writePref, type Identity, type Look } from '../settings';
import { preparePortraits } from './garments';
import { frameFor, renderer, type Lens, type CataloguePart } from './renderer';

type Props = Identity & { look:Look; frame:Frame; covered:boolean; uncovered:boolean; onAvailable:(enabled:boolean)=>void };
type Device = ReturnType<typeof renderer>;
export type Capture = { ready:()=>boolean; sample:(field:CataloguePart,look:Look)=>Promise<string|undefined>|undefined; remember:()=>void; rotate:()=>void; center:()=>void; thumbnail:()=>string|undefined };

type Viewpoint={frame:Frame,yaw:number};
function animate(canvas:HTMLCanvasElement,gpu:Device,resume?:Viewpoint){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const viewAngle=(view:Frame)=>view==='shoes'?-1.48:view==='head'||view==='portrait'?-.39:-.55;
  let visible=true,uncovered=false,covered=false,stopped=false;
  let frame:Frame=resume?.frame??'body', lens:Lens, target:Lens;
  let dragging=false, from=0, yaw=resume?.yaw??viewAngle(frame), targetYaw=yaw, pending=0, previous=0;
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
    targetYaw+=(event.clientX-from)*Math.PI*1.63/canvas.clientWidth;
    from=event.clientX;
    wake();
  }
  function up(event:PointerEvent){ if(event.isPrimary)dragging=false; }
  function rotate(step=1){targetYaw+=step*Math.PI/4;wake();}
  function key(event:KeyboardEvent){
    if(event.key==='ArrowRight'||event.key==='ArrowLeft'){
      event.preventDefault();
      rotate(event.key==='ArrowRight'?1:-1);
    }
    if(event.key==='Home'){targetYaw=viewAngle(frame);wake();}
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
    viewpoint:():Viewpoint=>({frame,yaw:targetYaw}),
    cover(next:boolean){
      covered=next;
      if(covered && pending){cancelAnimationFrame(pending);pending=0;}
      if(!covered)wake();
    },
    ready:()=>!covered&&visible&&!dragging&&!!target&&Math.abs(yaw-targetYaw)<.02&&Math.abs(target.height-lens.height)<1,
    restore(){render(previous);},
    aim(next:Frame,center=false,showFace=false) {
      uncovered=showFace;
      if(next!==frame||center){
        const switchProduct=next==='shoes'||frame==='shoes';
        frame=next;
        const angle=viewAngle(frame);
        targetYaw=angle+Math.round((targetYaw-angle)/(2*Math.PI))*2*Math.PI;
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

const Studio=forwardRef<Capture,Props>(function Studio({frame,look,userId,onAvailable,uncovered,covered},ref){
  const canvas=useRef<HTMLCanvasElement>(null);
  const device=useRef<Device>();
  const camera=useRef<ReturnType<typeof animate>>();
  // A fast loss and restoration can be batched. Track the new device
  // itself so fitting and framing run even if availability stays true.
  const [rendererInUse,setRenderer]=useState<Device>();
  const active=!!rendererInUse;
  useEffect(()=>{if(rendererInUse)camera.current?.cover(covered);},[rendererInUse,covered]);
  useEffect(()=>{onAvailable(active);},[active,onAvailable]);
  useEffect(()=>{
    const surface=canvas.current;
    let resume:Viewpoint|undefined;
    let generation=0;
    function stop(){
      generation++;
      camera.current?.stop();
      camera.current=undefined;
      device.current?.dispose();
      device.current=undefined;
    }
    async function start(){
      if(device.current)return;
      const token=++generation;
      // Draw the original face if local artwork cannot load. A context
      // loss or cleanup invalidates this attempt even across a remount.
      const portraitsReady=await preparePortraits().catch(()=>false);
      if(token!==generation)return;
      try{
        device.current=renderer(surface,portraitsReady);
        if(device.current)camera.current=animate(surface,device.current,resume);
        setRenderer(device.current);
      }catch{stop();setRenderer(undefined);}
    }
    function lost(event:Event){
      event.preventDefault();
      resume=camera.current?.viewpoint();
      stop();
      setRenderer(undefined);
    }
    surface.addEventListener('webglcontextlost',lost);
    surface.addEventListener('webglcontextrestored',start);
    void start();
    return ()=>{
      surface.removeEventListener('webglcontextlost',lost);
      surface.removeEventListener('webglcontextrestored',start);
      stop();
    };
  },[]);
  useEffect(()=>{
    const gpu=rendererInUse;
    if(!gpu||gpu!==device.current)return;
    gpu.fit(look);
    camera.current.wake();
  },[rendererInUse,look]);
  useEffect(()=>{
    if(rendererInUse)camera.current?.aim(frame,false,uncovered);
  },[rendererInUse,frame,uncovered]);
  function capture(frame:Frame,width:number,height:number){
    const target=document.createElement('canvas');
    target.width=width;target.height=height;
    device.current.copy(target,frame,-.44);
    return target.toDataURL('image/webp',.94);
  }
  useImperativeHandle(ref,()=>({
    ready:()=>!!camera.current?.ready(),
    sample(field,kit){
      try { return device.current?.sample(field,kit); }
      catch { return undefined; }
    },
    center:()=>camera.current?.aim('body',true),
    thumbnail(){
      if(!device.current||!active)return;
      try { return capture('body',176,376); }
      catch { return undefined; }
      finally { camera.current?.restore(); }
    },
    rotate:()=>camera.current?.rotate(),
    remember(){
      const gpu=device.current;
      if(!gpu||!active)return;
      // Cache art locally, keyed to this exact appearance. Lists and races
      // consume only the resulting portrait, with no extra WebGL context.
      try {
        const body=capture('body',176,376);
        const portrait=capture('portrait',160,160);
        const head=capture('head',144,144);
        writePref(userId,'runnerArt',JSON.stringify({body,portrait,head,look}));
      }catch{ /* Artwork is an optional cache. The preference has already been saved. */ }
      finally{ camera.current.restore(); }
    }
  }));
  return <div className="kit-preview" data-frame={frame} data-uncovered={uncovered||undefined}>
    <div className="kit-shadow" aria-hidden/>
    <canvas className="kit-canvas" style={{visibility:active?"visible":"hidden"}} tabIndex={0} role="img"
      aria-label={(frame==='shoes'?'Schuh':'Persönlicher Runner')+' in 3D. Zum Drehen wischen oder Pfeiltasten verwenden.'} ref={canvas}/>
    {!active&&<Runner key={frame} look={uncovered?{...look,accessory:look.model===1&&look.accessory===0?4:1}:look} frame={frame} className="kit-model"/>}
  </div>;
});
export default Studio;
