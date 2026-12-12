import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ChevronRight, ChevronsRight, Crown, Dna, MapPin, Medal, Play, Route, Trophy, UserRoundPlus, Zap } from 'lucide-react';
import { api } from '../api';
import Runner from '../motion/Runner';
import { createFinishRefresh } from '../../lib/finishRefresh';
import { formatRaceTime } from '../../lib/runnerHistory';
import { subscribeVisibleRefresh } from '../../lib/visibleRefresh';
import { SPRINT_DISTANCES } from '../../lib/sprintDistance';
import './home.css';

type HomeProps = { userId?: string; name?: string };
type Summary = {
  runs: { id: string; distance: number; ms: number; mode: string }[];
  leaders: { name: string; user_id: string; ms: number; distance: number }[];
};
type Inbox = {
  rooms: { name: string; unread: number; muted: boolean }[];
  invites: unknown[];
  notices?: {name:string,ms:number,distance:number,route?:string}[];
  next?: { room: string; title: string; distance: number | null; time: number };
};
type Profile = { level: number; xp: number; records: Partial<Record<number,number>> };
type Snapshot = { summary: Summary; profile?: Profile; inbox?: Inbox };


function useSnapshot(userId?: string) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    setFailed(false);
    const queue = createFinishRefresh(async () => {
      const [summary, profile, inbox]: [Summary, Profile?, Inbox?] = await Promise.all([
        api<Summary>('summary', {}, controller.signal),
        userId ? api<Profile>('social.profile', {}, controller.signal) : undefined,
        userId ? api<Inbox>('social.inbox', {}, controller.signal) : undefined,
      ]);
      if (live) {
        setSnapshot({ summary, profile, inbox });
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

function Wordmark() {
  return (
    <div className="sr-wordmark">
      <svg viewBox="0 0 280 90" aria-hidden>
        <g transform="translate(43,45) rotate(23)" stroke="#d7faff" fill="none" strokeOpacity=".7">
          <circle r="34" fill="#1466b258" />
          {[12,24,31].map(rx => <ellipse key={rx} rx={rx} ry="34" />)}
          <path d="M-34 0H34 M-30 -16Q0 -13 30 -16 M-30 16Q0 21 30 16 M-20 -27Q0 -23 20 -27 M-20 27Q0 33 20 27" />
        </g>
        <path fill="var(--aero-lime)" d="M146 17Q244 -8 237 17 Q236 21 224 27Q260 -4 146 17 M50 52Q-19 107 150 63Q-37 117 50 52" />
        <path fill="#d5ff3c" d="M236 0L238 12L249 14L238 18L232 30L231 18L221 15L232 12Z" />
      </svg>
      <img src="/runnit-metal-logo.svg" width={840} height={174} alt="RUNNIT" />
    </div>
  );
}

// This decorative route is deliberately schematic. Only the interactive map
// can show actual saved routes, distances or nearby location suggestions.
function RouteArt() {
  return (
    <svg className="sr-route-art" viewBox="0 0 220 130" aria-hidden preserveAspectRatio="xMidYMid slice">
      <defs>
        <pattern id="aero-streets" width="56" height="42" patternUnits="userSpaceOnUse" patternTransform="rotate(-27)">
          <rect width="56" height="42" fill="#07507f" />
          <path d="M0 0H56V42H0V0M14 0V42M42 0V42M0 22H56M14 11H42M30 22V42" stroke="#52b8e3" strokeWidth="1.5" />
          <path d="M16 24H28V40H16Z M44 2H54V20H44Z" fill="#14858e" />
        </pattern>
      </defs>
      <rect width="220" height="130" fill="url(#aero-streets)" />
      <path d="M-10 115C45 56 52 115 126 78S180 12 235 12" fill="none" stroke="#23bcf5" strokeWidth="14" />
      <g stroke="var(--aero-lime)" fill="#022d55" strokeWidth="4">
        <path d="M54 88L94 68L109 77L140 62L132 48L164 32" strokeLinejoin="round" fill="none" />
        <circle cx="54" cy="88" r="6" /><circle cx="164" cy="32" r="6" />
      </g>
    </svg>
  );
}

function Dashboard({ userId, name }: HomeProps) {
  const { snapshot, failed, refresh } = useSnapshot(userId);
  const { summary, profile, inbox } = snapshot ?? {};
  const [distance, setDistance] = useState<number>(100);
  const next = inbox?.next && inbox.next.time > Date.now() ? inbox.next : null;
  const unread = inbox?.rooms.reduce((count, room) => count + (room.muted ? 0 : room.unread), 0) ?? 0;
  const takeover = inbox?.notices?.[0]
  const alerts = unread + (inbox?.invites.length ?? 0) + (inbox?.notices?.length ?? 0);
  const leaders = summary?.leaders.filter(entry => entry.distance === 100).slice(0,3);
  const best = profile?.records[distance];
  const last = summary?.runs[0];
  return (
    <main className="sr-home">
      <div className="sr-stage">
        <header className="sr-head">
          <div className="sr-bar">
            <Link to="/rivals" className="aero-glass sr-icon" aria-label={alerts ? alerts + ' neue Meldungen' : 'Meldungen'}>
              <Bell aria-hidden />{alerts > 0 && <span>{Math.min(99,alerts)}</span>}
            </Link>
            <Wordmark />
            <Link to={userId ? '/rivals' : '/login'} className="aero-glass sr-icon" aria-label={userId ? 'Crew finden' : 'Anmelden'}>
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
          </div>
        </header>
        {failed && <div role="alert" className="aero-glass sr-error">Daten nicht verfügbar. <button className="aero-button" onClick={refresh}>Erneut laden</button></div>}
        <div className="sr-panels">
          <section aria-label="Sprint" className="aero-glass sr-sprint">
            <h2 className="aero-title">Dein nächster Sprint</h2>
            <div className="sr-chrome">{distance} <small>m</small></div>
            <div className="sr-action">
              <div role="group" aria-label="Sprintdistanz" className="sr-distances">
                {SPRINT_DISTANCES.map(m => <button key={m} aria-label={m+' Meter'} aria-pressed={distance===m}
                  onClick={() => setDistance(m)}>{m}</button>)}
              </div>
              <Link to={'/races?distance='+distance} className="aero-cta"><Play size={16} fill="currentColor" aria-hidden /> Zum Start <ChevronsRight size={18} aria-hidden /></Link>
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
            <Trophy aria-hidden className="sr-prize" />
          </Link>
          <Link className="aero-glass sr-tile sr-dna" to={userId ? '/community-profile/'+encodeURIComponent(userId) : '/runner'}>
            <h2><Dna aria-hidden />Runner DNA</h2>
            <div className="sr-runner">
              {userId ? <Runner userId={userId} /> : <img src="/assets/runnit-reference-runner.webp" alt="" />}
            </div>
            <p>{last ? 'Letzter Lauf' : 'Dein Runner'}</p>
            <strong>{last ? formatRaceTime(last.ms) : userId ? 'Zur Form' : 'Erstellen'}</strong>
          </Link>
          <Link className="aero-glass sr-tile sr-routes" to="/routes">
            <RouteArt />
            <h2><MapPin aria-hidden />Street Routes</h2>
            <strong><Route size={16} aria-hidden /> Strecken finden</strong>
          </Link>
          <section className="aero-glass sr-standings">
            <Link to="/leaderboard"><h2><Medal aria-hidden />Rangliste <span>· 100 m</span></h2><ChevronRight aria-hidden /></Link>
            {leaders?.length ? <ol>{leaders.map((entry,index) => (
              <li key={entry.user_id}>
                <Link to={'/community-profile/'+encodeURIComponent(entry.user_id)} className={entry.user_id===userId ? 'sr-me' : ''}>
                  <span>{index+1}</span><b>{entry.user_id===userId ? 'Du' : entry.name}</b>
                  <strong>{formatRaceTime(entry.ms)}</strong>
                </Link>
              </li>
            ))}</ol> : <p role="status">{failed ? 'Rangliste nicht verfügbar' : leaders ? 'Der erste Platz ist noch frei.' : 'Lade Rangliste …'}</p>}
          </section>
        </div>
      </div>
    </main>
  );
}

export default function Home(props: HomeProps) {
  return <Dashboard key={props.userId ?? 'guest'} {...props} />;
}
