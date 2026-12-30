import { rankingMovement } from '../lib/rankingMovement';
import { RankingPodium, RankChange } from './RankingPodium.tsx';
import { rankingSelection, selectedRival } from '../lib/rankingSelection';
import { rankingPrivacy } from '../lib/rankingPrivacy';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowDownToLine, ArrowUpToLine, CalendarDays, ChevronRight, Flag, Ghost, Globe2, LockKeyhole, MapPin, RefreshCw, Swords, Trophy, UserRound } from 'lucide-react';
import { createAccountRankingsLoader, rankedOpponent, type PublicStandings } from '../db/homeStandings';
import { podiumEnabled, type SprintRegion } from '../db/sprintPages';
import { confirmedLeaders, watchPodiumLooks } from '../lib/podiumLookRefresh';
import { duelMapEntry, requestedSprint, SPRINT_DISTANCES, type SprintDistance } from '../lib/sprintDistance';
import { useSprintCheck } from '../hooks/useSprintCheck';
import { legacySprint60 } from '../lib/legacySprint60';
import { supabase } from '../lib/supabaseClient';
import { subscribeVisibleRefresh } from '../lib/visibleRefresh';
import Runner from '../street/motion/Runner';
import RaceCrest from '../street/ui/RaceCrest';
import '../street/ui/aero.css';
import { Screen, Tabs, boardClock, boardMargin, BoardRank, tiedTimes } from '../street/social/RankingUI';
import '../styles/accountRankings.css';

type Props = {userId?:string|null; sessionSignal?:AbortSignal};
const labels = SPRINT_DISTANCES.map(m=>m+' m');

export default function AccountRankings({userId,sessionSignal}:Props) {
  const [query,update] = useSearchParams();
  const {state} = useLocation();
  const expired = useSyncExternalStore(stop=>{
    sessionSignal?.addEventListener('abort',stop);
    return ()=>sessionSignal?.removeEventListener('abort',stop);
  },()=>!!sessionSignal?.aborted,()=>!!sessionSignal?.aborted);
  // Public reading remains available after sign-out. Drop all personalization.
  const viewer = expired ? undefined : userId || undefined;
  const distance = query.has('distance') ? requestedSprint(query.toString()) : 60;
  const [activated,activate] = useState(false);
  const pendingServer = !activated && legacySprint60(distance);
  // An expired choice is different from opening the board without a
  // choice. Never silently substitute the nearest rival after a reload.
  const selected = viewer && state?.rankingTicket!==undefined
    ? selectedRival(sessionSignal, viewer, distance, state) ?? null : undefined;
  return <Screen title="Street Rankings" scene="standings" className="account-rankings" back="/home" caption={<>
    <span className="ranking-period"><CalendarDays size={16} aria-hidden/>Alle Zeiten</span>
    <Link to="/routes"><MapPin size={16} aria-hidden/>Routen</Link>
  </>}>
    <Tabs options={labels} current={distance+' m'} set={label=>{
      const meters = SPRINT_DISTANCES[labels.indexOf(label)];
      if (meters && meters!==distance) update({tab:'records',distance:String(meters)},{replace:true});
    }}/>
    <div className="soc-tabs aero-glass ranking-tools">
      {pendingServer ? <Link to="/races?mode=solo&distance=60"><UserRound size={17} aria-hidden/>Solo</Link> :
        <Link to={'/leaderboard?view=records&distance='+distance}><Trophy size={17} aria-hidden/>Rekorde</Link>}
      {viewer ? <Link to={rankingPrivacy(distance)}><LockKeyhole size={17} aria-hidden/>Freigaben</Link> :
        <Link to={'/login?next='+encodeURIComponent('/leaderboard?distance='+distance)}>Ranglisten-Login</Link>}
      {pendingServer ? <Link to="/races?mode=ghost&distance=60"><Ghost size={17} aria-hidden/>Ghost</Link> :
        <Link className="ranking-duel" to={duelMapEntry(distance,!!viewer)}
          aria-label={'1v1 · '+distance+' Meter – '+(viewer?'Duellkarte öffnen':'Anmelden und Duellkarte öffnen')}><Swords size={17} aria-hidden/>1v1</Link>}
    </div>
    {pendingServer ? <SprintCheck session={expired?undefined:sessionSignal} activate={activate}/> : <Results key={JSON.stringify([viewer,distance])} viewer={viewer} sessionSignal={sessionSignal} distance={distance} selected={selected}
      remember={id=>{
        if (!viewer || !sessionSignal || sessionSignal.aborted) return;
        // Keep the current response and focus. Replace only this history entry.
        const ticket = rankingSelection(sessionSignal,viewer,distance,id);
        if (!ticket) return;
        update(query,{replace:true,state:ticket});
        return ticket.rankingTicket ?? undefined;
      }}/>}
  </Screen>;
}

// Stay on this screen while retrying. A page reload discards the WebView's
// transient navigation state and can interrupt unrelated account work.
function SprintCheck({session,activate}:{session?:AbortSignal;activate:(value:boolean)=>void}) {
  const {phase,check}=useSprintCheck(true,session,activate);
  return <div className="soc-results">
      <section className="aero-glass soc-league ranking-request ranking-sprint">
        <h2 className="aero-title"><Swords aria-hidden size={23}/>1v1 · 60 m</h2>
        <p id="ranking-sprint-status" role="status" aria-atomic="true">
          {phase==='checking'?'Prüfe 60 m für 1v1 und Rangliste …':
            phase==='offline'?'Du bist offline. Wir prüfen 60 m, sobald du wieder online bist.':
            phase==='unconfirmed'?'Noch keine Bestätigung. Du kannst 60 m weiter lokal trainieren.':
            'Der Server hat 1v1 und Rangliste für 60 m noch nicht bestätigt.'}
        </p>
        <button type="button" className="aero-cta" aria-describedby="ranking-sprint-status"
          aria-busy={phase==='checking'} disabled={phase==='checking'} onClick={check}>
          <RefreshCw size={18} aria-hidden/>{phase==='checking'?'Wird geprüft …':'Server erneut prüfen'}
        </button>
      </section>
    </div>;
}

// A response that was pending during suspension cannot re-enable portraits.
// Only the parent's next full read clears the hold, even on a native pause
// where the document may keep reporting 'visible'.
export function usePodiumSuspension() {
  const [suspended,suspend]=useState(false);
  useEffect(()=>{
    const offline=()=>suspend(true);
    window.addEventListener('offline',offline);
    return ()=>window.removeEventListener('offline',offline);
  },[]);
  return [suspended,suspend] as const;
}

function Results({viewer,sessionSignal,distance,selected,remember}:{
  viewer?:string;sessionSignal?:AbortSignal;distance:SprintDistance;selected?:string|null;remember:(id:string)=>string|undefined;
}) {
  const [board,setBoard] = useState<PublicStandings|null>();
  const [changes,setChanges] = useState<ReadonlyMap<string,number>>();
  const [attempt,retry] = useState(0);
  const [suspended,suspend]=usePodiumSuspension();
  const {state} = useLocation();
  const focusTicket = useRef<string|undefined>(undefined);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const controller = new AbortController();
    const refresh = ()=>{ controller.abort(); setBoard(undefined); suspend(false); retry(n=>n+1); };
    const close = subscribeVisibleRefresh(refresh,window,document,{pageRestore:true,onSuspend:()=>suspend(true)});
    const loadRankings = createAccountRankingsLoader(supabase);
    loadRankings(viewer,distance,controller.signal,sessionSignal).then(result=>{
      if (controller.signal.aborted || (viewer && sessionSignal?.aborted)) return;
      setChanges(rankingMovement(result,distance,viewer,sessionSignal,legacySprint60(60)));
      setBoard(result);
    },()=>{
      if (!controller.signal.aborted) setBoard(null);
    });
    return ()=>{close();controller.abort();};
  },[viewer,distance,attempt,sessionSignal]);
  useEffect(()=>{
    if (!focusTicket.current || focusTicket.current!==state?.rankingTicket) return;
    focusTicket.current=undefined;
    panel.current?.scrollTo(0,0);
    panel.current?.querySelector<HTMLElement>('.soc-match')?.focus({preventScroll:true});
  },[state]);
  return <div ref={panel} className="soc-results" role="region" aria-label="Ranglistenergebnisse" tabIndex={0}>
    {board===undefined || board===null ? <section className="aero-glass soc-league ranking-request">
      <header><h2><Globe2 size={20} aria-hidden/> Global · {distance} m</h2></header>
      {board===undefined ? <div className="soc-rank-loading" role="status">
        <p><strong>Rangliste wird geladen …</strong> Nur freigegebene 1v1-Zeiten zählen.</p>
        <span aria-hidden="true" className="run-loading-track"/>
      </div> : <div className="ranking-retry">
        <p role="alert"><strong>Rangliste konnte nicht geladen werden.</strong> Prüfe deine Verbindung und versuche es erneut.</p>
        <button className="aero-cta" onClick={()=>{
          // Keep keyboard focus inside this region when the button disappears.
          panel.current?.focus({preventScroll:true});
          setBoard(undefined);
          suspend(false);
          retry(n=>n+1);
        }}>
          <RefreshCw size={18} aria-hidden/>Erneut laden
        </button>
      </div>}
    </section> :
      <RankedResults signedIn={!!viewer} board={board} changes={changes} distance={distance} chosen={selected}
        sessionSignal={viewer?sessionSignal:undefined} suspended={suspended}
        compare={id=>{focusTicket.current=remember(id);}}/>}
  </div>;
}

// Both sides must be listed together in this exact response. Home supplies an
// optional ID, never a time, rank or fallback when an opt-in has disappeared.
export function RankedResults({board,distance,chosen,compare,signedIn=!!board.mine,changes,region,regionArgs,sessionSignal,suspended}:{
  changes?:ReadonlyMap<string,number>;region?:string;
  regionArgs?:SprintRegion;sessionSignal?:AbortSignal;suspended?:boolean;
  signedIn?:boolean;board:PublicStandings;distance:SprintDistance;chosen?:string|null;compare:(id:string)=>void;
}) {
  const {mine,scores} = board;
  const ownRow=useRef<HTMLDivElement>(null);
  const clock = boardClock(scores);
  const legacy = legacySprint60(60);
  const ties = tiedTimes(legacy ? scores.map(s=>s.ms) : []);
  // The legacy RPC stops at 100. A runner just outside the response could
  // share the final time, so neither a unique place nor a tie is certain.
  const cutoff = legacy && board.total===undefined && scores.length===100 && !ties.has(scores[99].ms) ? scores[99] : undefined;
  // Never pick a medallist from a group with an ambiguous position.
  const boundary=scores.slice(0,3).findIndex(s=>ties.has(s.ms));
  const leaders=useMemo(()=>scores.slice(0,boundary<0?3:boundary),[scores,boundary]);
  const ahead=mine && mine.rank>3 && mine!==cutoff && !ties.has(mine.ms)
    ? scores.find(s=>s.rank===mine.rank-1 && !ties.has(s.ms)) : undefined;
  const rival=chosen===null ? undefined : rankedOpponent(board,chosen??ahead?.id);
  const delta = mine && rival ? mine.ms-rival.ms : 0;
  const gap = Math.abs(delta);
  const time=(s:PublicStandings['scores'][number])=>clock(s.ms,s===mine||s===rival?gap:0);
  const placement=mine && (ties.has(mine.ms)?'Du · Zeitgleich':mine===cutoff?'Du · Top 100':<>Dein Rang <strong>#{mine.rank}</strong></>);
  const map = duelMapEntry(distance,signedIn);
  return <>
    {chosen!==undefined && !rival && <p role="status">Dieser Vergleich ist nicht mehr verfügbar.</p>}
    {mine && rival && <section className="aero-glass soc-match" tabIndex={-1} aria-label="Direkter Zeitvergleich">
      <div className="soc-duo">
        <Link to="/profile"><Runner userId={mine.id} head className="soc-badge"/>
          <span>Du<strong>{clock(mine.ms,gap)}</strong></span></Link>
        <b aria-hidden>VS</b>
        <div className="ranking-rival"><span>{ahead===rival && <small className="ranking-target">Ziel #{rival.rank}</small>}<bdi className="soc-duo-name">{rival.name}</bdi>
          <strong>{clock(rival.ms,gap)}</strong></span>
          <RaceCrest name={rival.name} className="soc-badge"/>
        </div>
      </div>
      <div className="soc-pressure">
        <strong role="status" aria-atomic="true">{delta===0?'Gleichstand':boardMargin(gap)+(delta>0?' zurück':' vorn')}</strong>
        <Link to={map} className="aero-cta"><Flag size={19} aria-hidden/>Duell finden</Link>
      </div>
    </section>}
    <section className={'aero-glass soc-league'+(scores.length?' ranking-board':'')}>
      <header>
        <h2><Globe2 size={20} aria-hidden/> {region||'Global'} · {distance} m</h2>
        {mine && (mine.rank>3 ? <button className="soc-standing" type="button" onClick={()=>{
          ownRow.current?.focus({preventScroll:true});
          ownRow.current?.scrollIntoView({block:'center'});
        }}>{placement}<RankChange delta={changes?.get(mine.id)}/><ArrowDownToLine size={17} aria-hidden/></button> :
          <span className="soc-standing">{placement}</span>)}
      </header>
      {!scores.length && <div className="soc-unclaimed">
        <div className="soc-open-cup"><strong>Dein 1v1</strong><p>Noch keine öffentliche Zeit über {distance} m.</p></div>
        <Link to={map} className="aero-cta"><Flag size={19} aria-hidden/>{distance} m · {signedIn?'Duell finden':'Zum 1v1 anmelden'}</Link>
      </div>}
      {leaders.length>0 && <LivePodium leaders={leaders} mine={mine} rival={rival} changes={changes} time={time} compare={compare}
        distance={distance} region={regionArgs} session={sessionSignal} suspended={suspended}/>}
      {scores.slice(leaders.length).map(s=><div key={s.id} ref={s===mine?ownRow:undefined} tabIndex={s===mine?-1:undefined}
        className={'soc-row'+(s===mine?' soc-earned':'')}>
        <div className="soc-line" data-rank={s===cutoff?'cutoff':ties.has(s.ms)?'tie':s.rank}>
          {s===cutoff ? <span className="soc-rank" role="img" aria-label="Top 100">–</span> :
            <BoardRank rank={s.rank} tied={ties.has(s.ms)}/>}
          {s===mine ? <Runner userId={mine.id} head className="soc-badge"/> :
            <RaceCrest name={s.name} className="soc-badge"/>}
          <div className="soc-grow"><b><bdi>{s.name}</bdi></b>
            {ties.has(s.ms)&&<small aria-hidden="true">Zeitgleich</small>}
          </div>
          <RankChange delta={changes?.get(s.id)}/>
          <strong>{time(s)}</strong>
        </div>
        {s===mine && mine.rank>3 && <button type="button" className="ranking-to-top" aria-label="Zum Listenanfang" onClick={()=>{
          const panel=ownRow.current?.closest<HTMLElement>('.soc-results');
          panel?.focus({preventScroll:true});
          panel?.scrollTo(0,0);
        }}><ArrowUpToLine size={19} aria-hidden/></button>}
        {mine && s!==mine && <button type="button" className="soc-versus" aria-label={'Mit '+s.name+' vergleichen'}
          aria-pressed={s===rival} onClick={()=>compare(s.id)}><Swords size={19} aria-hidden/></button>}
      </div>)}
    </section>
    {/* Missing from a public response says nothing about consent. */}
    {signedIn && !mine && <Link to={rankingPrivacy(distance)} className="aero-glass soc-board-lock">
      <LockKeyhole size={21} aria-hidden/>
      <span>Deine Sichtbarkeit<small>Freigaben prüfen</small></span><ChevronRight size={20} aria-hidden/>
    </Link>}
    <p className="soc-note">{changes?.size ? 'Pfeile seit dem letzten Abruf. ' : ''}
      {board.total===undefined?'Top 100':board.total+' Runner'} · Beste freigegebene 1v1-Zeit je Distanz. Solo und Ghost bleiben privat. Beta · Noch nicht manipulationssicher.</p>
  </>;
}

const foreground=()=>typeof document==='undefined' || (document.visibilityState==='visible' && navigator.onLine!==false);

function LivePodium({leaders,distance,region,session,suspended,...props}:ComponentProps<typeof RankingPodium>&{
  distance:SprintDistance;region?:SprintRegion;session?:AbortSignal;suspended?:boolean;
}) {
  const [update,setUpdate]=useState<{source:typeof leaders;rows:typeof leaders}>();
  const {p_scope='global',p_city=null,p_country=null}=region??{};
  const hidden=suspended || session?.aborted || !foreground();
  useEffect(()=>{
    if (!podiumEnabled || hidden || !leaders.some(row=>row.look)) return;
    return watchPodiumLooks(supabase,leaders,distance,{p_scope,p_country,p_city},session,
      rows=>setUpdate({source:leaders,rows}),foreground);
  },[leaders,distance,p_scope,p_country,p_city,session,hidden]);

  const rows=hidden ? confirmedLeaders(leaders) : update?.source===leaders ? update.rows : leaders;
  // The comparison and time formatting still refer to the original board.
  const current=(row?:typeof leaders[number])=>row && (rows[leaders.indexOf(row)]??row);
  return <RankingPodium {...props} leaders={rows} mine={current(props.mine)} rival={current(props.rival)}
    time={row=>props.time(leaders[rows.indexOf(row)])}/>;
}
