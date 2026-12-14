import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('native shell uses local bundled app and exact matched runtime versions',()=>{
 const c=JSON.parse(read('native/ios-preview/capacitor.config.json'));
 const p=JSON.parse(read('native/ios-preview/package.json'));
 assert.equal(c.webDir,'www');assert.equal(c.server.url,undefined);
 assert.equal(c.server.cleartext,undefined);
 assert.equal(c.server.allowNavigation,undefined);
 assert.equal(p.dependencies['@capacitor/core'],p.dependencies['@capacitor/ios']);
 assert.equal(p.dependencies['@capacitor/core'],p.devDependencies['@capacitor/cli']);
 assert.match(p.dependencies['@capacitor/core'],/^\d+\.\d+\.\d+$/);
 assert.equal(JSON.parse(read('package.json')).dependencies['@capacitor/core'],undefined);
});
test('macOS build is manual, locally ad-hoc signed and separate from production deployment',()=>{
 const flow=read('.github/workflows/ios-preview.yml');
 const script=read('scripts/build-ios-preview.sh');
 assert.match(flow,/github.event_name == 'workflow_dispatch' && inputs.build_simulator/);
 assert.match(read('scripts/build-native-preview-web.mjs'),/runnit-preview\.invalid/);
 assert.match(script,/CODE_SIGNING_ALLOWED=YES/);
 assert.match(script,/CODE_SIGNING_REQUIRED=YES/);
 assert.match(script,/CODE_SIGN_IDENTITY="-"/);
 assert.match(script,/CODE_SIGN_STYLE=Manual/);
 assert.match(script,/DEVELOPMENT_TEAM=""/);
 assert.match(script,/-sdk iphonesimulator/);
 assert.match(script,/codesign --verify/);
 assert.doesNotMatch(script,/PROVISIONING_PROFILE|Apple Distribution|iphoneos\b/);
 const verifier=read('scripts/verify-ios-project.py');
 assert.match(verifier,/NSLocationWhenInUseUsageDescription/);
 assert.match(verifier,/NSMotionUsageDescription/);
 assert.match(verifier,/NSMicrophoneUsageDescription.*UIBackgroundModes/);
 assert.doesNotMatch(script,/exportArchive/);
});

test('Linux generates the actual native project; macOS compiles the same artifact',()=>{
 const flow=read('.github/workflows/ios-preview.yml');
 const script=read('scripts/build-ios-preview.sh');
 const verifier=read('scripts/verify-ios-project.py');
 assert.match(flow,/bash build-ios-preview.sh --prepare-only/);
 assert.match(script,/cap add ios --packagemanager SPM/);
 assert.match(script,/swiftc -frontend -parse ios\/App\/App\/SceneDelegate.swift/);
 assert.doesNotMatch(flow,/fixture-scene/);
 assert.match(flow,/tar -czf/);
 assert.match(flow,/bash build-ios-preview.sh --compile-only/);
 assert.match(script,/python3 verify-ios-project.py --verify/);
 assert.match(verifier,/prepared project input changed/);
});

test('startup smoke is opt-in, simulator scoped and requires a fresh success marker',()=>{
 const flow=read('.github/workflows/ios-preview.yml');
 const script=read('scripts/smoke-ios-preview.sh');
 const vault=read('native/ios-preview/RunnitSessionVault.swift');
 assert.match(script,/surfaces=\(intro home\)/);
 assert.match(script,/for surface in "\$\{surfaces\[@\]\}"/);
 assert.match(script,/screenshot "smoke\/\$surface\.png"/);
 assert.match(script,/runnit-ios-smoke-v2/);
 assert.match(vault,/surface == "intro" \|\| surface == "home"/);
 assert.match(vault,/runnit-ios-smoke-v2/);
 assert.match(vault,/fileExists\(atPath: ack.path\)/);
 assert.doesNotMatch(vault,/"welcome": true/);
 assert.match(flow,/bash smoke-ios-preview.sh/);
 assert.match(script,/simctl create/);
 assert.match(script,/simctl launch/);
 assert.match(script,/No React\/bridge\/vault smoke marker/);
 assert.match(script,/simctl delete/);
 assert.match(vault,/#if DEBUG && targetEnvironment\(simulator\)/);
 assert.match(vault,/RUNNIT_SMOKE_NONCE/);
 assert.match(read('src/App.tsx'),/maybeRunPreviewSmoke\(import.meta.env.VITE_IOS_PREVIEW_SMOKE\)/);
});

test('only the disposable offline simulator requires native location denial and a third verified screenshot',()=>{
 const script=read('scripts/smoke-ios-preview.sh');
 const vault=read('native/ios-preview/RunnitSessionVault.swift');
 const sensor=read('native/ios-preview/RunnitSensorProbe.swift');
 const smoke=read('src/lib/nativePreviewSmoke.ts');
 assert.match(script,/simctl install[\s\S]*denied=0\s+if \[\[ "\$RUNNIT_SMOKE_MODE" == offline \]\]; then[\s\S]*simctl privacy "\$udid" revoke location "\$bundle"\s+denied=1\s+surfaces\+=\(denied\)\s+fi/);
 assert.doesNotMatch(script,/simctl privacy .*grant|simctl location /);
 assert.match(script,/SIMCTL_CHILD_RUNNIT_SMOKE_DENIED="\$denied"/);
 assert.match(script,/if offline:\s+screens.append\(receipt\("denied"\)\)/);
 assert.match(script,/runnit-ios-smoke-v3/);
 assert.match(script,/touch "\$prefix-\$surface.captured"/);
 assert.match(vault,/static var checkDenial: Bool \{\s+#if DEBUG && targetEnvironment\(simulator\)\s+return nonce\(\) != nil && ProcessInfo.processInfo.environment\["RUNNIT_SMOKE_DENIED"\] == "1"/);
 assert.match(vault,/denialStage == \.initial,[\s\S]*?CLLocationManager\(\).authorizationStatus == \.denied[\s\S]*?denialStage = \.armed\s+call.resolve\(\["checkDeniedLocation": true\]\)/);
 assert.match(vault,/denialStage == \.observed,[\s\S]*?CLLocationManager\(\).authorizationStatus == \.denied[\s\S]*?denialStage = \.finished/);
 assert.match(sensor,/let authorization = self.gps.authorizationStatus\s+#if DEBUG && targetEnvironment\(simulator\)[\s\S]*?if RunnitPreviewSmoke.checkDenial \{\s+guard RunnitPreviewSmoke.denialStage == \.armed, authorization == \.denied,[\s\S]*?else \{ call.reject\("Expected simulator denial"\); return \}\s+RunnitPreviewSmoke.denialStage = \.observed\s+\}\s+#endif\s+switch authorization/);
 assert.match(smoke,/VITE_SUPABASE_URL==='https:\/\/runnit-preview\.invalid'&&\s+import.meta.env.VITE_SUPABASE_ANON_KEY==='preview-not-a-real-key'/);
 assert.doesNotMatch(smoke,/\bfetch\(|\.geolocation\b|\.startProbe\(|'startProbe'|localClient/);
 assert.doesNotMatch(read('src/screens/NativeSensorScreen.tsx'),/\bfetch\(|supabase|localClient|\.geolocation\b/);
});

test('native dependency graph is committed, integrity checked and never regenerated during CI',()=>{
 const p=JSON.parse(read('native/ios-preview/package.json'));
 const lock=JSON.parse(read('native/ios-preview/package-lock.json'));
 assert.equal(lock.lockfileVersion,3);
 assert.deepEqual(lock.packages[''].dependencies,p.dependencies);
 assert.deepEqual(lock.packages[''].devDependencies,p.devDependencies);
 for(const [name,entry] of Object.entries(lock.packages)){
  if(!name)continue;
  assert.match(entry.resolved,/^https:\/\/registry\.npmjs\.org\//);
  assert.match(entry.integrity,/^sha512-/);
 }
 const flow=read('.github/workflows/ios-preview.yml');
 assert.match(flow,/cp native\/ios-preview\/package\.json native\/ios-preview\/package-lock\.json/);
 assert.match(flow,/npm ci --ignore-scripts/);
 assert.match(flow,/cmp package-lock\.json/);
 assert.doesNotMatch(flow,/npm install --package-lock-only/);
});


test('native layout preserves launch hit geometry and reserves dashboard dock space',()=>{
 const main=read('src/main.tsx');
 const css=read('src/index.css');
 const home=read('src/styles/homeShowcase.css');
 assert.match(main,/if \(isNativeAuthRuntime\(\)\) document\.documentElement\.dataset\.runnitNative = 'ios'/);
 assert.match(css,/html\[data-runnit-native="ios"\] \.runnit-launch-art\s*\{[^}]*height: auto;[^}]*transform: none;/s);
 assert.match(css,/padding-top: calc\(env\(safe-area-inset-top, 0px\) \+ 1\.25rem\)/);
 assert.match(read('src/components/auth/WelcomeAuthScreen.tsx'),/runnit-native-auth-safe/);
 assert.match(home,/html\[data-runnit-native="ios"\] \.runnit-showcase-stage\s*\{[^}]*overflow-y: auto;/s);
 assert.match(home,/html\[data-runnit-native="ios"\] \.runnit-showcase-home > \.runnit-game-dock\s*\{[^}]*position: relative;[^}]*flex: 0 0 auto;/s);
});


test('approved opaque native app icon is copied and integrity checked',()=>{
 const flow=read('.github/workflows/ios-preview.yml');
 const verifier=read('scripts/verify-ios-project.py');
 const bytes=readFileSync(new URL('../native/ios-preview/Runnit-AppIcon.png',import.meta.url));
 assert.equal(bytes.readUInt32BE(16),1024);
 assert.equal(bytes.readUInt32BE(20),1024);
 assert.equal(bytes[25],2);
 assert.match(flow,/native\/ios-preview\/Runnit-AppIcon\.png/);
 assert.match(verifier,/install_app_icon\(\)/);
 assert.match(verifier,/validate_app_icon\(\)/);
});

test('native portrait launch fills safe viewport with aligned image and controls',()=>{
 const css=read('src/index.css');
 const portrait=css.slice(css.lastIndexOf('@media (max-width: 640px) and (orientation: portrait)'));
 assert.match(portrait,/\.runnit-launch-art\s*\{[^}]*width: 100%;[^}]*height: 100%;[^}]*aspect-ratio: auto;/s);
 assert.match(portrait,/\.runnit-launch-art > img\s*\{[^}]*object-fit: fill;/s);
 assert.match(portrait,/padding-top: env\(safe-area-inset-top, 0px\)/);
 assert.match(portrait,/padding-bottom: env\(safe-area-inset-bottom, 0px\)/);
 const launch=read('src/screens/HomeScreen.tsx');
 assert.match(launch,/top-\[81\.9%\]/);
 assert.equal((launch.match(/top-\[91\.6%\]/g)||[]).length,3);
});

test('native launch safe areas never repeat logo or baked-in account buttons',()=>{
 const css=read('src/index.css');
 const portrait=css.slice(css.lastIndexOf('@media (max-width: 640px) and (orientation: portrait)'));
 assert.match(portrait,/\.runnit-launch-screen > div\.pointer-events-none > img\s*\{[^}]*display: none;/s);
 assert.match(portrait,/\.runnit-launch-art > nav\[aria-label="Schnellzugriff für angemeldete Nutzer"\]::after\s*\{[^}]*height: env\(safe-area-inset-bottom, 0px\);[^}]*pointer-events: none;/s);
 assert.match(portrait,/\.runnit-launch-art\s*\{[^}]*height: 100%;/s);
});

test('manual selection is checked in prepare before dependency install or signing jobs',()=>{
 const flow=read('.github/workflows/ios-preview.yml');
 assert.match(flow,/expected_commit:\s*\n\s*description:[^\n]*\n\s*required: false\s*\n\s*type: string/);
 const prepare=flow.split('  simulator:')[0];
 const gate=prepare.indexOf('run: node scripts/build-native-preview-web.mjs --validate-dispatch');
 assert.ok(gate>0&&gate<prepare.indexOf('- run: npm ci'));
 const block=prepare.slice(prepare.indexOf('- name: Validate manual options and selected source commit'),gate);
 assert.match(block,/if: github.event_name == 'workflow_dispatch'/);
 for(const input of ['expected_commit','build_testflight','upload_testflight','build_simulator','test_backend'])
  assert.ok(block.includes('inputs.'+input));
 assert.match(flow.split('  testflight_archive:')[1],/needs: prepare/);
 assert.match(read('scripts/build-native-preview-web.mjs'),/spawnSync\('git',\['rev-parse','HEAD'\]/);
});

test('internal mixed-data beta is a separate explicit opt-in, not synthetic test evidence',()=>{
 const flow=read('.github/workflows/ios-preview.yml');
 assert.match(flow,/internal_beta:\s*\n\s*description:[^\n]*\n\s*required: true\s*\n\s*type: boolean\s*\n\s*default: false/);
 const internal=flow.slice(flow.indexOf('- name: Build explicitly authorized internal mixed-data beta'),flow.indexOf('- name: Prepare clean native shell'));
 assert.match(internal,/inputs.internal_beta && inputs.build_testflight && !inputs.test_backend && !inputs.build_simulator/);
 assert.match(internal,/RUNNIT_NATIVE_BACKEND_MODE: internal-beta/);
 assert.doesNotMatch(internal,/RUNNIT_NATIVE_TEST_DATA_CONFIRMED/);
 assert.match(flow.split('  testflight_archive:')[1],/inputs.build_testflight && \(inputs.test_backend \|\| inputs.internal_beta\) && !inputs.build_simulator/);
});
