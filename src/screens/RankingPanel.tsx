import { useEffect, useLayoutEffect, useRef, type ComponentPropsWithoutRef, type RefObject } from 'react';
import '../styles/rankingPanel.css';

const useMeasure=typeof window==='undefined'?useEffect:useLayoutEffect;

type Props = ComponentPropsWithoutRef<'div'> & {
  panel:RefObject<HTMLDivElement | null>;
  id:string;
  ranked:boolean;
};

// Use the real scroll range, including the spacers for unmounted places.
// The podium and the personal shortcut take no part in the moving window.
export function RankingPanel({panel,ranked,children,id,...props}:Props){
  const rail=useRef<HTMLDivElement>(null);
  const thumb=useRef<HTMLDivElement>(null);
  const drag=useRef<{pointer:number;offset:number} | null>(null);
  const metrics=useRef({range:0,travel:0,visible:0});

  useMeasure(()=>{
    const view=panel.current, track=rail.current, grip=thumb.current;
    if(!view || !track || !grip)return;
    const crown=view.querySelector<HTMLElement>('.ranking-crown');
    const self=view.querySelector<HTMLElement>('.ranking-self');
    const position=()=>{
      const {range,travel}=metrics.current;
      const progress=range ? Math.min(1,Math.max(0,view.scrollTop/range)) : 0;
      grip.style.transform='translateY('+progress*travel+'px)';
      track.setAttribute('aria-valuenow',String(Math.round(progress*100)));
    };
    const measure=()=>{
      const top=crown ? crown.offsetHeight+1 : 0;
      const bottom=self?.offsetHeight??0;
      const visible=Math.max(0,view.clientHeight-top-bottom);
      const range=Math.max(0,view.scrollHeight-view.clientHeight);
      // The jump button focuses the row and centres it between the two
      // pinned bars. Keep that anchor on rotation, unless the user has
      // already scrolled away from it or selected another control.
      const previous=metrics.current.visible;
      const active=document.activeElement;
      if(previous && visible && previous!==visible && active?.matches('.soc-row.soc-earned') &&
          view.contains(active) && !crown?.contains(active)){
        const row=active.getBoundingClientRect();
        const offset=(row.top+row.bottom)/2-(crown??view).getBoundingClientRect()[crown?'bottom':'top'];
        if(Math.abs(offset-previous/2)<3)view.scrollTop+=offset-visible/2;
      }
      view.style.scrollPaddingTop=top+'px';
      view.style.scrollPaddingBottom=bottom+'px';
      track.style.top=(top+5)+'px';
      track.style.bottom=(bottom+5)+'px';
      const height=track.clientHeight;
      const length=range ? Math.min(height,Math.max(22,height*visible/(visible+range))) : height;
      grip.style.height=length+'px';
      metrics.current={range,travel:height-length,visible};
      track.tabIndex=range ? 0 : -1;
      track.setAttribute('aria-disabled',String(!range));
      position();
    };
    const resize=new ResizeObserver(measure);
    resize.observe(view);
    for(const child of view.children)resize.observe(child);
    if(crown)resize.observe(crown);
    measure();
    view.addEventListener('scroll',position,{passive:true});
    return ()=>{
      resize.disconnect();
      view.removeEventListener('scroll',position);
      view.style.removeProperty('scroll-padding-top');
      view.style.removeProperty('scroll-padding-bottom');
      drag.current=null;
    };
  },[panel,ranked,children]);

  function seek(y:number){
    const {range,travel}=metrics.current;
    const track=rail.current;
    if(!track || !panel.current || !travel || !drag.current)return;
    panel.current.scrollTop=(y-track.getBoundingClientRect().top-drag.current.offset)*range/travel;
  }

  return <div className="ranking-frame">
    <div {...props} id={id} ref={panel} className="soc-results">{children}</div>
    {ranked && <div ref={rail} className="ranking-scroll" role="scrollbar" aria-controls={id}
      aria-orientation="vertical" aria-label="Rangliste scrollen" aria-valuemin={0} aria-valuemax={100}
      onPointerDown={event=>{
        if(!event.isPrimary || event.button!==0 || !thumb.current || !metrics.current.travel)return;
        const grip=thumb.current.getBoundingClientRect();
        const offset=event.clientY-grip.top;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current={pointer:event.pointerId,offset:offset>=0 && offset<=grip.height?offset:grip.height/2};
        seek(event.clientY);
      }}
      onPointerMove={event=>{if(drag.current?.pointer===event.pointerId)seek(event.clientY);}}
      onLostPointerCapture={event=>{if(drag.current?.pointer===event.pointerId)drag.current=null;}}
      onKeyDown={event=>{
        const view=panel.current;
        if(!view)return;
        const {visible,range}=metrics.current;
        const steps:Record<string,number>={ArrowDown:44,ArrowUp:-44,PageDown:visible,PageUp:-visible,Home:-range,End:range};
        if(typeof steps[event.key]!=='number')return;
        event.preventDefault();
        view.scrollTop+=steps[event.key];
      }}>
      <div ref={thumb} className="ranking-thumb"/>
    </div>}
  </div>;
}
