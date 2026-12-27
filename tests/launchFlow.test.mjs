import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('approved RUNNIT portrait asset is stored as an optimized local AVIF', () => {
  const portrait = new URL('../public/runnit-launch-portrait.avif', import.meta.url);
  const bytes = readFileSync(portrait);
  assert.ok(statSync(portrait).size >= 20000, 'the full design must be shipped, not a placeholder');
  assert.equal(bytes.subarray(4, 12).toString('ascii'), 'ftypavif');
  const screen = read('src/screens/HomeScreen.tsx');
  assert.match(screen, /src="\/runnit-launch-portrait\.avif"/);
  assert.match(screen, /width=\{941\}/);
  assert.match(screen, /height=\{1672\}/);
  assert.match(screen, /h-\[100dvh\]/);
  assert.ok(screen.includes("aspect-[941/1672]"));
  assert.match(screen, /object-contain/);
  const css = read('src/index.css');
  assert.match(css, /\.runnit-launch-art/);
  assert.match(css, /max-width: min\(600px, 56\.28dvh\)/);
  assert.match(css, /height: 100dvh/);
  assert.match(css, /width: max\(100vw, calc\(100dvh \* 0\.5628\)\)/);
  assert.match(screen, /scale-110 object-cover object-center opacity-35 blur-/);
  assert.doesNotMatch(screen, /object-fill/);
});

test('STARTEN and three frameless account hit regions align to artwork percentages', () => {
  const screen = read('src/screens/HomeScreen.tsx');
  assert.match(screen, /onClick=\{onStart\}/);
  assert.match(screen, /left-\[10%\] top-\[81\.9%\] h-\[9%\] w-\[80%\]/);
  assert.match(screen, /to="\/login"/);
  assert.match(screen, /to="\/register"/);
  assert.match(screen, /onClick=\{onContinueAsGuest\}/);
  assert.match(screen, /left-\[9\.2%\] top-\[91\.6%\]/);
  assert.match(screen, /left-\[37%\] top-\[91\.6%\]/);
  assert.match(screen, /left-\[68\.5%\] top-\[91\.6%\]/);
  assert.match(screen, /bg-transparent/);
  assert.doesNotMatch(screen, /<Swords|<Ghost|<MapPinned|<BottomNav|to="\/map"|to="\/sprint-lab"/);
  assert.match(screen, /focus-visible:outline/);
});

test('signed-in visitors see no sign-in, register or guest hit regions', () => {
  const screen = read('src/screens/HomeScreen.tsx');
  const app = read('src/App.tsx');
  assert.match(screen, /\{isSignedIn \? \(/);
  assert.ok(screen.includes('aria-label="Angemeldet"'));
  assert.ok(screen.includes("h-[7.4%]"));
  assert.match(screen, /Schnellzugriff für angemeldete Nutzer/);
  assert.ok(screen.includes('to="/profile"'));
  assert.ok(screen.includes('to="/leaderboard"'));
  assert.match(screen, /ANGEMELDET/);
  assert.ok(!screen.includes("h-[8.5%]"));
  assert.match(screen, /<nav aria-label="Kontoaktionen"/);
  assert.match(app, /isSignedIn=\{Boolean\(auth\.user\)\}/);
  assert.match(app, /previousSignedInId\.current && !auth\.user/);
});

test('STARTEN and guest route to Home, while race action routes to map', () => {
  const s=read('src/App.tsx');assert.match(s,/navigate\('\/home'\)/);assert.match(s,/enterGuestMode/);const home=read('src/screens/DashboardScreen.tsx');assert.match(home,/to="\/map"/);
});

test('returning users preserve Supabase sessions without forced reauthentication', () => {
  const app = read('src/App.tsx');
  const client = read('src/lib/supabaseClient.ts');
  assert.match(client, /persistSession:\s*true/);
  assert.match(client, /autoRefreshToken:\s*true/);
  assert.match(app, /if \(auth\.loading\)/);
  assert.doesNotMatch(app, /auth\.signOut\(\)/);
});

test('sign-in and registration reuse current real forms and protected redirects', () => {
  const app = read('src/App.tsx');
  const welcome = read('src/components/auth/WelcomeAuthScreen.tsx');
  const panel = read('src/components/profile/AccountAuthPanel.tsx');
  assert.match(app, /location\.pathname === '\/login'/);
  assert.match(app, /location\.pathname === '\/register'/);
  assert.match(app, /initialMode=\{accountMode\}/);
  assert.match(welcome, /<AccountAuthPanel signIn=\{signIn\} signUp=\{signUp\} initialMode=\{initialMode\}/);
  assert.match(panel, /const \[mode, setMode\] = useState<Mode>\(initialMode\)/);
  assert.match(panel, /await signIn\(email, password\)/);
  assert.match(panel, /await signUp\(email, password, displayName\)/);
  assert.match(app, /APP_PATHS\.has\(next\)/);
});

test('installed PWA retains the regular launch URL and iOS safe viewport', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  const html = read('index.html');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /rel="manifest"/);
});

test('regular installed web app has local Street icons and shortcuts to the account entry', () => {
  const html = read('index.html');
  const app = read('src/App.tsx');
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  const street = JSON.parse(read('public/street/app.webmanifest'));
  assert.equal(manifest.id, '/');
  assert.equal(manifest.short_name, 'RUNNIT');
  assert.equal(manifest.lang, 'de');
  assert.equal(manifest.theme_color, street.theme_color);
  assert.equal(manifest.background_color, street.background_color);
  assert.ok(html.includes('name="theme-color" content="' + manifest.theme_color + '"'));
  assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\/street\/mark-180\.png"/);
  assert.deepEqual(manifest.icons, [192,512].map(size => ({
    src:'/street/mark-' + size + '.png', type:'image/png', sizes:size + 'x' + size,
  })));
  for (const size of [180,192,512]) {
    const bytes = readFileSync(new URL('../public/street/mark-' + size + '.png',import.meta.url));
    assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16),size);
    assert.equal(bytes.readUInt32BE(20),size);
  }
  assert.deepEqual(manifest.shortcuts.map(item => item.url), ['/start?distance=60','/races','/routes']);
  for (const {url} of manifest.shortcuts) {
    assert.ok(app.includes('<Route path="' + url.split('?')[0] + '"'));
  }
});

test('guest race creation and joining still require a real account', () => {
  const app = read('src/App.tsx');
  const map = read('src/screens/MapScreen.tsx');
  assert.match(app, /sessionStorage\.setItem\(GUEST_SESSION_KEY, '1'\)/);
  assert.match(map, /const requireRaceAccount = \(\): boolean =>/);
  assert.match(map, /if \(authUser\) return true/);
  assert.match(map, /if \(!requireRaceAccount\(\)\) return/);
});
