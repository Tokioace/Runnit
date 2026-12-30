import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { MessageCircleMore, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { dismissChat, isChatDismissed, newChatPreview, newCrewArrival } from '../lib/chatEntry';
import { openBubble } from '../lib/chatTransition';
import { playBubbleSound } from '../street/motion/bubbleSound';
import { chatPosition, chatSpawn, clearChatCorner, holdToDismissMs, insideChatTarget, moveChat, saveChatPosition, type ChatCorner, type ChatPoint } from '../lib/chatPosition';
import {useCrewInbox} from '../hooks/useChatReceipts';
import type { RivalInbox } from '../db/rivalInbox';
import { useRivalInbox } from '../hooks/useRivalInbox';
import Runner from '../street/motion/Runner';
import '../styles/chatOrb.css';

type Props={userId:string;session:AbortSignal};
type Gesture={id:number;start:ChatPoint;preferred:ChatPoint;x:number;y:number;drag:boolean;armed:boolean;beforeHold?:ChatPoint;timer?:ReturnType<typeof setTimeout>};

// These screens can enter a race or a crew conversation without navigating.
// Retire inbox polling too, including while the live GPS engine is running.
const occupied='.account-chat,.race-arcade-screen,.runnit-map-locate-slot [aria-busy=true],'+
  '.runnit-ghost-page[data-sprint]:not([data-sprint=idle],[data-sprint=error])';
export function MenuChatOrb({userId,session}:Props) {
  const {pathname}=useLocation();
  const [blocked,block]=useState(()=>!!document.querySelector(occupied));
  const [eventPanel,setEventPanel]=useState<Element|null>(null);
  const [mapTools,setMapTools]=useState<readonly Element[]>([]);
  const [nav,setNav]=useState<Element|null>(null);
  useLayoutEffect(()=>{
    const update=()=>{
      block(!!document.querySelector(occupied));
      setNav(pathname==='/rivals'?document.querySelector('.rival-nav'):null);
      setEventPanel(pathname==='/map'?document.querySelector('.runnit-gl-race-popup.event-landing'):null);
      const tools=pathname==='/map'?[...document.querySelectorAll(
        '.runnit-arcade-map-header,.runnit-map-locate-slot button,.runnit-gl-tilt-button,.map-compass,.map-weather-switch,.st-gps-refresh,.runnit-map-alerts')]:
        pathname==='/races'?[...document.querySelectorAll(
          '.sr-races :is(button,a),.run-tip[data-view="/races"]')]:
        pathname==='/settings'?[...document.querySelectorAll(
          '.st-settings :is(a,button,input)')]:
        pathname==='/stats'?[...document.querySelectorAll(
          '.account-history :is(.st-filters,.st-history-head :is(a,button,time),[role=alert] button,.account-courses a,'+
          '.st-ledger .aero-cta,.st-debut a,.account-stats,.st-result :is(button,input,a))')]:
        pathname==='/routes'?[...document.querySelectorAll(
          '.account-routes[data-route-view=detail] :is(.rt-titlebar,button,a,input,.rt-pin,.rt-position,.map-athlete),'+
          '.rt-editor :is(.rt-titlebar,.rt-switch,.rt-map-tools,.rt-locate,.rt-attribution,.rt-retry,.rt-manual,'+
          '.rt-map .rt-pin,.rt-map .rt-position,.rt-map .map-athlete,'+
          '.rt-view>.aero-button,.rt-tools,.rt-choices,.rt-name,.rt-storage,.rt-commit,.rt-summary>.aero-cta)')]:[];
      setMapTools(current=>current.length===tools.length && current.every((el,i)=>el===tools[i])?current:tools);
    };
    update();
    if(!['/map','/rivals','/ghost-run','/routes','/stats','/races','/settings'].includes(pathname))return;
    const observer=new MutationObserver(changes=>{
      if(changes.some(c=>c.type==='attributes' ||
          [...c.addedNodes,...c.removedNodes].some(node=>node instanceof Element))) update();
    });
    observer.observe(document.body,{subtree:true,childList:true,attributeFilter:['data-sprint','aria-busy']});
    return ()=>observer.disconnect();
  },[pathname]);
  const inbox=useRivalInbox(userId,session,'summary',!blocked);
  return blocked?null:<ChatOrb userId={userId} session={session} inbox={inbox} eventPanel={eventPanel} mapTools={mapTools} nav={nav}/>;
}

// Reuse the account-bound totals. No contact list, calendar or thread is
// opened just to explain a combined Home notification on the Rivals hub.
function navBadge(nav:Element|null|undefined,slot:string,total:number,label:string) {
  const target=total>0 && nav?.querySelector('.rival-'+slot+'-count');
  return target?createPortal(<>
    <strong aria-hidden="true">{total>99?'99+':total}</strong>
    <span className="sr-only">{label}</span>
  </>,target,slot):null;
}

export function ChatOrb({userId,session,inbox,eventPanel,mapTools,nav}:Props & {
  inbox?:RivalInbox;eventPanel?:Element|null;mapTools?:readonly Element[];nav?:Element|null;
}) {
  const navigate=useNavigate();
  const {pathname,search}=useLocation();
  const area=useRef<HTMLDivElement>(null);
  const [point,move]=useState(()=>chatPosition(userId,session)??chatSpawn);
  const [corner,setCorner]=useState<ChatCorner>();
  const [hidden,hide]=useState(()=>isChatDismissed(session));
  const [target,setTarget]=useState<'ready'|'over'|'gone'>();
  const [expired,expire]=useState(false);
  const [hint,show]=useState(false);
  const [arrived,bob]=useState(false);
  // A missing or delayed private inbox is not a failure of the Crew service.
  const counts=useCrewInbox(userId,session);
  const unread=(inbox?.unread??0)+Array.from(counts?.values()??[]).reduce((n,c)=>n+c.unread,0);
  const latest=counts && Math.max(0,...Array.from(counts.values(),c=>c.latest_us));
  const gesture=useRef<Gesture>();
  const suppress=useRef(false);
  const cancelGesture=()=>{
    const g=gesture.current;
    if(!g)return;
    clearTimeout(g.timer);
    gesture.current=undefined;
    suppress.current=true;
    setTarget(undefined);
    move(g.preferred);
  };
  // Submenus can share this button across navigation. A captured pointer
  // from the previous screen must not open a thread or save a drag here.
  useLayoutEffect(()=>{cancelGesture();},[pathname,search]);
  // Chrome can consume the next tap as a fling stop after a fast drag.
  // Cancel only movement owned by the bubble. A tap still opens the lobby.
  useEffect(()=>{
    const root=area.current;
    if(!root || expired)return;
    const dragging=(event:TouchEvent)=>{
      if(gesture.current?.drag && event.cancelable && event.touches.length===1)event.preventDefault();
    };
    root.addEventListener('touchmove',dragging,{passive:false});
    return ()=>root.removeEventListener('touchmove',dragging);
  },[expired]);
  useLayoutEffect(()=>{
    const root=area.current,orb=root?.querySelector('.chat-orb');
    const crew=document.querySelector('.sr-bar .sr-icon:last-child');
    const socialTitle=document.querySelector(':is(.account-rivals,.account-social) .soc-head h1');
    const ranking=document.querySelector('.ranking-focus, .account-records, .ranking-privacy');
    const header=document.querySelector('.run-atelier .kit-studio header');
    const gallery=document.querySelector('.run-atelier .kit-gallery');
    const sets=header?.querySelector('.kit-collection');
    if(!root || !orb || !(crew || socialTitle || ranking || header || eventPanel || mapTools?.length)){setCorner(undefined);return;}
    const map=document.querySelector('.sr-head .sr-area');
    const detail=pathname==='/routes' && !!document.querySelector('.account-routes[data-route-view=detail]');
    const course=pathname==='/routes'?document.querySelector(detail?'.account-routes .rt-map':'.rt-editor .rt-map'):null;
    const rail=ranking?.querySelector('.ranking-rail, .record-tabs, .ranking-consent input');
    const measure=()=>setCorner({
      area:root.getBoundingClientRect(),diameter:orb.getBoundingClientRect().width,
      eventPanel:eventPanel?.getBoundingClientRect(),
      course:course?.getBoundingClientRect(),
      mapTools:mapTools?.filter(el=>el.getClientRects().length && getComputedStyle(el).visibility!=='hidden')
        .map(el=>{
          const box=el.getBoundingClientRect();
          // Pseudo-elements extend beyond the handle, as does the unread badge.
          if(!course || !el.matches('.rt-pin'))return box;
          return {left:box.left-6,top:box.top-6,right:box.right+(el.matches('.is-end')?20:6),bottom:box.bottom+10};
        }),
      crew:crew?.getBoundingClientRect(),map:map?.getBoundingClientRect(),
      socialTitle:socialTitle?.getBoundingClientRect(),
      rail:rail?.getBoundingClientRect(),ranking:!!ranking,
      studio:header && gallery && sets ? {
        header:header.getBoundingClientRect(),gallery:gallery.getBoundingClientRect(),sets:sets.getBoundingClientRect(),
      }:undefined,
    });
    measure();
    const observer=new ResizeObserver(measure);
    for(const element of [root,crew,socialTitle,map,course,ranking,rail,header,gallery,sets,eventPanel,...(mapTools??[])])if(element)observer.observe(element);
    // Let inertial scrolling and marker translations settle. A pan changes
    // MapLibre transforms without triggering a ResizeObserver notification.
    let timer:number|undefined;
    const settle=()=>{
      window.clearTimeout(timer);
      timer=window.setTimeout(measure,120);
    };
    const markers=course?new MutationObserver(settle):null;
    // History and route actions can scroll under a stationary button.
    // Update on that scroll event, including keyboard focus and scrollIntoView.
    const onScroll=pathname==='/stats' || pathname==='/races' || pathname==='/settings' || detail ? measure : course ? settle : null;
    if(onScroll)document.addEventListener('scroll',onScroll,{capture:true,passive:true});
    if(course){
      for(const pin of course.querySelectorAll('.rt-pin,.rt-position'))
        markers?.observe(pin,{attributes:true,attributeFilter:['style','transform']});
    }
    return ()=>{
      observer.disconnect();
      markers?.disconnect();
      if(onScroll)document.removeEventListener('scroll',onScroll,true);
      window.clearTimeout(timer);
    };
  },[pathname,search,hidden,expired,eventPanel,mapTools]);
  useLayoutEffect(()=>{
    const retire=()=>{cancelGesture();expire(true);};
    session.addEventListener('abort',retire);
    window.addEventListener('blur',cancelGesture);
    window.addEventListener('resize',cancelGesture);
    window.addEventListener('pagehide',cancelGesture);
    document.addEventListener('visibilitychange',cancelGesture);
    document.addEventListener('pause',cancelGesture);
    // Capacitor can resume without a preceding pause or pointercancel.
    document.addEventListener('resume',cancelGesture);
    return ()=>{
      clearTimeout(gesture.current?.timer);
      gesture.current=undefined;
      session.removeEventListener('abort',retire);
      window.removeEventListener('blur',cancelGesture);
      window.removeEventListener('resize',cancelGesture);
      window.removeEventListener('pagehide',cancelGesture);
      document.removeEventListener('visibilitychange',cancelGesture);
      document.removeEventListener('pause',cancelGesture);
      document.removeEventListener('resume',cancelGesture);
    };
  },[session]);
  const notifyArrival=()=>{
    if(hidden){
      move(chatSpawn);
      hide(false);
      setTarget(undefined);
      suppress.current=false;
    }
    if(document.hidden||document.querySelector('.orb-passage')||!area.current?.getClientRects().length)return;
    playBubbleSound('incoming',session);
    bob(true);
  };
  useEffect(()=>{
    const changed=newChatPreview(session,inbox,notifyArrival);
    show(changed);
    if(!changed)return;
    const timeout=setTimeout(()=>show(false),4500);
    return ()=>clearTimeout(timeout);
  },[session,inbox]);
  useEffect(()=>{
    // A routine refresh of the crew total must not dismiss a private preview.
    if(!newCrewArrival(session,latest))return;
    show(false);
    notifyArrival();
  },[session,latest]);
  const dragging=!!gesture.current?.drag;
  const displayed=dragging ? point : clearChatCorner(point,corner);
  const {x,y}=displayed;
  // Re-evaluate the visible map once on drop, including after an automatic
  // move away from a pin. Never run street placement on each pointer move.
  useEffect(()=>{
    if(!dragging && (pathname==='/routes' || pathname==='/map'))
      document.dispatchEvent(new Event('runnit:map-overlay'));
  },[pathname,x,y,dragging,hidden,expired]);
  if(expired || session.aborted)return null;
  const {requests=0,plans=0}=inbox??{};
  const label=unread===1?'1 neue Nachricht':unread+' neue Nachrichten';
  const dismiss=(animate:boolean)=>{
    suppress.current=true;
    dismissChat(session);
    playBubbleSound('dismiss',session);
    saveChatPosition(userId,session,chatSpawn);
    move(chatSpawn);
    setTarget(animate?'gone':undefined);
    show(false);
    bob(false);
    hide(true);
  };
  const travel=(event:PointerEvent<HTMLButtonElement>,finished=false)=>{
    const g=gesture.current;
    if(!g || g.id!==event.pointerId || !area.current)return;
    const dx=event.clientX-g.x,dy=event.clientY-g.y;
    // A parked bubble can be closer to the cross than the tap threshold.
    // Still require movement after holding, and a drop inside the target.
    const short=!g.drag && Math.hypot(dx,dy)<8;
    if(short && !g.armed){g.beforeHold={x:dx,y:dy};return;}
    if(short && Math.hypot(dx-(g.beforeHold?.x??0),dy-(g.beforeHold?.y??0))<3)return;
    const box=area.current.getBoundingClientRect();
    const over=g.armed && insideChatTarget(g.start,box,dx,dy);
    if(short && !over)return;
    // Moving immediately is a regular drag, even if it lasts several seconds.
    clearTimeout(g.timer);
    g.drag=true;
    suppress.current=true;
    show(false);
    const next=moveChat(g.start,dx,dy,box);
    if(over && finished){dismiss(true);return;}
    if(g.armed && !finished)setTarget(over?'over':'ready');
    move(next);
    if(finished)saveChatPosition(userId,session,next);
  };
  const cancel=(event:PointerEvent<HTMLButtonElement>)=>{
    if(gesture.current?.id===event.pointerId)cancelGesture();
  };
  return <div ref={area} className="chat-orb-area" data-dismiss={target}>
    {!hidden && <button type="button" data-quiet="" className={'chat-orb'+(arrived?' orb-arrived':'')} style={{left:x*100+'%',top:y*100+'%'}}
      onAnimationEnd={event=>{if(event.animationName==='orb-bob')bob(false);}}
      aria-label={unread?'Chat-Lobby öffnen · '+label:'Chat-Lobby öffnen'}
      aria-description="Ziehen oder mit Pfeiltasten verschieben. Zum Ausblenden gedrückt halten und auf das Kreuz ziehen oder die Entfernen-Taste drücken."
      onContextMenu={event=>event.preventDefault()}
      onDragStart={event=>event.preventDefault()}
      onPointerDown={event=>{
        if(!event.isPrimary || event.button!==0 || gesture.current || session.aborted)return;
        suppress.current=false;
        const g:Gesture={id:event.pointerId,start:displayed,preferred:point,x:event.clientX,y:event.clientY,drag:false,armed:false};
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current=g;
        g.timer=setTimeout(()=>{
          if(gesture.current!==g || g.drag || session.aborted || document.hidden)return;
          g.armed=true;
          suppress.current=true;
          show(false);
          setTarget('ready');
        },holdToDismissMs);
      }}
      onPointerMove={event=>travel(event)}
      onPointerUp={event=>{
        if(gesture.current?.id!==event.pointerId)return;
        clearTimeout(gesture.current.timer);
        setTarget(undefined);
        travel(event,true);
        gesture.current=undefined;
      }}
      onPointerCancel={cancel} onLostPointerCapture={cancel}
      onKeyDown={event=>{
        if(event.key==='Escape'){cancelGesture();return;}
        if(gesture.current)return;
        if(event.key==='Delete'){event.preventDefault();dismiss(false);return;}
        if(event.key==='Enter'||event.key===' ')suppress.current=false;
        const dx=event.key==='ArrowRight'?16:event.key==='ArrowLeft'?-16:0;
        const dy=event.key==='ArrowDown'?16:event.key==='ArrowUp'?-16:0;
        if(!point || !area.current || !(dx||dy))return;
        event.preventDefault();
        const next=moveChat(displayed,dx,dy,area.current.getBoundingClientRect());
        move(next);
        saveChatPosition(userId,session,next);
      }}
      onClick={event=>{
        event.stopPropagation();
        if(session.aborted || suppress.current){event.preventDefault();return;}
        if(document.querySelector('.orb-passage'))return;
        playBubbleSound('tap',session);
        show(false);
        // A Crew-only badge should open the list that accounts for it,
        // even if the private inbox is offline. Never open a thread here.
        const tab=unread>0 && !inbox?.unread?'crew':'contacts';
        openBubble(event.currentTarget,session,()=>{
          navigate('/rivals?tab='+tab+'&open=inbox',{state:{fromChatOrb:true}});
        });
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
    </button>}
    {hidden && navBadge(nav,'inbox',unread,label)}
    {navBadge(nav,'request',requests,requests===1?'1 Kontaktanfrage':requests+' Kontaktanfragen')}
    {navBadge(nav,'plan',plans,plans===1?'1 Terminanfrage':plans+' Terminanfragen')}
    {target && <div className="orb-drop" aria-hidden="true"
      onAnimationEnd={event=>{if(event.animationName==='orb-burst')setTarget(undefined);}}>
      <X strokeWidth={3} size={31}/>
    </div>}
  </div>;
}
