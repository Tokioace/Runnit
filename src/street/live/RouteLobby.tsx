import { useEffect, useRef, useState } from 'react';
import { Flag, UsersRound } from 'lucide-react';
import { duelMonotonicDeadline, estimateDuelClock } from '../../lib/duelClock';
import { api } from '../api';
import './lobby.css';

export type RouteStart = {ticket:string; epoch:number; lobby:string; uncertaintyMs:number};
type Props = {userId:string; routeId:string; onStart:(start:RouteStart)=>void};
type Match = {
  lobby:string; routeId:string; serverNow:number;
  state:'waiting'|'countdown'|'running'|'aborted'|'completed';
  opponent:string|null; ready:boolean; opponentReady:boolean;
  epoch?:number; ticket?:string;
};
type Offers = {open:{lobby:string; host:string}[]; active:Match|null};
type Action = 'list'|'status'|'join'|'create'|'ready'|'abort';

export default function RouteLobby(props:Props) {
  return <Lobby key={props.userId + ':' + props.routeId} {...props}/>;
}

function Lobby({userId,routeId,onStart}:Props) {
  const [offers,setOffers] = useState<Offers['open']>();
  const [match,show] = useState<Match|null>(null);
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const [safe,check] = useState(false);
  const start = useRef(onStart);
  start.current = onStart;
  const dispatch = useRef<(action:Action,lobby?:string)=>void>();

  useEffect(()=>{
    let closed = false, handedOff = false, writing = false;
    let current:Match|null = null;
    let pending:AbortController|undefined;
    let timer:number|undefined;
    const poll = () => {
      if (!pending && !document.hidden) void load(current ? 'status' : 'list',current?.lobby);
    };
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
        if (row?.state === 'aborted' || row?.state === 'completed') {
          current = null;
          show(null);
          check(false);
          setOffers(undefined);
          setMessage(row.state === 'aborted' ? 'Duell beendet. Keine Wertung.' : 'Duell abgeschlossen.');
          return;
        }
        if (row?.lobby !== current?.lobby) check(false);
        current = row;
        show(row);
        if (!row) return;
        setMessage('');
        if (row.routeId !== routeId || document.hidden) return;
        if (row.state === 'running') {
          setMessage('Start verpasst. Bitte brich das Duell ab und starte neu.');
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
    document.addEventListener('visibilitychange',poll);
    window.addEventListener('online',poll);
    poll();
    return ()=>{
      closed = true;
      dispatch.current = undefined;
      clearTimeout(timer);
      pending?.abort();
      document.removeEventListener('visibilitychange',poll);
      window.removeEventListener('online',poll);
    };
  },[userId,routeId]);

  const here = match?.routeId === routeId;
  return <section className="aero-glass st-box route-lobby" aria-label="Live-Duell">
    <small><UsersRound size={17} aria-hidden/> STREET ROUTES · LIVE 1V1</small>
    {match ? <>
      <h2>{!here ? 'Duell auf einer anderen Strecke' :
        match.opponent ? 'Gegen '+match.opponent : 'Warte auf einen Gegner'}</h2>
      {here && match.opponent && <>
        <div className="route-ready" role="status">
          <span>Du <b>{match.ready?'Bereit':'Am Start'}</b></span>
          <span>Gegner <b>{match.opponentReady?'Bereit':'Wartet'}</b></span>
        </div>
        {match.state === 'waiting' && !match.ready && <>
          <p>Wenn beide bereit sind, startet der Countdown. Bleib bei Punkt A und lass das Display an.</p>
          <label><input type="checkbox" checked={safe} onChange={event=>check(event.target.checked)}/>
            Start und Strecke sind frei. Ich bin bei A.</label>
          <button type="button" className="aero-cta" disabled={busy || !safe} onClick={()=>dispatch.current?.('ready',match.lobby)}>
            <Flag size={18}/> Bereit am Start
          </button>
        </>}
        {match.state === 'waiting' && match.ready && <p>Du bist bereit. Warte auf die Bestätigung deines Gegners.</p>}
      </>}
      {!match.opponent && <p>Die Herausforderung ist auf dieser Strecke sichtbar. Bitte bleib hier, bis jemand beitritt.</p>}
      <button type="button" className="aero-button" disabled={busy} onClick={()=>dispatch.current?.('abort',match.lobby)}>Duell abbrechen</button>
    </> : <>
      <h2>Offene Duelle</h2>
      {!offers ? <p>Duellsuche läuft …</p> : !offers.length ? <p>Aktuell wartet hier niemand. Du kannst diese Strecke für ein Duell öffnen.</p> :
        offers.map(row=><button type="button" className="aero-button" disabled={busy} key={row.lobby}
          onClick={()=>dispatch.current?.('join',row.lobby)}>Gegen {row.host} antreten</button>)}
      <button type="button" className="aero-cta" disabled={busy || !offers} onClick={()=>dispatch.current?.('create')}>Duell erstellen</button>
    </>}
    {message && <p role="status">{message}</p>}
    <p>Beide laufen dieselbe Streckenversion. Dein Name ist im Duell sichtbar. GPS-Daten werden nach dem Ziel auf dem Testserver geprüft. Ohne zwei bestätigte Läufe gibt es keinen Sieger.</p>
  </section>;
}
