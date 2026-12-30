import { legacySprint60 } from '../../lib/legacySprint60';
import type { RivalInbox } from '../../db/rivalInbox';
import { useLocalGhost } from '../../hooks/useLocalGhost';
import { Ghost, Trophy } from 'lucide-react';
import { monthCup } from '../../lib/monthCup';
import { trainingTime } from '../../lib/raceTimeDisplay';
import type { SelectSolo } from '../../hooks/useSoloComparison';
import { km } from '../courseUnits';
import { letsRace } from '../motion/announcer'
import { disciplines, sprintSelection, rememberSprint } from './sprintSelection';
import { useEffect, useId, useRef, useState } from 'react';
import { rankingSelection } from '../../lib/rankingSelection';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, ChartNoAxesColumnIncreasing, ChevronDown, ChevronRight, ChevronsRight, Crown, Dna, LockKeyhole, MapPin, Play, Timer, UserRoundPlus, Zap } from 'lucide-react';
import { api } from '../api';
import Runner from '../motion/Runner';
import { boardClock, boardMargin, BoardRank, tiedTimes } from '../social/RankingUI';
import { Badge, noticeTime, eventPath, profilePath, planTime } from '../social/shared';
import { createFinishRefresh } from '../../lib/finishRefresh';
import { formatRaceTime } from '../../lib/runnerHistory';
import { subscribeVisibleRefresh } from '../../lib/visibleRefresh';
import { SPRINT_DISTANCES, type SprintDistance } from '../../lib/sprintDistance';
import type { Award } from './Award';
import './home.css';

type HomeProps = { userId?: string; name?: string; sessionSignal?: AbortSignal };
type Summary = {
  leaders: { name: string; user_id: string; ms: number; distance: number }[];
};
type Inbox = {
  rooms: { name: string; unread: number; muted: boolean }[];
  invites: unknown[];
  notices?: {name:string,ms:number,distance:number,route?:string}[];
  next?: { room: string; id?: number; privateDuel?: boolean; title: string; distance: number | null; time: number; startUntil?: number };
};
export type ProfileSnapshot = {
  medals: Award[];
  city: string; level: number; xp: number; records: Partial<Record<number,number>>;
  distance: number; dna: {speed: number | null; acceleration?: number | null; wins: number; duels: number};
  speeds?: Record<SprintDistance, number | null>;
  duelsByDistance?: Record<SprintDistance, {wins:number; duels:number}>;
  form?: number[];
  recent: {id?:string; ms:number; distance:number; mode:string; at?:number; routeId?:string|null; interrupted?:boolean}[];
};
type Score = {id:string; name:string; ms:number; rank:number};
type Board = {scores:Score[]; mine?:Score; sharedTimeMs?:number};
type Snapshot = { profile?: ProfileSnapshot; inbox?: Inbox; nowMs?: number; training?:Partial<Record<SprintDistance,number>> };


export function useSnapshot(userId?: string, includeInbox = true) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    let expiry: number | undefined;
    setFailed(false);
    const queue = createFinishRefresh(async () => {
      const [profile, inbox]: [ProfileSnapshot?, Inbox?] = await Promise.all([
        userId ? api<ProfileSnapshot>('social.profile', {}, controller.signal) : undefined,
        userId && includeInbox ? api<Inbox>('social.inbox', {}, controller.signal) : undefined,
      ]);
      if (live) {
        setSnapshot({ profile, inbox });
        setFailed(false);
        window.clearTimeout(expiry);
        // Only refresh when this plan rolls over. A hidden tab already
        // refreshes on its return. Never ask again for an expired reminder.
        const delay=(inbox?.next?.startUntil ?? inbox?.next?.time ?? 0)-Date.now();
        if(delay>0 && delay<2147483647)expiry=window.setTimeout(()=>{
          if (live && inbox?.next?.startUntil && Date.now() >= inbox.next.startUntil) {
            setSnapshot(previous => previous?.inbox === inbox
              ? { ...previous, inbox: { ...inbox, next: undefined } } : previous);
          }
          if(live && !document.hidden)read();
        },delay+1);
      }
    }, () => {
      if (live) {
        setSnapshot(undefined);
        setFailed(true);
      }
    });
    const read = () => { void queue.refresh(true); };
    const close = subscribeVisibleRefresh(read, window, document);
    read();
    return () => { live = false; window.clearTimeout(expiry); queue.close(); close(); controller.abort(); };
  }, [userId, attempt, includeInbox]);
  return { snapshot, failed, refresh: () => retry(previous => previous + 1) };
}

export function Level({ level, xp }: Pick<ProfileSnapshot,'level'|'xp'>) {
  return <>
    <span>Level {level} · {xp} XP</span>
    <progress aria-label="Fortschritt zum nächsten Level" value={xp % 100} max="100" />
  </>;
}

export function Wordmark() {
  return (
    <div className="sr-wordmark">
      <img src="/street/wordmark.svg" width={840} height={216} alt="RUNNIT" />
      <span>Run · Race · Compete</span>
    </div>
  );
}

// Ten divisions over 100 m. This only reflects the selected distance,
// never a runner's speed, a race in progress or a result.
function SprintRail({ distance, title, time }: { distance: SprintDistance; title:string; time?:string }) {
  return <div className="sr-event-title">
    <h2 className="aero-title">{time ? <>Zuletzt · <span>{time}</span></> : title}</h2>
    <span className="sr-rail" aria-hidden="true" data-meters={distance}>
      <svg viewBox="0 0 124 30" preserveAspectRatio="none" fill="none">
        <g transform="translate(9 21) skewY(-7)">
          <path d="M-2 5 2-5H104L100 5Z" fill="#002344" stroke="#aadcf0"/>
          <path d="M0 0H100" className="sr-rail-fill" stroke="#18deff" strokeWidth="6"/>
          <path d="M1-1H101" stroke="#f4ffff" strokeOpacity=".7"/>
          {Array.from({length:9},(_,i)=>
            <path key={i} d="M-2 5 2-5" transform={`translate(${(i+1)*10})`} stroke="#00284b" strokeWidth="1.75"/>)}
          <g className="sr-rail-flare">
            <circle r="6" fill="#ceff0d" stroke="#012444" strokeWidth="2"/>
            <path d="M-13 0-2-2 2-10 2-2 14 0 2 2-2 10-2 2Z" fill="white"/>
          </g>
        </g>
      </svg>
    </span>
  </div>;
}

// Outlined numerals keep the wide, raked display lettering independent of
// the system font. Use the actual distance as the accessible text.
export function SprintNumber({ distance }: {distance:number}) {
  const uid=useId();
  const digits:Record<string,string>={
    '1':'M2 12 23 1H43V51H24V16L2 25Z',
    '0':'M17 1H55Q68 1 68 13V38Q68 51 55 51H17Q4 51 4 38V13Q4 1 17 1ZM26 14Q22 14 22 18V34Q22 38 26 38H46Q50 38 50 34V18Q50 14 46 14Z',
    '5':'M9 1H68L63 14H23L22 20Q25 18 30 18H55Q68 18 68 29V38Q68 51 55 51H15Q3 51 3 39V34H21V35Q21 39 26 39H46Q50 39 50 35V33Q50 29 46 29H24L19 31H4Z',
    '6':'M17 1H55Q68 1 68 13V16H50Q50 12 46 12H26Q22 12 22 17V22Q25 19 30 19H55Q68 19 68 30V38Q68 51 55 51H17Q4 51 4 38V13Q4 1 17 1ZM26 30Q22 30 22 34V35Q22 39 26 39H46Q50 39 50 35V34Q50 30 46 30Z',
  };
  const full=distance===100;
  const text=String(distance);
  const numberPath=text.split('').map((d,i)=><path key={i} d={digits[d]} transform={'translate('+(i*72-(full&&i?26:0))+' 0)'}/>);
  const m='M0 22H12V25Q15 21 20 21H27Q33 21 35 25Q38 21 44 21H51Q60 21 60 31V51H47V35Q47 31 43 31H40Q36 31 36 35V51H24V35Q24 31 20 31H17Q13 31 13 35V51H0Z';
  return <div className="sr-speedtype">
    <span className="sr-only">{distance} m</span>
    <svg aria-hidden viewBox={full?'0 0 279 62':'0 0 237 62'}>
      <defs>
        <linearGradient id={uid+'ice'} x2="0" y2="1">
          <stop stopColor="#92bbdc"/><stop offset=".09" stopColor="#fff"/><stop offset=".4" stopColor="#e9faff"/>
          <stop offset=".51" stopColor="#6b93c1"/><stop offset=".56" stopColor="#d0e7fd"/>
          <stop offset=".85" stopColor="white"/><stop offset="1" stopColor="#799ebf"/>
        </linearGradient>
        <g id={uid+'glyphs'} fillRule="evenodd">{numberPath}<path transform={'translate('+(full?194:149)+' 0)'} d={m}/></g>
      </defs>
      <g transform="translate(20 3) skewX(-17)" strokeLinejoin="round">
        <use href={'#'+uid+'glyphs'} y="4" fill="#082343" stroke="#021f46" strokeWidth="3" />
        <use href={'#'+uid+'glyphs'} y="2" fill="#6ba2c9" stroke="#78baf6" strokeWidth="2" />
        <use href={'#'+uid+'glyphs'} fill={'url(#'+uid+'ice)'} stroke="white" strokeWidth="1.25" />
      </g>
    </svg>
  </div>;
}

// Keep the leader in view. Skip equal times when chasing a better rank.
// The public list can end just before our row. Rank N proves that all N−1
// faster scores are present only when the returned prefix is long enough.
function homeStandings({scores,mine}:Board,userId?:string){
  const first=scores.slice(0,3);
  if(!mine || mine.id!==userId)return {scores:first};
  if(first.some(s=>s.id===userId))return {scores:first,mine,rival:first.find(s=>s.id!==userId)};
  if(scores.length<3 || mine.rank>scores.length+1)return {scores:first,mine};
  const faster=scores[mine.rank-2];
  const rival=faster ?? scores[0];
  return {scores:[scores[0],rival===scores[0]?scores[1]:rival,mine],mine,rival};
}

type BoardLoader=(userId:string|undefined,distance:SprintDistance,signal:AbortSignal,session?:AbortSignal)=>Promise<Board>;
const previewBoard:BoardLoader=async(userId,distance,signal)=>{
  return userId
        ? await api<Board>('social.board',{distance,scope:'global',season:false},signal)
        : {scores:(await api<Summary>('summary',{distance},signal)).leaders
          .filter(row => row.distance === distance)
          .map((row,_,all)=>({
            name:row.name,ms:row.ms,id:row.user_id,rank:all.findIndex(s=>s.ms===row.ms)+1
          }))};
};

// Local Ghost times always stay separate from public duel results.
function TrainingBoard({userId,sessionSignal}:HomeProps){
  const {run}=useLocalGhost(sessionSignal ? userId : undefined,60,'account',sessionSignal);
  return <section className="aero-glass sr-standings" data-local-board>
    <Link className="sr-board-title" to="/races?distance=60&mode=ghost">
      <h2><Ghost aria-hidden/>Ghost Run <span>60 m</span></h2>
      <ChevronRight aria-hidden/>
    </Link>
    <div className="sr-board-body">
      <Link className="sr-best-local" to={'/races?distance=60&mode='+(run?'ghost':'solo')}>
        <strong>{run ? trainingTime(run.timeMs) : 'Solo starten'}</strong>
        <span>{run ? 'Dein Ghost auf diesem Gerät' : '60 m ohne Kontoeintrag'}</span>
      </Link>
      <Link className="sr-local-duel" to="/leaderboard?distance=60"><span>1v1 · 60 m prüfen</span><ChevronRight aria-hidden/></Link>
    </div>
    <Link className="sr-lights" to="/start?distance=60">
      <span className="sr-lamps" aria-hidden><i/><i/><i/></span>
      Reaktionsstart
    </Link>
  </section>;
}

function Standings({userId,distance,load,account,sessionSignal}:HomeProps & {distance:SprintDistance;load:BoardLoader;account:boolean}){
  const navigate = useNavigate();
  const records = '/leaderboard?tab=records&distance='+distance;
  function compare(rivalId?:string) {
    if (!account || !sessionSignal || !userId || !rivalId || rivalId===userId) return;
    return (event:React.MouseEvent<HTMLAnchorElement>)=>{
      if (event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const state = rankingSelection(sessionSignal,userId,distance,rivalId);
      if (!state) return;
      event.preventDefault();
      navigate(records,{state});
    };
  }
  // Keep the panel and its actions mounted, but never render a previous
  // distance's scores or error under the newly selected heading.
  const [result, setResult] = useState<{distance:SprintDistance; board:(ReturnType<typeof homeStandings> & {sharedTimeMs?:number})|null}>();
  const [attempt, retry] = useState(0);
  const board = result?.distance === distance ? result.board : undefined;
  const scores = board?.scores;
  useEffect(()=>{
    const controller=new AbortController();
    const update=createFinishRefresh(async()=>{
      const response = await load(userId,distance,controller.signal,sessionSignal);
      if(!controller.signal.aborted){
        setResult({distance,board:{...homeStandings(response,userId),sharedTimeMs:account ? response.sharedTimeMs : undefined}});
      }
    },()=>{ if(!controller.signal.aborted) setResult({distance, board:null}); });
    const read=()=>{ void update.refresh(true); };
    const close=subscribeVisibleRefresh(read,window,document);
    read();
    return ()=>{close();update.close();controller.abort();};
  },[userId,distance,attempt,load,sessionSignal,account]);
  const shared=board?.sharedTimeMs;
  const clock=boardClock(shared ? [...(scores??[]),{ms:shared}] : scores??[]);
  const ties=tiedTimes(account&&legacySprint60(60)&&scores?scores.map(s=>s.ms):[]);
  const mine=board?.mine;
  const candidate=board?.rival;
  const rival=candidate && scores && ties.has(candidate.ms) &&
    scores.some(s=>s.id!==candidate.id && s.id!==mine?.id && s.ms===candidate.ms) ? undefined : candidate;
  const delta=rival&&mine?mine.ms-rival.ms:0;
  const behind=rival&&ties.has(rival.ms)?' zurück':' bis #'+rival?.rank;
  const split=delta===0?'Gleichauf':boardMargin(Math.abs(delta))+(delta>0?behind:' vorn');
  return <section className="aero-glass sr-standings">
    <Link className="sr-board-title" to={account?records:'/leaderboard?distance='+distance+'&all=1'}
      state={!account && rival?{podium:{viewer:userId,distance,rival:rival.id}}:undefined}
      onClick={compare(rival?.id)}
      aria-label={rival?'Rangliste · '+distance+' m · Global · '+split+' · Mit '+rival.name+' vergleichen':undefined}>
      <h2><ChartNoAxesColumnIncreasing strokeWidth={4} aria-hidden />Rangliste <span>{distance} m · <em>Global</em>{rival&&<i className="sr-split">{split}</i>}</span></h2>
      {mine&&!scores?.some(s=>s.id===userId)&&<b>Du #{mine.rank}</b>}
      <ChevronRight aria-hidden />
    </Link>
    <div className="sr-board-body" aria-busy={board === undefined}>
      {scores && (scores.length || shared) ? <ol>{scores.map(entry => (
        <li key={entry.id}>
          <Link to={account?(entry.id===userId?'/profile':records):profilePath(entry.id)+'?distance='+distance}
            onClick={compare(mine ? entry.id : undefined)}
            className={entry.id===userId ? 'sr-me' : ''}>
            <BoardRank rank={entry.rank} tied={ties.has(entry.ms)} compact/>
            <span className="sr-racer" aria-hidden>
              {entry.id===userId ? <Runner userId={userId} head portraitBadge={account} className="soc-badge"/> : <Badge name={entry.name}/>}
            </span>
            <b>{entry.id===userId ? 'Du' : entry.name}</b>
            <strong>{clock(entry.ms,entry.id===userId||entry.id===rival?.id?Math.abs(delta):0)}</strong>
          </Link>
        </li>
      ))}{shared && <li>
        <Link to={records} className="sr-shared-time">
          <span className="sr-place" aria-hidden>=</span>
          <b>Zeitgleich</b>
          <strong>{clock(shared)}</strong>
        </Link>
      </li>}</ol> : board === null
        ? <button className="aero-button" onClick={()=>{setResult(undefined);retry(i=>i+1)}}>Rangliste neu laden</button>
        : <p role="status">{!scores ? 'Lade Rangliste …' : account ? 'Noch keine öffentliche 1v1-Zeit.' : 'Der erste Platz ist noch frei.'}</p>}
    </div>
    <Link className="sr-lights" to={'/start?distance='+distance}>
      <span className="sr-lamps" aria-hidden><i/><i/><i/></span>
      Reaktionsstart
    </Link>
  </section>;
}

function Dashboard(props: HomeProps) {
  const state = useSnapshot(props.userId);
  return <HomeView {...props} {...state} load={previewBoard}/>;
}

type AccountAlerts = Pick<RivalInbox,'requests'|'unread'|'plans'>;
function homeAlerts(counts?: AccountAlerts) {
  const {requests,unread,plans} = counts ?? {requests:0,unread:0,plans:0};
  const total = requests + unread + plans;
  if (requests && requests === total) return {total,to:'/rivals?tab=contacts&filter=requests',caption:'Zu Anfragen'};
  if (unread && unread === total) return {total,to:'/rivals?tab=contacts&open=inbox',caption:'Zur Chat-Lobby',state:{fromHome:true}};
  if (plans && plans === total) return {total,to:'/rivals?tab=calendar',caption:'Zu Terminen'};
  return {total,to:'/rivals',caption:'Zur Übersicht'};
}

export function HomeView({userId,name,sessionSignal,snapshot,failed,refresh,load,account=false,accountAlerts,selectSolo}:HomeProps & {
  snapshot?:Snapshot; failed:boolean; refresh:()=>void; load:BoardLoader; account?:boolean; accountAlerts?:AccountAlerts;
  selectSolo?:SelectSolo;
}) {
  const guest = account && !userId;
  const { profile, inbox } = guest ? {} : snapshot ?? {};
  const { search } = useLocation();
  const [{ distance, mode }, choose] = useState(() => sprintSelection(search));
  const localOnly = account && legacySprint60(distance);
  const race = 'distance='+distance+'&mode='+mode.id;
  useEffect(() => rememberSprint(race), [race]);
  const next = inbox?.next && (inbox.next.startUntil ?? inbox.next.time) > Date.now() ? inbox.next : null;
  const pending = !!userId && !snapshot && !failed;
  const nickname = name?.trim() || 'Runner';
  const unread = inbox?.rooms.reduce((count, room) => count + (room.muted ? 0 : room.unread), 0) ?? 0;
  const takeover = inbox?.notices?.[0];
  const notices = account && userId ? homeAlerts(sessionSignal?.aborted ? undefined : accountAlerts) : undefined;
  const alerts = notices?.total ?? (unread + (inbox?.invites.length ?? 0) + (inbox?.notices?.length ?? 0));
  const bell = notices?.to ?? '/rivals';
  const rivals = notices && !alerts ? '/rivals?tab=calendar' : bell;
  const best = profile?.records[distance];
  const balance = account ? profile?.duelsByDistance?.[distance] : profile?.dna;
  const speed = profile?.speeds ? profile.speeds[distance]
    : profile?.distance === distance ? profile.dna.speed : null;
  const last = profile?.recent.find(run => run.distance === distance && run.mode !== 'route' && !run.routeId);
  const map='/map?distance='+distance;
  const records = account ? '/leaderboard?tab=records&distance='+distance : '/leaderboard?distance='+distance+'&all=1';
  const dna = account ? '/dna?distance='+distance : userId ? profilePath(userId)+'?distance='+distance : '/runner';
  const cup = account && userId && !localOnly && !failed && !sessionSignal?.aborted &&
    profile && Number.isFinite(snapshot?.nowMs) ? monthCup(profile.recent,distance,snapshot.nowMs) : null;
  const target = cup && selectSolo && sessionSignal && mode.id==='solo'
    ? snapshot.training?.[distance] : undefined;
  const loadingTime = account && pending && !localOnly && mode.id==='solo' && !!selectSolo && !!sessionSignal;
  const title = mode.id!=='solo' ? 'Nächstes Rennen' : loadingTime ? 'Zeiten laden …' : cup?.today ? 'Heute im Ziel' : 'Dein Sprint';
  // History can arrive or refresh during a press. Never select a time
  // the runner didn't see at touch-down. Keyboard activation uses the label in focus.
  const pressed = useRef<{distance:SprintDistance; target?:number}>();
  const time = target ? trainingTime(target) : undefined;
  const personalTime = (ms:number) => account ? trainingTime(ms) : formatRaceTime(ms);
  return (
    <main className="sr-home" aria-busy={pending}>
      <div className="sr-stage">
        <header className="sr-head">
          <div className="sr-bar">
            <Link to={bell} state={notices?.state} className="aero-glass sr-icon" aria-label={alerts===1?'1 neue Meldung':alerts ? alerts + ' neue Meldungen' : 'Meldungen'}>
              <Bell aria-hidden />{alerts > 0 && <span>{Math.min(99,alerts)}</span>}
            </Link>
            <svg className="sr-orbit" aria-hidden viewBox="0 0 310 94">
              <g transform="translate(49 43) rotate(21)" fill="none" stroke="#bce9ff" strokeWidth=".92">
                <circle r="39" fill="#115fb455"/>
                {[12,25,34].map(w=><ellipse key={w} rx={w} ry="39"/>)}
                <path d="M-39 0H39M-36 -15Q0 -7 36 -15M-27 -28Q0 -20 27 -28M-36 15Q0 21 36 15M-27 28Q0 34 27 28"/>
              </g>
              <path d="M199 5C124 16 6 79 27 86Q49 93 117 67Q60 89 40 83C13 79 132 18 199 5" fill="#caff17"/>
              <path fill="#fff" d="M29 70 31 79 47 80 31 82 29 92 27 82 12 80 27 79Z"/>
            </svg>
            <Wordmark />
            <Link to={guest ? '/register' : userId ? '/rivals?tab=crew' : '/login'} className="aero-glass sr-icon"
              aria-label={guest ? 'Registrieren' : userId ? 'Crew finden' : 'Anmelden'}>
              <UserRoundPlus aria-hidden />
            </Link>
          </div>
          <div className="sr-greeting">
            <Link to={userId ? '/profile' : '/login'} className="sr-portrait" aria-label={userId ? 'Mein Profil' : 'Anmelden'}>
              <Runner userId={userId} portrait preparePortrait={account} />
            </Link>
            <div className="sr-welcome">
              <h1 aria-label={guest ? nickname : undefined} data-long={nickname.length > 10 || undefined}><i>Hey, </i>{nickname}!</h1>
              {profile ? <Level level={profile.level} xp={profile.xp}/> : <Link to={userId ? '/profile' : '/login'}>{userId ? 'Mein Profil' : 'Jetzt anmelden'} <ChevronRight size={16} aria-hidden /></Link>}
            </div>
            <Link to={account||userId?map:'/login?next='+encodeURIComponent(map)} className="sr-area" aria-label={profile?.city ? profile.city+', Duellkarte öffnen' : 'Duellkarte öffnen'}>
              <MapPin size={16} fill="#91efff" stroke="#075497" aria-hidden/><span>{profile?.city || 'Karte'}</span>
            </Link>
          </div>
        </header>
        {failed && <div role="alert" className="aero-glass sr-error">Daten nicht verfügbar. <button className="aero-button" onClick={refresh}>Erneut laden</button></div>}
        <div className="sr-panels">
          <section aria-label="Sprint" className="aero-glass sr-sprint" data-discipline={mode.id}>
            <SprintRail distance={distance} title={title} time={time}/>
            <div className="sr-event">
              <SprintNumber distance={distance}/>
              <span aria-hidden className="sr-discipline">{mode.name} <ChevronDown size={17} aria-hidden /></span>
              <select aria-label="Rennmodus" value={mode.id}
                onChange={event => choose({ distance, mode: disciplines.find(m => m.id === event.target.value) ?? mode })}>
                {disciplines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <div className="sr-action">
              <div role="group" aria-label="Sprintdistanz" className="sr-distances">
                {SPRINT_DISTANCES.map(m => {
                  // A saved personal time, never an opponent, a local-only
                  // Ghost or the public standings, earns the finish flag.
                  const record = userId && !failed && !sessionSignal?.aborted && !(account && legacySprint60(m))
                    ? profile?.records[m] : undefined;
                  const earned = record > 0 && Number.isFinite(record) && (!account || profile.recent.some(
                    run => run.distance===m && run.ms===record && !run.interrupted && !run.routeId &&
                      (run.mode==='duel' || run.mode==='ghost')));
                  return <button key={m} aria-label={m+' Meter'} aria-pressed={distance===m}
                    aria-description={earned ? 'Deine Bestzeit: '+personalTime(record) : undefined}
                    data-finished={earned || undefined}
                    onClick={() => choose({ distance: m, mode })}>{m}<small> m</small></button>;
                })}
              </div>
              {localOnly && mode.id==='live' ?
                <Link to="/leaderboard?distance=60" className="aero-cta">1v1 prüfen <ChevronsRight size={18} aria-hidden /></Link> :
                <Link to={target?'/races?mode=solo&distance='+distance:'/races?'+race}
                  className={target?'aero-cta sr-compare':loadingTime?'aero-cta sr-free':'aero-cta'}
                  aria-label={target?'Vergleichen mit deiner letzten gespeicherten Trainingszeit über '+distance+' m, '+time:undefined}
                  onPointerDown={event=>{
                    if(event.isPrimary)pressed.current={distance,target};
                  }}
                  onPointerCancel={()=>{pressed.current=undefined}}
                  onClick={event=>{
                    const from=pressed.current;
                    pressed.current=undefined;
                    if (target && (event.detail===0 || (from?.distance===distance && from.target===target))) {
                      selectSolo(event,distance,target);
                    }
                    letsRace(event);
                  }}>
                  {target ? <>Vergleichen <span aria-hidden>Zuletzt {time}</span></> :
                    loadingTime ? <>Freies Solo<span aria-hidden>Zeiten laden …</span></> :
                    <><Play size={16} fill="currentColor" aria-hidden /> Zum Rennen</>}
                  <ChevronsRight size={18} aria-hidden />
                </Link>}
            </div>
          </section>
          <Link className="aero-glass sr-tile sr-rivals" to={next ? eventPath(next) : rivals} state={next?undefined:notices?.state}
            data-art={pending && !account ? 'loading' : next?.privateDuel ? 'pair' : next ? 'crew' : takeover ? 'record' : 'rivals'} aria-busy={pending}>
            <h2>{next?.privateDuel?<LockKeyhole aria-hidden />:<Zap fill="currentColor" aria-hidden />}{next ? (next.privateDuel?'Privat 1v1':'Crew-Event') : takeover?'Rekord-Alarm':'Rivalen'}{next?.distance ? <span>{next.distance} m</span> : null}</h2>
            {!next && takeover && <Badge name={takeover.name}/>}
            <strong>{next ? next.title : takeover ? takeover.name : alerts ? (account && alerts>99?'99+':alerts)+' neu' : guest ? 'Duelle' : 'Deine Crew'}</strong>
            <p>{next ? planTime(next) : takeover ? km(takeover.distance)+' · '+noticeTime(takeover) : alerts ? notices?.caption ?? 'Zum Postfach' : guest ? 'Anmelden' : 'Duell planen'}
              {!next && !takeover && <ChevronRight aria-hidden />}
            </p>
          </Link>
          <Link className="aero-glass sr-tile sr-records"
            to={userId ? '/stats?distance='+distance : records}
            state={userId ? {fromHome:true} : undefined}>
            <h2>{userId && !best ? <><Timer aria-hidden />Deine Läufe</> :
              <><Crown fill="currentColor" aria-hidden />{userId ? 'Bestzeit' : 'Rekorde'}</>}</h2>
            <strong data-record={!!best}>{best ? personalTime(best) : distance+' m'}</strong>
            <p>{best ? distance+' m · Sprint' : userId ? 'Zum Verlauf' : 'Zur Rangliste'}
              {!best && <ChevronRight aria-hidden />}
            </p>
          </Link>
          {guest ? <Link replace className="aero-glass sr-tile sr-dna sr-demo" to={'/demo?distance='+distance+'&view=stadium'}
            state={{fromGuestHome:true}}>
            <h2>Stadion-Demo</h2>
            <span className="sr-demo-play" aria-hidden><Play fill="currentColor" /></span>
            <p>Ohne GPS</p>
            <strong>{distance} m<ChevronRight aria-hidden /></strong>
          </Link> : <Link className="aero-glass sr-tile sr-dna" to={dna}>
            <h2><Dna aria-hidden />Runner DNA
              {cup && <span className="sr-cup" data-earned={cup.earned || undefined}>
                <Trophy aria-hidden/><span className="sr-only">Monatspokal </span>
                {cup.days}/{cup.target}<span className="sr-only"> Lauftage</span>
              </span>}
            </h2>
            <p>{speed ? 'Top-Speed' : last ? 'Letzter Lauf' : userId ? 'Deine Form' : 'Dein Runner'}{' '}
              {userId && <span>{distance} m</span>}
            </p>
            <strong>{speed ? (speed*3.6).toFixed(1).replace('.',',')+' km/h'
              : last ? personalTime(last.ms) : userId ? 'Ansehen' : 'Erstellen'}
              {!speed && !last && <ChevronRight aria-hidden />}
            </strong>
            {balance && balance.duels>0 && <small><Crown size={13} aria-hidden />
              {account ? '1v1-Siege '+balance.wins+'/'+balance.duels : balance.wins+' von '+balance.duels+' gewonnen'}
            </small>}
          </Link>}
          <Link className="aero-glass sr-tile sr-routes" to="/routes">
            <h2><MapPin aria-hidden />Street Routes</h2>
            <strong>Strecken finden<ChevronRight aria-hidden /></strong>
          </Link>
          {localOnly ? <TrainingBoard userId={userId} sessionSignal={sessionSignal}/> :
            <Standings userId={userId} sessionSignal={sessionSignal} distance={distance} load={load} account={account}/>}
        </div>
      </div>
    </main>
  );
}

export default function Home(props: HomeProps) {
  return <Dashboard key={props.userId ?? 'guest'} {...props} />;
}
