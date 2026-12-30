import {forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState} from 'react';
import {hasVisor,rememberLookArt} from '../settings';
import {savedBody} from './savedBody';
import type {Capture, StudioProps} from './Studio';
import {blinkOnset,blinkSpan,studioAngle} from './studioView.ts';

type TeamDevice=Awaited<ReturnType<typeof import('./athleteView').openAthlete>>;

// A pending or interrupted renderer has no verified image of this outfit.
function StudioStatus({failed,retry}:{failed:boolean;retry:()=>void}){
  return <div className="kit-render-panel">
    <div role="status" className="kit-render-status" data-failed={failed||undefined}>
      <span aria-hidden/>
      {failed?'3D nicht verfügbar':'3D-Vorschau lädt'}
    </div>
    {failed&&<button type="button" className="kit-glass kit-team-retry" onClick={retry}>3D erneut laden</button>}
  </div>;
}

// One device per athlete. Only the visible view uses the preview pose.
export default forwardRef<Capture,StudioProps & {id:0|1}>(function TeamStudio(
  {id,look,frame,covered,uncovered,userId,onAvailable,onTeamLoading,faceTool,hairTool},ref
){
  const canvas=useRef<HTMLCanvasElement>(null);
  // The canvas survives a model switch. Keep its last context until the
  // next view opens, even if a draw fails or the user exits mid-load.
  const releaseDetached=useRef<()=>void>();
  const gpu=useRef<TeamDevice>();
  const lastExport=useRef<ReturnType<typeof rememberLookArt>>();
  useLayoutEffect(()=>{lastExport.current=undefined;},[userId]);
  const [active,enable]=useState(false);
  const [generation,reload]=useState(0);
  const [restoration,restore]=useState(0);
  const [failed,fail]=useState(false);
  const angle=faceTool?-.16:studioAngle(frame,hairTool?look.hair:undefined);
  const yaw=useRef(angle);
  const drag=useRef<{id:number;x:number}>();
  const refresh=useRef<()=>void>();
  const blink=useRef<number>();
  const options=useRef({look,frame,faceTool,hairTool,covered,uncovered});
  const adjusted=useRef(false);

  useLayoutEffect(()=>{
    // Preserve a manually chosen side angle when comparing adjacent cuts.
    const previous=options.current;
    if(previous.frame!==frame||previous.hairTool!==hairTool||previous.faceTool!==faceTool)adjusted.current=false;
    if(!adjusted.current)yaw.current=angle;
    options.current={look,frame,faceTool,hairTool,covered,uncovered};
    refresh.current?.();
  },[look,frame,faceTool,hairTool,covered,uncovered,angle]);
  useLayoutEffect(()=>onAvailable(active),[active,onAvailable]);
  // Animate only a visible, unobstructed portrait. The canvas sleeps
  // between blinks, and every saved image has open eyes.
  const eyesVisible=uncovered||(!hasVisor(look.accessory)&&look.accessory!==5);
  useLayoutEffect(()=>{
    if(!active||covered||!eyesVisible||(frame!=='portrait'&&frame!=='head'))return;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let timer:number|undefined;
    function sleep(){
      window.clearTimeout(timer);
      blink.current=undefined;
    }
    function schedule(){
      sleep();
      refresh.current?.();
      if(document.hidden||reduced.matches)return;
      timer=window.setTimeout(()=>{
        blink.current=performance.now();
        refresh.current?.();
        timer=window.setTimeout(schedule,blinkSpan*1000);
      },blinkOnset*1000);
    }
    schedule();
    document.addEventListener('visibilitychange',schedule);
    reduced.addEventListener('change',schedule);
    return ()=>{
      sleep();
      document.removeEventListener('visibilitychange',schedule);
      reduced.removeEventListener('change',schedule);
    };
  },[active,covered,eyesVisible,frame]);
  // Do not save an incomplete set during the first draw. A failed
  // device still lets the owner save the preferences without a preview.
  useLayoutEffect(()=>{
    onTeamLoading(!active&&!failed);
    return ()=>onTeamLoading(false);
  },[active,failed,onTeamLoading]);

  useLayoutEffect(()=>{
    const el=canvas.current!;
    const request=new AbortController();
    const {signal}=request;
    let pending=0;
    const size=new ResizeObserver(wake);
    const timeout=window.setTimeout(stopWithError,12000);
    function stop(){
      lastExport.current=undefined;
      request.abort();
      window.clearTimeout(timeout);
      cancelAnimationFrame(pending);
      size.disconnect();
      document.removeEventListener('visibilitychange',wake);
      refresh.current=undefined;
      drag.current=undefined;
      gpu.current?.dispose();
      gpu.current=undefined;
    }
    function stopWithError(){
      if(signal.aborted)return;
      stop();
      enable(false);
      fail(true);
    }
    function wake(){
      if(pending||signal.aborted||!gpu.current||options.current.covered||document.hidden)return;
      pending=requestAnimationFrame(time=>{
        pending=0;
        const {frame,look,uncovered,covered,faceTool}=options.current;
        if(!gpu.current||covered||document.hidden||signal.aborted)return;
        try{
          const age=blink.current===undefined?Infinity:Math.max(0,time-blink.current)/1000;
          const blinking=age<blinkSpan;
          if(gpu.current.draw(yaw.current,false,uncovered,blinking?blinkOnset+age:0,0,{frame,look,faceTool})){
            window.clearTimeout(timeout);
            enable(true);
            if(blinking)wake();
          }
        }catch{stopWithError();}
      });
    }
    function lost(event:Event){event.preventDefault();stopWithError();}
    function restart(){restore(n=>n+1);}
    el.addEventListener('webglcontextlost',lost);
    el.addEventListener('webglcontextrestored',restart);
    document.addEventListener('visibilitychange',wake);
    size.observe(el);
    refresh.current=wake;
    fail(false);
    async function start(){
      const {openAthlete}=await import('./athleteView');
      if(signal.aborted)return;
      const view=await openAthlete(el,id,signal);
      if(signal.aborted){view?.dispose();view?.releaseDetached();return;}
      if(!view){stopWithError();return;}
      releaseDetached.current=view.releaseDetached;
      gpu.current=view;
      window.clearTimeout(timeout);
      wake();
    }
    void start().catch(stopWithError);
    return ()=>{
      el.removeEventListener('webglcontextlost',lost);
      el.removeEventListener('webglcontextrestored',restart);
      stop();
      releaseDetached.current?.();
    };
  },[id,generation,restoration]);

  function rotate(step=1){
    adjusted.current=true;
    yaw.current+=step*Math.PI/4;
    refresh.current?.();
  }
  function drawFrame(frame:'head'|'portrait'|'body',width:number,height:number){
    if(!canvas.current||!gpu.current?.draw(-.32,false,false,0,0,{frame,look,width,height}))
      throw Error('Team capture unavailable');
    return canvas.current;
  }
  function capture(frame:'head'|'portrait'|'body',width:number,height:number){
    const target=document.createElement('canvas');
    target.width=width;target.height=height;
    const ctx=target.getContext('2d');
    if(!ctx)throw Error('Team capture unavailable');
    ctx.drawImage(drawFrame(frame,width,height),0,0,width,height);
    return target.toDataURL('image/webp',.94);
  }
  useImperativeHandle(ref,()=>({
    ready:()=>active&&!covered&&!drag.current,
    sample(field,kit){
      try{return gpu.current?.sample(field,kit);}
      catch{return undefined;}
    },
    rotate,
    center(target){adjusted.current=false;yaw.current=studioAngle(target);refresh.current?.();},
    thumbnail(){
      if(!active)return;
      try{return capture('body',176,376);}
      catch{return;}
      finally{refresh.current?.();}
    },
    remember(){
      const last=lastExport.current;
      lastExport.current=undefined;
      let drew=false;
      try{
        if(!active||!gpu.current||gpu.current.lost())return;
        lastExport.current=rememberLookArt(userId,look,true,()=>{
          drew=true;
          return {
            ...savedBody(drawFrame('body',176,376)),
            portrait:capture('portrait',160,160),
            head:capture('head',144,144),
          };
        },last);
      }catch{ /* The local image cache is optional. */ }
      finally{if(drew)refresh.current?.();}
    }
  }));

  const name=id?'Zoe':'Zak';
  return <div className="kit-preview" data-inspect={faceTool||undefined} data-frame={frame==='welcome'?'top':frame} data-uncovered={uncovered||undefined}>
    <div className="kit-shadow" aria-hidden/>
    <canvas key={generation} className="kit-canvas" ref={canvas} role="img" data-team={name} tabIndex={active?0:-1}
      aria-label={name+' im gewählten Look. Zum Drehen wischen oder Pfeiltasten verwenden.'}
      style={{visibility:active?'visible':'hidden'}}
      onKeyDown={event=>{
        if(event.key==='Home'){adjusted.current=false;yaw.current=angle;refresh.current?.();}
        else if(event.key==='ArrowRight'||event.key==='ArrowLeft')rotate(event.key==='ArrowRight'?1:-1);
        else return;
        event.preventDefault();
      }}
      onPointerDown={event=>{
        if(!event.isPrimary||event.button!==0)return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current={id:event.pointerId,x:event.clientX};
      }}
      onLostPointerCapture={event=>{if(event.pointerId===drag.current?.id)drag.current=undefined;}}
      onPointerMove={event=>{
        const current=drag.current;
        if(!current||current.id!==event.pointerId)return;
        if(event.clientX!==current.x)adjusted.current=true;
        yaw.current+=(event.clientX-current.x)*Math.PI*1.63/Math.max(1,event.currentTarget.clientWidth);
        current.x=event.clientX;
        refresh.current?.();
      }}/>
    {!active&&<StudioStatus failed={failed} retry={()=>reload(n=>n+1)}/>}
  </div>;
});
