import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Glasses, Rotate3D, X } from 'lucide-react';
import { blinkOnset, blinkSpan } from './studioView.ts';
import './athletes.css';

type Props={back:()=>void; close:()=>void; tryTeam:(model:Model,hidden:boolean,style:number)=>void};
const names=['Zak','Zoe'] as const;
const visors=['Original','Sprint','Alpine'] as const;
type Model=0|1;

export default function Athletes({back,close,tryTeam}:Props){
  const [model,select]=useState<Model>(0);
  const [portrait,zoom]=useState(false);
  const [hidden,hide]=useState(false);
  const [style,choose]=useState(0);
  const [attempt,retry]=useState(0);
  const [status,report]=useState<'loading'|'ready'|'failed'>('loading');
  const canvas=useRef<HTMLCanvasElement>(null);
  // The canvas survives a model switch. Keep its last context until the
  // next view opens, even if a draw fails or the user exits mid-load.
  const releaseDetached=useRef<()=>void>();
  const exit=useRef<HTMLButtonElement>(null);
  const yaw=useRef(0);
  const drag=useRef<{id:number;x:number}>();
  const redraw=useRef<()=>void>();
  const options=useRef({portrait,hidden,style});
  useLayoutEffect(()=>exit.current?.focus({preventScroll:true}),[]);
  useLayoutEffect(()=>{
    options.current={portrait,hidden,style};
    redraw.current?.();
  },[portrait,hidden,style]);

  useLayoutEffect(()=>{
    const el=canvas.current!;
    const controller=new AbortController();
    const {signal}=controller;
    let release:(()=>void)|undefined, frame=0;
    // Only the bare portrait needs animation. Sleep between blinks, and
    // stop the timer as soon as the gallery loses the screen or context.
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let timer:number|undefined,blinkStart:number|undefined;
    function resetBlink(){
      window.clearTimeout(timer);
      timer=blinkStart=undefined;
      redraw.current?.();
    }
    const timeout=window.setTimeout(fail,12000);
    const size=new ResizeObserver(()=>redraw.current?.());
    function stop(){
      if(signal.aborted)return;
      clearTimeout(timeout);
      controller.abort();
      size.disconnect();
      el.removeEventListener('webglcontextlost',lost);
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange',resetBlink);
      reduced.removeEventListener('change',resetBlink);
      redraw.current=undefined;
      drag.current=undefined;
      release?.();
    }
    function fail(){
      if(!signal.aborted){report('failed');stop();}
    }
    function lost(event:Event){event.preventDefault();fail();}
    el.addEventListener('webglcontextlost',lost);
    report('loading');
    async function start(){
      const {openAthlete}=await import('./athleteView');
      if(signal.aborted)return;
      const view=await openAthlete(el,model,signal);
      if(signal.aborted){view?.dispose();view?.releaseDetached();return;}
      if(!view){fail();return;}
      clearTimeout(timeout);
      releaseDetached.current=view.releaseDetached;
      release=()=>view.dispose();
      reduced.addEventListener('change',resetBlink);
      document.addEventListener('visibilitychange',resetBlink);
      redraw.current=()=>{
        if(!frame&&!signal.aborted)frame=requestAnimationFrame(time=>{
          frame=0;
          if(signal.aborted||document.hidden||!el.clientWidth||!el.clientHeight)return;
          try{
            const {portrait,hidden,style}=options.current;
            const awake=portrait&&hidden&&!reduced.matches;
            const age=blinkStart===undefined?Infinity:time-blinkStart;
            const closing=awake&&age<blinkSpan*1000;
            view.draw(yaw.current,portrait,hidden,closing?blinkOnset+Math.max(0,age)/1000:0,style);
            if(closing)redraw.current?.();
            else{
              blinkStart=undefined;
              if(!awake){window.clearTimeout(timer);timer=undefined;}
              else if(timer===undefined)timer=window.setTimeout(()=>{
                timer=undefined;
                blinkStart=performance.now();
                redraw.current?.();
              },3800);
            }
            report('ready');
          }catch{fail();}
        });
      };
      size.observe(el);
      redraw.current();
    }
    void start().catch(fail);
    return ()=>{
      stop();
      releaseDetached.current?.();
    };
  },[model,attempt]);

  return <>
    <div className="athlete-head">
      <button ref={exit} className="kit-glass" aria-label="Zurück zu Meine Looks" onClick={back}><ArrowLeft/></button>
      <h2 className="aero-title">Athleten in 3D</h2>
      <button className="kit-glass" aria-label="Schließen" onClick={close}><X/></button>
    </div>
    <div className="athlete-scene" data-model={model} data-portrait={portrait||undefined}>
      <canvas key={attempt} ref={canvas} tabIndex={status==='ready'?0:-1} role="img"
        aria-label={names[model]+' in 3D. Zum Drehen wischen oder Pfeiltasten verwenden. Pos1 für die Vorderansicht.'}
        style={{visibility:status==='ready'?'visible':'hidden'}}
        onPointerDown={e=>{
          if(!e.isPrimary||e.button!==0)return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current={id:e.pointerId,x:e.clientX};
        }}
        onPointerMove={e=>{
          const d=drag.current;
          if(!d||e.pointerId!==d.id)return;
          yaw.current+=(e.clientX-d.x)*Math.PI*2/Math.max(1,e.currentTarget.clientWidth);
          d.x=e.clientX;
          redraw.current?.();
        }}
        onLostPointerCapture={e=>{if(drag.current?.id===e.pointerId)drag.current=undefined;}}
        onKeyDown={e=>{
          if(e.key==='Home')yaw.current=0;
          else if(e.key==='ArrowRight'||e.key==='ArrowLeft')yaw.current+=(e.key==='ArrowRight'?1:-1)*Math.PI/8;
          else return;
          e.preventDefault();
          redraw.current?.();
        }}/>
      <div className="athlete-note" role="status">
        {status==='loading'?names[model]+' wird geladen …':status==='failed'?
          <>3D gerade nicht verfügbar.<button className="kit-glass" onClick={()=>retry(n=>n+1)}>Erneut laden</button></>:
          <><Rotate3D size={16} aria-hidden/> Zum Drehen wischen</>}
      </div>
    </div>
    <div className="athlete-controls">
      <div role="group" aria-label="Athlet">
        {([0,1] as const).map(id=><button className="kit-glass" key={id}
          aria-pressed={model===id} onClick={()=>select(id)}>{names[id]}</button>)}
      </div>
      <div role="group" aria-label="Ansicht">
        <button className="kit-glass" aria-pressed={!portrait} onClick={()=>zoom(false)}>Ganzer Körper</button>
        <button className="kit-glass" aria-pressed={portrait} onClick={()=>zoom(true)}>Porträt</button>
      </div>
      <div className="athlete-visors" role="group" aria-label="Sportbrille">
        <button className="kit-glass" aria-label="Visier" aria-pressed={!hidden} onClick={()=>hide(v=>!v)}>
          <Glasses size={19} aria-hidden/> {hidden?'Aus':'An'}
        </button>
        {visors.map((label,id)=><button className="kit-glass" key={label}
          aria-pressed={!hidden&&style===id} onClick={()=>{choose(id);hide(false);}}>{label}</button>)}
      </div>
      <button type="button" className="kit-glass athlete-try" disabled={status!=='ready'}
        onClick={()=>tryTeam(model,hidden,style)}>
        Team-Look anprobieren
        <ArrowRight size={18} aria-hidden/>
      </button>
    </div>
  </>;
}
