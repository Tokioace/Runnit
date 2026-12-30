import {useEffect, type RefObject} from 'react';

// Only an uninterrupted hold on an incoming message opens the report form.
// Keep native panning, pinch zoom and the explicit confirmation in the form.
export function useChatGestures(root:RefObject<HTMLDivElement>,hasPosts:boolean) {
  useEffect(()=>{
    const list=root.current?.closest<HTMLElement>('.soc-log');
    if(!list || !hasPosts)return;
    let press:{id:number;x:number;y:number;timer:number}|undefined;
    const reset=()=>{
      clearTimeout(press?.timer);
      press=undefined;
    };
    const start=(event:PointerEvent)=>{
      reset();
      if(!event.isPrimary || event.button!==0)return;
      const target=event.target as Element;
      if(target.closest('button,a'))return;
      const text=target.closest('.soc-message');
      const avatar=text?.closest('.chat-line')?.querySelector<HTMLButtonElement>('.chat-avatar');
      if(!text || !avatar)return;
      const {clientX:x,clientY:y}=event;
      // Use the current sender control, even across a refresh. A removed row,
      // changed permissions or an overlay invalidates a pending hold.
      const timer=window.setTimeout(()=>{
        if(avatar.isConnected && !document.hidden && document.hasFocus() &&
           text.contains(document.elementFromPoint(x,y)))avatar.click();
      },550);
      press={id:event.pointerId,x,y,timer};
    };
    const move=(event:PointerEvent)=>{
      if(press && press.id===event.pointerId && Math.hypot(press.x-event.clientX,press.y-event.clientY)>=7)reset();
    };
    const menu=(event:MouseEvent)=>{
      if((event.target as Element).closest('.chat-line:has(.chat-avatar) .soc-message'))event.preventDefault();
    };
    const listener=new AbortController();
    const options={signal:listener.signal};
    list.addEventListener('contextmenu',menu,options);
    list.addEventListener('pointerdown',start,options);
    list.addEventListener('pointermove',move,options);
    list.addEventListener('pointerleave',reset,options);
    window.addEventListener('scroll',reset,{...options,capture:true});
    window.addEventListener('pointerup',reset,options);
    window.addEventListener('pointercancel',reset,options);
    window.addEventListener('blur',reset,options);
    document.addEventListener('visibilitychange',reset,options);
    return ()=>{listener.abort();reset();};
  },[root,hasPosts]);
}
