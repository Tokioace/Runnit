// Both the private inbox cursor and the individual receipts need evidence
// that text was on screen. Bubble padding, names and the clock do not count.
export function visibleChatText(text:HTMLElement) {
  const lines=text.getClientRects();
  for(let i=lines.length-1;i>=0;i--){
    const r=lines[i];
    if(!r.width || !r.height)continue;
    // A long message may be taller than the viewport. Wait for its last
    // line, including when a short final word wraps below a long line.
    // On mobile, hit testing can still find text in the layout beyond
    // the visible area after pinch zoom or opening the keyboard.
    const x=r.left+r.width/2,y=r.top+r.height/2;
    const viewport=window.visualViewport;
    if(viewport && (x<viewport.offsetLeft || x>=viewport.offsetLeft+viewport.width ||
       y<viewport.offsetTop || y>=viewport.offsetTop+viewport.height))return false;
    const hit=text.ownerDocument.elementFromPoint(x,y);
    return text.contains(hit);
  }
  return false;
}

// Keep the legacy inbox cursor and individual receipts independent of each
// other's availability, but use the same uninterrupted dwell for both.
export function watchChatText<T extends {id:number}>(
  list:HTMLElement, incoming:readonly T[], session:AbortSignal, controller:AbortController,
  eligible:(post:T)=>boolean, confirm:(posts:T[])=>void,
) {
  const {signal}=controller;
  const texts=Array.from(list.querySelectorAll<HTMLElement>('.soc-post:not(.own) .chat-body')).reverse();
  const since=new Map<number,number>();
  let frame=0;
  const focused=()=>!signal.aborted && !session.aborted && document.visibilityState==='visible' &&
    document.hasFocus() && navigator.onLine!==false;
  function schedule(){
    if(!focused() || !incoming.some(eligible)){since.clear();return;}
    if(!frame)frame=requestAnimationFrame(check);
  }
  function check(){
    frame=0;
    if(!focused() || texts.length!==incoming.length){since.clear();return;}
    const now=performance.now();
    const ready:T[]=[];
    for(let i=0;i<incoming.length;i++){
      const post=incoming[i],text=texts[i];
      if(!eligible(post) || !text.isConnected || !list.contains(text) || !visibleChatText(text)){
        since.delete(post.id);
        continue;
      }
      const start=since.get(post.id)??now;
      if(now-start>=1200){
        since.delete(post.id);
        ready.push(post);
      }else since.set(post.id,start);
    }
    if(ready.length)confirm(ready);
    if(since.size)schedule();
  }
  function interrupt(){
    since.clear();
    cancelAnimationFrame(frame);
    frame=0;
  }
  function retire(){controller.abort();}
  function scene(event:Event){if(event.target===document)retire();}
  if(session.aborted || signal.aborted){retire();return schedule;}
  session.addEventListener('abort',retire,{signal});
  window.addEventListener('pagehide',retire,{signal});
  window.addEventListener('offline',retire,{signal});
  document.addEventListener('pause',scene,{signal});
  document.addEventListener('resume',scene,{signal});
  document.addEventListener('visibilitychange',()=>document.hidden?interrupt():schedule(),{signal});
  window.addEventListener('focus',schedule,{signal});
  window.addEventListener('blur',interrupt,{signal});
  window.addEventListener('scroll',schedule,{signal,capture:true});
  window.addEventListener('resize',schedule,{signal});
  window.visualViewport?.addEventListener('scroll',schedule,{signal});
  window.visualViewport?.addEventListener('resize',schedule,{signal});
  // Removing a cover can reveal text without a scroll or focus event.
  // While covered or offscreen there is no animation loop.
  const overlays=new MutationObserver(schedule);
  if(incoming.length)overlays.observe(document.body,{subtree:true,childList:true,attributeFilter:['hidden','open']});
  signal.addEventListener('abort',()=>{
    interrupt();
    overlays.disconnect();
  },{once:true});
  schedule();
  return schedule;
}
