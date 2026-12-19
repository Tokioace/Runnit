// Source contract only. Rendering, acknowledgments and Keychain recovery need
// the actual Debug simulator workflow on an Apple runner.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = name => readFileSync(new URL('../native/ios-preview/' + name + '.swift', import.meta.url), 'utf8');
const vault = source('RunnitSessionVault');
const sensor = source('RunnitSensorProbe');
const ping = sensor.slice(sensor.indexOf('func previewPing'), sensor.indexOf('func startProbe'));
const complete = vault.slice(vault.indexOf('func previewSmokeComplete'), vault.indexOf('private func writePreviewMarker'));
const marker = complete.slice(complete.indexOf('private func writeAccountMarker'));

test('account protocol is absent outside Debug simulator and cannot mix with any guest smoke flags', () => {
  for (const swift of [vault, sensor]) {
    const outside = swift.replace(/#if DEBUG && targetEnvironment\(simulator\)[\s\S]*?#endif/g, '');
    assert.doesNotMatch(outside, /RUNNIT_SMOKE_ACCOUNT|accountMode|accountStep|account-(verify|home|profile|sprint|routes|rankings|creator|exit)|runnit-ios-account/);
  }
  const nonce = vault.slice(vault.indexOf('static func nonce()'));
  assert.match(nonce, /if let mode = accountMode[\s\S]*guard mode == "verify" \|\| mode == "restore",\s+environment\["RUNNIT_SMOKE_DENIED"\] == nil,\s+environment\["RUNNIT_SMOKE_UPGRADE_951"\] == nil else \{ return nil \}/);
  assert.match(nonce, /Bundle.main.bundleIdentifier == "app.runnit.ios",\s+let value = ProcessInfo.processInfo.environment\["RUNNIT_SMOKE_NONCE"\],\s+value.utf8.count == 32/);
  assert.ok(nonce.includes('^[a-f0-9]{32}$'));
  for (const entry of [ping, complete]) {
    assert.match(entry, /guard [^\n]*RunnitPreviewSmoke.nonce\(\) [^\n]*return \}/);
    assert.match(entry, /if let mode = RunnitPreviewSmoke.accountMode \{[\s\S]*?\n            return\s+\}\s+(?:#endif\s+)?if RunnitPreviewSmoke.upgrade951/);
  }
  assert.match(ping, /guard RunnitPreviewSmoke.localPage\(self.bridge\?\.webView\?\.url\) != nil[\s\S]+call.resolve\(\["ready": false, "account": mode\]\)/);
});

test('exact bundled paths, no fragments, sprint-only query and active foreground through capture', () => {
  const origin = vault.slice(vault.indexOf('static func localPage'), vault.indexOf('static var upgrade951'));
  for (const condition of ['page.scheme == "capacitor"', 'page.percentEncodedHost == "localhost"',
    'page.port == nil', 'page.user == nil', 'page.password == nil', 'hasPrefix("capacitor://localhost/")']) {
    assert.ok(origin.includes(condition), condition);
  }
  assert.match(complete, /UIApplication.shared.applicationState == \.active,\s+let page = RunnitPreviewSmoke.localPage\(bridge\?\.webView\?\.url\)/);
  assert.match(complete, /guard page.fragment == nil, page.query == nil \|\| surface == "account-sprint"/);
  for (const [surface, path] of [['verify','home'], ['home', 'home'], ['sprint', 'races'], ['routes', 'routes'], ['rankings', 'leaderboard'], ['profile', 'profile'], ['creator','runner']]) {
    assert.ok(complete.includes('case "account-' + surface + '": return page.percentEncodedPath == "/' + path + '"'));
  }
  assert.match(marker, /private func waitForAccountCapture[\s\S]*?guard accountPage\(surface\)[\s\S]*?fileExists\(atPath: ack.path\)[\s\S]*?accountStep = next\s+call.resolve\(\)/);
});

test('process-wide ordered markers close during capture, reject stale files and carry only schema, nonce and surface', () => {
  assert.match(vault, /@MainActor static var accountStep = 0/);
  assert.match(marker, /mode == "verify" \? \["account-verify"\] :\s+\["account-home", "account-sprint", "account-routes", "account-rankings", "account-profile", "account-creator", "account-exit"\]/);
  assert.match(marker, /guard order.indices.contains\(step\), order\[step\] == surface, accountPage\(surface\)[\s\S]*?accountStep = -1[\s\S]*?let prefix = "runnit-smoke-" \+ nonce \+ "-" \+ surface/);
  assert.match(marker, /!FileManager.default.fileExists\(atPath: file.path\), !FileManager.default.fileExists\(atPath: ack.path\)/);
  assert.match(marker, /let marker = \["schema": "runnit-ios-account-v1", "nonce": nonce, "surface": surface\]\s+let data = try JSONSerialization.data\(withJSONObject: marker\)\s+try data.write\(to: file, options: .atomic\)/);
  assert.match(marker, /if surface == "account-verify" \|\| surface == "account-exit" \{\s+RunnitPreviewSmoke.accountStep = step \+ 1\s+call.resolve\(\)\s+return\s+\}\s+waitForAccountCapture/);
  assert.match(marker, /guard remaining > 0 else \{ call.reject\("Missing simulator screenshot"\); return \}/);
  assert.doesNotMatch(marker, /call\.get|call\.options|NSLog|userId|token|locationAuthorization|Thread.sleep/i);
});

test('slow simulator captures remain bounded and recheck both the route and the action', () => {
  assert.match(marker, /next: step \+ 1, remaining: 900/);
  assert.match(marker, /guard accountPage\(surface\)[\s\S]*?fileExists\(atPath: ack.path\)[\s\S]*?remaining: remaining - 1/);
  const script = readFileSync(new URL('../scripts/ios-account-run.ts',import.meta.url),'utf8');
  assert.match(script, /const race=\(\)=>ready\([^\n]*distance=60[^\n]*\n  await until\(race\);\s+await marker\('account-home'\);[\s\S]*?\(await until\(race\)\).click\(\)/);
});

test('only 951 can establish the SDK session, all later launches require the same archived finish', () => {
  const script=readFileSync(new URL('../scripts/ios-account-run.ts',import.meta.url),'utf8');
  assert.doesNotMatch(script,/getOfflineSession|setSession|signIn|setItem|writeSession/);
  assert.match(script,/saved\.refresh_token!==restored\.refresh_token/);
  assert.match(script,/saved\.access_token!==restored\.access_token/);
  assert.match(script,/supabase\.auth\.getUser\(\)[\s\S]*?record\.target_distance_m!==75[\s\S]*?record\.elapsed_ms!==12340[\s\S]*?if\(upgrade\)[\s\S]*?runPreviewSmoke\(bridge/);
  assert.match(script,/Bestzeit · 60 m[\s\S]*?8,12 s[\s\S]*?!\/Archiv[\s\S]*?12,34 s[\s\S]*?marker\('account-verify'\)[\s\S]*?marker\('account-profile'\)[\s\S]*?marker\('account-creator'\)[\s\S]*?returnToProfile\(\)[\s\S]*?signOut\(\{scope:'local'\}\)/);
});

test('the restored UI verifies privacy without toggling it or issuing another screenshot marker', () => {
  const script=readFileSync(new URL('../scripts/ios-account-run.ts',import.meta.url),'utf8');
  const start=script.indexOf("await marker('account-rankings');");
  const end=script.indexOf("await marker('account-profile');",start);
  assert.ok(start>=0 && end>start);
  const visit=script.slice(start,end);
  assert.match(visit,/const priorReads=rankingConsentReads\(\);\s+privacy\.click\(\)/);
  assert.match(visit,/rankingConsentReads\(\)<=priorReads[\s\S]*?toggle\.checked \|\| toggle\.indeterminate/);
  assert.ok(visit.includes('ready(\'.ranking-consent [role="status"]\')?.textContent!==\'Privat\''));
  assert.ok(visit.includes('a.aero-cta[href="/leaderboard?distance=60"]'));
  assert.match(visit,/assertOfflineAccount\(\);\s+back\.click\(\);\s+await until\(\(\)=>rendered\('account-rankings','\?distance=60'\)\)/);
  assert.doesNotMatch(visit,/toggle\.click|\.update\(|\.dispatchEvent\(/);
  assert.equal(visit.match(/await marker\(/g)?.length,1);
});
