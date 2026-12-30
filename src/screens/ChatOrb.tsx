import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { MessageCircleMore } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { newChatPreview, requestChat } from '../lib/chatEntry';
import { chatPosition, moveChat, saveChatPosition, type ChatPoint } from '../lib/chatPosition';
import type { RivalInbox } from '../db/rivalInbox';
import { useRivalInbox } from '../hooks/useRivalInbox';
import Runner from '../street/motion/Runner';
import '../styles/chatOrb.css';

type Props={userId:string;session:AbortSignal};
type Gesture={id:number;start:ChatPoint;x:number;y:number;drag:boolean};

// These screens can enter a race or a crew conversation without navigating.
// Retire inbox polling too, including while the live GPS engine is running.
const occupied='.account-chat,.race-arcade-screen,.runnit-map-locate-slot [aria-busy=true],'+
  '.runnit-ghost-page[data-sprint]:not([data-sprint=idle],[data-sprint=error])';
export function MenuChatOrb({userId,session}:Props) {
  const {pathname,search}=useLocation();
  const [blocked,block]=useState(()=>!!document.querySelector(occupied));
  useLayoutEffect(()=>{
    const update=()=>block(!!document.querySelector(occupied));
    update();
    if(!['/map','/rivals','/ghost-run'].includes(pathname))return;
    const observer=new MutationObserver(changes=>{
      if(changes.some(c=>c.type==='attributes' ||
          [...c.addedNodes,...c.removedNodes].some(node=>node instanceof Element))) update();
    });
    observer.observe(document.body,{subtree:true,childList:true,attributeFilter:['data-sprint','aria-busy']});
    return ()=>observer.disconnect();
  },[pathname]);
  // The contact list must resolve the fresh tap first. If that read fails,
  // the button remains available to return to the ordinary lobby.
  const opening=pathname==='/rivals' && new URLSearchParams(search).get('open')==='inbox';
  const inbox=useRivalInbox(userId,session,'summary',!blocked && !opening);
  return blocked?null:<ChatOrb userId={userId} session={session} inbox={inbox}/>;
}

function initialPoint(area:HTMLElement):ChatPoint {
  const {left,top,width,height}=area.getBoundingClientRect();
  const size=area.firstElementChild?.getBoundingClientRect().width??52;
  // Only choose a free edge before the first drag. Never move a saved
  // position to follow a scrolling list or a newly loaded action.
  const targets=Array.from(document.querySelectorAll('a[href],button:not(.chat-orb),input,select,[role=button]'),
    el=>el.getBoundingClientRect()).filter(r=>r.width && r.height);
  for(const y of [.11,0,.24,.4,.55,.72,.89,1])for(const x of [1,0]){
    const l=left+x*width,t=top+y*height;
    if(!targets.some(r=>r.left<l+size+4 && r.right>l-4 && r.top<t+size+4 && r.bottom>t-4))return {x,y};
  }
  return {x:1,y:.11};
}

export function ChatOrb({userId,session,inbox}:Props & {inbox?:RivalInbox}) {
  const navigate=useNavigate();
  const area=useRef<HTMLDivElement>(null);
  const [point,move]=useState(()=>chatPosition(userId,session));
  const [expired,expire]=useState(false);
  const [hint,show]=useState(false);
  const unread=inbox?.unread??0;
  const gesture=useRef<Gesture>();
  const suppress=useRef(false);
  useLayoutEffect(()=>{
    if(area.current && !point)move(initialPoint(area.current));
    const retire=()=>expire(true);
    session.addEventListener('abort',retire);
    return ()=>session.removeEventListener('abort',retire);
  },[session,point===undefined]);
  useEffect(()=>{
    const changed=newChatPreview(session,inbox);
    show(changed);
    if(!changed)return;
    const timeout=setTimeout(()=>show(false),4500);
    return ()=>clearTimeout(timeout);
  },[session,inbox]);
  if(expired || session.aborted)return null;
  const label=unread===1?'1 neue Nachricht':unread+' neue Nachrichten';
  const {x,y}=point??{x:1,y:.11};
  const travel=(event:PointerEvent<HTMLButtonElement>,finished=false)=>{
    const g=gesture.current;
    if(!g || g.id!==event.pointerId || !area.current)return;
    const dx=event.clientX-g.x,dy=event.clientY-g.y;
    if(!g.drag && Math.hypot(dx,dy)<8)return;
    g.drag=true;
    suppress.current=true;
    show(false);
    const next=moveChat(g.start,dx,dy,area.current.getBoundingClientRect());
    move(next);
    if(finished)saveChatPosition(userId,session,next);
  };
  const cancel=(event:PointerEvent<HTMLButtonElement>)=>{
    const g=gesture.current;
    if(!g || g.id!==event.pointerId)return;
    gesture.current=undefined;
    suppress.current=true;
    move(g.start);
  };
  return <div ref={area} className="chat-orb-area">
    <button type="button" className="chat-orb" style={{left:x*100+'%',top:y*100+'%'}}
      aria-label={unread?'Chat öffnen · '+label:'Chats öffnen'}
      aria-description="Zum Verschieben ziehen oder die Pfeiltasten verwenden."
      onPointerDown={event=>{
        if(!event.isPrimary || event.button!==0 || !point)return;
        suppress.current=false;
        gesture.current={id:event.pointerId,start:point,x:event.clientX,y:event.clientY,drag:false};
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event=>travel(event)}
      onPointerUp={event=>{
        if(gesture.current?.id!==event.pointerId)return;
        travel(event,true);
        gesture.current=undefined;
      }}
      onPointerCancel={cancel} onLostPointerCapture={cancel}
      onKeyDown={event=>{
        if(event.key==='Enter'||event.key===' ')suppress.current=false;
        const dx=event.key==='ArrowRight'?16:event.key==='ArrowLeft'?-16:0;
        const dy=event.key==='ArrowDown'?16:event.key==='ArrowUp'?-16:0;
        if(!point || !area.current || !(dx||dy))return;
        event.preventDefault();
        const next=moveChat(point,dx,dy,area.current.getBoundingClientRect());
        move(next);
        saveChatPosition(userId,session,next);
      }}
      onClick={event=>{
        event.stopPropagation();
        if(session.aborted || suppress.current){event.preventDefault();return;}
        if(unread)requestChat(session);
        navigate('/rivals?tab=contacts'+(unread?'&open=inbox':''));
      }}>
      <span className="chat-orb-glass" aria-hidden="true">
        <Runner userId={userId} portrait imageOnly className="chat-orb-runner"/>
        <MessageCircleMore className="chat-orb-tail" size={23} strokeWidth={2.25}/>
      </span>
      {unread>0 && <strong aria-hidden="true">{unread>99?'99+':unread}</strong>}
      {hint && unread>0 && inbox?.preview && <span className="chat-orb-hint" data-right={x<.5}
        style={{maxWidth:'min(225px, calc('+Math.max(x,1-x)*100+'cqi - 9px))'}} role="status">
        {label}<bdi>{inbox.preview}</bdi>
      </span>}
    </button>
  </div>;
}
