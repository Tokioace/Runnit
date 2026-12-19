import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const flow=read('.github/workflows/ios-preview.yml')
const simulator=flow.slice(flow.indexOf('\n  simulator:'),flow.indexOf('\n  testflight_archive:'))
const signed=flow.slice(flow.indexOf('\n  testflight_archive:'))
const source='42b5e79ab4439a0a3bd2f7c7eb74814665fe76c5'

test('only a manual offline simulator compiles the pinned predecessor next to the selected candidate',()=>{
  assert.match(simulator,/if: github.event_name == 'workflow_dispatch' && inputs.build_simulator/)
  assert.doesNotMatch(simulator,/secrets\.|\baltool\b|\bnotarytool\b|\.p12|\.mobileprovision/)
  const steps=simulator.split('\n      - ')
  const checkouts=steps.filter(s=>s.includes('uses: actions/checkout'))
  assert.equal(checkouts.length,2)
  for(const step of checkouts){
    assert.match(step,/if: \$\{\{ !inputs.test_backend \}\}/)
    assert.match(step,/persist-credentials: false/)
    assert.match(step,/uses: actions\/checkout@[0-9a-f]{40}\b/)
  }
  assert.ok(checkouts[0].includes('ref: '+source))
  assert.match(checkouts[0],/path: source-951/)
  assert.match(checkouts[1],/ref: \$\{\{ github.sha \}\}/)
  assert.match(checkouts[1],/path: upgrade-tools/)
  const build=steps.find(s=>s.includes('bash upgrade-tools/scripts/prepare-ios-951-simulator.sh'))
  assert.match(build,/if: \$\{\{ !inputs.test_backend \}\}/)
  assert.match(build,/"\$GITHUB_WORKSPACE\/source-951" "\$RUNNER_TEMP\/upgrade-951"/)
  const smoke=steps.find(s=>s.includes('bash smoke-ios-preview.sh'))
  assert.match(smoke,/if \[\[ "\$RUNNIT_SMOKE_MODE" == offline \]\]; then\s+export RUNNIT_951_APP="\$RUNNER_TEMP\/upgrade-951\/derived\/Build\/Products\/Debug-iphonesimulator\/App.app"\s+test -d "\$RUNNIT_951_APP"\s+export RUNNIT_SMOKE_ACCOUNT=1\s+fi\s+bash smoke-ios-preview.sh/)
  assert.ok(steps.indexOf(smoke)>steps.indexOf(build))
  assert.doesNotMatch(signed,/source-951|upgrade-tools|RUNNIT_951_APP|upgrade-951/)
  assert.match(signed,/github.ref == 'refs\/heads\/develop'.*!inputs.build_simulator/)
})

test('only the debug simulator can request Keychain upgrade evidence, before Home and denied location',()=>{
  const vault=read('native/ios-preview/RunnitSessionVault.swift')
  const probe=read('native/ios-preview/RunnitSensorProbe.swift')
  assert.match(vault,/static var upgrade951: Bool \{\s+#if DEBUG && targetEnvironment\(simulator\)\s+return checkDenial && ProcessInfo.processInfo.environment\["RUNNIT_SMOKE_UPGRADE_951"\] == "1"\s+#else\s+return false/)
  assert.match(vault,/guard !RunnitPreviewSmoke.upgradeVerified, call.getBool\("upgrade951"\) == true/)
  assert.match(vault,/else if !RunnitPreviewSmoke.upgradeVerified/)
  assert.match(vault,/marker\["schema"\] = "runnit-ios-smoke-v4"\s+marker\["upgrade951"\] = true/)
  assert.match(probe,/if RunnitPreviewSmoke.upgrade951 \{\s+call.resolve\(\["ready": true, "upgrade951": true\]\)/)
})
