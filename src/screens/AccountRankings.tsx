import { RankingPanel } from './RankingPanel.tsx';
import { rememberArea, useRankingVisit, type Area } from '../lib/rankingVisit.ts';
import { AreaButton, AreaPicker, areaFilter, world, label } from './RankingArea.tsx';
import { rankingMovement, movementLabel } from '../lib/rankingMovement';
import { RankingPodium, RankChange } from './RankingPodium.tsx';
import { rankingSelection, selectedRival } from '../lib/rankingSelection';
import { rankingPrivacy } from '../lib/rankingPrivacy';
import { useEffect, useLayoutEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { LocateFixed, ArrowUpToLine, CalendarDays, ChevronRight, Ellipsis, Flag, Ghost, Globe2, LockKeyhole, MapPin, RefreshCw, Swords, Trophy, UserRound } from 'lucide-react';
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
  const expired = useSyncExternalStore(stop=>{
    sessionSignal?.addEventListener('abort',stop);
    return ()=>sessionSignal?.removeEventListener('abort',stop);
  },()=>!!sessionSignal?.aborted,()=>!!sessionSignal?.aborted);
  // Public reading remains available after sign-out. Drop all personalization.
  const viewer = expired ? undefined : userId || undefined;
  return <RankingsMenu key={viewer} userId={viewer} sessionSignal={expired?undefined:sessionSignal}/>;
}

function RankingsMenu({userId:viewer,sessionSignal}:{userId?:string;sessionSignal?:AbortSignal}) {
  const [query,update] = useSearchParams();
  const {state} = useLocation();
  const distance = query.has('distance') ? requestedSprint(query.toString()) : 60;
  const [activated,activate] = useState(false);
  const pendingServer = !activated && legacySprint60(distance);
  const canBrowse=podiumEnabled && import.meta.env?.VITE_BETA_REGIONS_ENABLED==='true' && !legacySprint60(60);
  const visit=useRankingVisit();
  const [area,setArea]=useState<Area>(()=>visit.current.area??world);
  const [choosing,showPicker]=useState(false);
  const region=useMemo(()=>canBrowse?areaFilter(area):undefined,[canBrowse,area]);
  const scope=region?JSON.stringify(region):'global';
  const filter=canBrowse?<AreaButton area={area} distance={distance} open={()=>showPicker(true)}/>:undefined;
  const menu=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    const outside=(e:Event)=>{
      if(menu.current?.open && !menu.current.contains(e.target as Node))menu.current.open=false;
    };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
    };
  },[]);
  // A stale ticket never substitutes another runner.
  const selected = viewer && state?.rankingTicket!==undefined
    ? selectedRival(sessionSignal, viewer, distance, state, scope) ?? null : undefined;
  return <Screen title="Street Rankings" scene="standings" className="account-rankings ranking-focus" back="/home" caption={
    <span className="ranking-period"><CalendarDays size={16} aria-hidden/>Alle Zeiten</span>
  }>
    <div className="ranking-rail">
    {filter}
    <Tabs options={labels} current={distance+' m'} set={label=>{
      const meters = SPRINT_DISTANCES[labels.indexOf(label)];
      if (meters && meters!==distance) update({tab:'records',distance:String(meters)},{replace:true});
    }}/>
    <details ref={menu} className="ranking-more" onKeyDown={event=>{
      if(event.key==='Escape' && event.currentTarget.open){
        event.currentTarget.open=false;
        event.currentTarget.querySelector('summary')?.focus();
      }
    }}>
    <summary className="aero-glass" aria-label="Weitere Ranglistenoptionen"><Ellipsis aria-hidden/></summary>
    <nav className="aero-glass ranking-tools" aria-label="Weitere Ranglistenoptionen">
      {pendingServer ? <Link to="/races?mode=solo&distance=60"><UserRound size={17} aria-hidden/>Solo</Link> :
        <Link to={'/leaderboard?view=records&distance='+distance}><Trophy size={17} aria-hidden/>Rekorde</Link>}
      {viewer ? <Link to={rankingPrivacy(distance)}><LockKeyhole size={17} aria-hidden/>Freigaben</Link> :
        <Link to={'/login?next='+encodeURIComponent('/leaderboard?distance='+distance)}>Ranglisten-Login</Link>}
      {pendingServer ? <Link to="/races?mode=ghost&distance=60"><Ghost size={17} aria-hidden/>Ghost</Link> :
        <Link className="ranking-duel" to={duelMapEntry(distance,!!viewer)}
          aria-label={'1v1 · '+distance+' Meter – '+(viewer?'Duellkarte öffnen':'Anmelden und Duellkarte öffnen')}><Swords size={17} aria-hidden/>1v1</Link>}
      <Link to="/routes"><MapPin size={17} aria-hidden/>Routen</Link>
    </nav>
    </details>
    </div>
    {canBrowse && choosing && <AreaPicker recent={visit.current.recent} area={area} distance={distance} close={()=>showPicker(false)}
      choose={next=>{
        showPicker(false);
        const key=JSON.stringify(areaFilter(next))??'global';
        if(scope===key)return;
        rememberArea(visit.current,next);
        setArea(next);
        update(query,{replace:true,state:null});
      }}/>}
    {pendingServer ? <SprintCheck session={sessionSignal} activate={activate}/> : <Results key={JSON.stringify([viewer,distance,scope])} viewer={viewer} sessionSignal={sessionSignal} distance={distance} selected={selected}
      filter={canBrowse?label(area):undefined} region={region} scope={scope} closeComparison={()=>update(query,{replace:true,state:null})}
      remember={id=>{
        if (!viewer || !sessionSignal || sessionSignal.aborted) return;
        // Keep the current response and focus. Replace only this history entry.
        const ticket = rankingSelection(sessionSignal,viewer,distance,id,scope);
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

function Results({viewer,sessionSignal,distance,selected,remember,region,scope,filter,closeComparison}:{
  closeComparison:()=>void;
  region?:SprintRegion;scope:string;filter?:string;
  viewer?:string;sessionSignal?:AbortSignal;distance:SprintDistance;selected?:string|null;remember:(id:string)=>string|undefined;
}) {
  const [board,setBoard] = useState<PublicStandings|null>();
  const [changes,setChanges] = useState<ReadonlyMap<string,number>>();
  const [attempt,retry] = useState(0);
  const [suspended,suspend]=usePodiumSuspension();
  const {state} = useLocation();
  const focusTicket = useRef<string|undefined>(undefined);
  // Refresh unmounts the previous results. Keep only the scroll geometry
  // for this in-memory choice, scoped to this viewer, distance and area.
  const [back,setBack]=useState<{ticket:string;origin:ListOrigin}>();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const controller = new AbortController();
    const refresh = ()=>{ controller.abort(); setBoard(undefined); suspend(false); retry(n=>n+1); };
    const close = subscribeVisibleRefresh(refresh,window,document,{pageRestore:true,onSuspend:()=>suspend(true)});
    const loadRankings = createAccountRankingsLoader(supabase);
    loadRankings(viewer,distance,controller.signal,sessionSignal,region).then(result=>{
      if (controller.signal.aborted || (viewer && sessionSignal?.aborted)) return;
      setChanges(rankingMovement(result,distance,viewer,sessionSignal,legacySprint60(60),scope));
      setBoard(result);
    },()=>{
      if (!controller.signal.aborted) setBoard(null);
    });
    return ()=>{close();controller.abort();};
  },[viewer,distance,attempt,sessionSignal,region,scope]);
  useEffect(()=>{
    if (!focusTicket.current || focusTicket.current!==state?.rankingTicket) return;
    focusTicket.current=undefined;
    panel.current?.scrollTo(0,0);
    panel.current?.querySelector<HTMLElement>('.soc-match')?.focus({preventScroll:true});
  },[state]);
  return <RankingPanel panel={panel} ranked={!!board?.scores.length} id="sprint-standings" role="region" aria-label="Ranglistenergebnisse" tabIndex={0}>
    {board===undefined || board===null ? <section className="aero-glass soc-league ranking-request">
      <header><h2>{filter??<><Globe2 size={20} aria-hidden/> Global · {distance} m</>}</h2></header>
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
        sessionSignal={viewer?sessionSignal:undefined} suspended={suspended} filter={filter} regionArgs={region}
        returnOrigin={back && back.ticket===state?.rankingTicket ? back.origin : undefined}
        closeComparison={()=>{setBack(undefined);closeComparison();}} compare={(id,origin)=>{
          const ticket=remember(id);
          focusTicket.current=ticket;
          setBack(ticket && origin ? {ticket,origin} : undefined);
        }}/>}
  </RankingPanel>;
}

// Draw the bevel and its reflected horizon in the letters themselves. Each
// mounted board owns its paint server, including during route transitions.
function Versus() {
  const chrome=useId();
  const letters='M9 22H26L30 49L48 22H65L36 62H18Z '+
    'M120 22H83Q73 22 68 31L66 35Q62 44 75 46L91 48Q94 48 93 50Q92 52 89 52H61L54 62H92Q104 62 109 52L111 48Q115 40 104 38L84 35Q82 35 83 33Q84 32 87 32H113Z';
  return <svg className="ranking-vs" viewBox="0 0 128 86" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={chrome} x1="0" x2="0" y1="0" y2="1">
        <stop stopColor="#fff"/><stop offset=".2" stopColor="#e9fbff"/>
        <stop offset=".46" stopColor="#8bdcff"/><stop offset=".49" stopColor="#2e6fb9"/>
        <stop offset=".73" stopColor="#9fe7ff"/><stop offset=".92" stopColor="white"/>
        <stop offset="1" stopColor="#83c2ff"/>
      </linearGradient>
    </defs>
    <path d="M1 43L63 27L27 17L76 23L127 39L73 54L109 68L46 58Z" fill="#00d9ff" opacity=".66"/>
    <path d="M78 4L37 48L55 46L36 83L91 34L71 37L102 2Z" fill="#caff17" stroke="#faffb8" strokeWidth="2"/>
    <g transform="rotate(-7 64 43)" strokeLinejoin="round">
      <path d={letters} transform="translate(-1 4)" fill="#07558c" stroke="#001941" strokeWidth="7"/>
      <path d={letters} fill={'url(#'+chrome+')'} stroke="#031e47" strokeWidth="5" paintOrder="stroke"/>
      <path d="M10 23H25L28 42M48 23H62M72 28Q76 23 84 23H117M61 53H89" fill="none" stroke="#fff" strokeWidth="2.4"/>
    </g>
    <path d="M106 3L108 14L122 16L108 18L106 30L104 18L90 16L104 14Z" fill="white"/>
  </svg>;
}

const useBeforePaint=typeof window==='undefined'?useEffect:useLayoutEffect;

// Only the fully verified list is windowed. Keep the podium, both ends of
// the scroll range, the jump target and the focused row mounted at all times.
const buffer=16;
export type ListOrigin={first:number;last:number;offset:number};
export function useRankingRows<T, E extends HTMLElement=HTMLElement>(scores:readonly T[],start:number,ownRank:number|undefined,comparing=false,initialOrigin?:ListOrigin) {
  const list=useRef<E>(null);
  const large=scores.length>300;
  // A comparison scrolls to the top. Retain the previous window so its
  // controls and the rows behind a fixed podium are ready on the way back.
  const [origin,setOrigin]=useState(initialOrigin);
  const returning=useRef<HTMLButtonElement|null>(null);
  const [view,setView]=useState({first:0,last:buffer*2,height:44,focus:0});
  useEffect(()=>{
    if(!large)return;
    const section=list.current;
    const panel=section?.closest<HTMLElement>('.soc-results');
    const row=section?.querySelector<HTMLElement>(':scope > .soc-row');
    if(!panel || !row)return;
    function measure(){
      // These rows use a single line. Measure the actual size again on
      // font, orientation and container changes instead of assuming 44px.
      const {top,height}=row.getBoundingClientRect();
      if(!height)return;
      const y=Math.max(0,(panel.getBoundingClientRect().top-top)/height);
      const first=start+(Math.floor(y/buffer)-1)*buffer;
      const last=start+(Math.ceil((y+panel.clientHeight/height)/buffer)+1)*buffer;
      const focused=document.activeElement?.closest('.soc-row');
      const focus=focused && section.contains(focused)
        ? Number(focused.querySelector<HTMLElement>('[data-rank]')?.dataset.rank)||0 : 0;
      setView(v=>v.first===first && v.last===last && v.height===height && v.focus===focus
        ? v : {first,last,height,focus});
    }
    measure();
    const resize=new ResizeObserver(measure);
    resize.observe(row);
    resize.observe(panel);
    panel.addEventListener('scroll',measure,{passive:true});
    return ()=>{resize.disconnect();panel.removeEventListener('scroll',measure);};
  },[large,scores,start]);
  const remember=()=>{
    const section=list.current;
    const panel=section?.closest<HTMLElement>('.soc-results');
    if(!panel || !section)return;
    // Switching the opponent from the open comparison keeps the original
    // position. A new pick further down the field establishes a new one.
    if(comparing && panel.scrollTop===0 && origin)return origin;
    const first=section.querySelector<HTMLElement>(':scope > .soc-row');
    const crown=section.querySelector<HTMLElement>('.ranking-crown');
    const offset=comparing && first && crown
      ? Math.max(0,crown.getBoundingClientRect().bottom-first.getBoundingClientRect().top)
      : panel.scrollTop;
    const position={first:view.first,last:view.last,offset};
    setOrigin(position);
    return position;
  };
  const restore=()=>{
    returning.current=list.current?.querySelector<HTMLButtonElement>('.soc-versus[aria-pressed="true"]')??null;
  };
  useBeforePaint(()=>{
    const target=returning.current;
    if(comparing || !target)return;
    returning.current=null;
    const panel=target.closest<HTMLElement>('.soc-results');
    if(!panel || !list.current?.contains(target))return;
    if(origin){
      panel.scrollTop=origin.offset;
      // Restore the original window before releasing the temporary range.
      if(large)setView(current=>({...current,first:origin.first,last:origin.last}));
      setOrigin(undefined);
    }
    target.focus({preventScroll:true});
    // A rotation may have shortened the visible field during comparison.
    if(!target.closest('.ranking-crown'))target.scrollIntoView({block:'nearest'});
  },[comparing,origin,large]);
  const rows:Array<T|{offset:number;height:number}>=large?[]:scores.slice(start);
  if(!large)return {list,rows,remember,restore};
  const ranges=[[start,start+buffer],[view.first,view.last],[scores.length-buffer,scores.length]];
  if(origin)ranges.push([origin.first,origin.last]);
  if(ownRank)ranges.push([ownRank-buffer,ownRank+buffer]);
  if(view.focus)ranges.push([view.focus-1,view.focus]);
  let next=start;
  for(const [from,to] of ranges.sort((a,b)=>a[0]-b[0])){
    if(from>=scores.length)break;
    if(from>next)rows.push({offset:next,height:(from-next)*view.height});
    next=Math.max(next,from);
    while(next<to && next<scores.length)rows.push(scores[next++]);
  }
  return {list,rows,remember,restore};
}

// Both sides must be listed together in this exact response. Home supplies an
// optional ID, never a time, rank or fallback when an opt-in has disappeared.
export function RankedResults({board,distance,chosen,compare,closeComparison,signedIn=!!board.mine,changes,region,regionArgs,sessionSignal,suspended,filter,returnOrigin}:{
  filter?:string;closeComparison?:()=>void;returnOrigin?:ListOrigin;
  changes?:ReadonlyMap<string,number>;region?:string;
  regionArgs?:SprintRegion;sessionSignal?:AbortSignal;suspended?:boolean;
  signedIn?:boolean;board:PublicStandings;distance:SprintDistance;chosen?:string|null;compare:(id:string,origin?:ListOrigin)=>void;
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
  const rival=chosen ? rankedOpponent(board,chosen) : undefined;
  // Going back from Profile restores the ticket without the scroll window.
  // Mount the confirmed opponent's current place so closing can refocus it
  // even when the previous window is gone or the opponent moved.
  const initial=rival && rival.rank>leaders.length &&
    (!returnOrigin || rival.rank<=returnOrigin.first || rival.rank>returnOrigin.last)
    ? {first:rival.rank-buffer,last:rival.rank+buffer,offset:returnOrigin?.offset??0}
    : rival ? returnOrigin : undefined;
  const {list,rows,remember,restore}=useRankingRows(scores,leaders.length,mine?.rank,!!rival,initial);
  const select=(id:string)=>compare(id,remember());
  const delta = mine && rival ? mine.ms-rival.ms : 0;
  const gap = Math.abs(delta);
  const time=(s:PublicStandings['scores'][number])=>clock(s.ms,s===mine||s===rival?gap:0);
  const ambiguity=mine && (ties.has(mine.ms)?'Du · Zeitgleich':mine===cutoff?'Du · Top 100':undefined);
  const map = duelMapEntry(distance,signedIn);
  const info=<>
    {/* Missing from a public response says nothing about consent. */}
    {signedIn && !mine && <Link to={rankingPrivacy(distance)} className="aero-glass soc-board-lock">
      <LockKeyhole size={21} aria-hidden/>
      <span>Deine Sichtbarkeit<small>Freigaben prüfen</small></span><ChevronRight size={20} aria-hidden/>
    </Link>}
    <p className="soc-note">{changes?.size ? 'Pfeile seit dem letzten Abruf. ' : ''}
      {board.total===undefined?'Top 100':board.total+' Runner'} · Beste freigegebene 1v1-Zeit je Distanz. Solo und Ghost bleiben privat. Beta · Noch nicht manipulationssicher.</p>
  </>;
  const heading=(
      <header className={filter&&!ambiguity?'sr-only':undefined}>
        <h2><Globe2 size={20} aria-hidden/> {filter||region||'Global'} · {distance} m</h2>
        {ambiguity && <span className="soc-standing">{ambiguity}</span>}
      </header>
  );
  return <>
    <section ref={list} className={'aero-glass soc-league'+(scores.length?' ranking-board':'')}>
      {leaders.length ? <div className="ranking-crown">
        {heading}
        <LivePodium leaders={leaders} mine={mine} rival={rival} changes={changes} time={time} compare={select}
        distance={distance} region={regionArgs} session={sessionSignal} suspended={suspended}/>
      </div> : heading}
      {!scores.length && <div className="soc-unclaimed">
        <div className="soc-open-cup"><strong>Dein 1v1</strong><p>Noch keine öffentliche Zeit über {distance} m.</p></div>
        <Link to={map} className="aero-cta"><Flag size={19} aria-hidden/>{distance} m · {signedIn?'Duell finden':'Zum 1v1 anmelden'}</Link>
      </div>}
      {chosen!==undefined && !rival && <p role="status">Dieser Vergleich ist nicht mehr verfügbar.</p>}
      {mine && rival && <section className="aero-glass soc-match ranking-match" tabIndex={-1} aria-label="Direkter Zeitvergleich">
        <div className="soc-duo" data-long={Math.max(mine.name.length,rival.name.length)>10 || undefined}>
          <Link to="/profile" className="ranking-side">
            <Runner userId={mine.id} head className="soc-badge"/>
            <span><span className="sr-only">Du · </span><bdi>{mine.name}</bdi><strong>{time(mine)}</strong></span>
          </Link>
          <Versus/>
          <div className="ranking-side">
            <span><bdi>{rival.name}</bdi><strong>{time(rival)}</strong></span>
            <RaceCrest name={rival.name} className="soc-badge"/>
          </div>
        </div>
        <div className="soc-pressure">
          <div role="status" aria-atomic="true">
            {ahead===rival && <small className="ranking-target">Ziel #{rival.rank}</small>}
            <strong>{delta===0?'Gleichstand':boardMargin(gap)+(delta>0?' zurück':' vorn')}</strong>
          </div>
          {closeComparison && <button className="aero-cta" type="button" onClick={()=>{
            restore();
            closeComparison();
          }}>Vergleich schließen</button>}
        </div>
      </section>}
      {rows.map(s=>'offset' in s ? <div key={'gap-'+s.offset} aria-hidden="true" style={{height:s.height}}/> :
        <div key={s.id} ref={s===mine?ownRow:undefined} tabIndex={s===mine?-1:undefined}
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
          aria-pressed={s===rival} onClick={()=>select(s.id)}><Swords size={19} aria-hidden/></button>}
      </div>)}
      {scores.length>0 && info}
    </section>
    {!scores.length && info}
    {signedIn && mine && !ambiguity && <PersonalPlace name={mine.name} rank={mine.rank} userId={mine.id}
      result={time(mine)} delta={changes?.get(mine.id)} jump/>}
  </>;
}

// A confirmed place is part of the current list, never copied from a prior
// request. Keep its shortcut outside the virtualized rows and their rank IDs.
export function PersonalPlace({rank,name,result,userId,delta,jump}:{
  rank:number;name:string;result:string;userId?:string;delta?:number;jump:boolean;
}){
  const content=<>
    <span className="self-position"><span className="sr-only">Dein Rang </span><strong>#{rank}</strong></span>
    {userId?<Runner userId={userId} head className="soc-badge"/>:<RaceCrest name={name} className="soc-badge"/>}
    <bdi>{name}</bdi><small>Du</small>
    <RankChange delta={delta}/>
    <strong className="self-time">{result}</strong>
    {jump && <LocateFixed size={18} aria-hidden/>}
  </>;
  if(!jump)return <div className="ranking-self soc-standing">{content}</div>;
  return <button type="button" className="ranking-self soc-standing"
    aria-label={'Zu deinem Rang '+rank+' · '+name+' · '+result+(delta?' · '+movementLabel(delta):'')}
    onClick={event=>{
      const panel=event.currentTarget.closest<HTMLElement>('.soc-results');
      const row=panel?.querySelector<HTMLElement>('.soc-earned');
      if(!panel || !row)return;
      row.tabIndex=-1;
      row.focus({preventScroll:true});
      if(row.closest('.ranking-podium')){panel.scrollTop=0;return;}
      // Center only within the moving field. scrollIntoView also nudges
      // the outer document on short screens, displacing both pinned bars.
      const top=panel.querySelector('.ranking-crown')?.getBoundingClientRect().bottom??panel.getBoundingClientRect().top;
      const bottom=event.currentTarget.getBoundingClientRect().top;
      const box=row.getBoundingClientRect();
      panel.scrollTop+=(box.top+box.bottom-top-bottom)/2;
    }}>{content}</button>;
}

const foreground=()=>typeof document==='undefined' || (document.visibilityState==='visible' && navigator.onLine!==false);

function LivePodium({leaders,distance,region,session,suspended,...props}:ComponentProps<typeof RankingPodium<PublicStandings['scores'][number]>>&{
  distance:SprintDistance;region?:SprintRegion;session?:AbortSignal;suspended?:boolean;
}) {
  const [update,setUpdate]=useState<{source:typeof leaders;rows:typeof leaders;verified:boolean}>();
  const {p_scope='global',p_city=null,p_country=null}=region??{};
  const hidden=suspended || session?.aborted || !foreground();
  useEffect(()=>{
    if (!podiumEnabled || hidden || !leaders.some(row=>row.look)) return;
    return watchPodiumLooks(supabase,leaders,distance,{p_scope,p_country,p_city},session,
      (rows,verified)=>setUpdate({source:leaders,rows,verified}),foreground);
  },[leaders,distance,p_scope,p_country,p_city,session,hidden]);

  const latest=update?.source===leaders?update:undefined;
  const rows=hidden ? confirmedLeaders(leaders) : latest?.rows??leaders;
  // Hiding unverified images does not confirm a privacy change.
  const unchecked=latest?.verified===false || (hidden && leaders.some(row=>row.look));
  // The comparison and time formatting still refer to the original board.
  const current=(row?:typeof leaders[number])=>row && (rows[leaders.indexOf(row)]??row);
  return <RankingPodium {...props} leaders={rows} mine={current(props.mine)} rival={current(props.rival)} unchecked={unchecked}
    time={row=>props.time(leaders[rows.indexOf(row)])}/>;
}
