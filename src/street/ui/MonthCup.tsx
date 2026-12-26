import { useId } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, Trophy } from 'lucide-react';
import { monthCup } from '../../lib/monthCup';
import { formatRaceTime } from '../../lib/runnerHistory';
import type { SprintDistance } from '../../lib/sprintDistance';
import './monthCup.css';

const monthLabel = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });

// The three inset facets fill from the foot of the cup. Their matching
// date markers below convey the same progress without relying on colour.
function Cup({days}: {days: number}) {
  const id = useId();
  const metal = 'url(#' + id + '-metal)';
  return <svg className="mc-trophy" aria-hidden="true" viewBox="0 0 100 100">
    <defs>
      <linearGradient id={id+'-metal'}>
        <stop stopColor="#88cdf6"/><stop offset=".26" stopColor="white"/>
        <stop offset=".47" stopColor="#92dfff"/><stop offset=".62" stopColor="#4276aa"/>
        <stop offset=".84" stopColor="white"/><stop offset="1" stopColor="#73dcff"/>
      </linearGradient>
      <linearGradient id={id+'-light'} x2=".24" y2="1">
        <stop stopColor="#fff"/><stop offset=".3" stopColor="#e9ff70"/>
        <stop offset=".65" stopColor="#a3e800"/><stop offset="1" stopColor="#68c91a"/>
      </linearGradient>
    </defs>
    <ellipse cx="50" cy="85" rx="43" ry="7" stroke="#90fbff" fill="#004082" />
    <path d="M22 22H7Q11 53 36 52M78 22H93Q89 53 64 52" fill="none" stroke={metal} strokeWidth="6"/>
    <path d="M43 58Q48 71 32 75L29 83Q50 88 71 83L68 75Q52 71 57 58" fill={metal}/>
    <path d="M21 13H79Q77 57 50 65Q23 57 21 13" fill={metal} stroke="#fff"/>
    {['M35 46H65Q58 57 50 59Q42 57 35 46','M29 33H71L66 43H34Z','M26 20H74L72 30H28Z']
      .map((d,i)=><path key={d} d={d} fill={days>i?'url(#'+id+'-light)':'#074f91'} stroke="#154570"/>)}
    <path d="M26 13Q28 40 44 55L39 13Z" fill="#fff" opacity=".34"/>
    <path d="M34 79H66" stroke="#063361" strokeWidth="3" strokeLinecap="round"/>
    <path d="M78 0L81 11L93 14L81 17L78 28L75 17L63 14L75 11Z" fill="#fff"/>
  </svg>;
}

type Props = { recent: Parameters<typeof monthCup>[0]; distance: SprintDistance; nowMs: number };

export default function MonthCup({recent, distance, nowMs}: Props) {
  const cup = monthCup(recent, distance, nowMs);
  if (!Number.isFinite(cup.month)) return null;
  const hint = cup.earned ? 'Dein Pokal! Schau dir deine Zeiten an.' :
    !cup.possible ? 'Am 1. startet die nächste Runde.' :
    cup.today ? 'Heute geschafft. Zeit für eine Pause.' :
    cup.days === 0 ? 'Lauf an drei Tagen. Jedes Tempo zählt.' :
    cup.days === 1 ? 'Zwei weitere Lauftage bis zum Pokal.' : 'Noch ein Lauftag bis zum Pokal.';
  return <details className="aero-glass month-cup" data-earned={cup.earned || undefined}>
    <summary>
      <Cup days={cup.days}/>
      <span className="mc-info">
        <span className="mc-season">{monthLabel.format(cup.month)} · {distance} m</span>
        <strong>Monatspokal</strong>
        <span className="mc-track">
          <span aria-hidden="true">{[0,1,2].map(i=><i key={i} data-lit={i<cup.days || undefined}/>)}</span>
          <b>{cup.days} von {cup.target} Tagen</b>
        </span>
        <span className="mc-hint">{hint}</span>
      </span>
      <ChevronDown className="mc-chevron" aria-hidden size={20}/>
    </summary>
    <div className="mc-story">
      <p>Für den Pokal zählen drei verschiedene Tage mit einem gespeicherten Training oder 1v1 über {distance} m. Du bestimmst das Tempo.</p>
      {!!cup.dates.length && <p><b>Pokaltage</b> {cup.dates.map(day=>day+'.').join(' · ')}</p>}
      {cup.best !== null && <p><b>Monatsbestzeit</b> {formatRaceTime(cup.best)}</p>}
      {cup.previous.length > 0 && <>
        <h3>Deine Pokale · {distance} m</h3>
        <ul>{cup.previous.map(p=><li key={p.month}>
          <Trophy size={18} aria-hidden/><span>{monthLabel.format(p.month)}</span>
          <b>{formatRaceTime(p.best)}</b>
        </li>)}</ul>
      </>}
      <p className="mc-scope">Nur geladene Läufe · Ortszeit dieses Geräts</p>
      {cup.today || cup.earned || !cup.possible
        ? <Link className="aero-button" to={'/stats?distance='+distance}>Meine Läufe · {distance} m<ChevronRight size={17} aria-hidden/></Link>
        : <Link className="aero-button" to={'/races?distance='+distance+'&mode=solo'}>Solo wählen · {distance} m<ChevronRight size={17} aria-hidden/></Link>}
    </div>
  </details>;
}
