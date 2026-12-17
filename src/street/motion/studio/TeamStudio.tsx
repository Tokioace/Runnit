import {forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState} from 'react';
import {hasVisor,rememberLookArt} from '../settings';
import type {ComicFrame} from './comicModel';
import type {Capture, StudioProps} from './Studio';
import {studioAngle} from './renderer';

type TeamDevice=Awaited<ReturnType<typeof import('./athleteView').openAthlete>>;

// A pending or interrupted renderer has no verified image of this outfit.
export function StudioStatus({failed,retry}:{failed:boolean;retry:()=>void}){
  return <div className="kit-render-panel">
    <div role="status" className="kit-render-status" data-failed={failed||undefined}>
      <span aria-hidden/>
      {failed?'3D nicht verfügbar':'3D-Vorschau lädt'}
    </div>
    {failed&&<button type="button" className="kit-glass kit-team-retry" onClick={retry}>3D erneut laden</button>}
  </div>;
}

// The fitted outfit has a different GPU vertex format from the modular kit.
// Only one of the two studios owns a canvas at any time.
export default forwardRef<Capture,StudioProps & {id:0|1}>(function TeamStudio(
  {id,look,frame,covered,uncovered,userId,onAvailable,onTeamLoading,hairTool},ref
){
  const canvas=useRef<HTMLCanvasElement>(null);
  const gpu=useRef<TeamDevice>();
  const [active,enable]=useState(false);
  const [generation,reload]=useState(0);
  const [failed,fail]=useState(false);
  const angle=studioAngle(frame,hairTool?look.hair:undefined);
  const yaw=useRef(angle);
  const drag=useRef<{id:number;x:number}>();
  const refresh=useRef<()=>void>();
  const cut:ComicFrame=frame==='welcome'?'body':frame;
  const options=useRef({look,cut,covered,hidden:uncovered||!hasVisor(look.accessory)});

  useLayoutEffect(()=>{
    yaw.current=angle;
    refresh.current?.();
  },[angle,cut]);
  useLayoutEffect(()=>{
    options.current={look,cut,covered,hidden:uncovered||!hasVisor(look.accessory)};
    refresh.current?.();
  },[look,cut,covered,uncovered]);
  useLayoutEffect(()=>onAvailable(active),[active,onAvailable]);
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
      pending=requestAnimationFrame(()=>{
        pending=0;
        const {cut,look,hidden,covered}=options.current;
        if(!gpu.current||covered||document.hidden||signal.aborted)return;
        try{
          if(gpu.current.draw(yaw.current,false,hidden,0,0,{frame:cut,look})){
            window.clearTimeout(timeout);
            enable(true);
          }
        }catch{stopWithError();}
      });
    }
    function lost(event:Event){event.preventDefault();stopWithError();}
    function restart(){reload(n=>n+1);}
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
      if(signal.aborted){view?.dispose();return;}
      if(!view){stopWithError();return;}
      gpu.current=view;
      window.clearTimeout(timeout);
      wake();
    }
    void start().catch(stopWithError);
    return ()=>{
      el.removeEventListener('webglcontextlost',lost);
      el.removeEventListener('webglcontextrestored',restart);
      stop();
    };
  },[id,generation]);

  function rotate(step=1){
    yaw.current+=step*Math.PI/4;
    refresh.current?.();
  }
  function capture(frame:'head'|'portrait'|'body',width:number,height:number){
    const target=document.createElement('canvas');
    target.width=width;target.height=height;
    const ctx=target.getContext('2d');
    if(!ctx||!gpu.current?.draw(-.32,false,!hasVisor(look.accessory),0,0,{frame,look,width,height}))
      throw Error('Team capture unavailable');
    ctx.drawImage(canvas.current!,0,0,width,height);
    return target.toDataURL('image/webp',.94);
  }
  useImperativeHandle(ref,()=>({
    ready:()=>active&&!covered&&!drag.current,
    sample(field,kit){
      try{return gpu.current?.sample(field,kit);}
      catch{return undefined;}
    },
    rotate,
    center(){yaw.current=0;refresh.current?.();},
    thumbnail(){
      if(!active)return;
      try{return capture('body',176,376);}
      catch{return;}
      finally{refresh.current?.();}
    },
    remember(){
      if(!active||!gpu.current)return;
      try{
        rememberLookArt(userId,look,true,()=>({
          body:capture('body',176,376),
          portrait:capture('portrait',160,160),
          head:capture('head',144,144),
        }));
      }catch{ /* The local image cache is optional. */ }
      finally{refresh.current?.();}
    }
  }));

  const name=id?'Zoe':'Zak';
  return <div className="kit-preview" data-frame={cut} data-uncovered={uncovered||undefined}>
    <div className="kit-shadow" aria-hidden/>
    <canvas key={generation} className="kit-canvas" ref={canvas} role="img" data-team={name} tabIndex={active?0:-1}
      aria-label={name+' im Team-Look. Zum Drehen wischen oder Pfeiltasten verwenden.'}
      style={{visibility:active?'visible':'hidden'}}
      onKeyDown={event=>{
        if(event.key==='Home'){yaw.current=angle;refresh.current?.();}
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
        yaw.current+=(event.clientX-current.x)*Math.PI*1.63/Math.max(1,event.currentTarget.clientWidth);
        current.x=event.clientX;
        refresh.current?.();
      }}/>
    {!active&&<StudioStatus failed={failed} retry={()=>reload(n=>n+1)}/>}
  </div>;
});
