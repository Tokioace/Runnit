import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Source contracts. Only a device can confirm a physical impact or an
// interaction with the system haptics setting.
const read=path=>readFileSync(new URL('../native/ios-preview/'+path,import.meta.url),'utf8');
const source=read('RunnitSessionVault.swift');
const haptics=source.slice(source.indexOf('@objc(RunnitHaptics)'),source.indexOf('@objc(RunnitTimeCard)'));
function ordered(...parts){
  let offset=0;
  for(const part of parts){
    const next=haptics.indexOf(part,offset);
    assert.ok(next>=offset,'Missing or out of order: '+part);
    offset=next+part.length;
  }
}

test('the local plugin exposes one feedback promise and requires exactly two strings',()=>{
  assert.equal(source.split('bridge?.registerPluginInstance(RunnitHaptics())').length,2);
  ordered('class RunnitHaptics: CAPPlugin, CAPBridgedPlugin',
    'let identifier = "RunnitHaptics"','let jsName = "RunnitHaptics"',
    '@objc public func feedback(_ call: CAPPluginCall)',
    'call.options as? [String: Any]','options.count == 2',
    'options["kind"] as? String','options["page"] as? String',
    'else { call.reject("Invalid feedback"); return }','switch (kind, page)');
  assert.deepEqual(haptics.match(/CAPPluginMethod\(.+\)/g),[
    'CAPPluginMethod(name: "feedback", returnType: CAPPluginReturnPromise)',
  ]);
  const config=JSON.parse(read('capacitor.config.json'));
  assert.deepEqual(config.server,{hostname:'localhost',iosScheme:'capacitor'});
  assert.equal(config.loggingBehavior,'none');
});

test('each impact preset is restricted to its exact routes with a closed default',()=>{
  const presets=haptics.slice(haptics.indexOf('switch (kind, page)'),haptics.indexOf('DispatchQueue.main.async'));
  assert.deepEqual(presets.trim().split(/\s*\n\s*/),[
    'switch (kind, page) {',
    'case ("preview", "/settings"), ("preview", "/home"), ("preview", "/coach"):',
    'style = .light',
    'case ("reaction", "/start"):',
    'style = .rigid',
    'case ("finish", "/demo"), ("finish", "/ghost-run"), ("finish", "/map"), ("finish", "/routes"):',
    'style = .medium',
    'default:', 'call.reject("Invalid feedback")', 'return', '}',
  ]);
});

test('main thread checks foreground, presenter, visible WebView and the exact local path before impact',()=>{
  ordered('DispatchQueue.main.async','UIApplication.shared.applicationState == .active',
    'self.bridge?.viewController','self.bridge?.webView','let window = web.window',
    'controller.viewIfLoaded?.window === window','window.isKeyWindow',
    'window.windowScene?.activationState == .foregroundActive',
    '!controller.isBeingPresented','!controller.isBeingDismissed',
    'controller.transitionCoordinator == nil','controller.presentedViewController == nil',
    '!web.isLoading','!web.isHidden','web.alpha > 0','let url = web.url',
    'url.absoluteString.hasPrefix("capacitor://localhost/")',
    'URLComponents(url: url, resolvingAgainstBaseURL: false)',
    'route.scheme == "capacitor"','route.percentEncodedHost == "localhost"',
    'route.port == nil','route.user == nil','route.password == nil',
    'route.fragment == nil','route.percentEncodedPath == page',
    'else { call.reject("Feedback unavailable"); return }','impactOccurred()');
});

test('optional impacts never start, stop or overlap native sampling',()=>{
  assert.match(read('RunnitSensorProbe.swift'),/@MainActor var isCollectingSamples: Bool \{ status == "running" \}/);
  ordered('DispatchQueue.main.async','guard let probe = self.bridge?.plugin(withName: "RunnitSensorProbe") as? RunnitSensorProbe,',
    '!probe.isCollectingSamples,','else { call.reject("Feedback unavailable"); return }','impactOccurred()');
  assert.deepEqual(haptics.match(/probe\.\w+/g),['probe.isCollectingSamples']);
});

test('stale and repeated requests are discarded, with no storage or delayed work',()=>{
  ordered('@MainActor private static var lastImpact: TimeInterval?',
    'let requested = ProcessInfo.processInfo.systemUptime','DispatchQueue.main.async',
    'let now = ProcessInfo.processInfo.systemUptime','now >= requested','now - requested <= 0.1',
    'Self.lastImpact.map({ now - $0 >= 0.5 }) ?? true','else { call.reject("Feedback unavailable"); return }',
    'Self.lastImpact = now','UIImpactFeedbackGenerator(style: style).impactOccurred()','call.resolve()');
  assert.equal(haptics.split('.impactOccurred(').length,2);
  assert.equal(haptics.split('DispatchQueue.').length,2);
  assert.doesNotMatch(haptics,/asyncAfter|Task\b|Timer\b|\.prepare\(|sleep\(|Date\(|CoreHaptics|AudioServices|AVAudio|startProbe|stopProbe|CoreMotion|CLLocation|RunnitSprint|SecItem|UserDefaults|NSLog|print\(|FileManager|URLSession/);
  assert.match(read('PrivacyInfo.xcprivacy'),/NSPrivacyAccessedAPICategorySystemBootTime[\s\S]*35F9\.1/);
});
