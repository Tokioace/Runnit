import ChatLobby from './ChatLobby';
import { useRivalInbox } from '../hooks/useRivalInbox';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ellipsis, RefreshCw, Shield, UserRoundPlus } from 'lucide-react';
import { allowedRivalActions, rivalContacts, RivalContactsUnavailable,
  type RivalContact, type RivalMutation, type RivalState } from '../db/rivalContacts';
import { supabase } from '../lib/supabaseClient';
import { subscribeContactRefresh } from '../lib/contactRefresh';
import AccountSocial from './AccountSocial';
import AccountChat from './AccountChat';
import RaceCrest from '../street/ui/RaceCrest';
import '../styles/accountContacts.css';

type Props = {userId:string; session:AbortSignal};
type Confirmation = {peer:RivalContact; action:RivalMutation};
const states:Record<Exclude<RivalState,'accepted'>,string> = {
  incoming:'Möchte dein Kontakt werden', outgoing:'Anfrage gesendet',
  available:'Früheres Duell', blocked:'Für Anfragen gesperrt',
};
type Filter='contacts'|'requests'|'add'|'blocked';
const empty:Record<Filter,string>={
  contacts:'Noch keine Kontakte.',
  requests:'Keine offenen Kontaktanfragen.',
  add:'Hier findest du Runner aus deinen abgeschlossenen Duellen.',
  blocked:'Du hast niemanden gesperrt.',
};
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
  confirmation?:Confirmation;
  busy:boolean;
  choose:(value?:Confirmation)=>void;
  submit:(value:Confirmation)=>void;
  filter:Filter;
  changeFilter:(value:Filter)=>void;
};

export function ContactList({contacts, confirmation, busy, choose, submit, filter, changeFilter}:ListProps) {
  const members=contacts.filter(peer=>peer.state==='accepted');
  const incoming=contacts.filter(peer=>peer.state==='incoming');
  const groups={
    contacts:members,
    requests:[...incoming,...contacts.filter(peer=>peer.state==='outgoing')],
    add:contacts.filter(peer=>peer.state==='available'),
    blocked:contacts.filter(peer=>peer.state==='blocked'),
  };
  const tab=(name:Filter)=>({
    type:'button' as const, disabled:busy || !!confirmation,
    'aria-pressed':filter===name, onClick:()=>changeFilter(name),
  });
  const rows=groups[filter];
  return <section className="aero-glass ar-contact-list" aria-label="Kontaktverwaltung">
    <div className="ar-directory-tabs" role="group" aria-label="Kontakte filtern">
      <button {...tab('contacts')}>Kontakte <span>{members.length}</span></button>
      <button {...tab('requests')}>Anfragen {!!incoming.length && <strong>{incoming.length}</strong>}</button>
      <button {...tab('add')} aria-label="Kontakte hinzufügen"><UserRoundPlus size={21} aria-hidden/></button>
      {(groups.blocked.length>0 || filter==='blocked') &&
        <button {...tab('blocked')} aria-label="Gesperrte Kontakte"><Shield size={20} aria-hidden/></button>}
    </div>
    {!rows.length && <p className="ar-empty" role="status">{empty[filter]}</p>}
    {rows.map(peer=>{
      const state=peer.state;
      const selected = confirmation?.peer===peer ? confirmation : undefined;
      const actions=allowedRivalActions(state);
      const secondary=(action:RivalMutation)=>action==='block' || (state==='accepted' && action==='remove');
      const actionButton=(action:RivalMutation)=>
        <button key={action} className={action==='request'||action==='accept'?'aero-cta':'aero-button'}
          disabled={busy || !!confirmation} onClick={()=>choose({peer,action})}>
          {action==='request' && <UserRoundPlus size={17} aria-hidden/>}{label(action,peer)}
        </button>;
      return <article className="ar-contact" key={peer.id} data-state={state}>
        <div className="soc-line">
          <RaceCrest name={peer.name}/>
          <div className="soc-grow"><bdi>{peer.name}</bdi>{state!=='accepted' && <small>{states[state]}</small>}</div>
          {state==='blocked' && <Shield size={19} aria-hidden/>}
        </div>
        {selected ? <div role="group" aria-label={label(selected.action,peer)}>
          <p><strong>{label(selected.action,peer)}?</strong> {message(selected)}</p>
          <div className="soc-tools">
            <button className="aero-button" disabled={busy} onClick={()=>choose()}>Abbrechen</button>
            <button className="aero-cta" disabled={busy} onClick={()=>submit(selected)}>Bestätigen</button>
          </div>
        </div> : state!=='accepted' && <div className="soc-tools">
          {actions.filter(action=>!secondary(action)).map(actionButton)}
        </div>}
        {!selected && actions.some(secondary) && <details className="ar-options" name="contact-actions">
          <summary className="aero-glass" aria-label={'Weitere Aktionen für '+peer.name}>
            <Ellipsis size={22} aria-hidden/>
          </summary>
          <div className="soc-tools">{actions.filter(secondary).map(actionButton)}</div>
        </details>}
      </article>;
    })}
  </section>;
}

export default function AccountContacts({userId,session}:Props) {
  const [query,navigate] = useSearchParams();
  const [selected,select] = useState<{peer:RivalContact; owner:AbortSignal}>();
  const lobby = query.get('open')==='inbox';
  const view=query.get('filter');
  const filter=view==='requests' || view==='blocked' || view==='add' ? view : 'contacts';
  const chat = !lobby && query.get('chat')==='1' && selected?.owner===session ? selected.peer : undefined;
  const orphanedChat = !lobby && !chat && query.get('chat')==='1';
  useEffect(()=>{
    // Forward or reload can restore the URL without its in-memory recipient.
    // Keep the directory visible and re-enable its notification controls.
    if(orphanedChat && !session.aborted)navigate({tab:'contacts'},{replace:true});
  },[orphanedChat,session,navigate]);
  const flight = useRef<AbortController>();
  const lifecycle = useRef<ReturnType<typeof subscribeContactRefresh>>();
  const currentRows = useRef<RivalContact[]>();
  const [busy, setBusy] = useState(false);
  // The lobby must confirm membership itself before showing any threads.
  // Visiting the directory never needs a private inbox list.
  const [directory, display] = useState<{rows:RivalContact[]; lobby:boolean; owner:AbortSignal}>();
  const rows=directory?.owner===session && directory.lobby===lobby ? directory.rows : undefined;
  const inbox=useRivalInbox(userId,session,'list',lobby?rows:undefined,lobby);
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
        display({rows:result,lobby,owner:session});
      }
    } catch (e) {
      if (current()) {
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
  }, [userId,session,lobby]);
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
  },[load,chat,lobby]);
  useEffect(()=>{
    // Background refresh must not replace the target of an open action.
    if(chat || confirmation || session.aborted)return;
    const timer=window.setInterval(()=>{
      if(lobby || !document.querySelector('.account-contacts .ar-options[open]'))lifecycle.current?.refresh();
    },30000);
    return ()=>clearInterval(timer);
  },[chat,confirmation,session,lobby]);
  useEffect(()=>{
    if(!lobby || !error || session.aborted)return;
    const retry=window.setTimeout(()=>lifecycle.current?.refresh(),4000);
    return ()=>clearTimeout(retry);
  },[lobby,error,session]);
  const openChat=(peer:RivalContact)=>{
    if (!lobby || busy || session.aborted || !lifecycle.current?.available() || confirmation || flight.current ||
      rows!==currentRows.current || !rows?.includes(peer) || peer.state!=='accepted' || !peer.version) return;
    currentRows.current=undefined;
    select({peer,owner:session});
    navigate({tab:'contacts',chat:'1'});
  };
  if (session.aborted) return null;
  if (chat) return <AccountChat key={chat.version} userId={userId} session={session} peer={chat}/>;
  if (lobby) return <ChatLobby session={session} userId={userId} contacts={rows} inbox={inbox} busy={busy && !rows} error={error}
    openChat={openChat}/>;
  return <AccountSocial tab="contacts">
    {error && <button className="aero-button" disabled={busy} onClick={()=>lifecycle.current?.refresh()}>
      <RefreshCw size={17} aria-hidden/>Neu laden
    </button>}
    {busy && !rows && <p role="status">Kontakte werden geladen …</p>}
    {error && <p role="alert">{error}</p>}
    {rows && <ContactList contacts={rows} busy={busy} confirmation={confirmation} choose={choose}
      filter={filter} changeFilter={value=>navigate(value==='contacts'?{tab:'contacts'}:{tab:'contacts',filter:value},{replace:true})}
      submit={value=>{if(value===confirmation && rows.includes(value.peer)) void load(value);}}/>}
  </AccountSocial>;
}
