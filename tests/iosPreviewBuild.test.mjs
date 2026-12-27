import test from 'node:test';
import assert from 'node:assert/strict';
import {closeSync,existsSync,mkdirSync,mkdtempSync,openSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {crc32,deflateSync} from 'node:zlib';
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
 assert.match(script,/simctl install[\s\S]*denied=0\s+if \[\[ "\$RUNNIT_SMOKE_MODE" == offline \]\]; then[\s\S]*simctl privacy "\$udid" revoke location "\$bundle" >\/dev\/null 2>&1\s+denied=1\s+surfaces\+=\(denied\)\s+fi/);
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

// Run the real Bash and Python checks against a disposable simctl double.
// Its second install relocates the container, just as iOS may do on update.
// This tests harness behavior only. CI still needs an actual Apple simulator.
const simulatorDouble=String.raw`
uname() { echo Darwin; }
accountFixture() (
  local stage="$1" token="$2" prefix="$3" extra=""
  if [[ "$stage" == account-verify && "$FAULT" == stale-verify ]]; then token="$(cat candidate-nonce)"; fi
  if [[ "$stage" == account-verify && "$FAULT" == missing-verify ]]; then exit 0; fi
  if [[ "$stage" == account-sprint && "$FAULT" == wrong-session ]]; then token="$(cat verified)"; fi
  if [[ "$stage" == account-routes && "$FAULT" == skipped-routes ]]; then stage=account-profile; fi
  if [[ "$stage" == account-rankings && "$FAULT" == skipped-rankings ]]; then stage=account-profile; fi
  if [[ "$stage" == account-profile && "$FAULT" == extra-field ]]; then extra=',"unexpected":"private-data"'; fi
  if [[ "$stage" == account-exit && "$FAULT" == missing-logout ]]; then exit 0; fi
  echo "{\"schema\":\"runnit-ios-account-v1\",\"surface\":\"$stage\",\"nonce\":\"$token\"$extra}" > "$prefix-$stage.json"
)
# Simulate the native bridge progressing only after an actual capture and ACK.
sleep() (
  [[ -f restored ]] || exit 0
  local token="$(cat restored)"
  local prefix="$PWD/private-device-data-new/Library/Caches/runnit-smoke-$token"
  local previous=account-home next
  for next in account-sprint account-routes account-rankings account-profile account-creator account-exit; do
    [[ -f "$prefix-$previous.captured" && -s "smoke/$previous.png" ]] || exit 0
    if [[ ! -e "$prefix-$next.json" ]]; then
      accountFixture "$next" "$token" "$prefix"
      exit 0
    fi
    previous="$next"
  done
)
xcrun() (
  set +u
  [[ "$1" == simctl ]]
  local dir="$PWD/private-device-data" n="$SIMCTL_CHILD_RUNNIT_SMOKE_NONCE"
  [[ ! -d "$dir-new" ]] || dir="$dir-new"
  local file="$dir/Library/Application Support/RunnitAuth/installation-v1"
  local prefix="$dir/Library/Caches/runnit-smoke-$n"
  case "$2" in
    list)
      if [[ "$3" == runtimes ]]; then
        echo '{"runtimes":[{"version":"26.0","isAvailable":true,"identifier":"runtime.iOS-26"}]}'
      else
        echo '{"devicetypes":[{"productFamily":"iPhone","identifier":"phone","name":"iPhone 17"}]}'
      fi ;;
    create) echo private-simulator; echo created >>steps ;;
    boot|bootstatus) [[ "$3" == private-simulator ]] ;;
    install)
      [[ "$3" == private-simulator ]]
      if [[ "$4" == "$RUNNIT_951_APP" ]]; then
        echo predecessor >>steps
      else
        [[ "$4" == derived/Build/Products/Debug-iphonesimulator/App.app ]]
        echo candidate >>steps
        if [[ -n "$RUNNIT_951_APP" ]]; then
          [[ -f terminated && -f "$file" ]]
          if [[ "$FAULT" == replaced ]]; then touch -t 200001010000 "$file"; fi
          if [[ "$FAULT" == lost ]]; then mv "$file" "$file.lost"; fi
          mv "$dir" "$dir-new"
          dir="$dir-new"
        fi
      fi
      mkdir -p "$dir/Library/Caches" "$dir/Library/Application Support/RunnitAuth"
      echo private-install >&2 ;;
    get_app_container)
      [[ "$3" == private-simulator && "$4" == app.runnit.ios && "$5" == data ]]
      echo "$dir" ;;
    privacy) [[ "$4" == revoke && "$5" == location && "$6" == app.runnit.ios ]]; echo denied >>steps ;;
    launch)
      [[ "$n" =~ ^[0-9a-f]{32}$ ]]
      echo "private-launch $n"
      if [[ -n "$RUNNIT_951_APP" && ! -f terminated ]]; then
        [[ -z "$SIMCTL_CHILD_RUNNIT_SMOKE_ACCOUNT" ]]
        [[ "$3" == private-simulator && "$4" == app.runnit.ios && -z "$SIMCTL_CHILD_RUNNIT_SMOKE_UPGRADE_951" ]]
        echo seed >>steps
        printf '\001' > "$file"
        echo "$n" >previous
        if [[ "$FAULT" == stale ]]; then n=stale; fi
        echo "{\"schema\":\"runnit-ios-smoke-v1\",\"welcome\":true,\"sensorBridge\":true,\"vaultRoundTrip\":true,\"nonce\":\"$n\"}" >"$prefix.json"
      elif [[ -n "$SIMCTL_CHILD_RUNNIT_SMOKE_ACCOUNT" ]]; then
        [[ "$3" == private-simulator && "$4" == app.runnit.ios ]]
        [[ -z "$SIMCTL_CHILD_RUNNIT_SMOKE_DENIED" && -z "$SIMCTL_CHILD_RUNNIT_SMOKE_UPGRADE_951" ]]
        [[ "$RUNNIT_SMOKE_ACCOUNT" == 1 && "$RUNNIT_SMOKE_MODE" == offline && -s smoke/result.json ]]
        [[ -f stopped-v4 && -f "$file" && "$n" != "$(cat candidate-nonce)" && "$n" != "$(cat previous)" ]]
        [[ ! -e smoke/account.json ]]
        if [[ "$SIMCTL_CHILD_RUNNIT_SMOKE_ACCOUNT" == verify ]]; then
          [[ ! -e verified ]]
          echo "$n" >verified
          echo account-verify >>steps
          accountFixture account-verify "$n" "$prefix"
        else
          [[ "$SIMCTL_CHILD_RUNNIT_SMOKE_ACCOUNT" == restore && -f stopped-verify && "$n" != "$(cat verified)" ]]
          echo "$n" >restored
          echo account-restore >>steps
          accountFixture account-home "$n" "$prefix"
          if [[ "$FAULT" == early ]]; then accountFixture account-exit "$n" "$prefix"; fi
          if [[ "$FAULT" == stale-ack ]]; then touch "$prefix-account-home.captured"; fi
        fi
      else
        [[ -z "$SIMCTL_CHILD_RUNNIT_SMOKE_ACCOUNT" ]]
        [[ "$3" == --terminate-running-process && "$4" == private-simulator && "$5" == app.runnit.ios ]]
        local extra="" schema=v2 stages="intro home"
        if [[ "$RUNNIT_SMOKE_MODE" == offline ]]; then
          [[ "$SIMCTL_CHILD_RUNNIT_SMOKE_DENIED" == 1 ]]
          schema=v3; stages="intro home denied"
        else
          [[ "$SIMCTL_CHILD_RUNNIT_SMOKE_DENIED" == 0 ]]
        fi
        if [[ -n "$RUNNIT_951_APP" ]]; then
          [[ "$n" != "$(cat previous)" && "$SIMCTL_CHILD_RUNNIT_SMOKE_UPGRADE_951" == 1 ]]
          schema=v4; extra=',"upgrade951":true'
        else
          [[ -z "$SIMCTL_CHILD_RUNNIT_SMOKE_UPGRADE_951" ]]
        fi
        echo "$schema" >>steps
        echo "$n" >candidate-nonce
        for stage in $stages; do
          if [[ "$FAULT" == downgrade && "$stage" == home ]]; then schema=v3; extra=""; fi
          if [[ "$FAULT" == numeric && "$stage" == denied ]]; then extra=',"upgrade951":1'; fi
          if [[ "$stage" == denied ]]; then extra="$extra,\"locationAuthorization\":\"denied\""; fi
          echo "{\"schema\":\"runnit-ios-smoke-$schema\",\"nonce\":\"$n\",\"sensorBridge\":true,\"vaultRoundTrip\":true,\"surface\":\"$stage\"$extra}" >"$prefix-$stage.json"
        done
      fi ;;
    terminate)
      [[ "$3" == private-simulator && "$4" == app.runnit.ios ]]
      if [[ ! -f terminated ]]; then touch terminated
      elif [[ ! -f stopped-v4 ]]; then touch stopped-v4
      else
        [[ -f verified && ! -f restored ]]
        [[ ! -e "$dir/Library/Caches/runnit-smoke-$(cat verified)-account-verify.captured" ]]
        touch stopped-verify
        if [[ "$FAULT" == lost-after-verify ]]; then mv "$file" "$file.lost"; fi
      fi
      echo terminated >>steps ;;
    io)
      [[ "$4" == screenshot ]]
      if [[ "$FAULT" == corrupt && "$5" == smoke/intro.png ]]; then printf '\002' > "$file"; fi
      if [[ "$5" == smoke/account-*.png ]]; then
        local stage="$(basename "$5" .png)"
        local current="$dir/Library/Caches/runnit-smoke-$(cat restored)-$stage"
        [[ -f "$current.json" && ! -e "$current.captured" ]]
        echo "$stage" >>steps
        if [[ "$stage" == account-sprint ]]; then
          if [[ "$FAULT" == spinner || ( "$FAULT" == slow && ! -e stale-frame ) ]]; then
            touch stale-frame
            cp spinner.png "$5"
            exit 0
          fi
        fi
        if [[ "$FAULT" == duplicate-home && "$stage" == account-home ]]; then cp home.png "$5"; exit 0; fi
        if [[ "$FAULT" == duplicate-screen && "$stage" == account-profile ]]; then cp account-home.png "$5"; exit 0; fi
        if [[ "$FAULT" == damaged-vault && "$stage" == account-profile ]]; then printf '\002' > "$file"; fi
      fi
      [[ "$5" == smoke/failure.png ]] || cp "$(basename "$5")" "$5" ;;
    spawn) echo 'RUNNIT_SMOKE private-device-data'; echo 'private-id RUNNIT_SMOKE sensor ping' ;;
    shutdown|delete) echo "$2" >>steps ;;
    *) exit 1 ;;
  esac
)
`;

function fixturePng(tone,solid=false){
 function number(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
 function chunk(name,data){
   const body=Buffer.concat([Buffer.from(name),data]);
   return Buffer.concat([number(data.length),body,number(crc32(body))]);
 }
 const rows=Buffer.alloc(321*568,tone);
 if(!solid){
   let seed=tone+1;
   for(let i=0;i<rows.length;i++){
     seed=(Math.imul(seed,1664525)+1013904223)>>>0;
     rows[i]=seed>>>24;
   }
 }
 for(let y=0;y<568;y++)rows[y*321]=0;
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
   chunk('IHDR',Buffer.concat([number(320),number(568),Buffer.from([8,0,0,0,0])])),
   chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}

const pinned951='42b5e79ab4439a0a3bd2f7c7eb74814665fe76c5';
function simulate({mode='offline',upgrade=true,fault='',old='951',next='952',source=pinned951,bundle='app.runnit.ios',account}={}){
 const cwd=mkdtempSync(join(tmpdir(),'runnit-upgrade-'));
 const file=name=>join(cwd,name);
 const previous=file('isolated 951/App.app');
 function app(path,identifier,version,build){
   mkdirSync(join(path,'public'),{recursive:true});
   const info={CFBundleIdentifier:identifier,CFBundleShortVersionString:version,CFBundleVersion:build};
   const entries=Object.entries(info).map(([key,value])=>'<key>'+key+'</key><string>'+value+'</string>').join('');
   writeFileSync(join(path,'Info.plist'),'<plist version="1.0"><dict>'+entries+'</dict></plist>');
 }
 try{
   app(previous,bundle,'1.0',old);
   app(file('derived/Build/Products/Debug-iphonesimulator/App.app'),'app.runnit.ios','1.1',next);
   writeFileSync(join(previous,'public/upgrade-951-source.json'),JSON.stringify({
     schema:'runnit-ios-upgrade-source-v1',commit:source,webInstrumented:true,
   }));
   ['intro','home','denied','account-home','account-sprint','account-routes','account-rankings','account-profile','account-creator']
     .forEach((name,i)=>writeFileSync(file(name+'.png'),fixturePng(i)));
   writeFileSync(file('spinner.png'),fixturePng(11,true));
   const env={PATH:process.env.PATH,TMPDIR:cwd,GITHUB_SHA:'a'.repeat(40),RUNNIT_SMOKE_MODE:mode,
     SIMCTL_CHILD_RUNNIT_SMOKE_UPGRADE_951:'1',SIMCTL_CHILD_RUNNIT_SMOKE_ACCOUNT:'verify',FAULT:fault};
   if(account!==undefined)env.RUNNIT_SMOKE_ACCOUNT=account;
   if(upgrade)env.RUNNIT_951_APP=previous;
   const log=openSync(file('log'),'wx',0o600);
   let result;
   try{
     // The account fixture starts multiple processes for six screenshots
     // and vault restarts. Allow slow CI hosts to finish the shell harness.
     // The simulated app's poll limits and required receipts stay unchanged.
     result=spawnSync('bash',['-c',simulatorDouble+read('scripts/smoke-ios-preview.sh')],
       {cwd,env,stdio:['ignore',log,log],timeout:account==='1'?60000:15000});
   }finally{closeSync(log);}
   assert.equal(result.error?.code,undefined);
   const get=name=>existsSync(file(name))?readFileSync(file(name),'utf8'):'';
   const report=get('smoke/result.json'),evidence=get('smoke/account.json');
   assert.ok(!/private-|[a-f0-9]{32}|runnit-smoke-/i.test(get('log')+get('smoke/native-stages.log')));
   assert.ok(!/private-|nonce|token|[a-f0-9]{8}-[a-f0-9]{4}-/i.test(report+evidence));
   return {status:result.status,steps:get('steps').trim().split('\n').filter(Boolean),
     report:report&&JSON.parse(report),evidence:evidence&&JSON.parse(evidence)};
 }finally{rmSync(cwd,{recursive:true,force:true});}
}

test('offline simulator overlays the pinned predecessor in place before the three v4 receipts',()=>{
 const script=read('scripts/smoke-ios-preview.sh');
 assert.doesNotMatch(script,/simctl (?:uninstall|erase)|simctl privacy .*reset/);
 const {status,steps,report,evidence}=simulate();
 assert.equal(status,0);
 assert.equal(evidence,'');
 assert.deepEqual(steps,['created','predecessor','seed','terminated','candidate','denied','v4','shutdown','delete']);
 assert.equal(report.schema,'runnit-ios-smoke-v4');
 assert.equal(report.upgrade951,true);
 assert.equal(report.sourceCommit,pinned951);
 assert.equal(report.commit,'a'.repeat(40));
 assert.equal(report.locationAuthorization,'denied');
 assert.deepEqual(report.screens.map(s=>s.surface),['intro','home','denied']);
});
test('ordinary offline and synthetic launches never claim predecessor evidence',()=>{
 for(const mode of ['offline','synthetic']){
   const {status,steps,report}=simulate({mode,upgrade:false});
   assert.equal(status,0);
   assert.deepEqual(steps,['created','candidate',...mode==='offline'?['denied','v3']:['v2'],'shutdown','delete']);
   assert.equal(report.schema,mode==='offline'?'runnit-ios-smoke-v3':'runnit-ios-smoke-v2');
   assert.equal('upgrade951' in report,false);
   assert.equal('sourceCommit' in report,false);
 }
});
test('wrong mode, source receipt, bundle or build prevents simulator creation',()=>{
 for(const config of [{mode:'synthetic'},{source:'a'.repeat(40)},{bundle:'app.invalid'},{old:'952'},{next:'951'},{next:'952.1'}]){
   const {status,steps,report}=simulate(config);
   assert.notEqual(status,0);
   assert.deepEqual(steps,[]);
   assert.equal(report,'');
 }
});
test('stale 951 evidence, changed vault installation or invalid later evidence fails closed and cleans up',()=>{
 for(const fault of ['stale','lost','replaced','corrupt','downgrade','numeric']){
   const {status,steps,report}=simulate({fault});
   assert.notEqual(status,0,fault);
   assert.equal(steps.includes('candidate'),fault!=='stale',fault);
   assert.equal(steps.includes('v4'),['corrupt','downgrade','numeric'].includes(fault),fault);
   assert.deepEqual(steps.slice(-2),['shutdown','delete']);
   assert.equal(report,'');
 }
});

test('separate process restarts verify the 951 session and archive before restore, six capture ACKs and logout',()=>{
 const {status,steps,report,evidence}=simulate({account:'1'});
 assert.equal(status,0);
 assert.deepEqual(steps,['created','predecessor','seed','terminated','candidate','denied','v4',
   'terminated','account-verify','terminated','account-restore','account-home','account-sprint','account-routes','account-rankings','account-profile','account-creator',
   'shutdown','delete']);
 assert.equal(report.schema,'runnit-ios-smoke-v4');
 assert.deepEqual(report.screens.map(s=>s.surface),['intro','home','denied']);
 assert.deepEqual(Object.keys(evidence).sort(),['archive75','commit','logout','mode','schema','screens',
   'sessionFrom951','sessionRestored','sourceCommit']);
 assert.equal(evidence.commit,'a'.repeat(40));
 assert.equal(evidence.mode,'offline');
 assert.equal(evidence.schema,'runnit-ios-account-v5');
 assert.equal(evidence.sourceCommit,pinned951);
 assert.equal(evidence.sessionFrom951,true);
 assert.equal(evidence.archive75,true);
 assert.equal(evidence.sessionRestored,true);
 assert.equal(evidence.logout,true);
 assert.deepEqual(evidence.screens.map(s=>s.surface),['account-home','account-sprint','account-routes','account-rankings','account-profile','account-creator']);
 const screens=[...report.screens,...evidence.screens];
 assert.equal(new Set(screens.map(s=>s.sha256)).size,9);
 for(const screen of screens){
   assert.deepEqual(Object.keys(screen).sort(),['height','sha256','surface','width']);
   assert.match(screen.sha256,/^[0-9a-f]{64}$/);
   assert.equal(screen.width,320);
   assert.equal(screen.height,568);
 }
});

test('the simulator waits for artwork before acknowledging screenshots and rejects a stuck loader',()=>{
 const slow=simulate({account:'1',fault:'slow'});
 assert.equal(slow.status,0);
 assert.equal(slow.steps.filter(s=>s==='account-sprint').length,2);
 assert.deepEqual(slow.evidence.screens.map(s=>s.surface),[
   'account-home','account-sprint','account-routes','account-rankings','account-profile','account-creator'
 ]);
 const stuck=simulate({account:'1',fault:'spinner'});
 assert.notEqual(stuck.status,0);
 assert.equal(stuck.steps.filter(s=>s==='account-sprint').length,6);
 assert.equal(stuck.steps.includes('account-profile'),false);
 assert.equal(stuck.evidence,'');
});

test('account smoke requires an explicit offline upgrade before simulator creation',()=>{
 for(const config of [{upgrade:false},{upgrade:false,mode:'synthetic'},{mode:'synthetic'},{account:'true'}]){
   const {status,steps,report,evidence}=simulate({account:'1',...config});
   assert.notEqual(status,0);
   assert.deepEqual(steps,[]);
   assert.equal(report+evidence,'');
 }
});

test('stale, missing or malformed account evidence cannot overwrite the earlier v4 result',()=>{
 for(const fault of ['stale-verify','missing-verify','lost-after-verify','early','stale-ack','wrong-session',
   'skipped-routes','skipped-rankings','extra-field','damaged-vault','missing-logout','duplicate-screen','duplicate-home']){
   const {status,steps,report,evidence}=simulate({account:'1',fault});
   assert.notEqual(status,0,fault);
   assert.equal(report.schema,'runnit-ios-smoke-v4',fault);
   assert.equal(evidence,'',fault);
   assert.equal(steps.includes('account-restore'),!['stale-verify','missing-verify','lost-after-verify'].includes(fault),fault);
   assert.deepEqual(steps.slice(-2),['shutdown','delete']);
 }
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
 assert.ok(gate<prepare.indexOf('secrets.'));
 const block=prepare.slice(prepare.indexOf('- name: Validate manual options and selected source commit'),gate);
 assert.match(block,/if: github.event_name == 'workflow_dispatch'/);
 for(const input of ['expected_commit','build_testflight','upload_testflight','build_simulator','test_backend','internal_beta'])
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
 const synthetic=flow.slice(flow.indexOf('- name: Build connected synthetic-only test preview'),flow.indexOf('- name: Build explicitly authorized internal mixed-data beta'));
 assert.match(synthetic,/if: github.event_name == 'workflow_dispatch' && inputs.test_backend && !inputs.internal_beta && !inputs.upload_testflight\s+env:/);
});

test('offline account screenshots have a separate download and keep the original receipts',()=>{
 const flow=read('.github/workflows/ios-preview.yml');
 const diagnostics=flow.slice(flow.indexOf('name: runnit-ios-smoke-diagnostics'),flow.indexOf('  testflight_archive:'));
 const [core,account]=diagnostics.split('name: runnit-ios-account-screens');
 const folder='${{ runner.temp }}/runnit-ios-preview/smoke/';
 assert.ok(core.includes(folder+'\n'));
 assert.ok(core.includes('!'+folder+'account-*.png'));
 assert.ok(core.includes('if: always() && !inputs.test_backend'));
 assert.ok(account.includes('path: '+folder+'account-*.png'));
 assert.equal(diagnostics.match(/retention-days: 7/g)?.length,2);
});

test('upload requires an independent 951 identity before macOS and checks the signed IPA before altool',()=>{
 const flow=read('.github/workflows/ios-preview.yml');
 const prepare=flow.split('  prepare:')[1].split('  simulator:')[0];
 const archive=flow.split('  testflight_archive:')[1];
 const binding='PREVIOUS_APP_ID: ${{ secrets.RUNNIT_SIGNED_IDENTIFIER_951 }}';
 assert.ok(prepare.includes(binding)&&archive.includes(binding));
 assert.doesNotMatch(flow,/vars\.RUNNIT_SIGNED_IDENTIFIER_951/);
 assert.equal(flow.match(/RUNNIT_SIGNED_IDENTIFIER_951/g)?.length,2);
 assert.match(prepare,/if: github.event_name == 'workflow_dispatch' && inputs.upload_testflight\s+env:\s+PREVIOUS_APP_ID:/);
 assert.ok(prepare.indexOf(binding)<prepare.indexOf('run: npm ci'));
 assert.ok(archive.includes('UPLOAD_TESTFLIGHT: ${{ inputs.upload_testflight }}'));
 assert.ok(archive.includes('APPLE_TEAM_ID: ${{ vars.APPLE_TEAM_ID }}'));
 const verifier=read('scripts/verify-ios-project.py');
 const cli=verifier.slice(verifier.indexOf('if __name__ == "__main__"'));
 const check=cli.indexOf('verify_candidate_signature(product, sys.argv[3])');
 assert.ok(check>0&&check<cli.indexOf('signed_build_identity(product, sys.argv[3])'));
 const order=['ditto -x -k "${ipas[0]}"','app="${apps[0]}"',
  'python3 verify-ios-project.py --verify-signed-app "$app" "$GITHUB_RUN_NUMBER"',
  'if [[ "$UPLOAD_TESTFLIGHT" == true ]]; then',
  'env -i PATH="$PATH" node check-ios-backend.mjs "$app/public"',
  'xcrun altool --upload-app --type ios --file "${ipas[0]}"'];
 let last=-1;
 for(const step of order){
  const next=archive.indexOf(step);
  assert.ok(next>last,step);
  last=next;
 }
});

test('a failed signed backend check prevents altool and receives no signing environment',t=>{
 const flow=read('.github/workflows/ios-preview.yml');
 assert.ok(flow.includes('cp scripts/check-ios-backend.mjs scripts/synthetic-test-target.mjs "$RUNNER_TEMP/runnit-ios-preview/"'));
 const archive=flow.split('  testflight_archive:')[1];
 const gate=archive.slice(archive.indexOf('if [[ "$UPLOAD_TESTFLIGHT" == true ]]; then'));
 assert.match(archive,/set -euo pipefail/);
 const cwd=mkdtempSync(join(tmpdir(),'final-gate-'));
 t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 writeFileSync(join(cwd,'check-ios-backend.mjs'),`
   import {writeFileSync} from 'node:fs';
   if(process.argv[2]!=='App.app/public'||process.env.ASC_KEY_ID||process.env.APPLE_TEAM_ID)process.exit(3);
   writeFileSync('checked','yes');
   process.exit(9);
 `);
 const run=upload=>spawnSync('bash',['-c',`set -euo pipefail
   app=App.app; ipas=(dummy); keydir=empty
   xcrun(){ touch uploaded; }
   ${gate}`],{cwd,env:{PATH:process.env.PATH,UPLOAD_TESTFLIGHT:upload,ASC_KEY_ID:'fixture',
     APPLE_TEAM_ID:'fixture',ASC_ISSUER_ID:'fixture'}});
 assert.equal(run('false').status,0);
 assert.equal(existsSync(join(cwd,'checked')),false);
 assert.equal(run('true').status,9);
 assert.equal(existsSync(join(cwd,'checked')),true);
 assert.equal(existsSync(join(cwd,'uploaded')),false);
});
