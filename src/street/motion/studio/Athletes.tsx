import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Glasses, Rotate3D, X } from 'lucide-react';
import './athletes.css';

type Props={back:()=>void; close:()=>void};
const names=['Zak','Zoe'] as const;
type Model=0|1;

export default function Athletes({back,close}:Props){
  const [model,select]=useState<Model>(0);
  const [portrait,zoom]=useState(false);
  const [hidden,hide]=useState(false);
  const [attempt,retry]=useState(0);
  const [status,report]=useState<'loading'|'ready'|'failed'>('loading');
  const canvas=useRef<HTMLCanvasElement>(null);
  const exit=useRef<HTMLButtonElement>(null);
  const yaw=useRef(0);
  const drag=useRef<{id:number;x:number}>();
  const redraw=useRef<()=>void>();
  const options=useRef({portrait,hidden});
  useLayoutEffect(()=>exit.current?.focus({preventScroll:true}),[]);
  useLayoutEffect(()=>{
    options.current={portrait,hidden};
    redraw.current?.();
  },[portrait,hidden]);

  useLayoutEffect(()=>{
    const el=canvas.current!;
    const controller=new AbortController();
    const {signal}=controller;
    let release:(()=>void)|undefined, frame=0;
    const timeout=window.setTimeout(fail,12000);
    const size=new ResizeObserver(()=>redraw.current?.());
    function stop(){
      if(signal.aborted)return;
      clearTimeout(timeout);
      controller.abort();
      size.disconnect();
      el.removeEventListener('webglcontextlost',lost);
      cancelAnimationFrame(frame);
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
      if(signal.aborted){view?.dispose();return;}
      if(!view){fail();return;}
      clearTimeout(timeout);
      release=()=>view.dispose();
      redraw.current=()=>{
        if(!frame&&!signal.aborted)frame=requestAnimationFrame(()=>{
          frame=0;
          if(signal.aborted||!el.clientWidth||!el.clientHeight)return;
          try{
            const {portrait,hidden}=options.current;
            view.draw(yaw.current,portrait,hidden);
            report('ready');
          }catch{fail();}
        });
      };
      size.observe(el);
      redraw.current();
    }
    void start().catch(fail);
    return stop;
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
      <button className="kit-glass" aria-label="Visier" aria-pressed={!hidden} onClick={()=>hide(v=>!v)}>
        <Glasses size={19} aria-hidden/> Visier {hidden?'aus':'an'}
      </button>
    </div>
  </>;
}
