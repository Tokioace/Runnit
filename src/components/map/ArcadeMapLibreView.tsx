import { addEventBeacon } from './eventBeacon';
import { createEventCamera } from '../../lib/eventCamera';
import MapRunner from './MapRunner';
import MapClimate from './MapClimate';
import {isTerrainError} from '../../lib/mapTerrain';
import { followMovement, onCameraOverride } from '../../lib/mapFollow';
import type { MapStride } from '../../lib/mapRunnerMotion';
import { isSprintDistance } from '../../lib/sprintDistance';
import { BEARING_DEGREES, PITCH_DEGREES, STYLE_URL, styleDaylight, syncBuildings } from '../../lib/mapDaylight';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Map as GLMap, Marker, Popup, setWorkerUrl } from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { observeCoverage } from '../../street/mapCoverage';
import MapStart from '../../street/MapStart';
import type { ArcadeMapEntry, ArcadeMapView } from './ArcadeMapChrome';
import { eventPopupLngLat } from '../../lib/mapPopupAnchor';
import { canHostAt, mapDistanceMeters, validMapPoint } from '../../lib/mapHostPlacement';
import { markerInViewport } from '../../lib/mapMarkerVisibility';
import { openEventClockLabel, openEventMsLeft } from '../../lib/duelExpiry.ts';
import type { MapCameraScope } from '../../lib/mapHeadingScope';
import { groupOverlappingRuns, runMarkerSpacing } from '../../lib/mapRunGrouping';
import { markerPinOpacityAtZoom, markerScaleAtZoom, PIN_FADE_END_ZOOM } from '../../lib/mapMarkerZoom';
import { COMMUNITY_CLUSTER_LAYER, COMMUNITY_RACE_DOT_LAYER, COMMUNITY_SINGLE_SIGNAL_RING, COMMUNITY_REAL_SOURCE, installCommunityLayers, syncCommunityLayers, type CommunityEntry } from '../../lib/mapCommunityLayers';
import { HOTSPOT_TEST_CENTERS_SOURCE, HOTSPOT_TEST_CIRCLES, HOTSPOT_TEST_SCENARIOS, installRealHotspotHeat, installHotspotTestLayers, syncHotspotTestLayers, type HotspotTestCity } from '../../lib/mapHotspotSignals';

// Required by MapLibre v6 and Vite 8: ship the real same-origin WebGL worker.
// Without ?worker&url, production may show a blank map without a build failure.
setWorkerUrl(workerUrl);

const RADAR_ID = 'runnit-gps-radar';

type MapCoordinate = { lat: number; lng: number; accuracyMeters?: number; sampledAtMs?: number };
export type ArcadeVectorRun = ArcadeMapEntry & { location: MapCoordinate };
type ArcadeVectorPlayer = {
  id: string;
  location: MapCoordinate;
  colorHex: string;
  source: string;
};

type ArcadeMapLibreProps = {
  streetMap?: boolean;
  runnerId?: string;
  runnerSession?: AbortSignal;
  stride?: MapStride;
  initialCenter: MapCoordinate;
  initialZoom: number;
  userCoords: MapCoordinate | null;
  displayPin?: MapCoordinate | null;
  pinWarning?: 'weak' | 'stale';
  ipCoords: MapCoordinate | null;
  recenterTick: number;
  retryTick: number;
  view: ArcadeMapView;
  players: readonly ArcadeVectorPlayer[];
  runs: readonly ArcadeVectorRun[];
  canPickStart?: boolean;
  hostDialogOpen: boolean;
  hostLocation: MapCoordinate | null;
  regionalRuns: readonly { id: string; location: MapCoordinate; expiresAt?: string }[];
  hotspotDemoEnabled: boolean;
  hotspotFocus: { city: HotspotTestCity; tick: number };
  onWideViewChange: (wide: boolean) => void;
  onCameraChange: (camera: MapCameraScope) => void;
  onSelectRun: (id: string) => void;
  onJoinRun: (id: string) => void;
  onCancelRun: (id: string) => void;
  onRunExpired: (id: string) => void;
  onOpenRunGroup: () => void;
  onGhostClick: () => void;
  onHostAt: (position: MapCoordinate) => void;
  onInvalidHostAt: (message: string) => void;
  onTilesLoaded: () => void;
  onTilesError: () => void;
};

const finiteCoords = (pos: MapCoordinate): boolean =>
  Number.isFinite(pos.lat) && Number.isFinite(pos.lng) &&
  Math.abs(pos.lat) <= 90 && Math.abs(pos.lng) <= 180;

function radarPolygon(center: MapCoordinate, radiusMeters = 500) {
  const latRad = center.lat * Math.PI / 180;
  const latScale = radiusMeters / 111_320;
  const lngScale = radiusMeters / (111_320 * Math.max(0.12, Math.cos(latRad)));
  const positions = Array.from({ length: 97 }, (_, index) => {
    const theta = 2 * Math.PI * index / 96;
    return [center.lng + Math.cos(theta) * lngScale, center.lat + Math.sin(theta) * latScale];
  });
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'Polygon' as const, coordinates: [positions] },
  };
}

// The style owns its GeoJSON sources: restore current GPS after each style load.
function syncRadar(map: GLMap, userCoords: MapCoordinate | null) {
  const source = map.getSource(RADAR_ID) as GeoJSONSource | undefined;
  if (!source) return;
  source.setData(userCoords && finiteCoords(userCoords) ?
    radarPolygon(userCoords) : { type: 'FeatureCollection', features: [] });
}

/** Make bright streets and the local event layers share one map. */
function styleArcadeMap(map: GLMap, streetMap: boolean) {
  const offline = map.getStyle().name === 'runnit-local';
  map.getContainer().classList.toggle('is-offline', offline);
  if (!offline) {
    if (streetMap) styleDaylight(map, true);
    else styleDaylight(map);
  }
  if (!map.getSource(RADAR_ID)) {
    map.addSource(RADAR_ID, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }
  if (!map.getLayer('runnit-radar-fill')) {
    map.addLayer({
      id: 'runnit-radar-fill',
      source: RADAR_ID,
      type: 'fill',
      paint: { 'fill-color': '#19e7ff', 'fill-opacity': 0.055 },
    });
    map.addLayer({
      id: 'runnit-radar-outline',
      source: RADAR_ID,
      type: 'line',
      paint: {
        'line-color': '#21ecff',
        'line-opacity': 0.96,
        'line-width': 3.3,
      },
    });
  }
  // WebGL-clustered community layer, with demo and GPS kept separate.
  installCommunityLayers(map);
  installRealHotspotHeat(map, COMMUNITY_REAL_SOURCE, 'runnit-community-single-glows');
  installHotspotTestLayers(map);
  return offline;
}

/** MapLibre geo clusters use the same race locations as the local HTML pins.
 * Regional counts never include sample users or the device location. */
function syncDistantDots(
  map: GLMap,
  players: readonly ArcadeVectorPlayer[],
  runs: readonly ArcadeVectorRun[],
  gps: MapCoordinate | null,
  regionalRuns: readonly { id: string; location: MapCoordinate; expiresAt?: string }[],
) {
  const entries: CommunityEntry[] = [
    ...runs.map(run => ({
      id: run.id, lat: run.location.lat, lng: run.location.lng,
      kind: (run.isDemo ? 'demo-race' : 'race') as CommunityEntry['kind'],
      isOwn: run.isOwn,
    })),
    ...regionalRuns.map(run => ({
      id: run.id, lat: run.location.lat, lng: run.location.lng,
      kind: 'race' as const,
    })),
    ...players.filter(player => player.source !== 'server-unverified').map(player => ({
      id: player.id, lat: player.location.lat, lng: player.location.lng,
      kind: (player.source === 'demo' ? 'demo-player' : 'player') as CommunityEntry['kind'],
    })),
  ];
  syncCommunityLayers(map, entries, gps);
}


const SVG_NS = 'http://www.w3.org/2000/svg';

/** Shapes communicate marker type independently of distance, color and device emoji font. */
function markerGlyph(kind: 'runner' | 'run'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('runnit-gl-marker-glyph');

  const add = (tag: string, attributes: Record<string, string>) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    svg.appendChild(node);
  };
  if (kind === 'runner') {
    // Person silhouette: a circular avatar, not a finish flag or runner emoji.
    add('circle', { cx: '12', cy: '7', r: '3.2' });
    add('path', { d: 'M5 20v-1.7C5 14.7 8.1 12.5 12 12.5s7 2.2 7 5.8V20' });
  } else {
    // Checkered finish flag: the event pin, not a person/leaderboard shortcut.
    add('path', { d: 'M5 3v18M6.5 4h13v11h-13' });
    add('path', { d: 'M6.5 4H13v5.5H6.5zm6.5 5.5h6.5V15H13z', fill: 'currentColor', stroke: 'none' });
  }
  return svg;
}

function markerElement(kind: 'gps' | 'runner' | 'run', color: string, isDemo = false) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'runnit-gl-marker runnit-gl-' + kind + (isDemo ? ' is-demo' : '');
  el.style.setProperty('--runnit-pin', color);
  const label = kind === 'gps' ? 'Dein GPS-Standort'
    : kind === 'runner' ? (isDemo ? 'Demo-Spieler – Rangliste öffnen' : 'Spieler – Rangliste öffnen')
    : (isDemo ? 'Demo-Rennen – Renndetails öffnen' : 'Rennen – Renndetails öffnen');
  el.setAttribute('aria-label', label);
  el.dataset.baseLabel = label;
  if (kind !== 'gps') el.appendChild(markerGlyph(kind));
  else { el.tabIndex = -1; el.setAttribute('role','img'); }
  if (kind === 'run' && !isDemo) addEventBeacon(el);
  return el;
}

/** MapLibre translates this OUTER shell to a geographic coordinate. Scaling only
 * the INNER button avoids overriding MapLibre's transform and drifting pins. */
function markerShell(button: HTMLButtonElement): HTMLDivElement {
  const shell = document.createElement('div');
  shell.className = 'runnit-gl-marker-shell';
  if (button.classList.contains('runnit-gl-runner')) shell.classList.add('is-runner');
  if (button.classList.contains('runnit-gl-gps')) shell.classList.add('is-gps');
  button.style.transformOrigin = button.classList.contains('runnit-gl-run') ? 'center bottom' : 'center center';
  shell.appendChild(button);
  return shell;
}

// A changing GPS distance or refreshed deadline updates the visible text
// in place. Retire a marker if its location, host or available action changes.
function runMarkerIdentity(run: ArcadeVectorRun) {
  return JSON.stringify([
    run.id, run.location.lat, run.location.lng, run.isOwn, run.isDemo,
    run.hostUsername, run.distanceMeters, Boolean(run.expiresAt), run.joinBlocked, run.trainingOnly,
  ]);
}

function eventRunnerText(run: ArcadeVectorRun) {
  const distance = run.distanceAwayMeters;
  const distanceText = distance == null || !Number.isFinite(distance) ? 'Entfernung nicht verfügbar' :
    distance >= 1000 ? (distance / 1000).toFixed(1).replace('.', ',') + ' km entfernt' : Math.round(distance) + ' m entfernt';
  return isSprintDistance(run.distanceMeters)
    ? (run.hostUsername ? '@' + run.hostUsername + ' · ' : '') + '1/2 · ' + distanceText
    : distanceText;
}

function detailElement(run: ArcadeVectorRun, onJoin: () => void, onCancel: () => void) {
  const root = document.createElement('div');
  root.className = 'runnit-gl-run-details' + (run.isOwn ? ' is-own-run' : '');
  const title = document.createElement('strong');
  title.className = 'runnit-gl-run-title';
  title.textContent = run.isOwn ? 'DEIN 1V1' : '1v1 DUELL';
  root.appendChild(title);
  const addLine = (value: string, className = '') => {
    const p = document.createElement('p');
    p.className = className;
    p.textContent = value;
    root.appendChild(p);
  };
  if (isSprintDistance(run.distanceMeters)) {
    const sprint = document.createElement('span');
    sprint.textContent = run.distanceMeters + ' m';
    title.append(' ', sprint);
    addLine(eventRunnerText(run), 'event-runner');
  } else {
    addLine(eventRunnerText(run), 'event-distance');
    addLine('Sage das offene Duell ab, um ein neues zu starten.');
  }
  if (run.isDemo) addLine('DEMO · FIKTIVER GEGNER', 'runnit-gl-demo-status');
  if (run.isOwn) addLine('DEIN OFFENES RENNEN', 'runnit-gl-own-status');
  // One server-authoritative mini countdown for BOTH own and foreign races.
  // Do not invent timers for demo challenges, and never extend expiry locally.
  if (!run.isDemo && run.expiresAt) {
    const countdown = document.createElement('div');
    countdown.className = 'runnit-gl-run-expiry';
    countdown.setAttribute('aria-label', 'Verbleibende Zeit zum Beitreten');
    const label = document.createElement('span');
    label.textContent = 'EVENT ENDET IN';
    const clock = document.createElement('time');
    clock.dateTime = run.expiresAt;
    clock.setAttribute('role', 'timer');
    clock.setAttribute('aria-live', 'off');
    clock.textContent = openEventClockLabel(run.expiresAt);
    countdown.append(label, clock);
    root.appendChild(countdown);
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'runnit-gl-run-cta' + (run.isOwn ? ' is-cancel' : '');
  button.textContent = run.isOwn ? 'ABSAGEN' : 'BEITRETEN »';
  if ((run.joinBlocked || run.trainingOnly) && !run.isOwn) {
    button.disabled = true;
    button.textContent = run.trainingOnly ? '1v1 nicht bestätigt' : run.joinBlocked ?? '';
  }
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    if (run.isOwn) onCancel(); else onJoin();
  });
  root.appendChild(button);
  return root;
}

/** Owns only map rendering: no auth, Supabase, races or geolocation reads. */
export default function ArcadeMapLibreView({
  runnerId, runnerSession, stride, streetMap=import.meta.env.MODE === 'street', initialCenter, initialZoom, userCoords, displayPin, pinWarning, canPickStart, ipCoords, recenterTick, retryTick, view,
  players, runs, regionalRuns, hotspotDemoEnabled, hotspotFocus, onWideViewChange, onCameraChange, onSelectRun, onJoinRun, onCancelRun, onRunExpired, onOpenRunGroup, onGhostClick, onHostAt, onInvalidHostAt,
  onTilesLoaded, onTilesError,
}: ArcadeMapLibreProps) {
  const cityPitch=streetMap ? 68 : PITCH_DEGREES;
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GLMap | null>(null);
  const gpsMarkerRef = useRef<Marker | null>(null);
  const [runnerAnchor,setRunnerAnchor] = useState<HTMLButtonElement>();
  const eventCameraRef = useRef<ReturnType<typeof createEventCamera>>();
  const activeRunPopupRef = useRef<Popup | null>(null);
  const syncRunMarkers = useRef<VoidFunction>();
  const updateEventDistance = useRef<VoidFunction>();
  const hostPopupRef = useRef<Popup | null>(null);
  const hostSelectionMarkerRef = useRef<Marker | null>(null);
  const atmosphereRef = useRef<HTMLDivElement | null>(null);
  const ignoreMapClickUntilRef = useRef(0);
  const visiblePlayersRef = useRef<Array<{ marker: Marker; point: MapCoordinate }>>([]);
  const visibleRunsRef = useRef<Array<{ id: string; marker: Marker; point: MapCoordinate; isDemo: boolean; isOwn: boolean }>>([]);
  const latestGpsRef = useRef(userCoords);
  latestGpsRef.current = userCoords;
  const latestViewRef = useRef(view);
  latestViewRef.current = view;
  const liveRunsRef = useRef(runs);
  liveRunsRef.current = runs;
  const livePlayersRef = useRef(players);
  livePlayersRef.current = players;
  const liveRegionalRef = useRef(regionalRuns);
  liveRegionalRef.current = regionalRuns;
  const hotspotEnabledRef = useRef(hotspotDemoEnabled);
  hotspotEnabledRef.current = hotspotDemoEnabled;
  const hotspotClickRevision = useRef(0);
  const hotspotContext = useRef({ view, hotspotDemoEnabled, focusTick: hotspotFocus.tick, retryTick });
  const previousHotspotContext = hotspotContext.current;
  if (previousHotspotContext.view !== view || previousHotspotContext.hotspotDemoEnabled !== hotspotDemoEnabled ||
      previousHotspotContext.focusTick !== hotspotFocus.tick || previousHotspotContext.retryTick !== retryTick) {
    hotspotClickRevision.current++;
    hotspotContext.current = { view, hotspotDemoEnabled, focusTick: hotspotFocus.tick, retryTick };
  }
  const [ready, setReady] = useState(false);
  const [tilted, setTilted] = useState(true);
  const aiming = useRef(false);
  const coverage = useRef<ReturnType<typeof observeCoverage> | null>(null);
  const [mapped, setMapped] = useState(false);
  const mapCanHost = useRef(false);
  mapCanHost.current = mapped && !!canPickStart;
  const confirmPoint = (position:MapCoordinate) => {
    if (streetMap && !mapCanHost.current) return false;
    if (!streetMap || coverage.current?.covers(position)) return true;
    callbacks.current.onInvalidHostAt('Hier fehlen Kartendetails. Verschiebe die Karte zu einem sichtbaren Weg.');
    return false;
  };
  const [hostPreview, setHostPreview] = useState(false);
  const [popupVisible, setPopupVisible] = useState(false);
  const callbacks = useRef({ onSelectRun, onJoinRun, onCancelRun, onRunExpired, onOpenRunGroup, onGhostClick, onHostAt, onInvalidHostAt, onTilesLoaded, onTilesError, onWideViewChange, onCameraChange });
  callbacks.current = { onSelectRun, onJoinRun, onCancelRun, onRunExpired, onOpenRunGroup, onGhostClick, onHostAt, onInvalidHostAt, onTilesLoaded, onTilesError, onWideViewChange, onCameraChange };
  const firstGPS = useRef(false);
  const firstIP = useRef(false);
  const previousRecenter = useRef(recenterTick);
  const recenterDeadline = useRef(0);
  const followRunner = useRef(true);
  function releaseCamera() {
    recenterDeadline.current = 0;
    followRunner.current = false;
  }
  const [webglRetry, setWebglRetry] = useState(0);
  // A GPS fix may change every second. It must NEVER tear down an open race
  // popup or recreate distant race pins. The popup has its own event location.
  const playerMarkerKey = useMemo(() => JSON.stringify(players.map(person => [
    person.id, person.location.lat, person.location.lng, person.colorHex, person.source,
  ])), [players]);
  const regionalMarkerKey = useMemo(() => JSON.stringify(regionalRuns.map(run => [run.id, run.location.lat, run.location.lng])), [regionalRuns]);
  const runMarkerKey = useMemo(() => runs.map(runMarkerIdentity).join('\n'), [runs]);

  useEffect(() => {
    if (!canvasRef.current) return;
    let map: GLMap;
    try {
      map = new GLMap({
        container: canvasRef.current,
        style: STYLE_URL,
        center: finiteCoords(initialCenter) ? [initialCenter.lng, initialCenter.lat] : [0, 22],
        zoom: initialZoom,
        pitch: tilted ? cityPitch : 0,
        bearing: tilted ? BEARING_DEGREES : 0,
        maxPitch: streetMap ? 72 : 65,
        // Small, low-density displays benefit most from multisampling.
        canvasContextAttributes: {
          antialias: streetMap && window.devicePixelRatio < 2,
        },
        attributionControl: { compact: false },
        cooperativeGestures: false,
      });
    } catch {
      canvasRef.current.replaceChildren();
      callbacks.current.onTilesError();
      return;
    }
    if (streetMap) map.setVerticalFieldOfView(65);
    mapRef.current = map;
    if (streetMap) {
      coverage.current = observeCoverage(map, available => {
        if (mapRef.current !== map) return;
        setMapped(available);
        if (available) callbacks.current.onTilesLoaded();
        else {
          hostPopupRef.current?.remove();
          callbacks.current.onTilesError();
        }
      });
    }
    const onStyle = () => {
      if (mapRef.current !== map) return;
      try {
        const offline = styleArcadeMap(map, streetMap);
        syncRadar(map, latestGpsRef.current);
        syncDistantDots(map, livePlayersRef.current, liveRunsRef.current, latestGpsRef.current, liveRegionalRef.current);
        syncHotspotTestLayers(map, hotspotEnabledRef.current);
        if (coverage.current) coverage.current.setup();
        else if (!offline) callbacks.current.onTilesLoaded();
        callbacks.current.onWideViewChange(map.getZoom() <= 11.2);
        const camera = map.getCenter();
        callbacks.current.onCameraChange({ zoom: map.getZoom(), lat: camera.lat, lng: camera.lng });
        setReady(true);
      } catch {
        callbacks.current.onTilesError();
      }
    };
    const onFailure = (event?:unknown) => {
      if (isTerrainError(event)) return;
      if (mapRef.current !== map) return;
      // A sprite, label or individual tile error is not proof of an
      // outage. Street checks visible geometry once the map settles.
      if (coverage.current && (coverage.current.isLost() || map.getStyle())) return;
      callbacks.current.onTilesError();
      // Keep GPS and local layers usable even if the style itself is offline.
      // An individual tile failure should preserve the remaining streets.
      if (!map.getStyle()) {
        map.setStyle({version:8, name:'runnit-local', sources:{}, layers:[]}, {diff:false});
      }
    };
    const onZoomEnd = () => callbacks.current.onWideViewChange(map.getZoom() <= 11.2);
    const onCameraIdle = () => {
      const center = map.getCenter();
      callbacks.current.onCameraChange({ zoom: map.getZoom(), lat: center.lat, lng: center.lng });
    };
    const onCommunityClusterClick = (event: import('maplibre-gl').MapLayerMouseEvent) => {
      if (mapRef.current !== map || latestViewRef.current !== 'map') return;
      hotspotClickRevision.current++;
      const geometry = event.features?.[0]?.geometry;
      if (!geometry || geometry.type !== 'Point') return;
      const coordinates = geometry.coordinates;
      releaseCamera();
      map.easeTo({ center: [coordinates[0], coordinates[1]], zoom: Math.min(map.getZoom() + 2.5, 13), duration: 400 });
    };
    map.on('style.load', onStyle);
    map.on('error', onFailure);
    const onPitchEnd = () => {
      setTilted(map.getPitch() > 0);
      syncBuildings(map);
    };
    map.on('pitchend', onPitchEnd);
    map.on('zoomend', onZoomEnd);
    map.on('moveend', onCameraIdle);
    const updateAtmosphere = () => {
      // A quiet thematic overlay only: nothing here represents a fake player.
      const zoom = map.getZoom();
      if (streetMap) {
        const pitch=map.getPitch();
        map.getCanvasContainer().style.setProperty('--city-daylight',String(
          Math.min(1,Math.max(0,zoom-14),Math.max(0,(pitch-58)/10))));
      }
      if (atmosphereRef.current) atmosphereRef.current.style.opacity =
        String(Math.max(0, Math.min(0.9, (13.3 - zoom) / 5.8)));
    };
    map.on('zoom', updateAtmosphere);
    map.on('pitch', updateAtmosphere);
    updateAtmosphere();
    map.on('click', COMMUNITY_CLUSTER_LAYER, onCommunityClusterClick);
    map.on('click', COMMUNITY_RACE_DOT_LAYER, onCommunityClusterClick);
    map.on('click', COMMUNITY_SINGLE_SIGNAL_RING, onCommunityClusterClick);
    const onTestHotspotClick = (event: import('maplibre-gl').MapLayerMouseEvent) => {
      if (mapRef.current !== map || latestViewRef.current !== 'map' || !hotspotEnabledRef.current) return;
      releaseCamera();
      const revision = ++hotspotClickRevision.current;
      const feature = event.features?.[0];
      const geometry = feature?.geometry;
      if (!geometry || geometry.type !== 'Point') return;
      const coordinates = geometry.coordinates;
      const target: [number, number] = [coordinates[0], coordinates[1]];
      const clusterId = feature?.properties?.cluster_id;
      if (typeof clusterId === 'number') {
        const source = map.getSource(HOTSPOT_TEST_CENTERS_SOURCE) as GeoJSONSource | undefined;
        // Jump to the FIRST zoom that genuinely splits this particular
        // group. Never guess which of the three cities is behind the marker.
        if (source) {
          const current = () => mapRef.current === map && latestViewRef.current === 'map' &&
            hotspotEnabledRef.current && hotspotClickRevision.current === revision &&
            map.getSource(HOTSPOT_TEST_CENTERS_SOURCE) === source;
          void source.getClusterExpansionZoom(clusterId).then(zoom => {
            if (!current()) return;
            map.easeTo({ center: target, zoom: Math.min(13.2, Math.max(zoom + 0.4, map.getZoom() + 1.5)), duration: 500 });
          }).catch(() => {
            if (current())
              map.easeTo({ center: target, zoom: Math.min(13.2, map.getZoom() + 2.5), duration: 500 });
          });
          return;
        }
      }
      // An individual city's hub reveals the individual synthetic signals.
      map.easeTo({ center: target, zoom: Math.max(13.2, map.getZoom()), duration: 500 });
    };
    map.on('click', HOTSPOT_TEST_CIRCLES, onTestHotspotClick);
    const stopTracking = onCameraOverride(map,()=>{hotspotClickRevision.current++;releaseCamera()});
    return () => {
      mapRef.current = null;
      coverage.current?.dispose();
      coverage.current = null;
      map.off('style.load', onStyle);
      map.off('error', onFailure);
      map.off('pitchend', onPitchEnd);
      map.off('zoomend', onZoomEnd);
      map.off('moveend', onCameraIdle);
      map.off('zoom', updateAtmosphere);
      map.off('pitch', updateAtmosphere);
      map.off('click', COMMUNITY_CLUSTER_LAYER, onCommunityClusterClick);
      map.off('click', COMMUNITY_RACE_DOT_LAYER, onCommunityClusterClick);
      map.off('click', COMMUNITY_SINGLE_SIGNAL_RING, onCommunityClusterClick);
      map.off('click', HOTSPOT_TEST_CIRCLES, onTestHotspotClick);
      stopTracking();
      activeRunPopupRef.current?.remove();
      activeRunPopupRef.current = null;
      hostPopupRef.current?.remove();
      hostPopupRef.current = null;
      hostSelectionMarkerRef.current?.remove();
      hostSelectionMarkerRef.current = null;
      gpsMarkerRef.current?.remove();
      gpsMarkerRef.current = null;
      setRunnerAnchor(undefined);
      map.remove();
    };
    // Map object intentionally survives sensor polling and result updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglRetry, streetMap]);

  // Camera and marker only. Hosting, radar, and community layers must
  // never infer live GPS from this provisional point.
  const pin = userCoords ?? displayPin;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const requested = previousRecenter.current !== recenterTick;
    // Locate resumes tracking. An event visit, a gesture or placement owns
    // the camera until then, even if the first real GPS fix arrives late.
    if (!requested && (eventCameraRef.current?.flying || activeRunPopupRef.current || hostPopupRef.current || aiming.current)) {
      releaseCamera();
      if (pin && finiteCoords(pin)) firstGPS.current = true;
      if (ipCoords && finiteCoords(ipCoords)) firstIP.current = true;
      return;
    }
    if (requested) {
      // The event can remain in view after centering on the last known pin.
      // Retire its card so it cannot suppress the requested fresh fix.
      eventCameraRef.current?.cancel();
      activeRunPopupRef.current?.remove();
      followRunner.current = true;
    }
    if (!followRunner.current || view !== 'map') return;
    const followFix = !requested && performance.now() < recenterDeadline.current;
    if (requested) recenterDeadline.current = performance.now() + 20000;
    if (pin && finiteCoords(pin)) {
      if (!firstGPS.current || requested || followFix) {
        // Follow the first confirmed fix, unless a drag has cancelled it.
        if (displayPin) recenterDeadline.current = performance.now() + 20000;
        else if (followFix) recenterDeadline.current = 0;
        map.easeTo({ center: [pin.lng, pin.lat], zoom: Math.max(map.getZoom(), 16.65), pitch: tilted ? cityPitch : 0, duration: 450 });
        firstGPS.current = true;
      } else if (streetMap && userCoords && !displayPin && !pinWarning && !hotspotDemoEnabled &&
        !map.isMoving() && followMovement(map.getCenter(),userCoords,map.getZoom())) {
        // Preserve the chosen projection. MapLibre honors reduced motion.
        map.easeTo({center:[userCoords.lng,userCoords.lat],duration:550});
      }
    } else if (ipCoords && finiteCoords(ipCoords) && !firstIP.current) {
      map.easeTo({ center: [ipCoords.lng, ipCoords.lat], zoom: Math.max(map.getZoom(), 13), duration: 450 });
      firstIP.current = true;
    }
    previousRecenter.current = recenterTick;
  }, [ready, pin?.lat, pin?.lng, pin?.sampledAtMs, displayPin, ipCoords?.lat, ipCoords?.lng, recenterTick, view, streetMap, pinWarning, hotspotDemoEnabled]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    syncRadar(map, userCoords);
  }, [ready, userCoords?.lat, userCoords?.lng]);

  // GPS location moves independently; keep the same map and the same race popup.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (pin && finiteCoords(pin)) {
      if (!gpsMarkerRef.current) {
        const anchor=markerElement('gps', '#1b80ff');
        setRunnerAnchor(anchor);
        gpsMarkerRef.current = new Marker({
          element: markerShell(anchor),
          anchor: 'center',
        }).setLngLat([pin.lng, pin.lat]).addTo(map);
      } else {
        gpsMarkerRef.current.setLngLat([pin.lng, pin.lat]);
      }
    } else {
      gpsMarkerRef.current?.remove();
      gpsMarkerRef.current = null;
      setRunnerAnchor(undefined);
    }
    // A selected host point is only actionable while it remains inside real GPS range.
    const hostPoint = hostSelectionMarkerRef.current?.getLngLat();
    if (hostPoint && !canHostAt(userCoords, hostPoint)) hostPopupRef.current?.remove();
    syncDistantDots(map, livePlayersRef.current, liveRunsRef.current, userCoords, liveRegionalRef.current);
    refreshVisiblePins();
  }, [ready, userCoords?.lat, userCoords?.lng, userCoords?.accuracyMeters, userCoords?.sampledAtMs, displayPin]);

  // A silent watch can go stale without a change of position. Only
  // update the existing marker, keeping camera and host selection still.
  useEffect(() => {
    const marker = gpsMarkerRef.current?.getElement().querySelector('button');
    if (!marker) return;
    const warning = displayPin ? 'stale' : pinWarning;
    marker.classList.toggle('is-provisional', Boolean(displayPin));
    if (warning) marker.dataset.warning = warning;
    else delete marker.dataset.warning;
    marker.setAttribute('aria-label', warning === 'weak' ? 'Ungenauer GPS-Standort'
      : warning ? 'Letzter Kartenpunkt' : 'Dein GPS-Standort');
  }, [ready, pin?.lat, pin?.lng, displayPin, pinWarning]);

  // GPS geolocation watches can pause while iOS Safari is stationary.
  // Re-evaluate the device-only badge timestamps while the map is visible;
  // the satellite must disappear when its last fix becomes stale. No extra
  // network requests, geolocation reads or WebGL redraw loop are created.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const refreshGpsBadge = () => {
      if (document.hidden) return;
      syncDistantDots(map, livePlayersRef.current, liveRunsRef.current,
        latestGpsRef.current, liveRegionalRef.current);
      refreshVisiblePins();
    };
    const interval = window.setInterval(refreshGpsBadge, 15_000);
    document.addEventListener('visibilitychange', refreshGpsBadge);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshGpsBadge);
    };
  }, [ready]);

  // MapLibre HTML Markers can be rendered at a screen edge even when their
  // geographic anchor is far outside a pitched/rotated visible map. Check both
  // the actual geo bounds and screen projection on every camera move.
  const refreshVisiblePins = () => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const container = map.getContainer();
    const {clientWidth: width, clientHeight: height} = container;
    const canvas = map.getCanvas();
    // Rotation can resize the container one tick before MapLibre updates
    // its projection. Wait for the map's resize event instead of clipping
    // portrait pixels against landscape bounds. Allow DPR rounding.
    if (Math.abs(canvas.clientWidth - width) > 1 || Math.abs(canvas.clientHeight - height) > 1) return;
    const rect = container.getBoundingClientRect();
    const header = document.querySelector('.runnit-arcade-map-switch')?.getBoundingClientRect();
    const dock = document.querySelector('.runnit-game-dock')?.getBoundingClientRect();
    const viewport = {
      width,
      height,
      top: header ? Math.max(22, header.bottom - rect.top + 12) : 22,
      bottom: dock ? Math.min(height - 22, dock.top - rect.top - 12) : height - 22,
      left: 23,
      right: 23,
    };
    const bounds = map.getBounds();
    const opacity = markerPinOpacityAtZoom(map.getZoom());
    const scale = markerScaleAtZoom(map.getZoom());
    const updateMarker = (marker: Marker, geo: MapCoordinate) => {
      const geographicMatch = validMapPoint(geo) && bounds.contains([geo.lng, geo.lat]);
      const screen = geographicMatch ? map.project([geo.lng, geo.lat]) : { x: NaN, y: NaN };
      const visible = opacity > 0 && markerInViewport(geographicMatch, screen, viewport);
      const shell = marker.getElement();
      // An inline style wins over the decorative CSS display:grid rule.
      shell.style.display = visible ? '' : 'none';
      shell.style.opacity = String(opacity);
      shell.style.pointerEvents = opacity >= 0.8 ? '' : 'none';
      // The shell retains the geographic transform owned by MapLibre.
      const button = shell.firstElementChild as HTMLElement | null;
      if (button) {
        button.style.transform = 'scale(' + scale + ')';
        if (button.classList.contains('event-beacon')) button.style.setProperty('--event-zoom', String(scale));
        button.style.pointerEvents = opacity >= 0.8 ? 'auto' : 'none';
      }
    };
    for (const item of [...visiblePlayersRef.current, ...visibleRunsRef.current]) {
      updateMarker(item.marker, item.point);
    }
    // Reuse badge DOM between map movements so the interface never flashes.
    const setGroupBadge = (marker: Marker, count: number, label = '') => {
      const button = marker.getElement().firstElementChild as HTMLElement | null;
      if (!button) return;
      const current = Number(button.dataset.groupCount || '0');
      if (current === count) return;
      button.dataset.groupCount = String(count);
      button.querySelector('.runnit-gl-run-group-count')?.remove();
      button.classList.toggle('is-run-group', count > 1);
      button.setAttribute('aria-label', count > 1 ? label : (button.dataset.baseLabel || 'Rennen'));
      if (count > 1) {
        const badge = document.createElement('span');
        badge.className = 'runnit-gl-run-group-count';
        badge.textContent = String(count);
        badge.setAttribute('aria-hidden', 'true');
        button.appendChild(badge);
      }
    };
    const eligible = visibleRunsRef.current.flatMap((item, index) => {
      if (item.marker.getElement().style.display === 'none') return [];
      const point = map.project([item.point.lng, item.point.lat]);
      return [{ index, x: point.x, y: point.y, isOwn: item.isOwn, isDemo: item.isDemo }];
    });
    const clusters = groupOverlappingRuns(eligible, runMarkerSpacing(scale));
    const counts = new Map<number, { count: number; label: string }>();
    const covered = new Set<number>();
    for (const group of clusters) {
      if (group.members.length < 2) continue;
      counts.set(group.anchor, {
        count: group.members.length,
        label: group.members.length + ' Rennen an diesem Standort, davon ' + group.demoCount + ' Demo. Antippen zum Erkunden',
      });
      for (const index of group.members) {
        if (index !== group.anchor) covered.add(index);
      }
    }
    visibleRunsRef.current.forEach((item, index) => {
      const group = counts.get(index);
      setGroupBadge(item.marker, group?.count ?? 0, group?.label);
      if (covered.has(index)) item.marker.getElement().style.display = 'none';
    });
    // At close street zoom the own event flag must NOT wear a blue satellite.
    // The local athlete keeps its independent GPS anchor.
    // The combined cyan accessory belongs exclusively to low-zoom real orbs.
    // Clip the provisional marker too. Its anchor is display-only and
    // never enters the GPS, hosting or community-layer refs.
    const gps = latestGpsRef.current ?? gpsMarkerRef.current?.getLngLat();
    if (gpsMarkerRef.current && gps && validMapPoint(gps)) {
      updateMarker(gpsMarkerRef.current, gps);
    }

    // A detail popup should not float over an entire continent or under UI
    // chrome after the associated race has left the visible, usable map.
    for (const popup of [activeRunPopupRef.current, hostPopupRef.current]) {
      if (!popup) continue;
      const location = popup.getLngLat();
      const geographicMatch = bounds.contains([location.lng, location.lat]);
      const projected = geographicMatch ? map.project([location.lng, location.lat]) : { x: NaN, y: NaN };
      if (map.getZoom() < PIN_FADE_END_ZOOM || !markerInViewport(geographicMatch, projected, viewport)) {
        popup.remove();
      }
    }
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const onCameraMove = () => refreshVisiblePins();
    map.on('move', onCameraMove);
    map.on('moveend', onCameraMove);
    map.on('resize', onCameraMove);
    window.addEventListener('resize', onCameraMove);
    refreshVisiblePins();
    return () => {
      map.off('move', onCameraMove);
      map.off('moveend', onCameraMove);
      map.off('resize', onCameraMove);
      window.removeEventListener('resize', onCameraMove);
    };
    // The single map instance stays mounted; marker refs are updated separately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Long-press is reserved for empty map canvas, not for a marker or a UI tab.
  // A drag or pinch cancels it; desktop right-click is an equivalent gesture.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || view !== 'map') return;
    let active = true;
    const current = () => active && mapRef.current === map && latestViewRef.current === 'map';
    const canvas = map.getCanvas();
    let pressTimer: ReturnType<typeof setTimeout> | null = null;
    let origin: { id: number; x: number; y: number } | null = null;
    let lastOpened = 0;

    const discard = () => {
      if (pressTimer !== null) clearTimeout(pressTimer);
      pressTimer = null;
      origin = null;
    };
    // Preview pulse exists ONLY while the "RENNEN HIER" chooser is visible.
    // Never retain it beneath a real event flag or the next setup dialog.
    const clearHostSelection = () => {
      hostSelectionMarkerRef.current?.remove();
      hostSelectionMarkerRef.current = null;
    };
    const closeHostPopup = () => {
      hostPopupRef.current?.remove();
      hostPopupRef.current = null;
      clearHostSelection();
    };
    const openAt = (position: MapCoordinate) => {
      if (!current() || aiming.current || Date.now() - lastOpened < 900) return;
      lastOpened = Date.now();
      ignoreMapClickUntilRef.current = Date.now() + 900;
      closeHostPopup();
      const gps = latestGpsRef.current;
      if (!validMapPoint(gps)) {
        callbacks.current.onInvalidHostAt('Zum Platzieren eines Rennens benötigst du einen GPS-Standort.');
        return;
      }
      if (!canHostAt(gps, position)) {
        callbacks.current.onInvalidHostAt('Der Punkt liegt außerhalb deines 500-m-Radars. Wähle eine Stelle innerhalb des cyanfarbenen Kreises.');
        return;
      }
      if (!confirmPoint(position)) return;
      activeRunPopupRef.current?.remove();
      activeRunPopupRef.current = null;
      // A real geographic MapLibre marker, not a screen-fixed decoration.
      const anchor = document.createElement('div');
      anchor.className = 'runnit-gl-host-pulse';
      anchor.setAttribute('aria-hidden', 'true');
      hostSelectionMarkerRef.current = new Marker({ element: anchor, anchor: 'center' })
        .setLngLat([position.lng, position.lat]).addTo(map);

      const root = document.createElement('div');
      root.className = 'runnit-gl-host-details';
      const title = document.createElement('strong');
      title.textContent = 'RENNEN HIER';
      root.appendChild(title);
      const info = document.createElement('p');
      info.textContent = 'IM RADAR · ' + Math.round(mapDistanceMeters(gps, position)) + ' M VON DIR';
      root.appendChild(info);
      const create = document.createElement('button');
      create.type = 'button';
      create.className = 'runnit-gl-host-cta';
      create.textContent = 'WEITER ›';
      create.addEventListener('click', (event) => {
        event.stopPropagation();
        if (!current() || hostPopupRef.current !== popup) return;
        if (!canHostAt(latestGpsRef.current, position) || !confirmPoint(position)) {
          closeHostPopup();
          return;
        }
        // Leaving the point-picker removes its marker IMMEDIATELY;
        // a confirmed duel replaces it with the normal event flag.
        closeHostPopup();
        callbacks.current.onHostAt(position);
      });
      root.appendChild(create);
      const popup = new Popup({
        className: 'runnit-gl-host-popup',
        closeButton: true,
        closeOnClick: false,
        closeOnMove: false,
        maxWidth: '188px',
        offset: 18,
      }).setLngLat([position.lng, position.lat]).setDOMContent(root);
      popup.setPadding({ top: 175, right: 15, bottom: 145, left: 15 });
      popup.on('close', () => {
        if (hostPopupRef.current !== popup) return;
        hostPopupRef.current = null;
        setHostPreview(false);
        if (mapRef.current === map) setPopupVisible(Boolean(activeRunPopupRef.current));
        clearHostSelection();
      });
      popup.addTo(map);
      hostPopupRef.current = popup;
      setHostPreview(true);
      // The chooser lives on the map canvas, away from the 2D/3D rail.
      // Only an actual race detail popup needs to obscure tilt controls.
      setPopupVisible(false);
    };

    const pointFromPointer = (ev: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const lngLat = map.unproject([ev.clientX - rect.left, ev.clientY - rect.top]);
      return { lat: lngLat.lat, lng: lngLat.lng };
    };
    const onPointerDown = (ev: PointerEvent) => {
      if (!current() || aiming.current || !ev.isPrimary || ev.button !== 0 || ev.pointerType === 'mouse' && ev.buttons !== 1) return;
      discard();
      origin = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
      const location = pointFromPointer(ev);
      pressTimer = setTimeout(() => {
        if (!origin || origin.id !== ev.pointerId) return;
        pressTimer = null;
        openAt(location);
      }, 600);
    };
    const onPointerMove = (ev: PointerEvent) => {
      if (!origin || origin.id !== ev.pointerId) return;
      if (Math.hypot(ev.clientX - origin.x, ev.clientY - origin.y) > 12) discard();
    };
    const onPointerUp = (ev: PointerEvent) => {
      if (origin && origin.id === ev.pointerId) discard();
    };
    const onRightClick = (ev: import('maplibre-gl').MapMouseEvent) => {
      ev.originalEvent.preventDefault();
      // Mobile uses the pointer timer; avoid a second popup when iOS emits
      // a synthetic contextmenu on finger release after a long hold.
      if (ev.originalEvent.button !== 2) return;
      discard();
      openAt({ lat: ev.lngLat.lat, lng: ev.lngLat.lng });
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    map.on('dragstart', discard);
    map.on('zoomstart', discard);
    map.on('contextmenu', onRightClick);
    return () => {
      active = false;
      discard();
      closeHostPopup();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      map.off('dragstart', discard);
      map.off('zoomstart', discard);
      map.off('contextmenu', onRightClick);
    };
  }, [ready, view]);

  // Purely local, explicitly opted-in load simulation. It never writes a
  // database record or contributes to the real community source.
  useEffect(() => {
    const map = mapRef.current;
    if (map && ready) syncHotspotTestLayers(map, hotspotDemoEnabled);
  }, [ready, hotspotDemoEnabled]);

  // A slow, low-frequency breathing halo; sprites themselves are static
  // GPU textures. Keep the animation offscreen/reduced-motion safe.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !hotspotDemoEnabled || view !== 'map') return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const auraLayer = 'runnit-test-hub-aura';
    let frame = 0;
    let active = true;
    let revision = 0;
    let pulseInterval: number | null = null;
    const current = () => active && mapRef.current === map &&
      hotspotEnabledRef.current && latestViewRef.current === 'map';
    const stop = () => {
      revision++;
      if (pulseInterval !== null) window.clearInterval(pulseInterval);
      pulseInterval = null;
    };
    const resetAura = () => {
      if (mapRef.current === map && map.getLayer(auraLayer))
        map.setPaintProperty(auraLayer, 'circle-opacity',
          ['interpolate', ['linear'], ['zoom'], 0, .07, 8, .11, 12.8, 0]);
    };
    const reconcile = () => {
      if (!current()) { stop(); return; }
      if (document.hidden || motion.matches) {
        stop();
        resetAura();
        return;
      }
      if (pulseInterval !== null) return;
      const generation = ++revision;
      const pulse = () => {
        if (!current() || generation !== revision || motion.matches) return;
        if (document.hidden || !map.getLayer(auraLayer)) return;
        frame = (frame + 1) % 16;
        const alpha = .085 + .018 * Math.sin(frame * Math.PI / 8);
        map.setPaintProperty(auraLayer, 'circle-opacity',
          ['interpolate', ['linear'], ['zoom'], 0, alpha, 8, alpha + .025, 12.8, 0]);
      };
      pulseInterval = window.setInterval(pulse, 320);
    };
    document.addEventListener('visibilitychange', reconcile);
    motion.addEventListener('change', reconcile);
    reconcile();
    return () => {
      active = false;
      stop();
      document.removeEventListener('visibilitychange', reconcile);
      motion.removeEventListener('change', reconcile);
      resetAura();
    };
  }, [ready, hotspotDemoEnabled, view]);

  // Focus buttons fly between the three synthetic scenes. The user can pan
  // and pinch afterward; camera movements do not retrigger this effect.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !hotspotDemoEnabled) return;
    const seed = HOTSPOT_TEST_SCENARIOS.find(item => item.cityId === hotspotFocus.city);
    map.easeTo({
      center: seed ? [seed.lng, seed.lat] : [10.43, 48.58],
      zoom: seed ? 9 : 6.5,
      pitch: 0,
      bearing: 0,
      duration: 500,
    });
  }, [ready, hotspotDemoEnabled, hotspotFocus.tick]);

  // Data changes are reflected on the low-zoom WebGL layer without rebuilding
  // either the map or the detailed marker DOM nodes.
  useEffect(() => {
    const map = mapRef.current;
    if (map && ready) syncDistantDots(map, livePlayersRef.current, liveRunsRef.current, latestGpsRef.current, liveRegionalRef.current);
  }, [ready, playerMarkerKey, runMarkerKey, regionalMarkerKey]);

  // Green/yellow demo runners still open the leaderboard, never a race popup.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    let active = true;
    const markers: Marker[] = [];
    const visibleMarkers: Array<{ marker: Marker; point: MapCoordinate }> = [];
    for (const person of players) {
      if (person.source === 'server-unverified' || !finiteCoords(person.location)) continue;
      const el = markerElement('runner', '#a985ff', person.source === 'demo');
      el.addEventListener('click', (event) => {
        event.stopPropagation();
        if (!active || mapRef.current !== map || latestViewRef.current !== 'map') return;
        if (!livePlayersRef.current.some(live => live.id === person.id && live.source === person.source &&
            live.location.lat === person.location.lat && live.location.lng === person.location.lng)) return;
        callbacks.current.onGhostClick();
      });
      const marker = new Marker({ element: markerShell(el), anchor: 'center' })
        .setLngLat([person.location.lng, person.location.lat]).addTo(map);
      markers.push(marker);
      visibleMarkers.push({ marker, point: person.location });
    }
    visiblePlayersRef.current = visibleMarkers;
    refreshVisiblePins();
    return () => {
      active = false;
      visiblePlayersRef.current = [];
      for (const marker of markers) marker.remove();
    };
    // playerMarkerKey is intentionally independent of live GPS and race entries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, playerMarkerKey]);

  // Event beacons own a geographically anchored popup for exactly THAT run.
  // Unlike the previous combined effect, GPS updates do not destroy or move it.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    let active = true;
    const current = () => active && mapRef.current === map && latestViewRef.current === 'map';
    const markers = new Map<string, Marker>();
    let selected: Marker | undefined;
    const camera = createEventCamera(map);
    eventCameraRef.current = camera;
    const closePopup = () => {
      selected = undefined;
      camera.cancel();
      activeRunPopupRef.current?.remove();
      activeRunPopupRef.current = null;
    };
    const onMapBackgroundClick = () => {
      if (!current() || Date.now() < ignoreMapClickUntilRef.current) return;
      closePopup();
      hostPopupRef.current?.remove();
      hostPopupRef.current = null;
    };
    map.on('click', onMapBackgroundClick);

    const createMarker = (originalRun: ArcadeVectorRun, key: string) => {
      const el = markerElement('run', originalRun.isOwn ? '#c9ff0b' : '#f13edc', originalRun.isDemo);
      if (originalRun.isOwn) el.classList.add('is-own');
      const marker = new Marker({ element: markerShell(el), anchor: 'bottom' })
        .setLngLat(eventPopupLngLat(originalRun))
        .addTo(map);
      const markerCurrent = () => current() && markers.get(key) === marker;

      const openDetails = (back?: () => void) => {
        if (!markerCurrent()) return;
        const selectedRun = liveRunsRef.current.find(run => run.id === originalRun.id);
        if (!selectedRun || runMarkerIdentity(selectedRun) !== key) return;
        // Do not briefly expose a join action on a race whose server deadline
        // has already passed but whose status-change event is still in flight.
        if (!selectedRun.isDemo && selectedRun.expiresAt &&
            openEventMsLeft(selectedRun.expiresAt) === 0) {
          callbacks.current.onRunExpired(selectedRun.id);
          return;
        }
        const eventPosition = eventPopupLngLat(selectedRun);
        closePopup();
        hostPopupRef.current?.remove();
        hostPopupRef.current = null;
        const popupCurrent = () => markerCurrent() && activeRunPopupRef.current === popup;
        const livePopupRun = () => {
          if (!popupCurrent()) return null;
          const live = liveRunsRef.current.find(run => run.id === selectedRun.id);
          // A pending render may not have cleaned up this popup yet.
          if (!live || runMarkerIdentity(live) !== key) {
            popup.remove();
            return null;
          }
          return live;
        };
        const allowAction = () => {
          const live = livePopupRun();
          if (!live) return false;
          if (!live.isDemo && live.expiresAt && openEventMsLeft(live.expiresAt) === 0) {
            updatePopupClock();
            return false;
          }
          return true;
        };
        const detail = detailElement(selectedRun,
          () => { if (allowAction()) callbacks.current.onJoinRun(selectedRun.id); },
          () => { if (allowAction()) callbacks.current.onCancelRun(selectedRun.id); });
        const clock = detail.querySelector<HTMLTimeElement>('.runnit-gl-run-expiry time');
        const expiryBox = detail.querySelector<HTMLElement>('.runnit-gl-run-expiry');
        const action = detail.querySelector<HTMLButtonElement>('.runnit-gl-run-cta');
        const popup = new Popup({
          className: 'runnit-gl-race-popup' + (selectedRun.isOwn ? ' is-own-popup' : '') + (back ? ' event-landing' : ''),
          maxWidth: selectedRun.isOwn ? '242px' : '290px',
          offset: back ? 78 : 23,
          closeButton: true,
          closeOnClick: false,
          closeOnMove: false,
        })
          .setLngLat(eventPosition)
          .setDOMContent(detail);
        let expiryInterval: number | null = null;
        const updatePopupClock = () => {
          const live = livePopupRun();
          if (!live || live.isDemo || !live.expiresAt) return;
          const msLeft = openEventMsLeft(live.expiresAt);
          if (clock) {
            clock.dateTime = live.expiresAt;
            clock.textContent = openEventClockLabel(live.expiresAt);
          }
          expiryBox?.classList.toggle('is-urgent', msLeft > 0 && msLeft <= 300_000);
          if (msLeft === 0) {
            if (action) action.disabled = true;
            popup.remove();
            // The server cron expires the database row. Client cleanup only
            // removes an already-expired open challenge from every map view.
            callbacks.current.onRunExpired(selectedRun.id);
          }
        };
        const onPageVisible = () => {
          if (!document.hidden) updatePopupClock();
        };
        popup.setPadding({ top: 190, right: 18, bottom: 155, left: 18 });
        let returnOnClose = false;
        popup.on('close', () => {
          if (expiryInterval !== null) window.clearInterval(expiryInterval);
          expiryInterval = null;
          document.removeEventListener('visibilitychange', onPageVisible);
          if (activeRunPopupRef.current !== popup) return;
          el.classList.remove('is-viewing');
          selected = undefined;
          updateEventDistance.current = undefined;
          activeRunPopupRef.current = null;
          if (mapRef.current === map) setPopupVisible(false);
          if (returnOnClose && current()) back?.();
        });
        popup.addTo(map);
        if (back) {
          el.classList.add('is-viewing');
          const close = popup.getElement().querySelector<HTMLButtonElement>('.maplibregl-popup-close-button');
          close?.setAttribute('aria-label', 'Event schließen und zur vorherigen Ansicht zurückkehren');
          // MapLibre also fires close on expiry, cleanup and data updates.
          close?.addEventListener('click', () => { returnOnClose = true; }, {capture: true});
        }
        const distanceLine = detail.querySelector('.event-runner, .event-distance');
        updateEventDistance.current = () => {
          const live = livePopupRun();
          if (!live || !distanceLine) return;
          const label = eventRunnerText(live);
          if (distanceLine.textContent !== label) distanceLine.textContent = label;
        };
        selected = marker;
        activeRunPopupRef.current = popup;
        setPopupVisible(true);
        callbacks.current.onSelectRun(selectedRun.id);
        if (selectedRun.expiresAt && !selectedRun.isDemo) {
          // Isolated 1Hz clock only while this popup is open; no map rerender.
          expiryInterval = window.setInterval(updatePopupClock, 1000);
          document.addEventListener('visibilitychange', onPageVisible);
          updatePopupClock();
        }
        if (!popupCurrent() || back) return;

        // Leave room ABOVE the event for the entire detail card and BELOW it
        // for the bottom dock. Never pan towards the runner's GPS position.
        const rect = map.getContainer().getBoundingClientRect();
        const header = document.querySelector('.runnit-arcade-map-switch')?.getBoundingClientRect();
        const dock = document.querySelector('.runnit-game-dock')?.getBoundingClientRect();
        const top = header ? header.bottom - rect.top + 16 : 190;
        const bottom = dock ? dock.top - rect.top - 22 : map.getContainer().clientHeight - 100;
        const targetY = Math.max(top + 190, Math.min(bottom - 30, top + (bottom - top) * 0.68));
        const point = map.project(eventPosition);
        const { clientWidth, clientHeight } = map.getContainer();
        if (Math.abs(point.y - targetY) > 35 ||
            point.x < 35 || point.x > clientWidth - 35) {
          map.easeTo({ center: eventPosition, offset: [0, targetY - clientHeight / 2], duration: 260 });
        }
      };
      el.addEventListener('click', (event) => {
        // Prevent MapLibre's background-click handler from instantly closing it.
        event.preventDefault();
        event.stopPropagation();
        if (!markerCurrent()) return;

        const groupCount = Number(el.dataset.groupCount || '0');
        if (groupCount > 1) {
          // A delayed fix from Locate must not undo the user's group zoom.
          releaseCamera();
          closePopup();
          // Keep geographic anchors intact. Reveal individual flags with zoom;
          // exact coordinate duplicates open the searchable list at street scale.
          if (map.getZoom() < 17.2) {
            map.easeTo({
              center: eventPopupLngLat(originalRun),
              zoom: Math.min(map.getZoom() + 1.7, 18),
              duration: 340,
            });
          } else {
            callbacks.current.onOpenRunGroup();
          }
          return;
        }
        if (el.classList.contains('is-approaching') || el.classList.contains('is-viewing')) return;
        const run = liveRunsRef.current.find(item => item.id === originalRun.id);
        if (!run || runMarkerIdentity(run) !== key) return;
        if (run.isDemo || (run.expiresAt && !openEventMsLeft(run.expiresAt))) {
          openDetails();
          return;
        }
        closePopup();
        hostPopupRef.current?.remove();
        hostPopupRef.current = null;
        releaseCamera();
        selected = marker;
        camera.visit(eventPopupLngLat(run), el, openDetails);
      });
      return marker;
    };

    // Keep an unrelated race appearing or expiring from interrupting a visit.
    syncRunMarkers.current = () => {
      const remaining = new Set(markers.keys());
      const visibleMarkers: typeof visibleRunsRef.current = [];
      for (const run of liveRunsRef.current) {
        if (!finiteCoords(run.location)) continue;
        const key = runMarkerIdentity(run);
        remaining.delete(key);
        const marker = markers.get(key) ?? createMarker(run, key);
        markers.set(key, marker);
        visibleMarkers.push({ id: run.id, marker, point: run.location, isDemo: run.isDemo, isOwn: run.isOwn });
      }
      visibleRunsRef.current = visibleMarkers;
      for (const key of remaining) {
        const marker = markers.get(key)!;
        markers.delete(key);
        if (selected === marker) closePopup();
        marker.remove();
      }
      refreshVisiblePins();
    };
    return () => {
      active = false;
      if (eventCameraRef.current === camera) eventCameraRef.current = undefined;
      syncRunMarkers.current = undefined;
      updateEventDistance.current = undefined;
      visibleRunsRef.current = [];
      map.off('click', onMapBackgroundClick);
      closePopup();
      for (const marker of markers.values()) marker.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    syncRunMarkers.current?.();
  }, [ready, runMarkerKey]);

  useEffect(() => { updateEventDistance.current?.(); }, [runs]);

  useEffect(() => {
    if (view === 'list') {
      eventCameraRef.current?.cancel();
      activeRunPopupRef.current?.remove();
      activeRunPopupRef.current = null;
      hostPopupRef.current?.remove();
      hostPopupRef.current = null;
    }
  }, [view]);

  useEffect(() => {
    if (!mapRef.current && retryTick > 0) setWebglRetry(retryTick);
  }, [retryTick]);

  useEffect(() => {
    // A retry reinitializes the vector style, then style.load rebuilds 3D + radar.
    const map = mapRef.current;
    if (!map || retryTick <= 0) return;
    try {
      // An explicit retry must reload even when the style URL is unchanged.
      if (coverage.current?.isLost()) {
        // Fresh instance. Reattach the input and marker effects and
        // recenter on the next fix even if its coordinates did not change.
        setReady(false);
        setPopupVisible(false);
        firstGPS.current = firstIP.current = false;
        followRunner.current = true;
        setWebglRetry(retryTick);
        return;
      }
      coverage.current?.loading();
      setMapped(false);
      map.setStyle(STYLE_URL, { diff: false });
    } catch {
      if (mapRef.current === map) callbacks.current.onTilesError();
    }
  }, [retryTick]);

  return (
    <>
      <div ref={canvasRef} className="runnit-gl-canvas" role="application" aria-label={canPickStart
        ? 'Dreidimensionale Karte mit Rennen in deiner Nähe. Zum Veranstalten Karte an einem Punkt im 500-Meter-Radar länger gedrückt halten.'
        : 'Dreidimensionale Karte mit Rennen in deiner Nähe.'} />
      {streetMap && runnerId && ready && mapped && view==='map' && mapRef.current &&
        <MapClimate key={runnerId} userId={runnerId} session={runnerSession} map={mapRef.current} obscured={hostPreview||popupVisible}/>}
      <div ref={atmosphereRef} className={'runnit-gl-distance-atmosphere' + (view === 'list' ? ' is-hidden' : '')} aria-hidden="true" />
      {runnerId && runnerAnchor && userCoords && !displayPin && view==='map' && ready && mapRef.current &&
        <MapRunner key={runnerId} userId={runnerId} map={mapRef.current} anchor={runnerAnchor} location={userCoords}
          accuracyMeters={userCoords.accuracyMeters}
          compass={mapped && !popupVisible && !hostPreview} warning={!!pinWarning} stride={stride}/>}
      {streetMap && view === 'map' && ready && mapped && canPickStart &&
        userCoords && mapRef.current && !hostPreview && !popupVisible &&
        <MapStart aiming={aiming} gps={userCoords} map={mapRef.current} onChoose={position => { if (confirmPoint(position)) onHostAt(position); }} />}
      {view === 'map' && <button
        type="button"
        className={'runnit-gl-tilt-button' + (popupVisible ? ' is-obscured-by-popup' : '')}
        aria-label={tilted ? 'Zur flachen 2D-Karte wechseln' : 'Zur schrägen 3D-Karte wechseln'}
        aria-pressed={tilted}
        aria-hidden={popupVisible}
        disabled={popupVisible}
        onClick={() => {
          const next = !tilted;
          setTilted(next);
          mapRef.current?.easeTo({ pitch: next ? cityPitch : 0, bearing: next ? BEARING_DEGREES : 0, duration: 350 });
        }}
      >{tilted ? '3D' : '2D'}</button>}
    </>
  );
}
