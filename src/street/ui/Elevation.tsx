import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronDown, MountainSnow } from 'lucide-react';
import type { Point } from '../geometry';
import { loadTerrain, type Profile } from './terrain';
import './elevation.css';

const metres = (value: number) => Math.round(value).toLocaleString('de-DE')+' m';

function Plot({ profile }: { profile: Profile }) {
  const gradient = useId();
  const { heights, min, max, length, ascent, descent } = profile;
  const last = heights.length-1;
  const [index, select] = useState(0);
  const x = (i: number) => 6+308*i/last;
  const y = (height: number) => 53-80*(height-(max+min)/2)/Math.max(10,max-min);
  const line = heights.map((h,i) => x(i)+','+y(h)).join(' ');
  const point = metres(length*index/last)+' ab Start · Höhe ca. '+metres(heights[index]);
  return <div className="sr-height-chart">
    <dl>
      <div><dt>Anstieg</dt><dd>≈ {metres(ascent)}</dd></div>
      <div><dt>Abstieg</dt><dd>≈ {metres(descent)}</dd></div>
    </dl>
    <p>Start {metres(heights[0])} · Ziel {metres(heights[last])}<br />
      Tiefster Punkt {metres(min)} · Höchster Punkt {metres(max)}</p>
    <svg viewBox="0 0 320 108" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x2="0" y2="1">
          <stop stopColor="#49fbff" /><stop offset="1" stopColor="#008bff" stopOpacity=".14" />
        </linearGradient>
      </defs>
      <path d="M6 13H314M6 53H314M6 93H314" stroke="#96deff55" strokeDasharray="3 4" />
      <polygon points={'6,106 '+line+' 314,106'} fill={'url(#'+gradient+')'} />
      <polyline points={line} fill="none" stroke="var(--aero-lime)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d={'M'+x(index)+' 4V106'} stroke="white" />
      <circle cx={x(index)} cy={y(heights[index])} r="4" fill="#043a71" stroke="white" strokeWidth="2" />
    </svg>
    <input type="range" min="0" max={last} value={index} aria-label="Stelle auf der Strecke" aria-valuetext={point}
      onChange={event => select(Number(event.target.value))} />
    <output>{point}</output>
    <p>Geglättete Schätzung aus Geländedaten. Kleine Steigungen, Brücken und Tunnel können abweichen.</p>
    <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">Mapzen Terrain · Datenquellen</a>
  </div>;
}

type Props = { points: Point[]; sessionSignal?: AbortSignal };

function Lookup({ points, sessionSignal }: Props) {
  const [profile, show] = useState<Profile>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController>();
  useLayoutEffect(() => () => {
    request.current?.abort();
    request.current = undefined;
  }, []);
  function cancel() {
    request.current?.abort();
    request.current = undefined;
    setBusy(false);
  }
  async function load() {
    if (request.current || sessionSignal?.aborted) return;
    const controller = request.current = new AbortController();
    setBusy(true);
    setFailed(false);
    try {
      const data = await loadTerrain(points,controller.signal,sessionSignal);
      if (!controller.signal.aborted && !sessionSignal?.aborted) show(data);
    } catch {
      if (!controller.signal.aborted && !sessionSignal?.aborted) setFailed(true);
    } finally {
      if (request.current === controller) {
        request.current=undefined;
        if (!controller.signal.aborted) setBusy(false);
      }
    }
  }
  return <details className="aero-glass sr-height" onToggle={event => { if (!event.currentTarget.open) cancel(); }}>
    <summary><MountainSnow aria-hidden size={21} /> Höhenprofil <ChevronDown aria-hidden size={19} /></summary>
    {profile ? <Plot profile={profile} /> : <div>
      {points.length < 2 ? <p>Lege zuerst Start und Ziel fest.</p>
        : typeof createImageBitmap !== 'function' ? <p>Die Höhenvorschau ist auf diesem Gerät nicht verfügbar.</p>
        : <>
          <p>Beim Laden erhält Amazon Web Services deine IP-Adresse und bis zu acht Kartenkachel-IDs. Daraus lässt sich die ungefähre Lage auch privater Strecken ableiten. Die genauen Wegpunkte werden nicht an AWS gesendet.</p>
          <button type="button" className="aero-button" onClick={busy ? cancel : load}>{busy ? 'Laden abbrechen' : 'Höhen von AWS laden'}</button>
          {failed && <p role="status">Keine vollständigen Höhendaten. Prüfe Verbindung und Streckenlänge (50 m bis 50 km).</p>}
        </>}
    </div>}
  </details>;
}

export default function Elevation({ points, sessionSignal }: Props) {
  const expired = useSyncExternalStore(stop => {
    sessionSignal?.addEventListener('abort',stop);
    return () => sessionSignal?.removeEventListener('abort',stop);
  }, () => !!sessionSignal?.aborted, () => !!sessionSignal?.aborted);
  // Retire both the profile and its consent before rendering a new session,
  // even if the next user opens a route with exactly the same points.
  const [owner, bind] = useState({ sessionSignal, generation:0 });
  if (owner.sessionSignal !== sessionSignal) {
    bind({ sessionSignal, generation:owner.generation+1 });
    return null;
  }
  if (expired) return null;
  return <Lookup key={owner.generation+':'+JSON.stringify(points)} points={points} sessionSignal={sessionSignal} />;
}
