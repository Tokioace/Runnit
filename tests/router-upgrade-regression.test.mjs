import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Source-level route contract after React Router 6 -> 7 migration.
// These assertions do not replace interactive Safari navigation tests.
const source = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('App.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function jsxAttributes(tag) {
  const result = new Map();
  for (const attr of tag.attributes.properties) {
    if (ts.isJsxAttribute(attr)) {
      const value = attr.initializer;
      if (value && ts.isStringLiteral(value)) result.set(attr.name.text, value.text);
      else result.set(attr.name.text, value?.getText(ast) ?? '');
    }
  }
  return result;
}

function collectRoutes() {
  const routes = [];
  const visit = (node) => {
    if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
        node.tagName.getText(ast) === 'Route') {
      routes.push(jsxAttributes(node));
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return routes;
}

test('router upgrade retains the walking field-test and distinct home/map routes', () => {
  const routes = collectRoutes();
  const paths = routes.map(r => r.get('path'));
  assert.equal(new Set(paths).size, paths.length, 'duplicate route paths');
  for (const path of ['/', '/home', '/map', '/gps-lab', '/gps-field-test']) {
    assert.ok(paths.includes(path), `missing route ${path}`);
  }
  assert.match(routes.find(r => r.get('path') === '/gps-field-test').get('element'), /GpsFieldTestScreen/);
  assert.match(routes.find(r => r.get('path') === '/home').get('element'), /DashboardScreen/);
  assert.match(routes.find(r => r.get('path') === '/map').get('element'), /MapScreen/);
});

test('router upgrade retains dedicated login/register and callback handling', () => {
  assert.match(source, /location\.pathname === '\/login'/);
  assert.match(source, /location\.pathname === '\/register'/);
  assert.match(source, /location\.pathname === AUTH_CALLBACK_PATH/);
  assert.match(source, /APP_PATHS\.has\(next\)/);
  assert.match(source, /<Navigate to=\{safeLoginReturnPath\(location\.search\)\} replace/);
});

test('unknown routes fall back to welcome rather than an external destination', () => {
  const fallback = collectRoutes().find(r => r.get('path') === '*');
  assert.ok(fallback);
  assert.match(fallback.get('element'), /<Navigate to="\/" replace/);
});

test('both race routes defer their modules, preserve account keys and share the existing loading UI', () => {
  for (const screen of ['MapScreen', 'GhostRunScreen']) {
    assert.ok(source.includes("const " + screen + " = lazy(() => import('./screens/" + screen + "'));"));
    assert.ok(!source.includes("import " + screen + " from"));
    const route = collectRoutes().find(r => r.get('path') === (screen === 'MapScreen' ? '/map' : '/ghost-run'));
    const extra = screen==='MapScreen' ? ' onRematch={openRematch}' : '';
    assert.equal(route.get('element'), "{<" + screen + " key={raceSessionKey(auth.user)} auth={auth}" + extra + " />}");
  }
  // A new route boundary may show its fallback rather than retaining the
  // previous revealed race screen while React Router loads a different route.
  assert.match(source, /<Suspense key=\{location\.pathname\} fallback=\{<AppLoadingScreen message=/);
  assert.match(source, /if \(auth\.loading\) \{\s*return <AppLoadingScreen/);
  const orderedStyles = ["import 'maplibre-gl/dist/maplibre-gl.css';", "import './styles/raceArcade.css';", "import './styles/ghostRun.css';"];
  const offsets = orderedStyles.map(style => source.indexOf(style));
  assert.ok(offsets[0] >= 0 && offsets[0] < offsets[1] && offsets[1] < offsets[2]);
});

test('diagnostic and calibration routes load on demand without changing their route contracts', () => {
  const expected = [
    ['/gps-lab', 'GpsLabScreen', true],
    ['/gps-field-test', 'GpsFieldTestScreen', false],
    ['/calibration', 'StrideCalibrationScreen', true],
    ['/fusion-lab', 'FusionLabScreen', false],
    ['/sprint-lab', 'SprintArenaLabScreen', true],
    ['/native-sensors', 'NativeSensorScreen', false],
  ];
  const routes = collectRoutes();
  for (const [path, screen, accountKey] of expected) {
    assert.ok(source.includes("const " + screen + " = lazy(() => import('./screens/" + screen + "'));"));
    assert.ok(!source.includes("import " + screen + " from"));
    const route = routes.find(r => r.get('path') === path);
    assert.ok(route, path);
    const props = !accountKey ? "" : " key={raceSessionKey(auth.user)} " +
      (path === '/gps-lab' ? 'walkingCalibration={auth.user?.walkingCalibration}' :
        path === '/sprint-lab' ? 'userId={auth.user?.id}' : 'auth={auth}');
    assert.equal(route.get('element'), "{<" + screen + props + " />}");
  }
  const lab=readFileSync(new URL('../src/screens/GpsLabScreen.tsx',import.meta.url),'utf8');
  assert.doesNotMatch(lab,/useSupabaseUser/);
  assert.match(source, /isNativeAuthRuntime\(\) && <Route path="\/native-sensors"/);
  for (const screen of ['HomeScreen', 'DashboardScreen', 'LegalScreen']) {
    assert.ok(source.includes("import " + screen + " from"), screen);
  }
});

test('secondary account views load on demand with their original account props and static CSS ordering', () => {
  const expected = [
    ['/stats', 'StatsScreen', "userId={auth.user?.id} sessionSignal={auth.user?.sessionSignal}"],
    ['/leaderboard', 'LeaderboardScreen', "userId={auth.user?.id} displayName={auth.user?.displayName} sessionSignal={auth.user?.sessionSignal}"],
    ['/profile', 'ProfileScreen', "auth={auth}"],
  ];
  const routes = collectRoutes();
  for (const [path, screen, props] of expected) {
    assert.ok(source.includes("const " + screen + " = lazy(() => import('./screens/" + screen + "'));"));
    assert.ok(!source.includes("import " + screen + " from"));
    const route = routes.find(r => r.get('path') === path);
    assert.ok(route, path);
    const original = "<" + screen + " key={raceSessionKey(auth.user)} " + props + " />";
    if (path === '/profile') {
      assert.ok(source.includes("const AccountProfile = lazy(() => import('./screens/AccountProfile'));"));
      assert.equal(route.get('element').replace(/\s+/g,' '),
        "{new URLSearchParams(location.search).get('classic') !== '1' ? <> " +
        "{auth.user ? <AccountProfile key={raceSessionKey(auth.user)} userId={auth.user.id} name={auth.user.displayName || 'Runner'} " +
        "sessionSignal={auth.user.sessionSignal} signOut={auth.signOut}/> : <GuestProfile/>} " +
        "<Nav userId={auth.user?.id} account/> </> : " + original + "}");
    } else if (path === '/stats' || path === '/leaderboard') {
      const history = path === '/stats';
      const primary = history ? 'AccountHistory' : 'AccountRankings';
      assert.ok(source.includes("const " + primary + " = lazy(() => import('./screens/" + primary + "'));"));
      const element = route.get('element').replace(/\s+/g,' ');
      assert.ok(element.includes(original));
      assert.ok(element.includes(history
        ? "<AccountHistory key={raceSessionKey(auth.user)} userId={auth.user.id} session={auth.user.sessionSignal}/>"
        : "<AccountRankings key={raceSessionKey(auth.user)} userId={auth.user?.id} sessionSignal={auth.user?.sessionSignal}/>"));
      assert.ok(element.includes(history
        ? "auth.user?.sessionSignal && menu.get('view') !== 'week' && menu.get('classic') !== '1' ? <AccountHistory"
        : "menu.get('view') === 'records' || menu.get('classic') === '1' ? <LeaderboardScreen"));
      if (!history) assert.ok(element.includes('invalidRankingDistance(menu) ? <Navigate to="/leaderboard" replace/>'));
      assert.equal(element.match(/<Nav /g)?.length, 1);
      assert.ok(element.endsWith("} <Nav userId={auth.user?.id} account/> </>}"));
      assert.doesNotMatch(source, /styles\/(?:statsPerformance|runnitCompetition|legendsShowcase)\.css/);
    } else assert.equal(route.get('element'), "{" + original + "}");
  }
  const styles = [
    "import DashboardScreen from './screens/DashboardScreen';",
    "import './styles/profileY2k.css';",
    "import './styles/profileHub.css';",
    "import WelcomeAuthScreen from './components/auth/WelcomeAuthScreen';",
  ];
  const offsets = styles.map(style => source.indexOf(style));
  assert.ok(offsets.every((offset, i) => offset >= 0 && (i === 0 || offset > offsets[i - 1])));
  for (const [path, styleNames] of [
    ['LeaderboardScreen', ['runnitCompetition.css', 'legendsShowcase.css']],
    ['ProfileScreen', ['profileY2k.css', 'profileHub.css']],
  ]) {
    const screenSource = readFileSync(new URL('../src/screens/' + path + '.tsx', import.meta.url), 'utf8');
    for (const style of styleNames) assert.ok(!screenSource.includes("import '../styles/" + style + "';"));
  }
});
