import { isSprintDistance } from '../../lib/sprintDistance';
import { Clock3, Timer, Radar, RefreshCw, TriangleAlert, ArrowLeft, Check, ChevronRight, Flag, Footprints, List, Map as MapIcon, MapPin, Swords, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { mapHeadingForCamera, type MapCameraScope } from '../../lib/mapHeadingScope';
import OpenEventCountdown from './OpenEventCountdown';

const preview = import.meta.env.MODE === 'street';

export type ArcadeMapView = 'map' | 'list';
export type ArcadeMapEntry = {
  id: string;
  hostUsername: string;
  distanceMeters: number;
  distanceAwayMeters: number | null;
  isOwn: boolean;
  joinBlocked?: string;
  trainingOnly?: boolean;
  reserved?: boolean;
  isDemo: boolean;
  expiresAt?: string;
};
type Props = {
  street?: boolean;
  finishRecovery?: 'clock' | 'pending' | 'unavailable';
  listNotice?: string | null;
  canReviewSprint?: () => boolean;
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
  retryDiscovery?: () => void;
  retryHosted?: () => void;
  live?: boolean;
  privatePeer?: string;
  conflicting?: boolean;
  invited?: boolean;
};
function distanceLabel(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters) || meters < 0) return 'Abstand nicht verfügbar';
  if (meters >= 1000) return (meters / 1000).toFixed(1).replace('.', ',') + ' km entfernt';
  return Math.round(meters) + ' m entfernt';
}
function ArcadeRunCard({ street, entry, onJoin, onCancel, selected = false, variant = 'list' }: {
  street: boolean;
  entry: ArcadeMapEntry;
  onJoin: (id: string) => void;
  onCancel: (id: string) => void;
  selected?: boolean;
  variant?: 'list' | 'popup';
}) {
  const hosting = street && entry.isOwn && variant === 'list';
  if (!isSprintDistance(entry.distanceMeters)) return entry.isOwn ? (
    <article className="runnit-arcade-map-race is-list-card" aria-label="Offenes Duell beenden">
      <div className="runnit-arcade-map-race-info">
        <div className="runnit-arcade-map-race-title">Offenes Duell</div>
        <p>Sage es ab, um ein neues zu starten.</p>
      </div>
      <div className="runnit-arcade-map-race-actions">
        <button className="runnit-arcade-map-action is-cancel" type="button" onClick={()=>onCancel(entry.id)}>ABSAGEN</button>
      </div>
    </article>
  ) : null;
  return (
    <article data-waiting={hosting || undefined} className={'runnit-arcade-map-race ' + (variant === 'popup' ? 'is-popup-card' : 'is-list-card') + (selected ? ' is-selected' : '')} aria-label={'1v1-Duell, ' + entry.distanceMeters + ' Meter'}>
      {!street && <div className="runnit-arcade-map-race-thumb" aria-hidden="true"><Swords /></div>}
      <div className="runnit-arcade-map-race-info">
        {hosting && <strong className="st-host-label" role="status"><Check aria-hidden="true" size={17}/>{entry.reserved?'Privat reserviert':'Dein Duell ist offen'}</strong>}
        <div className="runnit-arcade-map-race-title">
          {street && <strong>{entry.distanceMeters}<small> m</small></strong>}{entry.reserved?'Privat · 1v1':hosting?'Sprint · 1v1':<>1v1 <span>DUELL</span></>}
        </div>
        <p><MapPin aria-hidden="true" /> {distanceLabel(entry.distanceAwayMeters)}</p>
        <p><Users aria-hidden="true" /> 1/2 · {hosting?'Warte auf Rivalen':<>{!street && <>{entry.distanceMeters} m · </>}{entry.hostUsername ? '@'+entry.hostUsername : 'Ein Platz frei'}</>}</p>
        {entry.expiresAt && <p className="runnit-open-countdown-list"><span>{hosting&&!entry.reserved?'NOCH OFFEN':'ENDET IN'}</span><OpenEventCountdown expiresAt={entry.expiresAt} /></p>}
        {entry.isDemo && <strong className="runnit-arcade-demo-tag">DEMO · FIKTIVER GEGNER</strong>}
        {entry.isOwn && !hosting && <strong className="runnit-arcade-own-tag">DEIN OFFENES RENNEN</strong>}
      </div>
      <div className="runnit-arcade-map-race-actions">
        {entry.isOwn ? (
          <button className="runnit-arcade-map-action is-cancel" type="button" onClick={() => onCancel(entry.id)}>ABSAGEN</button>
        ) : entry.trainingOnly ? (
          <span className="st-host-blocked">1v1 nicht bestätigt</span>
        ) : entry.joinBlocked ? (
          <span className="st-host-blocked">{entry.joinBlocked}</span>
        ) : (
          <button className="runnit-arcade-map-action" type="button" onClick={() => onJoin(entry.id)}>BEITRETEN <ChevronRight aria-hidden="true" /></button>
        )}
      </div>
    </article>
  );
}
function DiscoveryBadge({state}:{state:'loading'|'retry'|'empty'|'clock'|'pending'}) {
  const Icon={loading:Radar,retry:TriangleAlert,empty:Footprints,clock:Clock3,pending:Timer}[state];
  return <span aria-hidden="true" className="st-discovery-badge" data-state={state}><Icon size={28}/></span>;
}

export default function ArcadeMapChrome({
  finishRecovery,
  street=preview, listNotice, canReviewSprint, view, onViewChange, cityName, hasGps, lastPosition, awaitingGps, camera, entries, selectedId, onJoin, onCancel, loading, retryDiscovery, retryHosted, live = false, privatePeer, invited, conflicting,
}: Props) {
  // Never reorder the list on an event tap: that moves the reader's scroll position.
  const discoveryError = retryDiscovery && retryHosted ? 'Eigene Rennen und Rennen in deiner Nähe konnten nicht geladen werden.'
    : retryHosted ? 'Deine eigenen offenen Rennen konnten nicht aktualisiert werden.'
    : retryDiscovery ? 'Rennen in deiner Nähe konnten nicht geladen werden.' : '';
  const ownIndex = street ? entries.findIndex(entry => entry.isOwn) : -1;
  const orderedEntries = entries.length > 1 && ownIndex > 0
    ? [entries[ownIndex], ...entries.filter((_,index) => index !== ownIndex)]
    : entries;
  const heading = mapHeadingForCamera(camera, cityName, hasGps, view, lastPosition, awaitingGps);
  const title=conflicting?'Anderes Duell aktiv':privatePeer?'Privates Duell':heading.title;
  const subtitle=conflicting?(entries[0]?.reserved?'Anderer privater Termin':'Startpunkt öffentlich'):privatePeer?'Mit '+privatePeer:heading.subtitle;
  return (
    <>
      <header className="runnit-arcade-map-header" aria-label={title}>
        <div className="runnit-arcade-map-heading">
          <Link to="/home" aria-label="Zurück zur Startseite" className="runnit-arcade-map-back"><ArrowLeft aria-hidden="true" /></Link>
          <div className="runnit-arcade-map-heading-copy">
            <span>RUNNIT / STREET CHALLENGE</span>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
          <span className="runnit-arcade-map-title-mark" aria-hidden="true">R</span>
        </div>
        <div role="group" aria-label="Kartenansicht wählen" className="runnit-arcade-map-switch">
          <button type="button" aria-pressed={view === 'map'} onClick={() => onViewChange('map')} className={view === 'map' ? 'is-active' : ''}><MapIcon aria-hidden="true" /> KARTE</button>
          <button type="button" aria-describedby={discoveryError ? 'map-feed-error' : undefined} aria-pressed={view === 'list'} onClick={() => onViewChange('list')} className={view === 'list' ? 'is-active' : ''}>{discoveryError
            ? <><TriangleAlert className="st-feed-warning" aria-hidden="true" /><span>LISTE{view === 'map' &&
                <small className="st-feed-label" aria-hidden="true">Ladefehler</small>}</span></>
            : <><List aria-hidden="true" /> LISTE</>}</button>
        </div>
      </header>

      {view === 'map' && discoveryError && <p className="sr-only" role="status" id="map-feed-error">{discoveryError} Öffne die Liste, um es erneut zu versuchen.</p>}
      {view === 'list' && (
        <section aria-label="Rennen als Liste" className="runnit-arcade-map-list">
          <div className="runnit-arcade-map-list-heading">
            <h2 className="flex items-center gap-1.5"><Flag aria-hidden="true" /> {conflicting?'DEIN AKTIVES DUELL':privatePeer?'EURE VERABREDUNG':street?'OFFENE DUELLE':'OFFENE HERAUSFORDERUNGEN'}</h2>
            <small>{live && <span className="runnit-arcade-live-dot" aria-label="Live-Aktualisierung aktiv">LIVE</span>}{street && loading && !entries.length ? 'Suche läuft' : discoveryError ? 'Ladefehler' : entries.length + ' angezeigt'}</small>
          </div>
          {street && <div role="status" aria-atomic="true" className="st-list-status">
            {listNotice && <p className="runnit-arcade-race-notice">{listNotice}</p>}
          </div>}
          <div className="contents st-map-entries">
            {!street && <p className="runnit-arcade-map-list-hint">Neues Rennen? Halte einen Punkt innerhalb deines 500-m-Radars in der Karte gedrückt.</p>}
            {!street && <Link to="/sprint-lab"  className="runnit-arcade-map-lab-link">Renn-Grafik testen · Nur Simulation <ChevronRight aria-hidden="true" /></Link>}
            {discoveryError && (
              <div className={entries.length ? 'st-feed-retry' : 'runnit-arcade-map-empty'}>
                {street && !entries.length && <>
                  <DiscoveryBadge state={loading?'loading':'retry'}/>
                  <h2>{loading?'Neue Suche':'Suche fehlgeschlagen'}</h2>
                </>}
                <p role="status" id="map-feed-error">{street && loading && !entries.length ? 'Offene Duelle werden erneut geprüft.' : discoveryError}{entries.length > 0 && ' Die angezeigten Rennen können veraltet sein.'}</p>
                <button type="button" className="aero-cta" disabled={loading} onClick={() => { retryHosted?.(); retryDiscovery?.(); }}>
                  {street && <RefreshCw size={18} aria-hidden="true"/>}
                  {loading ? 'Suche läuft …' : 'Rennen erneut suchen'}
                </button>
              </div>
            )}
            {!discoveryError && loading && entries.length === 0 && (street ?
              <div className="runnit-arcade-map-empty" role="status">
                <DiscoveryBadge state="loading"/>
                <h2>Rennen werden geladen …</h2>
              </div> : <p className="runnit-arcade-map-list-hint" role="status">Rennen werden geladen …</p>)}
            {!discoveryError && !loading && entries.length === 0 && (finishRecovery ? (
              <div className="runnit-arcade-map-empty" data-recovery={finishRecovery}>
                <DiscoveryBadge state={finishRecovery === 'unavailable' ? 'retry' : finishRecovery}/>
                {finishRecovery === 'unavailable' ? <>
                  <h2>Speicher nicht lesbar</h2>
                  <p>RUNNIT kann deinen letzten Lauf gerade nicht prüfen. Versuche es gleich noch einmal.</p>
                </> : finishRecovery === 'clock' ? <>
                  <h2>Uhrzeit prüfen</h2>
                  <p>Aktiviere die automatische Uhrzeit am Gerät und kehre zu RUNNIT zurück.</p>
                </> : <>
                  <h2>Zielzeit gesichert</h2>
                  <p>Die Bestätigung fehlt. Prüfe unten den Rennstatus vor dem nächsten Start.</p>
                </>}
              </div>
            ) : (
              <div className="runnit-arcade-map-empty">
                {street ? <DiscoveryBadge state="empty"/> : <Footprints aria-hidden="true" />}
                <h2>{invited?'DUELL AUSSTEHEND':street && !hasGps?'STANDORT FEHLT':'NOCH KEINE RENNEN'}</h2>
                {street ? <>
                  <p>{invited?'Auf der Karte GPS aktivieren. Der Startpunkt erscheint im Umkreis von 5 km, sobald die Einladung aktiv ist.':hasGps?'Wähle auf der Karte einen Startpunkt im Umkreis von 500 m.':'Öffne die Karte und aktiviere GPS für dein eigenes Duell.'}</p>
                  <button type="button" className="aero-cta" onClick={()=>onViewChange('map')}><MapPin size={18}/> Zur Karte</button>
                </> : <p>In der aktuellen Ansicht sind keine offenen Herausforderungen verfügbar.</p>}
              </div>
            ))}
            {orderedEntries.map((entry) => (
              <ArcadeRunCard street={street} key={entry.id} entry={entry} selected={entry.id === selectedId} onJoin={onJoin} onCancel={onCancel} />
            ))}
            {street && finishRecovery && entries.length === 1 && !entries[0].isOwn && !discoveryError && !listNotice &&
              <div className="st-offer-guide" data-finish-note={finishRecovery}>
                {finishRecovery === 'unavailable' ? <>
                  <TriangleAlert size={24} aria-hidden/>
                  <span><b>Speicher nicht lesbar</b>Prüfe ihn vor dem nächsten Start.</span>
                </> : finishRecovery === 'clock' ? <>
                  <Clock3 size={24} aria-hidden/>
                  <span><b>Automatische Uhrzeit aktivieren</b>Kehre danach zu RUNNIT zurück.</span>
                </> : <>
                  <Timer size={24} aria-hidden/>
                  <span><b>Letzter Sprint lokal gesichert</b>Die Bestätigung vom Server fehlt.</span>
                </>}
              </div>}
            {canReviewSprint?.() &&
              <Link className="st-offer-guide" to="/leaderboard?distance=60" aria-label="60 m · Server prüfen"
                onClick={event=>{if(!canReviewSprint())event.preventDefault()}}>
                <Swords size={21} aria-hidden/><span><b>60 m · Server prüfen</b>Zur Rangliste</span><ChevronRight size={22} aria-hidden/>
              </Link>}
            {!finishRecovery && ownIndex === 0 && entries.length === 1 &&
              <div className="st-host-next">
                <Swords size={32} aria-hidden="true"/>
                {conflicting?<div><b>Anderer Startpunkt</b>Beende zuerst dein aktuelles Duell. Die Verabredung im Chat bleibt bestehen.</div>:<div><b>Bereit fürs Duell?</b>Bleib auf diesem Bildschirm. {orderedEntries[0].reserved?'Sobald dein eingeladener Rivale beitritt, öffnet sich die Lobby.':'Sobald jemand beitritt, öffnet sich die Lobby.'} Ihr startet erst, wenn ihr beide bereit seid.</div>}
              </div>}
            {street&&!finishRecovery&&!invited&&entries.length>0&&!entries.some(entry=>entry.isOwn)&&
              <button type="button" className="st-offer-guide" onClick={()=>onViewChange('map')}>
                <MapPin size={21}/><span><b>Eigenes 1v1 starten</b>{hasGps?'Startpunkt auf der Karte wählen':'Auf der Karte GPS aktivieren'}</span><ChevronRight size={22}/>
              </button>}
          </div>
        </section>
      )}
    </>
  );
}
