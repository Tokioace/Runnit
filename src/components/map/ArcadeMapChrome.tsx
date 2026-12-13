import { ArrowLeft, Check, ChevronRight, Flag, Footprints, List, Map as MapIcon, MapPin, Swords, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { mapHeadingForCamera, type MapCameraScope } from '../../lib/mapHeadingScope';
import OpenEventCountdown from './OpenEventCountdown';

const street = import.meta.env.MODE === 'street';

export type ArcadeMapView = 'map' | 'list';
export type ArcadeMapEntry = {
  id: string;
  hostUsername: string;
  distanceMeters: number;
  distanceAwayMeters: number | null;
  isOwn: boolean;
  joinBlocked?: boolean;
  isDemo: boolean;
  expiresAt?: string;
};
type Props = {
  view: ArcadeMapView;
  onViewChange: (next: ArcadeMapView) => void;
  cityName: string | null;
  hasGps: boolean;
  lastPosition?: boolean;
  awaitingGps?: boolean;
  camera: MapCameraScope;
  entries: readonly ArcadeMapEntry[];
  selectedId: string | null;
  onJoin: (id: string) => void;
  onCancel: (id: string) => void;
  loading: boolean;
  live?: boolean;
};
function distanceLabel(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters) || meters < 0) return 'Abstand nicht verfügbar';
  if (meters >= 1000) return (meters / 1000).toFixed(1).replace('.', ',') + ' km entfernt';
  return Math.round(meters) + ' m entfernt';
}
function ArcadeRunCard({ entry, onJoin, onCancel, selected = false, variant = 'list' }: {
  entry: ArcadeMapEntry;
  onJoin: (id: string) => void;
  onCancel: (id: string) => void;
  selected?: boolean;
  variant?: 'list' | 'popup';
}) {
  const hosting = street && entry.isOwn && variant === 'list';
  return (
    <article data-waiting={hosting || undefined} className={'runnit-arcade-map-race ' + (variant === 'popup' ? 'is-popup-card' : 'is-list-card') + (selected ? ' is-selected' : '')} aria-label={'1v1-Duell, ' + entry.distanceMeters + ' Meter'}>
      {!street && <div className="runnit-arcade-map-race-thumb" aria-hidden="true"><Swords /></div>}
      <div className="runnit-arcade-map-race-info">
        {hosting && <strong className="st-host-label" role="status"><Check aria-hidden="true" size={17}/>Dein Duell ist offen</strong>}
        <div className="runnit-arcade-map-race-title">
          {street && <strong>{entry.distanceMeters}<small> m</small></strong>}{hosting?'Sprint · 1v1':<>1v1 <span>DUELL</span></>}
        </div>
        <p><MapPin aria-hidden="true" /> {distanceLabel(entry.distanceAwayMeters)}</p>
        <p><Users aria-hidden="true" /> 1/2 · {hosting?'Warte auf Rivalen':<>{!street && <>{entry.distanceMeters} m · </>}@{entry.hostUsername}</>}</p>
        {entry.expiresAt && <p className="runnit-open-countdown-list"><span>{hosting?'NOCH OFFEN':'ENDET IN'}</span><OpenEventCountdown expiresAt={entry.expiresAt} /></p>}
        {entry.isDemo && <strong className="runnit-arcade-demo-tag">DEMO · FIKTIVER GEGNER</strong>}
        {entry.isOwn && !hosting && <strong className="runnit-arcade-own-tag">DEIN OFFENES RENNEN</strong>}
      </div>
      <div className="runnit-arcade-map-race-actions">
        {entry.isOwn ? (
          <button className="runnit-arcade-map-action is-cancel" type="button" onClick={() => onCancel(entry.id)}>ABSAGEN</button>
        ) : entry.joinBlocked ? (
          <span className="st-host-blocked">Erst dein Duell absagen</span>
        ) : (
          <button className="runnit-arcade-map-action" type="button" onClick={() => onJoin(entry.id)}>BEITRETEN <ChevronRight aria-hidden="true" /></button>
        )}
      </div>
    </article>
  );
}
export default function ArcadeMapChrome({
  view, onViewChange, cityName, hasGps, lastPosition, awaitingGps, camera, entries, selectedId, onJoin, onCancel, loading, live = false,
}: Props) {
  // Never reorder the list on an event tap: that moves the reader's scroll position.
  const ownIndex = street ? entries.findIndex(entry => entry.isOwn) : -1;
  const orderedEntries = entries.length > 1 && ownIndex > 0
    ? [entries[ownIndex], ...entries.filter((_,index) => index !== ownIndex)]
    : entries;
  const heading = mapHeadingForCamera(camera, cityName, hasGps, view, lastPosition, awaitingGps);
  return (
    <>
      <header className="runnit-arcade-map-header" aria-label={heading.title}>
        <div className="runnit-arcade-map-heading">
          <Link to="/home" aria-label="Zurück zur Startseite" className="runnit-arcade-map-back"><ArrowLeft aria-hidden="true" /></Link>
          <div className="runnit-arcade-map-heading-copy">
            <span>RUNNIT / STREET CHALLENGE</span>
            <h1>{heading.title}</h1>
            <p>{heading.subtitle}</p>
          </div>
          <span className="runnit-arcade-map-title-mark" aria-hidden="true">R</span>
        </div>
        <div role="group" aria-label="Kartenansicht wählen" className="runnit-arcade-map-switch">
          <button type="button" aria-pressed={view === 'map'} onClick={() => onViewChange('map')} className={view === 'map' ? 'is-active' : ''}><MapIcon aria-hidden="true" /> KARTE</button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => onViewChange('list')} className={view === 'list' ? 'is-active' : ''}><List aria-hidden="true" /> LISTE</button>
        </div>
      </header>

      {view === 'list' && (
        <section aria-label="Rennen als Liste" className="runnit-arcade-map-list">
          <div className="runnit-arcade-map-list-heading"><Flag aria-hidden="true" /> OFFENE HERAUSFORDERUNGEN <small>{live && <span className="runnit-arcade-live-dot" aria-label="Live-Aktualisierung aktiv">LIVE</span>}{entries.length} angezeigt</small></div>
          {!street && <p className="runnit-arcade-map-list-hint">Neues Rennen? Halte einen Punkt innerhalb deines 500-m-Radars in der Karte gedrückt.</p>}
          {import.meta.env.MODE !== 'street' && <Link to="/sprint-lab"  className="runnit-arcade-map-lab-link">Renn-Grafik testen · Nur Simulation <ChevronRight aria-hidden="true" /></Link>}
          {loading && entries.length === 0 && <p className="runnit-arcade-map-list-hint" role="status">Rennen werden erstmalig geladen …</p>}
          {!loading && entries.length === 0 && (
            <div className="runnit-arcade-map-empty">
              <Footprints aria-hidden="true" />
              <h2>NOCH KEINE RENNEN</h2>
              {street ? <>
                <p>{hasGps?'Halte auf der Karte einen Startpunkt im Umkreis von 500 m gedrückt.':'Öffne die Karte und aktiviere GPS für dein eigenes Duell.'}</p>
                <button type="button" className="aero-cta" onClick={()=>onViewChange('map')}><MapPin size={18}/> Zur Karte</button>
              </> : <p>In der aktuellen Ansicht sind keine offenen Herausforderungen verfügbar.</p>}
            </div>
          )}
          {orderedEntries.map((entry) => (
            <ArcadeRunCard key={entry.id} entry={entry} selected={entry.id === selectedId} onJoin={onJoin} onCancel={onCancel} />
          ))}
          {ownIndex === 0 && entries.length === 1 &&
            <div className="st-host-next">
              <Swords size={32} aria-hidden="true"/>
              <div><b>Bereit fürs Duell?</b>Bleib auf diesem Bildschirm. Sobald jemand beitritt, öffnet sich die Lobby. Ihr startet erst, wenn ihr beide bereit seid.</div>
            </div>}
          {street&&entries.length>0&&!entries.some(entry=>entry.isOwn)&&
            <button type="button" className="st-offer-guide" onClick={()=>onViewChange('map')}>
              <MapPin size={21}/><span><b>Eigenes 1v1 starten</b>{hasGps?'Startpunkt auf der Karte gedrückt halten':'Auf der Karte GPS aktivieren'}</span><ChevronRight size={22}/>
            </button>}
        </section>
      )}
    </>
  );
}
