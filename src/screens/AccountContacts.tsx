import { takeChat, cancelChatEntry } from '../lib/chatEntry';
import { useRivalInbox } from '../hooks/useRivalInbox';
import type { RivalInbox } from '../db/rivalInbox';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Shield, UserRoundPlus, UsersRound } from 'lucide-react';
import { allowedRivalActions, rivalContacts, RivalContactsUnavailable,
  type RivalContact, type RivalMutation, type RivalState } from '../db/rivalContacts';
import { supabase } from '../lib/supabaseClient';
import { subscribeContactRefresh } from '../lib/contactRefresh';
import AccountSocial from './AccountSocial';
import AccountChat from './AccountChat';
import AccountPlans from './AccountPlans';
import RaceCrest from '../street/ui/RaceCrest';
import '../styles/accountContacts.css';

type Props = {userId:string; session:AbortSignal};
type Confirmation = {peer:RivalContact; action:RivalMutation};
const states:Record<RivalState,string> = {
  incoming:'Möchte dein Kontakt werden', outgoing:'Anfrage gesendet', accepted:'Kontakt',
  available:'Früheres Duell', blocked:'Für Anfragen gesperrt',
};
const order:RivalState[] = ['incoming','accepted','outgoing','available','blocked'];
const inboxFilters=['Alle','Ungelesen','Termine','Anfragen'] as const;
const label = (action:RivalMutation, peer:RivalContact) => ({
  request:'Anfragen', accept:'Annehmen', decline:'Ablehnen',
  remove:peer.state==='outgoing'?'Zurückziehen':'Entfernen', block:'Sperren', unblock:'Entsperren',
})[action];

function message({peer,action}:Confirmation) {
  return ({
    request:'Deine Anfrage ist sieben Tage gültig.',
    accept:'Ihr werdet gegenseitig als Kontakte angezeigt.',
    decline:'Du lehnst diese Anfrage ab.',
    remove:peer.state==='outgoing'?'Du ziehst deine Anfrage zurück.':'Ihr verschwindet aus euren Kontaktlisten. Gemeinsame Crew-Zugänge können für euch beide enden. Der gemeinsame Chat wird für beide gelöscht. Bereits gemeldete Nachrichten können für die Prüfung gespeichert bleiben.',
    block:'Kontakt und Anfragen zwischen euch werden entfernt. Gemeinsame Crew-Zugänge können für euch beide enden. Ein gemeinsamer Chat wird für beide gelöscht. Bereits gemeldete Nachrichten können für die Prüfung gespeichert bleiben. Neue Anfragen sind in beide Richtungen gesperrt. Duelle und Ranglisten bleiben sichtbar.',
    unblock:'Du hebst deine Sperre auf. Frühere Anfragen und Kontakte werden nicht wiederhergestellt.',
  })[action];
}

type ListProps = {
  contacts:RivalContact[];
  inbox?:RivalInbox;
  confirmation?:Confirmation;
  busy:boolean;
  choose:(value?:Confirmation)=>void;
  submit:(value:Confirmation)=>void;
  openPlan?:(peer:RivalContact)=>void;
  openChat?:(peer:RivalContact)=>void;
};

export function ContactList({contacts, inbox, confirmation, busy, choose, submit, openChat, openPlan}:ListProps) {
  const [filter,setFilter]=useState<typeof inboxFilters[number]>('Alle');
  const threads=new Map(inbox?.threads.map(item=>[item.peer_id,item]));
  const alerts=(peer:RivalContact)=>{
    const thread=threads.get(peer.id);
    return peer.state==='accepted' && thread?.version===peer.version ? thread : undefined;
  };
  // Filter only the current directory. Inbox totals alone never establish
  // membership. A badge refresh must not hide an open confirmation.
  const groups={
    Alle:contacts,
    Ungelesen:contacts.filter(peer=>!!alerts(peer)?.unread),
    Termine:contacts.filter(peer=>alerts(peer)?.plan),
    Anfragen:contacts.filter(peer=>peer.state==='incoming'),
  };
  const filters=inboxFilters.filter(key=>key==='Alle' || key===filter || groups[key].length);
  const visible=groups[filter];
  const rows=confirmation && contacts.includes(confirmation.peer) && !visible.includes(confirmation.peer)
    ? [confirmation.peer,...visible] : visible;
  return <section className="aero-glass ar-contact-list">
    <h2><UsersRound size={20} aria-hidden/>Deine Rivalen</h2>
    {filters.length>1 && (filter!=='Alle' || contacts.length>1) &&
      <div className="soc-tabs aero-glass" role="group" aria-label="Postfach filtern">
        {filters.map(key=><button type="button" key={key} disabled={busy || !!confirmation}
          aria-pressed={filter===key} onClick={()=>setFilter(key)}>{key}</button>)}
      </div>}
    {!rows.length && <p role="status">{filter==='Alle'?'Hier findest du Runner aus deinen abgeschlossenen Duellen.':
      !inbox && filter!=='Anfragen'?'Postfach noch nicht bestätigt.':'Keine passenden Kontakte.'}</p>}
    {order.map(state=>rows.filter(peer=>peer.state===state)
      .sort((a,b)=>Number(!!alerts(b))-Number(!!alerts(a))).map(peer=>{
      const counts=alerts(peer);
      const selected = confirmation?.peer===peer ? confirmation : undefined;
      return <article className="ar-contact" key={peer.id} data-state={state}>
        <div className="soc-line">
          <RaceCrest name={peer.name}/>
          <div className="soc-grow"><bdi>{peer.name}</bdi><small>{states[state]}</small></div>
          {counts && <div className="ar-inbox">
            {counts.unread>0 && <strong>{counts.unread>99?'99+':counts.unread} neu</strong>}
            {counts.plan && <span>Termin</span>}
          </div>}
          {state==='blocked' && <Shield size={19} aria-hidden/>}
        </div>
        {selected ? <div role="group" aria-label={label(selected.action,peer)}>
          <p><strong>{label(selected.action,peer)}?</strong> {message(selected)}</p>
          <div className="soc-tools">
            <button className="aero-button" disabled={busy} onClick={()=>choose()}>Abbrechen</button>
            <button className="aero-cta" disabled={busy} onClick={()=>submit(selected)}>Bestätigen</button>
          </div>
        </div> : <div className="soc-tools">
          {state==='accepted' && openChat && <button className="aero-cta" disabled={busy || !!confirmation}
            onClick={()=>openChat(peer)}>Chat</button>}
          {state==='accepted' && openPlan && <button className="aero-button" disabled={busy || !!confirmation}
            onClick={()=>openPlan(peer)}>{counts?.plan?'Termin öffnen':'1v1 planen'}</button>}
          {allowedRivalActions(state).map(action=>
            <button key={action} className={action==='request'||action==='accept'?'aero-cta':'aero-button'}
              disabled={busy || !!confirmation} onClick={()=>choose({peer,action})}>
              {action==='request' && <UserRoundPlus size={17} aria-hidden/>}{label(action,peer)}
            </button>)}
        </div>}
      </article>;
    }))}
  </section>;
}

export default function AccountContacts({userId,session}:Props) {
  const [query,navigate] = useSearchParams();
  const [selected,select] = useState<{peer:RivalContact; owner:AbortSignal}>();
  const planning = query.get('plan')==='1';
  const chat = (planning || query.get('chat')==='1') && selected?.owner===session ? selected.peer : undefined;
  const flight = useRef<AbortController>();
  const lifecycle = useRef<ReturnType<typeof subscribeContactRefresh>>();
  const currentRows = useRef<RivalContact[]>();
  const [busy, setBusy] = useState(false);
  const [rows, display] = useState<RivalContact[]>();
  const inbox=useRivalInbox(userId,session,'list',chat?undefined:rows);
  const [error, warn] = useState('');
  const [confirmation, choose] = useState<Confirmation>();
  const load = useCallback(async (pending?:Confirmation)=>{
    if (flight.current || session.aborted || !lifecycle.current?.available()) return;
    if (pending && !currentRows.current?.includes(pending.peer)) return;
    currentRows.current = undefined;
    const request = flight.current = new AbortController();
    const current = () => flight.current===request && !session.aborted && !request.signal.aborted;
    setBusy(true);
    warn('');
    choose(undefined);
    try {
      const result = await rivalContacts(supabase,{userId,session,signal:request.signal},pending?.action,pending?.peer);
      if (current()) {
        currentRows.current = result;
        display(result);
      }
    } catch (e) {
      if (current()) {
        cancelChatEntry(session);
        display(undefined);
        warn(e instanceof RivalContactsUnavailable ? e.message : pending
          ? 'Änderung nicht bestätigt. Lade zuerst den aktuellen Kontaktstatus.'
          : 'Kontakte konnten nicht geladen werden.');
      }
    } finally {
      if (current()) {
        flight.current = undefined;
        setBusy(false);
      }
    }
  }, [userId,session]);
  useEffect(()=>{
    if (chat) {
      display(undefined);
      choose(undefined);
      return;
    }
    select(undefined);
    const retire = ()=>{
      currentRows.current = undefined;
      flight.current?.abort();
      flight.current = undefined;
    };
    const hide = (offline:boolean)=>{
      retire();
      cancelChatEntry(session);
      choose(undefined);
      display(undefined);
      setBusy(false);
      warn(offline?'Offline. Deine Kontakte werden nach der Wiederverbindung neu geladen.':'');
    };
    lifecycle.current = subscribeContactRefresh(()=>void load(),hide,window,document);
    lifecycle.current.refresh();
    return ()=>{
      retire();
      lifecycle.current?.dispose();
      lifecycle.current = undefined;
    };
  },[load,chat]);
  const fromBubble=query.get('open')==='inbox';
  useEffect(()=>{
    if(!fromBubble||session.aborted)return;
    // A failed read or an old server without an inbox leaves a regular
    // contacts page. A retry is never a tap on a private conversation.
    const fallback=()=>{
      if(session.aborted)return;
      cancelChatEntry(session);
      navigate({tab:'contacts'},{replace:true});
    };
    if(error || confirmation){fallback();return;}
    // A tap within the mounted lobby changes only the query. Invalidate
    // the old directory synchronously before takeChat can use its list.
    // On a fresh mount (or during a request) load already owns the read.
    if(currentRows.current)lifecycle.current?.refresh();
    const timer=window.setTimeout(fallback,1800);
    return ()=>window.clearTimeout(timer);
  },[fromBubble,error,confirmation,session,navigate]);
  useEffect(()=>{
    if(!fromBubble || error || !rows || !inbox || busy || confirmation || chat || planning ||
      !lifecycle.current?.available() || rows!==currentRows.current) return;
    const peer=takeChat(session,rows,inbox);
    if(peer)select({peer,owner:session});
    navigate(peer ? {tab:'contacts',chat:'1'} : {tab:'contacts'},{replace:true});
  },[fromBubble,error,rows,inbox,busy,confirmation,chat,planning,session,navigate]);
  useEffect(()=>{
    if(!fromBubble)cancelChatEntry(session);
  },[session,fromBubble]);
  if (session.aborted) return null;
  if (chat && planning) return <AccountPlans key={chat.version} userId={userId} session={session} peer={chat}/>;
  if (chat) return <AccountChat key={chat.version} userId={userId} session={session} peer={chat}/>;
  return <AccountSocial tab="contacts">
    <div className="soc-tools" data-inbox-ready={!!error || (!fromBubble && !!rows && !busy) || undefined}>
      <button className="aero-button" disabled={busy} onClick={()=>lifecycle.current?.refresh()}>
        <RefreshCw size={17} aria-hidden/>{error?'Neu laden':'Aktualisieren'}
      </button>
    </div>
    {busy && <p role="status">Kontakte werden aktualisiert …</p>}
    {error && <p role="alert">{error}</p>}
    {rows && <ContactList contacts={rows} inbox={inbox} busy={busy} confirmation={confirmation} choose={choose}
      openPlan={peer=>{
        if (!lifecycle.current?.available() || confirmation || !currentRows.current?.includes(peer) || peer.state!=='accepted') return;
        select({peer,owner:session});
        navigate({tab:'contacts',plan:'1'});
      }}
      openChat={peer=>{
        if (!lifecycle.current?.available() || confirmation || !currentRows.current?.includes(peer) || peer.state!=='accepted') return;
        select({peer,owner:session});
        navigate({tab:'contacts',chat:'1'});
      }}
      submit={value=>{if(value===confirmation && rows.includes(value.peer)) void load(value);}}/>}
  </AccountSocial>;
}
