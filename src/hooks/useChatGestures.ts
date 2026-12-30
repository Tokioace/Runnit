import {useEffect, type RefObject} from 'react';

// Move only the message rows. Native vertical scrolling and pinch zoom
// still belong to the browser. No component updates on pointer movement.
export function useChatGestures(root:RefObject<HTMLDivElement>,hasPosts:boolean) {
  useEffect(()=>{
    const list=root.current?.closest<HTMLElement>('.soc-log');
    if(!list || !hasPosts)return;
    let drag:{id:number;x:number;y:number;active:boolean}|undefined;
    let hold:number|undefined;
    const cancelHold=()=>{
      clearTimeout(hold);
      hold=undefined;
    };
    const reset=()=>{
      cancelHold();
      drag=undefined;
      list.removeAttribute('data-peeking');
      list.style.removeProperty('--time-pull');
    };
    const start=(event:PointerEvent)=>{
      if(!event.isPrimary || event.button!==0){reset();return;}
      cancelHold();
      const target=event.target as Element;
      if(target.closest('button:not(.chat-sender), a'))return;
      const {clientX:x,clientY:y}=event;
      drag={id:event.pointerId,x,y,active:false};
      const text=target.closest('.soc-message');
      const avatar=text?.closest('.chat-line')?.querySelector<HTMLButtonElement>('.chat-avatar');
      if(!text || !avatar)return;
      // Use the current sender control, even across a refresh. A removed row,
      // changed permissions or an overlay must invalidate a pending hold.
      hold=window.setTimeout(()=>{
        if(avatar.isConnected && !document.hidden && document.hasFocus() &&
           text.contains(document.elementFromPoint(x,y)))avatar.click();
      },550);
    };
    const move=(event:PointerEvent)=>{
      if(!drag || event.pointerId!==drag.id)return;
      const dx=drag.x-event.clientX;
      if(!drag.active){
        const dy=Math.abs(drag.y-event.clientY);
        if(Math.max(Math.abs(dx),dy)<7)return;
        cancelHold();
        if(Math.abs(dx)<dy*1.25){reset();return;}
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
    const menu=(event:MouseEvent)=>{
      if((event.target as Element).closest('.chat-line:has(.chat-avatar) .soc-message'))event.preventDefault();
    };
    const press=(event:KeyboardEvent)=>{
      if(event.target===list && event.key==='ArrowLeft'){
        event.preventDefault();
        list.style.setProperty('--time-pull','var(--time-width)');
      }
    };
    const release=(event:KeyboardEvent)=>{if(event.key==='ArrowLeft')reset();};
    list.addEventListener('contextmenu',menu);
    list.addEventListener('pointerleave',cancelHold);
    window.addEventListener('scroll',cancelHold,true);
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
      list.removeEventListener('contextmenu',menu);
      list.removeEventListener('pointerleave',cancelHold);
      window.removeEventListener('scroll',cancelHold,true);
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
