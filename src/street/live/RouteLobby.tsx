import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flag, UsersRound } from 'lucide-react';
import { duelMonotonicDeadline, estimateDuelClock } from '../../lib/duelClock';
import { isFreshLiveGpsFix, MAX_ACCURACY_M } from '../../lib/sprintGps';
import { locationPermission } from '../../lib/locationPermission';
import { api } from '../api';
import { meters, validPoint, type Point } from '../geometry';
import { readPosition } from '../position';
import './lobby.css';

export type RouteStart = {ticket:string; epoch:number; lobby:string; uncertaintyMs:number};
type Props = {userId:string; routeId:string; origin:Point; onStart:(start:RouteStart)=>void};
type Match = {
  lobby:string; routeId:string; serverNow:number;
  state:'waiting'|'countdown'|'running'|'aborted'|'completed';
  opponent:string|null; ready:boolean; opponentReady:boolean;
  epoch?:number; ticket?:string; finished?:boolean;
};
type Offers = {open:{lobby:string; host:string}[]; active:Match|null};
type Action = 'list'|'status'|'join'|'create'|'ready'|'abort';

export default function RouteLobby(props:Props) {
  return <Lobby key={[props.userId,props.routeId,...props.origin].join(':')} {...props}/>;
}

function Lobby({userId,routeId,origin,onStart}:Props) {
  const [offers,setOffers] = useState<Offers['open']>();
  const [match,show] = useState<Match|null>(null);
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const [safe,check] = useState(false);
  const start = useRef(onStart);
  start.current = onStart;
  const dispatch = useRef<(action:Action,lobby?:string)=>void>();
  const probe = useRef<AbortController>();
  const [gps,setGps] = useState<{state:'checking'|'pass'|'error'; text:string}>();
  const cancelProbe = useCallback(()=>{
    probe.current?.abort();
    probe.current = undefined;
    setGps(undefined);
  },[]);

  // This one-shot check only gates readiness. The countdown needs its own
  // fresh anchor, so neither the fix nor its timestamp leaves this callback.
  function prepare() {
    if (!safe || busy || probe.current || document.hidden || !match?.opponent ||
        match.routeId !== routeId || match.ready || match.state !== 'waiting') return;
    const request = probe.current = new AbortController();
    setGps({state:'checking',text:'GPS wird geprüft … Standort freigeben und bei A bleiben.'});
    const fail = (text:string)=>{
      probe.current = undefined;
      setGps({state:'error',text});
    };
    readPosition(({coords:{latitude,longitude,accuracy},timestamp})=>{
      if (document.hidden) return cancelProbe();
      if (!isFreshLiveGpsFix({latitude,longitude,accuracyM:accuracy,timestampMs:timestamp},Date.now()) ||
          !validPoint([longitude,latitude]) || !Number.isFinite(accuracy) || accuracy<=0) {
        return fail('Kein aktuelles GPS-Signal. Bitte erneut prüfen.');
      }
      const gap = meters([longitude,latitude],origin);
      const text = 'GPS ± '+Math.ceil(accuracy)+' m · '+Math.round(gap)+' m bis A';
      if (accuracy>MAX_ACCURACY_M) return fail(text+' · Zu ungenau. Im Freien erneut prüfen.');
      if (gap>accuracy+3) return fail(text+' · Geh zu A und prüfe erneut.');
      probe.current = undefined;
      setGps({state:'pass',text});
      dispatch.current?.('ready',match.lobby);
    },error=>fail(error?.code===1 ? 'Standort gesperrt. '+locationPermission().short+'.' :
      'Kein GPS-Signal. Standort aktivieren und im Freien erneut prüfen.'),
    {enableHighAccuracy:true,maximumAge:0,timeout:15000},request.signal);
  }

  useLayoutEffect(()=>{
    let closed = false, handedOff = false, writing = false;
    let current:Match|null = null;
    let pending:AbortController|undefined;
    let timer:number|undefined;
    const poll = () => {
      if (!pending && !document.hidden) void load(current ? 'status' : 'list',current?.lobby);
    };
    const hide = () => {
      if (probe.current) { cancelProbe(); check(false); }
    };
    const visibility = () => document.hidden ? hide() : poll();
    async function load(action:Action, lobby?:string) {
      if (!userId || closed || handedOff || writing) return;
      clearTimeout(timer);
      pending?.abort();
      const request = pending = new AbortController();
      const mutation = action !== 'list' && action !== 'status';
      if (mutation) { writing = true; setBusy(true); }
      const sent = performance.now();
      try {
        const response = await api<Offers|Match>('lobby.'+action,{routeId,lobby},request.signal);
        const received = performance.now();
        if (closed || pending !== request) return;
        const row = 'open' in response ? response.active : response;
        if ('open' in response) setOffers(response.open);
        if (row?.lobby !== current?.lobby || row?.opponent !== current?.opponent ||
            row?.routeId !== current?.routeId || row?.state !== 'waiting' || (row.ready && probe.current)) {
          cancelProbe();
          check(false);
        }
        if (row?.state === 'aborted' || row?.state === 'completed') {
          current = null;
          show(null);
          setOffers(undefined);
          setMessage(row.state === 'aborted' ? 'Duell beendet. Keine Wertung.' : 'Duell abgeschlossen.');
          return;
        }
        current = row;
        show(row);
        if (!row) return;
        setMessage('');
        if (row.routeId !== routeId || document.hidden) return;
        if (row.state === 'running') {
          setMessage(row.finished ? 'Deine Zeit ist gespeichert. Warte auf die zweite Zielzeit.' :
            'Start verpasst. Bitte brich das Duell ab und starte neu.');
        } else if (row.state === 'countdown' && row.ticket && row.epoch && row.ready && row.opponentReady) {
          const clock = estimateDuelClock(sent,received,row.serverNow);
          const deadline = clock && duelMonotonicDeadline(clock,row.epoch,received);
          if (!clock || clock.uncertaintyMs>125 || deadline === null || deadline-received <= clock.uncertaintyMs) {
            setMessage('Startzeit nicht sicher. Die Synchronisierung wird wiederholt.');
            return;
          }
          handedOff = true;
          start.current({ticket:row.ticket,uncertaintyMs:clock.uncertaintyMs,epoch:Math.round(Date.now()+deadline-performance.now()),lobby:row.lobby});
        }
      } catch (error) {
        if (!closed && pending === request) {
          setMessage(error instanceof Error && error.name !== 'AbortError' ? error.message : 'Verbindung unterbrochen. Status wird geprüft.');
        }
      } finally {
        if (!closed && pending === request) {
          pending = undefined;
          writing = false;
          if (mutation) setBusy(false);
          if (!handedOff) timer = window.setTimeout(poll,current ? 1300 : 3500);
        }
      }
    }
    dispatch.current = load;
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',hide);
    window.addEventListener('online',poll);
    poll();
    return ()=>{
      closed = true;
      dispatch.current = undefined;
      clearTimeout(timer);
      pending?.abort();
      probe.current?.abort();
      document.removeEventListener('visibilitychange',visibility);
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('online',poll);
    };
  },[userId,routeId,cancelProbe]);

  const here = match?.routeId === routeId;
  return <section className="aero-glass st-box route-lobby" data-stored={match?.finished || undefined} aria-label="Live-Duell">
    <small><UsersRound size={17} aria-hidden/> STREET ROUTES · LIVE 1V1</small>
    {match ? <>
      <h2>{!here ? 'Duell auf einer anderen Strecke' :
        match.opponent ? 'Gegen '+match.opponent : 'Warte auf einen Gegner'}</h2>
      {here && match.opponent && <>
        {match.state==='waiting'&&<div className="route-ready" role="status">
          <span>Du <b>{match.ready?'Bereit':gps?.state==='checking'?'GPS …':'Wartest'}</b></span>
          <span>Gegner <b>{match.opponentReady?'Bereit':'Wartet'}</b></span>
        </div>}
        {match.state === 'waiting' && <p role="status" className="route-probe" data-gps={gps?.state}>
          {gps?.text ?? (match.ready ? 'Bleib bei A.' : 'Beim Antippen prüfen wir dein GPS bei A. Im Countdown messen wir neu.')}
        </p>}
        {match.state === 'waiting' && !match.ready && <>
          <label><input type="checkbox" checked={safe} disabled={busy} onChange={event=>{
            if (!event.target.checked) cancelProbe();
            check(event.target.checked);
          }}/>
            Start und Strecke sind frei. Ich bin bei A.</label>
          <button type="button" className="aero-cta" disabled={busy || !safe || gps?.state==='checking'} onClick={prepare}>
            <Flag size={18}/> Bereit am Start
          </button>
        </>}
        {match.state === 'waiting' && match.ready && <p>Du bist bereit. Bleib bei A, bis dein Gegner bestätigt.</p>}
      </>}
      {!match.opponent && <p>Die Herausforderung ist auf dieser Strecke sichtbar. Bitte bleib hier, bis jemand beitritt.</p>}
      {match.finished&&<Link className="aero-cta" to="/stats">Meine Rennen</Link>}
      {!match.finished&&<button type="button" className="aero-button" disabled={busy} onClick={()=>{
        cancelProbe();
        check(false);
        dispatch.current?.('abort',match.lobby);
      }}>Duell abbrechen</button>}
    </> : <>
      <h2>Offene Duelle</h2>
      {!offers ? <p>Duellsuche läuft …</p> : !offers.length ? <p>Aktuell wartet hier niemand. Du kannst diese Strecke für ein Duell öffnen.</p> :
        offers.map(row=><button type="button" className="aero-button" disabled={busy} key={row.lobby}
          onClick={()=>dispatch.current?.('join',row.lobby)}>Gegen {row.host} antreten</button>)}
      <button type="button" className="aero-cta" disabled={busy || !offers} onClick={()=>dispatch.current?.('create')}>Duell erstellen</button>
    </>}
    {message && <p role="status">{message}</p>}
    {!match?.finished&&<p>Dein Name ist sichtbar. Erst zwei bestätigte Zeiten entscheiden das Duell.</p>}
  </section>;
}
