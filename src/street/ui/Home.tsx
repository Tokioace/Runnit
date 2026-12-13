import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ChartNoAxesColumnIncreasing, ChevronRight, ChevronsRight, Crown, Dna, MapPin, Play, Route, UserRoundPlus, Zap } from 'lucide-react';
import { api } from '../api';
import Runner from '../motion/Runner';
import { createFinishRefresh } from '../../lib/finishRefresh';
import { formatRaceTime } from '../../lib/runnerHistory';
import { subscribeVisibleRefresh } from '../../lib/visibleRefresh';
import { SPRINT_DISTANCES } from '../../lib/sprintDistance';
import './home.css';

type HomeProps = { userId?: string; name?: string };
type Summary = {
  leaders: { name: string; user_id: string; ms: number; distance: number }[];
};
type Inbox = {
  rooms: { name: string; unread: number; muted: boolean }[];
  invites: unknown[];
  notices?: {name:string,ms:number,distance:number,route?:string}[];
  next?: { room: string; title: string; distance: number | null; time: number };
};
type Profile = {
  city: string; level: number; xp: number; records: Partial<Record<number,number>>;
  distance: number; dna: {speed: number | null; wins: number; duels: number};
  recent: {ms:number; distance:number}[];
};
type Board = {scores: {id:string; name:string; ms:number; rank:number}[]};
type Snapshot = { profile?: Profile; inbox?: Inbox };


function useSnapshot(userId?: string) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    setFailed(false);
    const queue = createFinishRefresh(async () => {
      const [profile, inbox]: [Profile?, Inbox?] = await Promise.all([
        userId ? api<Profile>('social.profile', {}, controller.signal) : undefined,
        userId ? api<Inbox>('social.inbox', {}, controller.signal) : undefined,
      ]);
      if (live) {
        setSnapshot({ profile, inbox });
        setFailed(false);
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
    return () => { live = false; queue.close(); close(); controller.abort(); };
  }, [userId, attempt]);
  return { snapshot, failed, refresh: () => retry(previous => previous + 1) };
}

export function Wordmark() {
  return (
    <div className="sr-wordmark">
      <svg viewBox="0 0 280 90" aria-hidden>
        <g transform="translate(43,44) rotate(23)" stroke="#d7faff" fill="none" strokeOpacity=".78">
          <circle r="34" fill="#1466b258" />
          {[12,24,31].map(rx => <ellipse key={rx} rx={rx} ry="34" />)}
          <path d="M-34 0H34 M-30 -16Q0 -13 30 -16 M-30 16Q0 21 30 16 M-20 -27Q0 -23 20 -27 M-20 27Q0 33 20 27" />
        </g>
        <g fill="#d3ff29">
          <path d="M62 42Q237 -18 241 11L239 15Q235 -10 62 42 M43 56Q-22 107 142 64Q-35 121 43 56" />
          <path d="M241 0L242 10L255 12L243 16L236 30L236 17L225 15L236 10Z" />
        </g>
      </svg>
      <img src="/runnit-metal-logo.svg" width={840} height={174} alt="RUNNIT" />
      <span>Run · Race · Compete</span>
    </div>
  );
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

function RecordCup() {
  const uid=useId();
  const metal='url(#'+uid+')';
  return <svg className="sr-prize" viewBox="0 0 108 88" aria-hidden>
    <defs>
      <linearGradient id={uid}>
        <stop stopColor="white"/><stop offset=".2" stopColor="#5a90be"/><stop offset=".33" stopColor="#e2f5ff"/>
        <stop offset=".46" stopColor="white"/><stop offset=".59" stopColor="#275a85"/><stop offset=".86" stopColor="#b4e8ff"/><stop offset="1" stopColor="#46668c"/>
      </linearGradient>
      <g id={uid+'branch'} fill={metal}>
        <path d="M50 74Q9 60 16 24Q12 60 50 74" stroke="#dffbff"/>
        {Array.from({length:8},(_,i)=><path key={i} transform={'rotate('+(i*11-53)+' 53 35)'} d="M15 37Q6 35 5 25Q11 28 15 37M16 37Q16 28 24 24Q22 32 16 37"/>)}
        <path d="M36 17Q18 14 37 40L42 42L40 37Q25 17 36 21Z" stroke="#d2f3ff"/>
      </g>
    </defs>
    <use href={'#'+uid+'branch'} /><use href={'#'+uid+'branch'} transform="translate(108) scale(-1 1)"/>
    <path d="M34 12H74Q72 40 58 47L57 54L67 61H41L51 54L50 47Q37 42 34 12Z" fill={metal} stroke="white"/>
    <ellipse cx="54" cy="12" rx="20" ry="3" fill="#376496" stroke="white" strokeWidth="2"/>
    <path fill={metal} d="M38 61H70L73 68H35Z"/><path fill="#123359" d="M35 68H73L80 74H28Z"/>
    <path d="M40 1L42 11L53 13L42 15L40 26L38 15L27 13L38 11Z" fill="white"/>
  </svg>;
}

function SprintShoe(){
  const id=useId();
  const paint=(name:string)=>'url(#'+id+name+')';
  return <svg className="sr-shoe" viewBox="0 0 270 150" preserveAspectRatio="xMaxYMid slice" aria-hidden>
    <defs>
      <linearGradient id={id+'plate'} x1="0" y1=".1" x2=".28" y2="1">
        <stop stopColor="#0c294d"/><stop offset=".18" stopColor="#67b6eb"/><stop offset=".42" stopColor="white"/>
        <stop offset=".55" stopColor="#beddf2"/><stop offset=".76" stopColor="#4083b5"/><stop offset="1" stopColor="#063253"/>
      </linearGradient>
      <linearGradient id={id+'fabric'} x1=".15" y1="0" x2=".8" y2=".6">
        <stop stopColor="#2b729c"/><stop offset=".35" stopColor="#011833"/><stop offset=".68" stopColor="#1f628c"/><stop offset=".84" stopColor="#5bacd4"/><stop offset="1" stopColor="#041936"/>
      </linearGradient>
      <linearGradient id={id+'streak'}>
        <stop stopColor="#a4fcff" stopOpacity="0"/><stop offset=".8" stopColor="#98fcff"/><stop offset="1" stopColor="#fff"/>
      </linearGradient>
      <pattern id={id+'mesh'} width="3" height="3" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r=".7" fill="#001435"/>
      </pattern>
    </defs>
    <g fill={paint('streak')}>
      <path d="M56 126L258 38L264 40ZM1 114L198 39L173 51ZM63 132L278 71V78Z" opacity=".56"/>
      <path d="M41 109L270 14V19ZM2 140L272 87V91Z"/>
    </g>
    <g transform="rotate(-16 150 102)">
      <path d="M151 64L210 -30H270Q232 22 196 70L171 85Z" fill={paint('fabric')}/>
      <path d="M163 61L217 -22H238Q199 13 182 68Z" fill={paint('plate')}/>
      <path d="M183 66L227 -15L206 39L249 1L196 75Z" fill="#072240"/>
      <path d="M152 72L167 43L201 62L192 82Z" fill="#b8e4fa"/>
      <path d="M156 58L197 74M159 51L201 67" stroke="#226697" strokeWidth="3" />
      <path d="M62 105C71 92 87 100 105 93L146 61L146 49Q157 50 168 67Q185 84 198 65Q208 58 211 74L219 101L207 119L84 123L62 116Z" fill={paint('plate')} stroke="#a9efff"/>
      <path d="M64 106L104 94L140 69Q184 89 204 67L216 101L201 110L100 117Z" fill={paint('fabric')}/>
      <path d="M75 101L103 96L140 78L178 104L92 116Z" fill={paint('mesh')}/>
      <path d="M63 107Q76 101 93 107L119 115H63ZM106 110L154 81L135 113L123 113L134 95ZM166 79L179 94L208 72L195 99L170 108L180 99Z" fill={paint('plate')}/>
      <path d="M100 97L139 66L146 68L118 96Z" fill="#03203a"/>
      <path d="M108 92L123 96M115 86L128 91M122 80L134 86M129 75L139 82M136 69L146 76" stroke="#e8faff" strokeWidth="3" strokeLinecap="round"/>
      <path d="M152 87L182 82L155 96L169 92L134 109L152 95L140 98Z" fill="#cdff14"/>
      <path d="M56 107Q108 120 152 108Q194 98 220 87L224 96L217 115L171 117Q151 128 94 124Q48 120 56 107Z" fill="#effaff"/>
      <path d="M57 110Q91 123 133 116L145 119L190 102L223 97L219 111L177 117L146 124H83Q55 122 57 110Z" fill={paint('plate')}/>
      <path d="M66 119Q108 127 157 118L183 112L218 107L217 115L165 121Q130 133 74 124Z" fill="#002044"/>
      <path d="M170 112L185 105L200 104L194 109Z" fill="#00eaff"/>
      <path d="M83 125L100 127M110 128L129 128M193 119L210 116" stroke="#baff0b" strokeWidth="4"/>
    </g>
    <path d="M20 149L270 93V97Z" fill={paint('streak')}/>
    <path d="M75 145L267 119V122Z" fill="#ccff2a"/>
  </svg>;
}

function Standings({userId,distance}:{userId?:string;distance:number}){
  const [scores, setScores] = useState<Board['scores']>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const update=createFinishRefresh(async()=>{
      const rows=userId
        ? (await api<Board>('social.board',{distance,scope:'global',season:false},controller.signal)).scores
        : (await api<Summary>('summary',{},controller.signal)).leaders.map((row,_,all)=>({
          name:row.name,ms:row.ms,id:row.user_id,rank:all.findIndex(s=>s.ms===row.ms)+1
        }));
      if(!controller.signal.aborted){ setScores(rows.slice(0,3)); setFailed(false); }
    },()=>{ if(!controller.signal.aborted){ setFailed(true);setScores(undefined); } });
    const read=()=>{ void update.refresh(true); };
    const close=subscribeVisibleRefresh(read,window,document);
    read();
    return ()=>{close();update.close();controller.abort();};
  },[userId,distance,attempt]);
  return <section className="aero-glass sr-standings">
    <SprintShoe/>
    <Link to="/leaderboard"><h2><ChartNoAxesColumnIncreasing strokeWidth={4} aria-hidden />Rangliste <span>· {distance} m · Global</span></h2><ChevronRight aria-hidden /></Link>
    {scores?.length ? <ol>{scores.map(entry => (
      <li key={entry.id}>
        <Link to={'/community-profile/'+encodeURIComponent(entry.id)} className={entry.id===userId ? 'sr-me' : ''}>
          <span>{entry.rank}</span><b>{entry.id===userId ? 'Du' : entry.name}</b>
          <strong>{formatRaceTime(entry.ms)}</strong>
        </Link>
      </li>
    ))}</ol> : failed
      ? <button className="aero-button" onClick={()=>retry(i=>i+1)}>Rangliste neu laden</button>
      : <p role="status">{scores ? 'Der erste Platz ist noch frei.' : 'Lade Rangliste …'}</p>}
    {scores?.length===0 && userId && <Link className="sr-first" to={'/map?distance='+distance}>Zum Duell <ChevronsRight size={17} aria-hidden /></Link>}
  </section>;
}

function Dashboard({ userId, name }: HomeProps) {
  const { snapshot, failed, refresh } = useSnapshot(userId);
  const { profile, inbox } = snapshot ?? {};
  const [distance, setDistance] = useState<number>(100);
  const next = inbox?.next && inbox.next.time > Date.now() ? inbox.next : null;
  const unread = inbox?.rooms.reduce((count, room) => count + (room.muted ? 0 : room.unread), 0) ?? 0;
  const takeover = inbox?.notices?.[0];
  const alerts = unread + (inbox?.invites.length ?? 0) + (inbox?.notices?.length ?? 0);
  const best = profile?.records[distance];
  const speed = profile?.dna?.speed;
  const last = profile?.recent?.[0];
  const rankingDistance=userId?distance:100;
  const map='/map?distance='+distance;
  return (
    <main className="sr-home">
      <div className="sr-stage">
        <header className="sr-head">
          <div className="sr-bar">
            <Link to="/rivals" className="aero-glass sr-icon" aria-label={alerts ? alerts + ' neue Meldungen' : 'Meldungen'}>
              <Bell aria-hidden />{alerts > 0 && <span>{Math.min(99,alerts)}</span>}
            </Link>
            <Wordmark />
            <Link to={userId ? '/rivals?tab=crew' : '/login'} className="aero-glass sr-icon" aria-label={userId ? 'Crew finden' : 'Anmelden'}>
              <UserRoundPlus aria-hidden />
            </Link>
          </div>
          <div className="sr-greeting">
            <Link to={userId ? '/profile' : '/login'} className="sr-portrait" aria-label={userId ? 'Mein Profil' : 'Anmelden'}>
              {userId ? <Runner userId={userId} portrait /> : <img src="/runnit-profile-avatar.avif" alt="" />}
            </Link>
            <div className="sr-welcome">
              <h1>Hey, {name?.trim() || 'Runner'}!</h1>
              {profile ? <>
                <span>Level {profile.level} · {profile.xp} XP</span>
                <progress aria-label="Fortschritt zum nächsten Level" value={profile.xp % 100} max="100" />
              </> : <Link to={userId ? '/profile' : '/login'}>{userId ? 'Mein Profil' : 'Jetzt anmelden'} <ChevronRight size={16} aria-hidden /></Link>}
            </div>
            <Link to={userId?map:'/login?next='+encodeURIComponent(map)} className="sr-area" aria-label="Duellkarte öffnen">
              <MapPin size={16} fill="#91efff" stroke="#075497" aria-hidden/><span>{profile?.city || 'Karte'}</span>
            </Link>
          </div>
        </header>
        {failed && <div role="alert" className="aero-glass sr-error">Daten nicht verfügbar. <button className="aero-button" onClick={refresh}>Erneut laden</button></div>}
        <div className="sr-panels">
          <section aria-label="Sprint" className="aero-glass sr-sprint">
            <h2 className="aero-title">Nächster Sprint</h2>
            <SprintNumber distance={distance}/>
            <div className="sr-action">
              <div role="group" aria-label="Sprintdistanz" className="sr-distances">
                {SPRINT_DISTANCES.map(m => <button key={m} aria-label={m+' Meter'} aria-pressed={distance===m}
                  onClick={() => setDistance(m)}>{m}</button>)}
              </div>
              <Link to={'/races?distance='+distance} className="aero-cta"><Play size={16} fill="currentColor" aria-hidden /> Zum Rennen <ChevronsRight size={18} aria-hidden /></Link>
            </div>
          </section>
          <Link className="aero-glass sr-tile sr-rivals" to={next ? '/rivals?room='+encodeURIComponent(next.room) : '/rivals'}>
            <h2><Zap fill="currentColor" aria-hidden />{next ? 'Nächstes Rennen' : takeover?'Rekord geknackt':'Rivalen'}</h2>
            <strong>{next ? next.title : takeover ? takeover.name : alerts ? alerts+' neu' : 'Deine Crew'}</strong>
            <p>{next ? new Date(next.time).toLocaleString('de-DE',{ day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) : takeover ? Math.round(takeover.distance)+' m · '+formatRaceTime(takeover.ms) : alerts ? 'Meldungen lesen' : 'Duell vereinbaren'}</p>
            <ChevronRight aria-hidden />
          </Link>
          <Link className="aero-glass sr-tile sr-records" to={userId ? '/stats' : '/leaderboard'}>
            <h2><Crown fill="currentColor" aria-hidden />{userId ? 'Bestzeit' : 'Rekorde'}</h2>
            <strong>{best ? formatRaceTime(best) : distance+' m'}</strong>
            <p>{best ? distance+' m · Sprint' : userId ? 'Zeit aufstellen' : 'Zur Rangliste'}</p>
            <RecordCup />
          </Link>
          <Link className="aero-glass sr-tile sr-dna" to={userId ? '/community-profile/'+encodeURIComponent(userId) : '/runner'}>
            <h2><Dna aria-hidden />Runner DNA</h2>
            <div className="sr-runner">
              {userId ? <Runner userId={userId} /> : <img src="/assets/runnit-reference-runner.webp" alt="" />}
            </div>
            {speed && profile ? <>
              <p>Top-Speed<br/>{profile.distance} m</p>
              <strong>{(speed*3.6).toFixed(1).replace('.',',')} km/h</strong>
            </> : <>
              <p>{last ? 'Letzter Lauf' : userId ? 'Deine Form' : 'Dein Runner'}</p>
              <strong>{last ? formatRaceTime(last.ms) : userId ? 'Ansehen' : 'Erstellen'}</strong>
            </>}
            {profile && profile.dna.duels>0 && <small>{profile.dna.wins} / {profile.dna.duels} gewonnen</small>}
          </Link>
          <Link className="aero-glass sr-tile sr-routes" to="/routes">
            <h2><MapPin aria-hidden />Street Routes</h2>
            <strong><Route size={16} aria-hidden /> Strecken finden</strong>
          </Link>
          <Standings key={rankingDistance} userId={userId} distance={rankingDistance}/>
        </div>
      </div>
    </main>
  );
}

export default function Home(props: HomeProps) {
  return <Dashboard key={props.userId ?? 'guest'} {...props} />;
}
