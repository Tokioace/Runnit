import { useEffect, useRef, useState } from 'react';
import { MessageCircleMore } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { requestChat } from '../lib/chatEntry';
import type { RivalInbox } from '../db/rivalInbox';
import { useRivalInbox } from '../hooks/useRivalInbox';
import Runner from '../street/motion/Runner';
import '../styles/chatOrb.css';

type Props={userId:string;session:AbortSignal};

export function MenuChatOrb({userId,session}:Props) {
  const inbox=useRivalInbox(userId,session,'summary',true);
  return <ChatOrb userId={userId} session={session} inbox={inbox}/>;
}

export function ChatOrb({userId,session,inbox,anchored}:Props & {inbox?:RivalInbox;anchored?:boolean}) {
  const navigate=useNavigate();
  const [hint,show]=useState(false);
  const unread=inbox?.unread??0;
  const previous=useRef(0);
  const [left,move]=useState(false);
  const gesture=useRef<{x:number;y:number;drag:boolean}>();
  useEffect(()=>{
    // Counts may refresh in place. Never leave a preview on screen after
    // the originating login, app visibility or inbox has changed.
    const changed=unread>previous.current;
    previous.current=unread;
    show(changed);
    if(!changed)return;
    const timeout=setTimeout(()=>show(false),4500);
    return ()=>clearTimeout(timeout);
  },[unread]);
  if(!inbox || session.aborted)return null;
  const label=unread===1?'1 neue Nachricht':unread+' neue Nachrichten';
  return <button type="button" className="chat-orb" data-left={left}
    aria-label={unread?'Chat öffnen · '+label:'Chats öffnen'}
    onPointerDown={event=>{
      gesture.current={x:event.clientX,y:event.clientY,drag:false};
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event=>{
      const g=gesture.current;
      if(!g || !event.currentTarget.hasPointerCapture(event.pointerId))return;
      if(Math.hypot(event.clientX-g.x,event.clientY-g.y)>12)g.drag=true;
      if(!anchored && g.drag)move(event.clientX<window.innerWidth/2);
    }}
    onPointerCancel={()=>{gesture.current=undefined;}}
    onClick={event=>{
      if(session.aborted || (event.detail>0 && gesture.current?.drag))return;
      if(unread)requestChat(session);
      navigate('/rivals?tab=contacts'+(unread?'&open=inbox':''));
    }}>
    <span className="chat-orb-glass" aria-hidden="true">
      <Runner userId={userId} head imageOnly className="chat-orb-runner"/>
      <MessageCircleMore className="chat-orb-tail" size={23} strokeWidth={2.25}/>
    </span>
    {unread>0 && <strong aria-hidden="true">{unread>99?'99+':unread}</strong>}
    {hint && unread>0 && <span className="chat-orb-hint" role="status">{label}
      {inbox.preview && <bdi>{inbox.preview}</bdi>}
    </span>}
  </button>;
}
