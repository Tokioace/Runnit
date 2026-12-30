import {useEffect, type RefObject} from 'react';

// Move only the message rows. Native vertical scrolling and pinch zoom
// still belong to the browser. No component updates on pointer movement.
export function useChatTimes(root:RefObject<HTMLDivElement>,hasPosts:boolean) {
  useEffect(()=>{
    const list=root.current?.closest<HTMLElement>('.soc-log');
    if(!list || !hasPosts)return;
    let drag:{id:number;x:number;y:number;active:boolean}|undefined;
    const reset=()=>{
      drag=undefined;
      list.removeAttribute('data-peeking');
      list.style.removeProperty('--time-pull');
    };
    const start=(event:PointerEvent)=>{
      if(!event.isPrimary || event.button!==0){reset();return;}
      if((event.target as Element).closest('button, a'))return;
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,active:false};
    };
    const move=(event:PointerEvent)=>{
      if(!drag || event.pointerId!==drag.id)return;
      const dx=drag.x-event.clientX;
      if(!drag.active){
        const dy=Math.abs(drag.y-event.clientY);
        if(Math.max(Math.abs(dx),dy)<7)return;
        if(dx<dy*1.25){reset();return;}
        list.setPointerCapture(event.pointerId);
        list.setAttribute('data-peeking','');
        drag.active=true;
      }
      list.style.setProperty('--time-pull',Math.max(0,dx-6)+'px');
    };
    const end=(event:PointerEvent)=>{
      if(drag?.id===event.pointerId)reset();
    };
    const lost=(event:PointerEvent)=>{
      // Touch transfers implicit capture from the text to the scroller.
      if(event.target===list)end(event);
    };
    const press=(event:KeyboardEvent)=>{
      if(event.target===list && event.key==='ArrowLeft'){
        event.preventDefault();
        list.style.setProperty('--time-pull','var(--time-width)');
      }
    };
    const release=(event:KeyboardEvent)=>{if(event.key==='ArrowLeft')reset();};
    list.addEventListener('pointerdown',start);
    list.addEventListener('pointermove',move);
    list.addEventListener('lostpointercapture',lost);
    window.addEventListener('pointerup',end);
    window.addEventListener('pointercancel',end);
    list.addEventListener('keydown',press);
    window.addEventListener('keyup',release);
    window.addEventListener('blur',reset);
    document.addEventListener('visibilitychange',reset);
    return ()=>{
      list.removeEventListener('pointerdown',start);
      list.removeEventListener('pointermove',move);
      list.removeEventListener('lostpointercapture',lost);
      window.removeEventListener('pointerup',end);
      window.removeEventListener('pointercancel',end);
      list.removeEventListener('keydown',press);
      window.removeEventListener('keyup',release);
      window.removeEventListener('blur',reset);
      document.removeEventListener('visibilitychange',reset);
      reset();
    };
  },[root,hasPosts]);
}
