import type { DuelRematch } from '../hooks/useDuelRematch';
import AccountCrews from './AccountCrews';
import AccountCalendar from './AccountCalendar';
import AccountPlans from './AccountPlans';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, Crown, History, MapPinned, RefreshCw, Swords, UsersRound } from 'lucide-react';
import { useRunnerHistory } from '../hooks/useRunnerHistory';
import { summarizeRivals } from '../lib/competition';
import { duelComparison } from '../lib/raceTimeDisplay';
import { isRecordedBy, type RaceHistoryItem } from '../lib/runnerHistory';
import { duelMapEntry, isRecordedDistance, isSprintDistance, RECORDED_DISTANCES, type RecordedDistance } from '../lib/sprintDistance';
import AccountContacts from './AccountContacts';
import RaceCrest from '../street/ui/RaceCrest';
import '../street/ui/aero.css';
import '../street/social/social.css';
import '../styles/accountRivals.css';

type Props = {userId:string; sessionSignal?:AbortSignal; rematch?:DuelRematch};
type Filter = RecordedDistance | 'Alle';
const date = new Intl.DateTimeFormat('de-DE', {day:'2-digit', month:'2-digit', year:'numeric'});

export function rivalDestinations(filter:Filter) {
  const active = isSprintDistance(filter);
  const suffix = active ? '&distance='+filter : '';
  return {
    records: '/leaderboard?tab=records'+suffix,
    map: active ? duelMapEntry(filter,true) : '/map',
    // The list still shows every open duel. Only the creation form uses the preset.
    list: '/map?view=list'+suffix,
  };
}

export default function AccountRivals({userId, sessionSignal, rematch}:Props) {
  const [query] = useSearchParams();
  const expired = useSyncExternalStore(stop => {
    sessionSignal?.addEventListener('abort', stop);
    return () => sessionSignal?.removeEventListener('abort', stop);
  }, () => !!sessionSignal?.aborted, () => !!sessionSignal?.aborted);
  if (!userId || expired) return <main className="aero-page">
    <p role="status">Bitte melde dich erneut an.</p>
    <Link className="aero-button" to="/home">Zurück zu Home</Link>
  </main>;
  if (sessionSignal && query.get('tab')==='crew') {
    return <AccountCrews key={userId} userId={userId} session={sessionSignal}/>;
  }
  if (sessionSignal && query.get('tab')==='calendar') {
    return <AccountCalendar key={userId} userId={userId} session={sessionSignal}/>;
  }
  if (sessionSignal && query.get('tab')==='contacts') {
    if(query.get('plan')==='1' && rematch?.session===sessionSignal && rematch.userId===userId &&
       isSprintDistance(rematch.distance) && rematch.peer.id!==userId && rematch.peer.state==='accepted' && rematch.peer.version) {
      return <AccountPlans key={rematch.peer.version} userId={userId} session={sessionSignal}
        peer={rematch.peer} initialDistance={rematch.distance}/>;
    }
    return <AccountContacts key={userId} userId={userId} session={sessionSignal}/>;
  }
  return <RivalHistory key={userId} userId={userId} sessionSignal={sessionSignal}/>;
}

function RivalHistory({userId,sessionSignal}:Props) {
  const {races, now, loading, error, refresh} = useRunnerHistory(userId, false, sessionSignal);
  const [filter, select] = useState<Filter>('Alle');
  const links = rivalDestinations(filter);
  const confirmed = useMemo(() => {
    const paired = races.filter(race =>
      race.completed && !race.archivedPersonal && race.outcome !== 'pending' &&
      race.opponentUserId && race.opponentUserId !== userId && race.opponentTimeMs !== null &&
      isRecordedDistance(race.distanceM) && isRecordedBy(race.occurredAt, now.getTime())
    );
    // History arrives newest first. A distance filter must never resurrect
    // an old nickname if the latest paired result no longer supplies one.
    const names = new Map<string,string>();
    return paired.map(race => {
      const id = race.opponentUserId!;
      if (!names.has(id)) names.set(id, race.opponentName && race.opponentName !== id ? race.opponentName : 'Anonym');
      return {...race, opponentName:names.get(id)};
    });
  }, [races, now, userId]);
  const filtered = filter === 'Alle' ? confirmed : confirmed.filter(race => race.distanceM === filter);
  const rivals = summarizeRivals(filtered);
  const hasArchive = filter === 75 || confirmed.some(race => race.distanceM === 75);

  return <main className="aero-page soc-scene soc-rivals account-rivals">
    <div className="aero-wrap soc">
      <header className="soc-head">
        <Link to="/home" aria-label="Zurück zu Home" className="aero-glass"><ArrowLeft/></Link>
        <div>
          <h1 className="aero-title">Rivals</h1>
          <div className="soc-caption">
            <Link to="/rivals?tab=contacts"><UsersRound size={19} aria-hidden/>Kontakte</Link>
            <Link to="/stats"><History size={19} aria-hidden/>Verlauf</Link>
            <Link to={links.records}><Crown size={19} aria-hidden/>Rekorde</Link>
          </div>
        </div>
      </header>
      <div className="soc-tabs aero-glass" role="group" aria-label="Bilanz nach Distanz">
        <button aria-pressed={filter==='Alle'} onClick={()=>select('Alle')}>Alle</button>
        {RECORDED_DISTANCES.map(m => (m!==75 || hasArchive) &&
          <button key={m} aria-pressed={filter===m} onClick={()=>select(m)}>{m} m{m===75&&<span aria-label="Archiv">*</span>}</button>)}
      </div>
      <div className="soc-tools soc-pair">
        <Link to={links.list} className="aero-cta"><Swords size={19} aria-hidden/>Offene Duelle</Link>
        <Link to={links.map} className="aero-button"><MapPinned size={19} aria-hidden/>Zur Karte</Link>
      </div>
      {loading ? <p role="status">Duellbilanz wird geladen …</p> :
        error ? <div role="alert"><p>{error}</p>
          <button className="aero-button" onClick={refresh}><RefreshCw size={18} aria-hidden/>Erneut laden</button>
        </div> :
        <section className="aero-glass">
          <h2>{filter===75?'Archiv · 75 m':'Deine Duellbilanz'}</h2>
          {!rivals.length ? <p role="status">{filter==='Alle'
            ? 'Nach deinem ersten bestätigten 1v1 siehst du hier eure Zeiten und Bilanz.'
            : 'Keine bestätigten Duelle über '+filter+' m im geladenen Verlauf.'}</p> :
            <Matchups key={filter} rivals={rivals} races={filtered}/>}
          {!!rivals.length && <p className="ar-note">Nur bestätigte Duelle aus den letzten 150 Verlaufseinträgen.{hasArchive&&' * 75 m im Archiv.'}</p>}
        </section>}
    </div>
  </main>;
}

function Matchups({rivals, races}:{rivals:ReturnType<typeof summarizeRivals>; races:RaceHistoryItem[]}) {
  const [expanded, expand] = useState<string|null>(rivals[0].userId);
  return <ul>
    {rivals.map(rival => {
      const open = expanded === rival.userId;
      return <li key={rival.userId}>
        <button className="ar-opponent" aria-expanded={open} onClick={()=>expand(open ? null : rival.userId)}>
          <RaceCrest name={rival.name}/>
          <span><bdi>{rival.name}</bdi>
            <small>{rival.duels} {rival.duels===1?'Duell':'Duelle'} · {rival.ties} Remis</small>
          </span>
          <span className="ar-score"><strong>{rival.wins} : {rival.losses}</strong><small>Siege : Niederlagen</small></span>
          <ChevronDown size={18} aria-hidden/>
        </button>
        {open && <ol>{races.filter(r=>r.opponentUserId===rival.userId).map(race=>{
          const {mine,rival:theirs,gap}=duelComparison(race.timeMs,race.opponentTimeMs!);
          const outcome = race.outcome==='won'?'Sieg':race.outcome==='lost'?'Niederlage':'Remis';
          return <li key={race.id} className="ar-duel" data-outcome={race.outcome}>
            <div><time dateTime={race.occurredAt}>{date.format(Date.parse(race.occurredAt))}</time>
              <span>{race.distanceM} m{race.distanceM===75?' · Archiv':''}</span></div>
            <div><strong>Du · {mine}</strong><strong>Gegenzeit · {theirs}</strong></div>
            <b>{outcome}{gap && ' · '+gap}</b>
          </li>;
        })}</ol>}
      </li>;
    })}
  </ul>;
}
