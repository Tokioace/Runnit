import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reconcileOpenRaces } from '../src/lib/reconcileOpenRaces.ts';
import { buildCommunityCollections, syncCommunityLayers, COMMUNITY_REAL_SOURCE, COMMUNITY_GPS_SOURCE } from '../src/lib/mapCommunityLayers.ts';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('background race refresh preserves order and keeps own pending race', () => {
  const old = [
    { id: 'a', hostUserId: 'other', distanceMeters: 50 },
    { id: 'mine', hostUserId: 'self', distanceMeters: 75 },
    { id: 'b', hostUserId: 'other', distanceMeters: 100 },
  ];
  const incoming = [
    { id: 'b', hostUserId: 'other', distanceMeters: 100 },
    { id: 'a', hostUserId: 'other', distanceMeters: 75 },
    { id: 'new', hostUserId: 'other', distanceMeters: 50 },
  ];
  const result = reconcileOpenRaces(old, incoming, 'self');
  assert.deepEqual(result.map(x => x.id), ['a', 'mine', 'b', 'new']);
  assert.equal(result[0].distanceMeters, 75);
  assert.deepEqual(old.map(x => x.id), ['a', 'mine', 'b']);
});

test('cancelled or missing foreign races disappear while own demo is not retained', () => {
  const old = [
    { id: 'gone', hostUserId: 'other' },
    { id: 'demo-run-0', hostUserId: 'self' },
    { id: 'my-own', hostUserId: 'self' },
  ];
  assert.deepEqual(reconcileOpenRaces(old, [], 'self').map(x => x.id), ['my-own']);
  assert.deepEqual(reconcileOpenRaces([], [{ id: 'new', hostUserId: 'x' }], 'self').map(x => x.id), ['new']);
});

test('regional clusters cannot count demo players, demo races or the device GPS', () => {
  const collections = buildCommunityCollections([
    { id: 'r1', lat: 48.947, lng: 9.42, kind: 'race', isOwn: true },
    { id: 'r1', lat: 48.947, lng: 9.42, kind: 'race' },
    { id: 'r2', lat: 52.5, lng: 13.4, kind: 'race' },
    { id: 'fake-player', lat: 48.948, lng: 9.423, kind: 'demo-player' },
    { id: 'fake-race', lat: 48.949, lng: 9.427, kind: 'demo-race' },
    { id: 'invalid', lat: NaN, lng: 9.42, kind: 'race' },
  ], { lat: 48.9, lng: 9.4 });
  assert.equal(collections.real.features.length, 2);
  assert.equal(collections.demo.features.length, 2);
  assert.equal(collections.gps.features.length, 1);
  assert.deepEqual(collections.real.features[1].geometry.coordinates, [13.4, 52.5]);
  assert.ok(collections.real.features.every(f => f.geometry.coordinates[0] !== 9.4));
});

test('stationary fixes only reload changed GeoJSON, including badge expiry and restored styles', () => {
  const updates = [];
  const sources = new Map();
  const map = {
    getSource(id) {
      if (!sources.has(id)) {
        let data = { type: 'FeatureCollection', features: [] };
        sources.set(id, {
          serialize: () => ({ type: 'geojson', data }),
          setData(next) { updates.push(id); data = next; },
        });
      }
      return sources.get(id);
    },
  };
  const coords = { lat: 48.947, lng: 9.42 };
  const fix = { ...coords, accuracyMeters: 3, sampledAtMs: Date.now() };
  for (let i=0; i<60; i++) syncCommunityLayers(map, [], { ...fix, sampledAtMs: fix.sampledAtMs-i });
  assert.deepEqual(updates.splice(0), [COMMUNITY_GPS_SOURCE]);
  const race = { ...coords, id:'mine', kind:'race', isOwn:true };
  const badge = () => sources.get(COMMUNITY_REAL_SOURCE).serialize().data.features[0].properties;
  syncCommunityLayers(map, [race], fix);
  assert.equal(badge().nearbyGps, 1);
  syncCommunityLayers(map, [{ ...race }], { ...fix, sampledAtMs: fix.sampledAtMs-40_000 });
  assert.equal(badge().nearbyGps, 0);
  assert.equal(badge().gpsInRadius, 1);
  syncCommunityLayers(map, [race], { ...fix, accuracyMeters: 200 });
  assert.equal(badge().gpsInRadius, 0);
  assert.deepEqual(updates.splice(0), Array(3).fill(COMMUNITY_REAL_SOURCE));
  syncCommunityLayers(map, [race], { ...fix, lng: 9.44 });
  assert.deepEqual(updates.splice(0), [COMMUNITY_GPS_SOURCE]);
  sources.clear();
  syncCommunityLayers(map, [race], { ...fix, lng: 9.44 });
  assert.deepEqual(updates.splice(0), [COMMUNITY_REAL_SOURCE, COMMUNITY_GPS_SOURCE]);
  syncCommunityLayers(map, [], null);
  assert.deepEqual(updates.splice(0), [COMMUNITY_REAL_SOURCE, COMMUNITY_GPS_SOURCE]);
  for (const source of sources.values()) assert.deepEqual(source.serialize().data.features, []);
});

test('country map uses MapLibre clustering with real totals and zoom-to-explore', () => {
  const moduleSource = read('src/lib/mapCommunityLayers.ts');
  const mapSource = read('src/components/map/ArcadeMapLibreView.tsx');
  const screen = read('src/screens/MapScreen.tsx');
  assert.match(moduleSource, /cluster: true, clusterMaxZoom: 11, clusterRadius: 52/);
  assert.match(moduleSource, /installOnDemandRealEnergyOrbs\(map\)/);
  assert.match(moduleSource, /'icon-image': \['concat', ENERGY_ORB_PREFIX, '-open-race-'/);
  assert.match(moduleSource, /\['to-string', \['get', 'point_count'\]\]/);
  assert.doesNotMatch(moduleSource, /'text-field': \['get', 'point_count_abbreviated'\]/);
  assert.match(moduleSource, /'circle-radius': \['step', \['get', 'point_count'\]/);
  assert.match(mapSource, /map\.on\('click', COMMUNITY_CLUSTER_LAYER, onCommunityClusterClick\)/);
  assert.match(mapSource, /map\.easeTo\(\{ center: \[coordinates\[0\], coordinates\[1\]\]/);
  assert.match(screen, /regionalRuns=\{regionalRuns\}/);
  assert.match(screen, /\.eq\('status', 'open'\)/);
  assert.match(screen, /\.select\('id, location, expires_at'\)/);
  assert.match(screen, /!authUser \|\| !wideMapView/);
  // Normal map must not synthesize examples when no genuine race is returned.
  assert.doesNotMatch(screen, /DEMO · BEISPIELRENNEN/);
  assert.doesNotMatch(screen, /generateDemoRuns|generateCityPlayers|mapped = generateDemoRuns/);
});

test('automatic refresh cannot inject loading banners, reorder selected card or shift list', () => {
  const screen = read('src/screens/MapScreen.tsx');
  const chrome = read('src/components/map/ArcadeMapChrome.tsx');
  const css = read('src/styles/arcadeMap.css');
  assert.doesNotMatch(screen, /Loading…/);
  assert.doesNotMatch(chrome, /sort\(\(a, b\) => Number\(b\.id === selectedId\)/);
  assert.match(chrome, /const orderedEntries = entries/);
  assert.match(screen, /discoveryLoadedRef\.current/);
  assert.match(screen, /window\.setInterval\(\(\) => \{\s*if \(document.visibilityState === 'visible'\) setDiscoveryRefreshTick\(value => value \+ 1\);\s*\}, 90_000\)/);
  assert.match(css, /overflow-anchor:none/);
  assert.match(chrome, /runnit-arcade-live-dot/);
});

test('touch popups fit the iPhone viewport and action toasts expire', () => {
  const css = read('src/styles/maplibreArcade.css');
  const screen = read('src/screens/MapScreen.tsx');
  assert.match(css, /position:fixed!important/);
  assert.match(css, /max-width:calc\(100vw - 26px\)!important/);
  assert.match(css, /max-height:min\(50dvh,380px\)/);
  assert.match(screen, /setTimeout\(\(\) => setRaceNotice\(null\), 4200\)/);
});


test('real activity orbs derive only from verified open-race clusters and render count art lazily', () => {
  const community = read('src/lib/mapCommunityLayers.ts');
  const orbs = read('src/lib/mapEnergyOrb.ts');
  assert.match(community, /else if \(item\.kind === 'race'\)/);
  assert.match(community, /cluster: true, clusterMaxZoom: 11, clusterRadius: 52/);
  assert.match(community, /id: COMMUNITY_CLUSTER_LAYER, type: 'symbol', source: COMMUNITY_REAL_SOURCE/);
  assert.match(community, /filter: \['has', 'point_count'\]/);
  assert.match(orbs, /map\.setMissingStyleImageResolver\(\(id\) =>/);
  assert.match(orbs, /const match = \/\^runnit-energy-orb-\(open-race\|own-race\)/);
  assert.match(orbs, /Number\.isSafeInteger\(count\) \|\| count < 1/);
  assert.match(orbs, /drawEnergyOrb\(\{ id, tone: match\[1\] as 'open-race' \| 'own-race', count \}\)/);
  assert.doesNotMatch(orbs, /from\(['"]duels['"]\)|supabase|fetch\(/);
});
