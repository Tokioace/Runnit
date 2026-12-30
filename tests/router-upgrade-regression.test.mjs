import { rememberSprint, sprintSelection } from '../src/street/ui/sprintSelection.ts';
import { sprintRouteRedirect } from '../src/lib/sprintNavigation.ts';
import { requestedSprint, duelMapEntry } from '../src/lib/sprintDistance.ts';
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
    const extra = screen==='MapScreen' ? ' onRematch={openRematch} selectSolo={solo.select}' : ' comparison={solo.comparison} selectSolo={solo.select}';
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

test('the account sprint menu receives the same login-scoped comparison as the Solo lobby', () => {
  const menu = collectRoutes().find(route => route.get('path') === '/races');
  assert.ok(source.includes('const solo=useSoloComparison(auth.user);'));
  assert.ok(menu.get('element').replace(/\s+/g,' ').includes(
    '<AccountRaces key={raceSessionKey(auth.user)} userId={auth.user?.id} sessionSignal={auth.user?.sessionSignal} reportSprint={reportSprint} comparison={solo.comparison}/>'));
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
        ? "<AccountHistory key={raceSessionKey(auth.user)} userId={auth.user.id} session={auth.user.sessionSignal} selectSolo={solo.select}/>"
        : "<AccountRankings key={raceSessionKey(auth.user)} userId={auth.user?.id} sessionSignal={auth.user?.sessionSignal}/>"));
      assert.ok(element.includes(history
        ? "auth.user?.sessionSignal && menu.get('view') !== 'week' && menu.get('classic') !== '1' ? <AccountHistory"
        : "menu.get('view') === 'records' || menu.get('classic') === '1' ? <LeaderboardScreen"));
      if (!history) {
        const redirect = source.indexOf('if (redirect) return <Navigate to={redirect} replace />;');
        assert.ok(redirect > 0 && redirect < source.indexOf('<Routes>'));
        assert.equal(sprintRouteRedirect('/leaderboard', '?distance=75'), '/leaderboard');
      }
      assert.equal(element.match(/<Nav /g)?.length, 1);
      if(!history)assert.ok(element.startsWith("{<RankingVisit key={raceSessionKey(auth.user)} session={auth.user?.sessionSignal}>"));
      assert.ok(element.endsWith("} <Nav userId={auth.user?.id} account/> " + (history?"</>}":"</RankingVisit>}")));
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

test('invalid public sprint links lose all start flags and private values before a race mounts', () => {
  const street = readFileSync(new URL('../src/street/Street.tsx', import.meta.url), 'utf8');
  assert.match(source, /const redirect = sprintRouteRedirect\(location.pathname, location.search, false\);\s*if \(redirect\) return <Navigate to=\{redirect\} replace \/>/);
  assert.match(street, /sprintRouteRedirect\(pathname,search\)\s*if\(redirect\)return <Navigate replace to=\{redirect\}\/>\s*if\(!ended\)return <Session\/>/);
  for (const path of ['/map','/MAP/','/%6dap','/ghost-run','/races','/demo','/start']) {
    for (const query of ['distance=75','distance=%37%35','distance=60&distance=75','distance=75&distance=60',
      'distance=60&distance=60','distance=50&distance=100','distance=060','distance=','distance=60.0','distance=90']) {
      assert.equal(sprintRouteRedirect(path, '?start=1&mode=ghost&duel=1&'+query+'&next=secret'), '/races');
    }
    for (const query of ['', '?mode=solo', '?distance=50', '?distance=60&mode=live', '?distance=100&view=stadium&start=1']) {
      assert.equal(sprintRouteRedirect(path, query), null);
    }
  }
  for (const path of ['/routes','/profile','/login','/auth/callback']) {
    assert.equal(sprintRouteRedirect(path, '?distance=75&run=track'), null);
  }
  for (const signedIn of [true,false]) assert.equal(duelMapEntry(75,signedIn),'/races');
});

test('retired Home and coach links cannot replace a saved sprint or transfer duel mode', t => {
  t.after(() => rememberSprint(''));
  const choice = (search, fallback) => {
    const {distance, mode} = sprintSelection(search, fallback);
    return [distance, mode.id];
  };
  for (const invalid of ['75','%37%35','50&distance=75','75&distance=60','60&distance=60','060','']) {
    const query = '?distance='+invalid+'&mode=live&start=1';
    for (const street of [false,true]) {
      assert.equal(sprintRouteRedirect('/HOME/', query, street), '/home');
      assert.equal(sprintRouteRedirect('/%63oach', query, street), '/coach');
      assert.equal(sprintRouteRedirect('/', query, street), street ? '/' : null);
    }
    rememberSprint('distance=60&mode=ghost');
    assert.deepEqual(choice(query), [60,'ghost']);
    rememberSprint(query.slice(1));
    assert.deepEqual(choice('',60), [60,'solo']);
    assert.deepEqual(choice('?distance=50'), [50,'solo']);
  }
  rememberSprint('distance=60&mode=ghost');
  for (const distance of [50,60,100]) {
    const query = '?distance='+distance+'&mode=live';
    for (const path of ['/home','/coach','/']) assert.equal(sprintRouteRedirect(path, query), null);
    assert.deepEqual(choice(query), [distance,'live']);
  }
  assert.deepEqual(choice('?mode=solo'), [60,'solo']);
});

test('private and shared challenges cannot become public races via an ambiguous link', () => {
  for (const [path,invite] of [['/map','private=1'],['/ghost-run','mode=ghost&room=red&post=7']]) {
    for (const distance of ['','&distance=75','&distance=60&distance=75','&distance=100&distance=100']) {
      assert.equal(sprintRouteRedirect(path,'?'+invite+distance),'/rivals');
    }
    for(const distance of [50,60,100]){
      const query='?'+invite+'&distance='+distance;
      assert.equal(sprintRouteRedirect(path,query),null);
      assert.equal(sprintRouteRedirect(path,query,false),'/rivals');
    }
  }
  assert.equal(sprintRouteRedirect('/map','?distance=60&private=1&private=0'),'/rivals');
  assert.equal(sprintRouteRedirect('/MAP/','?distance=60&private=1'),'/rivals');
  for(const invite of ['post=7','room=abc&post=0','room=abc&post=7&post=8','room=abc&post=07','room=abc&post=7&room=b'])
    assert.equal(sprintRouteRedirect('/ghost-run','?distance=60&'+invite),'/rivals');
});

test('isolated login validates nested sprint links before constructing labels and recovery links',()=>{
  const login=readFileSync(new URL('../src/street/ui/Login.tsx', import.meta.url), 'utf8');
  const functions=login.slice(login.indexOf('function publicDestination('),login.indexOf('// The hard reload'));
  const js=ts.transpileModule(functions,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const resolve=new Function('sprintRouteRedirect','requestedSprint',js+'return loginDestination;')(sprintRouteRedirect,requestedSprint);
  for(const path of ['/map?distance=75','/ghost-run?mode=ghost&distance=60&distance=75','/demo?start=1&distance=75']) {
    const result=resolve(path);
    assert.equal(result.target,'/races');
    assert.equal(result.sprint,false);
    assert.doesNotMatch(result.back+result.publicTarget,/distance=|start=/);
  }
  assert.equal(resolve('/map?distance=75&private=1').target,'/rivals');
  for(const path of ['/map','/map?distance=60','/ghost-run?mode=ghost&distance=50','/routes?run=track'])
    assert.equal(resolve(path).target,path);
});

test('old results lose the invalid sprint context before changing a DNA tab or returning from privacy',()=>{
  for(const fragment of ['distance=75','distance=%37%35','distance=50&distance=75','distance=100&distance=100']){
    const search='?'+fragment+'&history=1&mode=live&start=1&next=private';
    for(const street of [true,false]){
      for(const extra of ['', '&run=', '&run=track']){
        assert.equal(sprintRouteRedirect('/stats',search+extra,street),'/stats');
        assert.equal(sprintRouteRedirect('/routes',search+extra,street),null);
      }
      assert.equal(sprintRouteRedirect('/stats',search+'&routes=1',street),'/stats?routes=1');
    }
    for(const extra of ['&view=week','&view=week&routes=1','&classic=1&routes=1']){
      assert.equal(sprintRouteRedirect('/stats',search+extra,false),'/stats?view=week');
    }
    assert.equal(sprintRouteRedirect('/stats',search+'&classic=1',false),'/stats?view=week');
    assert.equal(sprintRouteRedirect('/DNA/',search+'&tab=history',false),'/dna?tab=history');
    for(const tab of ['form&tab=history','%2Fprivate','form%26start%3D1']){
      assert.equal(sprintRouteRedirect('/dna',search+'&tab='+tab,false),'/dna');
    }
    assert.equal(sprintRouteRedirect('/profile',search+'&classic=1&privacy=ranking',false),'/profile?classic=1&privacy=ranking');
  }
  for(const distance of [50,60,100])for(const path of ['/stats','/dna','/profile']){
    assert.equal(sprintRouteRedirect(path,'?distance='+distance+'&tab=form',false),null);
  }
});
