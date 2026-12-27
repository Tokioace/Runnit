# RUNNIT · iOS und TestFlight

## Serverbestätigung vor der Verteilung

Bei einer Vorbereitung mit geplanter Übertragung und vor dem Upload muss `runnit_street_capability()` die Kennung `runnit/street-v8` liefern. Sie prüft zusätzlich zu Serveruhr, Reservierung, Duellergebnissen und [Kontaktsperre](street-qa.md#kontaktsperre-vor-dem-upload) den [Zeitstempel privater Strecken](street-qa.md#zeitstempel-privater-strecken). Eine frühere Kennung reicht auch nach erfolgreicher Vorbereitung nicht mehr aus. Die folgenden älteren Kennungen dokumentieren die Entwicklung. Der Zugriff auf Konten und das Verhalten bei einer erneuten Kontaktannahme sind gesondert zu prüfen.

## Bestand vor dem Upload

Der letzte belegte Upload ist [1.0 (951)](https://github.com/Tokioace/Runnit/actions/runs/48654038078/job/149537277096). Ob er noch für externe Tester verfügbar ist, steht in App Store Connect. Die nachfolgenden Entwicklungsstufen dokumentieren auch frühere Einschränkungen. Für 1.1 die [Prüfung des signierten Pakets](#phase-6--signed-testflight-candidate-evidence-open), den [Gruppenvergleich](#gemeinsame-testgruppen-während-des-updates) und die [Abschlussprüfung](#einzige-aktive-externe-ios-beta) getrennt durchführen.

### Auf dem iPhone oder iPad

1. In [App Store Connect](https://appstoreconnect.apple.com/apps) RUNNIT öffnen und unter TestFlight die iOS-Builds aller Versionen prüfen. Auch interne und abgelaufene Builds sowie laufende Verarbeitungen berücksichtigen. Die höchste vorhandene Buildnummer festhalten.
2. Unter 1.0 den Build 951 öffnen. Externen Status, Ablaufdatum und Gruppenzuordnung prüfen. Andere aktive externe Builds ebenfalls erfassen. Den bisherigen Zugang bis zum geprüften Wechsel erhalten.
3. Die neue signierte 1.1 benötigt eine frische Workflow-Laufnummer oberhalb der höchsten belegten Nummer. Eine reine Projektvorbereitung in GitHub sagt nichts über den Bestand bei Apple aus. Falls ein Upload noch läuft oder sein Ergebnis unklar ist, den Abschluss bei Apple klären, bevor der nächste Upload beginnt.

### Optional in der privaten Sitzung des Apple-Betreibers

Mit Node 22 oder neuer und dem [privaten Tokenanbieter](#v517--externe-testflight-gruppen-nach-dem-upload) kann der Betreiber vor dem Signieren zwei Bestandsabfragen vergleichen. Der Aufruf setzt weder eine bereits hochgeladene 1.1 noch eine Gruppenliste voraus.

```sh
private_token_provider | node scripts/check-testflight.mjs --before-upload "$APPLE_APP_ID"
```

Das Skript liest nur iOS-Builds von `app.runnit.ios` und deren verknüpfte App-, Versions- und Statusdaten. Es gibt die höchste beobachtete Nummer `highestObservedIOSBuild`, den Status `previousBuild.state` von 1.0 (951), den Zeitpunkt und die Zahl extern aktiver Builds `activeExternalIOSBuildCount` aus. Auch höhere interne, abgelaufene oder fehlgeschlagene Builds zählen beim Nummernvergleich. Bei fehlender 951, mehr als 200 Treffern, unvollständiger Liste, wechselndem Bestand oder abweichendem Nummernformat manuell prüfen.

Die Abfrage reserviert keine Nummer. Sie liest weder Einladungen noch Testpersonen und ändert die Verteilung nicht. Für den Kontenerhalt das Update auf dem iPhone ohne Löschen der bisherigen Installation prüfen.

## iOS preview — stage 1 (historical)

Decision: Capacitor 8.6.2, SPM, bundled Vite assets, no remote web URL. This preserves the React UI and keeps the existing web build/dependencies unchanged. Capacitor 8 requires Node 22+ and Xcode 26+, also consistent with Apple's current minimum upload SDK (https://capacitorjs.com/docs/getting-started/environment-setup and https://developer.apple.com/news/upcoming-requirements/?id=04282026a). Selected bundle identifier app.runnit.ios; Apple registration, signing and distribution approval remain separate gates.

The PR workflow on Linux creates a separate shell input artifact with the web build, pinned direct dependencies and resolved npm lockfile, runs npm audit and the Capacitor CLI. It intentionally uses a nonfunctional placeholder backend; no secrets or live data. The generated transitive lockfile must be reviewed and committed into the native shell before treating future builds as reproducible; first resolution may vary. The existing root lock stays untouched. The optional manual macOS job uses the lockfile from the same run and builds an unsigned simulator App.app. It is not a device IPA, TestFlight upload, or approved native app. The script adds purpose strings only for existing location and motion use. No background-location or microphone permission.

The macOS job requires user-approved runner minutes (potential billing); do not automatically dispatch it on every PR. Run via Actions > iOS preview preparation > Run workflow on develop with build_simulator=true, after approval. No Apple credentials are required for unsigned simulator compile. Signing, distribution and real devices require Apple developer enrollment, a registered bundle ID, certificate/provisioning, App Store Connect and test backend. No macOS/Xcode or public npm registry access in the current local execution environment. PR check results and optional simulator compile are the actual evidence.

## Remaining native work
- Inspect generated Xcode project and commit reviewed native sources and lockfile; final icons, splash assets, safe-area/status bar, accessibility, device rotation and WKWebView routing.
- Supabase email/password, OTP, PKCE/deep link and OAuth callback flows need explicit native support. Current authCallbackUrl only allows HTTPS/http localhost; capacitor://localhost is not supported by that function. Do not claim social or email-link login works. Validate session persistence and logout on devices.
- Test GPS, DeviceMotion, sensor sampling, background interruption, screen wake, WebGL map, sound, connectivity and two-player finishes on iPhones; replace web sensor paths with native plugins only if required and after privacy review.
- Real separate Supabase project plus migration validation; approved privacy/terms/imprint/support links; actual erasure/email notification; Apple privacy declarations, manifests, age rating including shared location, and App Review minimum functionality.
- Use real signed device builds and TestFlight after explicit approval. TestFlight integration is not implemented here. No production deployment, Apple account registration or spending was performed.

## Native email authentication — stage 2

The bundled app uses a six-digit code for both passwordless login and signup confirmation. Configure both **Magic Link** and **Confirm signup** to include `{{ .Token }}`. Keep `{{ .ConfirmationURL }}` for the web fallback and verify the project's Site URL and permitted HTTPS redirects before enabling these templates. Do not enable click tracking on Auth messages.

Password registration with an immediate session proceeds directly. Otherwise the native registration page accepts the confirmation code for the submitted address without a second email request. The address and digits stay in the mounted form. With a link-only email, confirm externally and return to the app to sign in with the password. Native passwordless login requests set `shouldCreateUser=false`. Neither native request specifies a callback URL. The web flow retains its HTTPS redirect and account-creation behavior.

On both native entry screens, “Ich habe schon einen E-Mail-Code” accepts the recipient and code again after the app has been closed. The app does not persist the unfinished form or request a new email on resume. Editing the address clears the digits. Only an explicit tap on “Bestätigung erneut senden” requests a signup confirmation through `auth.resend`. The current screen counts time spent in Mail toward its 60-second wait. Server rate limits still apply after a restart.

Social buttons remain hidden on iOS, the hook rejects OAuth and the SDK ignores sessions in native WebView URLs. The code flow does not import link tokens or provide native deep links. Check delivery, rejection of an invalid code, successful verification, UUID preservation after restart and sign-out on device. No hosted templates, redirect settings or accounts were changed here.

## Native session vault — stage 3
The iOS WebView now selects a custom Supabase storage adapter. It uses the native Capacitor bridge (nativePromise, version-pinned native runtime) and a small Swift plugin registered by a subclass of CAPBridgeViewController. The installer modifies only the freshly generated SceneDelegate following Capacitor 8.5+ lifecycle guidance (https://capacitorjs.com/docs/updating/8-5 and https://capacitorjs.com/docs/ios/custom-code); unknown templates stop compilation. Keychain entries are device-only, available while unlocked, non-synchronizing, app-service-scoped; a non-backed-up installation marker clears surviving app-vault entries on first use after reinstall. No extra npm dependencies. Native bridge logging is disabled. Existing WebView legacy auth keys are removed best-effort without importing them; Safari uses the original SDK storage unchanged. Missing bridge gives volatile storage only; a present bridge error propagates, not a disk fallback. No custom SDK storage key. This protects at-rest data, not a compromised executing WebView; JWTs still enter JS memory as required by the SDK. Actual Xcode compilation, plugin registration, Keychain read/write/refresh/sign-out, lock/unlock, reinstall, multiple scenes, bridge error and old token cleanup tests are required on real devices before release. No actual native build, production Auth change, or paid runner was invoked here.

### V330 · Retry after session restore failure

With the installed Supabase SDK, a synthetic expired session and a temporary 503 response, the initial callback can carry a null session even though the secure adapter still holds the account. The bounded session read now decides whether startup is empty or failed. A live sign-in, refresh or sign-out still takes precedence over either initial source. The retry control appears on a clean root after callbacks and pending registration have been handled.

Retry keeps the subscription and rejoins a pending SDK read when the caller has reached its 15-second deadline. A completed failure permits a new read. No token is copied, cleared or logged by this control. The synthetic SDK and Chromium tests advance the retry clock on 503. They exercise event ordering and recovery without measuring real timeout or network performance.

For device acceptance, use the existing installation with a previously authenticated test account. Let the access token expire, launch offline and verify the recovery screen without a guest transition. Restore connectivity, retry and check the original profile, account preferences and archived runs. Check sign-out separately while a restore is pending. No browser fixture certifies Keychain storage or actual iOS connectivity.

### Session renewal after a stalled response

Each refresh attempt has an eight-second deadline, including the storage checks and the response body. The SDK handles retries. A timeout alone cannot clear the 951 login. The [upgrade checks](street-qa.md#verzögerte-anmeldung-nach-dem-update) also cover a delayed rejection after successful recovery. The deadline does not apply to Keychain writes or deletes. Device suspension and SDK backoff can extend the overall wait.

### Identity check before training

Each GET to the configured Auth user endpoint has a ten-second deadline covering the response body. The SDK can hold the session lock until this read settles. A failed check blocks training and allows a fresh attempt. Before passing a session-not-found response to the SDK, the transport compares the request bearer to the currently stored one. [Device checks](street-qa.md#kontoprüfung-vor-dem-trainingsstart) still require a network change and a second login on iOS. Never export credentials from the device.

### V322 · Legacy session cleanup

The native adapter inspects key names in both WebView storage areas before the first SDK operation. It snapshots matching names separately in each store before removing them. This avoids skipping entries if WebKit changes the key order after a removal. The existing allowlist covers Supabase session, user and code verifier entries, including former project prefixes. A denied getter or removal cannot prevent an attempt in the other store. The cleanup stays best effort. It never imports a legacy value or issues a Keychain write.

The synthetic 951 browser exercise seeds all three entries per store only on the final account restart. It monitors attempts to read them while they still exist and checks that unrelated settings and the original vault session survive until local logout. The local tests cover denied access and a store that reverses its order after each removal. Real device verification remains open.

## Native sensor probe — stage 4
App-local foreground diagnostic using Core Location and CMMotionManager device motion. Start only after an explicit tap and authorized location; first tap may request permission and requires another tap. Core Motion requests 50 Hz (actual rate displayed, not guaranteed). Native counts accepted/rejected fresh GPS fixes, last horizontal accuracy, motion samples and intervals >250 ms; no coordinates or raw motion data cross the JS bridge. Native hard limit 30 s, stops on resign-active, sensor failure or explicit stop; JS also stops on page hide/unmount and scopes reads/stops to the native run ID. The separate /native-sensors route is reachable from GPS field test only in bundled iOS. No database upload, no stored result, no ranking and no changes to existing race/Ghost Run or browser measurement. Compare field observations with existing web diagnostics before selecting a production sensor pipeline. A count of received samples is not evidence of accurate sprint distance, step count or timing. Xcode compile, real permission behavior, lifecycle/scene handling, measured sampling, lock/unlock and repeated tests are outstanding. No macOS job or paid service was triggered.
## Native sprint reference test — stage 5
Within the 30 s native foreground probe, a runner may explicitly arm one 50/60/100 m experiment during the first 15 s with a fresh (<=3 s), <=15 m accuracy start fix. The native pure Swift estimator uses straight-line displacement, rejects impossible segment speed (>12 m/s), poor accuracy, duplicate/too-fast samples, invalid values and invalidates gaps >3 s or a detected wall-clock shift. Two accepted fixes beyond the target are required; interpolate the first crossing. It cannot detect a precise motion start, lane geometry or a false but plausible GPS track. Native coordinates remain in transient memory and are cleared on probe end; only aggregate diagnostic values enter JS. No server data, ranking or production race change. Reference entry is optional and comparable only for the same manual start and independently marked finish. Displayed precision is not accuracy. Linux Swift synthetic tests compile the pure estimator (not the iOS bridge); JS tests check aggregate/command validation. Actual native compilation and outdoor paired trials still required. Do not increase release confidence from synthetic tests alone.

## Native motion candidates — stage 6
The same pure Swift file now includes a bounded 3000-sample in-memory motion estimator. Core Motion userAcceleration is converted from g to m/s². Peak threshold, prominence, 190 ms minimum spacing and rhythm windows follow the experimental web sprint cadence approach, not the 450 ms walking counter. Summary is clipped to the manually armed sprint start and interpolated GPS crossing (or the probe window if not armed); no peaks after finish or before start are counted. At least 70% coverage, no gaps over 250 ms, and six peaks with consistent intervals are required for cadence. Reports distinguish incomplete/insufficient/irregular/sprint-like/other-rhythm. Raw samples are cleared on finish and only aggregate results cross the bridge. Manual step comparison is local, optional and only shown for completed measurement windows or manually stopped plain probes. No raw samples, uploads, production races, or leaderboard changes. A shaken device can produce a regular rhythm; this is not proof of real steps or anti-cheat. Pure Swift synthetic tests cover 200/100 spm, stationary data, invalid samples, gaps and clipped windows; bridge tests check validation. Still requires Xcode and physical pocket/hand/vehicle tests and reference counts. No release percentage increase based solely on more unvalidated native code.

## Native sensor consistency — stage 7
The experimental screen evaluates only a completed GPS sprint and the motion summary of the same start-to-interpolated-finish window. Missing/poor coverage, interruptions, slow movement or irregular rhythm remain insufficient. Provisional generous bounds (average GPS speed 3–12 m/s, distance per candidate 0.3–3 m when >=6 candidates, whole-window candidate rate 100–320/min, recent rhythm 140–300/min, relative cadence deviation 40%) flag discrepancies; zero detected peaks despite sufficient coverage is a diagnostic flag, not cheating. A compatible result is also explicitly unverified. These are heuristic ranges chosen for initial field trials, not calibrated physiological limits. They may misclassify genuine runners and miss manipulation. No changes to competition, backend, storage or public rankings. No new raw data. Real device trials must include stationary, walking, pocket sprint, hand sprint, missing signals, and controlled non-running motion (no unsafe road tests). Use measured course and independent synchronized start/finish and step count. Log false warnings and misses before considering any enforcement. The native build and real field trials remain release gates.

## Actual native project preparation — stage 8
The Linux preview check now runs the pinned Capacitor CLI against the real SPM template instead of a fabricated SceneDelegate. Source checked against upstream 8.6.2 cli/src/tasks/add.ts, cli/src/ios/common.ts and ios-spm-template/App/App/SceneDelegate.swift. It installs both bridges and estimators, applies foreground-only purpose strings portably with plistlib, verifies Xcode project registration, preview identity, bundled app entry, pinned direct package versions and npm integrity, and parses the assembled Swift file with the Swift compiler. Parsing is not iOS SDK type-checking. The complete generated project plus resolved lockfile and asset inputs are archived in a tar artifact; the macOS job verifies the recorded hashes and compiles that project instead of re-generating it. The hash manifest detects accidental changes, not malicious artifact substitution. No root dependency changes. The previously successful run 45667509202 artifact was inspected: 99 lockfile package entries and all resolved dependencies from the npm registry. It is not a committed lockfile; future separate workflow runs may still resolve different transitives. Added UIScene deactivation observer as conservative complement to UIApplication notification. Real Xcode compilation, simulator launch and physical device checks remain mandatory. macOS remains manually dispatched only, no production credentials, no signing, no costs triggered by this change.
## Native simulator startup smoke — stage 9
PR #247's actual generated-project preparation and pure Swift tests passed (run 45668194734); its downloaded project contains 99 npm lock entries from the npm registry and an exact 8.6.2 SPM dependency. This step adds a fresh iPhone simulator launch after Xcode compile. Only the opt-in VITE_IOS_PREVIEW_SMOKE build on the bundled origin attempts a smoke check after the anonymous welcome route commits. Both native plugins must respond, and a synthetic isolated Keychain entry must survive write/read and be absent after removal. No GPS, motion collection or real Auth session is used. A fixed-schema marker is written only in debug simulator builds with the exact preview bundle ID and fresh CI nonce. The smoke script waits for the marker, checks its nonce/schema, archives a minimal report and screenshot, and deletes the simulator on exit. App.app is archived as tar.gz to preserve permissions. Linux checks script syntax, native Swift syntax and JS contract tests; the manual macOS compile/launch must actually pass to claim success. Not UI automation for every screen or physical sensor/Keychain validation. No production backend, signing, real user data, or automatic paid macOS job. The native lockfile is still not committed: separate workflow runs can resolve different transitive versions.

## Native locked dependencies — stage 10
Supersedes the earlier statements that the native lockfile is uncommitted. The exact npm lockfile was recovered from successful iOS preparation run 45668904948 (PR #248, artifact 15048771761). Recovery run 45669367165 verified the lockfile against the original generated project's SHA-256 manifest, checked manifest dependency agreement and registry/integrity fields, and recovered all 72 encoded chunks. SHA-256: 34c0390cecfa7faa189bb4b1fff91efe9a05144f8c6d39dcaccec9066481c7d6; 99 package entries including root. Commit the exact bytes at native/ios-preview/package-lock.json. All future preview preparations use npm ci --ignore-scripts with this committed lockfile, assert the bytes are unchanged, audit, and use the resulting artifact for the manual simulator build. Future dependency updates require intentional lockfile changes and review. This pins npm dependencies, not hosted runner OS versions or Apple SDK/toolchain binaries; a native Xcode compile and launch remain unverified. Temporary recovery workflow removed before review. No production or paid macOS action.

## Connected native test build — stage 11
Automatic PR previews remain offline (runnit-preview.invalid). The manual iOS preview workflow has an optional test_backend input, false by default, independent of the optional macOS simulator input. A connected preview is accepted only on manual develop runs with RUNNIT_NATIVE_TEST_REF (20 lower-case letters, not the known production ref), RUNNIT_NATIVE_TEST_DATA_CONFIRMED=synthetic-only, and RUNNIT_NATIVE_TEST_PUBLISHABLE_KEY (GitHub Actions secret used only to avoid accidental logging; the publishable key itself is intentionally public in the built app). Configure the first two as repository Actions variables. No secret/service_role/legacy JWT accepted. URL constructed from the test project ref rather than an arbitrary URL. Read-only Auth settings request checks reachability and key acceptance; no redirects, ten-second deadline, no response body logged. Build guard refuses known production project reference in dist. Account deletion and legal feature switches remain off. This cannot prove a project contains synthetic-only data or that RLS is safe: operator must verify test project identity, schema, RLS and email templates, and never copy production user data. No test project has been provisioned or configured by this PR, no connected build or paid macOS job has been run. Supabase public key format: https://supabase.com/docs/guides/getting-started/api-keys. Actual Auth tests remain pending.

## Native account recovery using existing email OTP
The existing native sign-in screen now explicitly offers forgotten-password recovery using the email code for an existing account. After verified OTP login, the runner can open Profil → Konto → Passwort ändern. The existing account mutation guard and Auth identity check still protect the password update; no recovery token or password is read from a URL, no custom deep link and no new account is created by the native OTP request. This is not a dedicated password-reset token flow. The Magic Link email template must include the six-digit `{{ .Token }}`, and SMTP delivery and the actual Auth password-update/reauthentication policy must work. Before release, verify with a synthetic existing account: forgotten-password code request, wrong/expired code rejected, successful code login to the original UUID, password change in account settings, logout, login with the new password, old-password rejection, and account/session isolation. Restore the synthetic fixture's password securely after testing. Do not record email codes, password values, or real identity details. No backend settings changed, and no real email was sent or password changed in this PR.

## App-local required-reason privacy manifest
The native foreground probe uses ProcessInfo.processInfo.systemUptime to measure elapsed intervals, enforce its 30-second deadline and correlate motion timestamps; raw boot time stays on device. Apple's current required-reason list includes systemUptime under NSPrivacyAccessedAPICategorySystemBootTime and reason 35F9.1 for elapsed time/timers (https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitype). The checked-in preview PrivacyInfo.xcprivacy declares that specific use, not an assertion that the app collects no data or performs no tracking. Preparation inserts the resource into the pinned Capacitor 8.6.2 SPM Xcode template (reviewed upstream project.pbxproj), hashes both source and installed copies, and validates the exact declaration in the compiled App.app. This is a partial preview manifest only: inspect final signed binary, framework/SDK manifests, other required-reason APIs, tracking and actual data collection before finalizing the production manifest and App Store privacy answers. No claim of App Store compliance, no native compile or submission, and no runtime sensor changes.

## Regional ranking parity in connected native preview
The native build does not inherit branch-specific Vercel environment variables. Explicitly disable ELO and regional ranking flags in offline previews and connected projects other than RUNNIT-BETA. Previously, the native test build enabled both flags for RUNNIT-BETA. That path is superseded: RUNNIT-BETA contains real/mixed race data and is forbidden for synthetic-only native test builds, regardless of the confirmation variable. All offline and approved synthetic native builds keep both ranking flags disabled until a separately reviewed synthetic ranking backend is approved. Ordinary web previews and the separately gated external-beta build retain their existing contract. No credentials, workflow dispatch, production changes or paid macOS run.


### Native audio session reset and device acceptance (Phase 3)

The native bridge retains the existing `.ambient` / `.default` policy at initial load and reapplies that same configuration on `AVAudioSession.mediaServicesWereResetNotification`. Apple documents that a media server restart requires restoring audio session category/mode/options and that playback should not be restarted by the reset handler ([Apple documentation](https://developer.apple.com/documentation/avfaudio/avaudiosession/mediaserviceswereresetnotification)). The selector observer is replaced on repeated bridge load and removed at controller deinit. No explicit session activation, recording, background audio, forced playback or duplicate audio engine. The WebView owns its existing audio graph and its existing lifecycle/gesture recovery; no claim that restoring category alone reconstructs WebKit audio objects or resolves all interruptions.

Signed-device check, still open: record exact candidate SHA/build, iPhone and iOS version, sound preferences and output route. Check menu music and both race modes before/after toggling Silent, lock/unlock, background/foreground, interruption (e.g. phone call), and media services reset where the developer setting is available. Verify silent mode silences both music and signals, sound returns when permitted, interrupted countdown/finish signals do not replay late, and the 2% default and configured volume are preserved. For reset, confirm the next explicit interaction can restore usable audio; do not assume immediate playback is required. Test real audible output, not merely JS or Swift state. Record pass/fail independently of automated regression and retain failed cases. No Xcode SDK compilation or physical acceptance inferred from Linux Swift syntax checks.

## Phase 5 — physical resource and load acceptance (open)

The isolated bundle, request and PostgreSQL experiments in AGENTS.md §6.1 are engineering evidence, not measurements on a signed iPhone. Use this section for the remaining Performance 12/12 gate, together with the existing [U10 reference series](gps-field-validation.md#referenzprotokoll-für-beide-rennmodi-u10-vor-dem-ersten-lauf-freigeben) and [two-device recovery matrix](duel-two-device-recovery-matrix.md). Do not create another sprint series or alter sensor frequencies for this test.

**Before starting:** choose the exact signed candidate SHA/build and approved synthetic backend; record actual feature flags, iPhone model, iOS version, battery health/charge, low-power mode, thermal state, brightness, network and permissions. Include the older supported iPhone available for testing; use the same device, OS, configuration, workload and tool versions for baseline/candidate comparisons. If a comparable signed baseline or profiling access is unavailable, mark the comparison unavailable rather than substitute CI build time or simulated request counts. Set acceptable CPU, memory, energy, load-time and failure/regression budgets with the operator before reviewing results; no threshold is approved by this document.

| Scenario | Measurement window | Preserve functional checks |
|---|---|---|
| Cold app launch | From process launch to first usable home screen; distinguish offline shell from authenticated ready state | No blank/error screen, correct account |
| Warm resume | Foreground request to usable current screen | No stale account data or duplicate recovery |
| Map/nearby/regional | First route entry and one 90-second visible discovery interval; record marker population, network traffic and idle resources | Permissions, real open events, unchanged 500-marker cap, no false completeness |
| Profile/Stats/Legends | First entry and repeated entry with the same synthetic population and flags | Same displayed results, no extra refresh or partial totals presented as complete |
| Ghost/Solo and 1v1 | Existing U10 and D01–D12 slots, countdown through finish/save and subsequent idle | Existing measurement and race mechanics; two devices recorded separately |
| Background/return | Fixed observation interval agreed in advance, then foreground | No unexpected polling/sensors, recovery and audio unchanged |

Use the same measurement method for each paired scenario: physical-device Xcode Instruments where available (Time Profiler, Allocations/VM Tracker, energy/power and network instrumentation as supported by the installed version and signed build). Record both app and associated WebView process attribution when observable; do not silently compare app-only memory with total process memory. Measure wall-clock user-visible readiness using a consistent external observation or existing trace markers; distinguish cold process launch from a warm cache, and do not clear user data merely to manufacture a cold run. Record CPU mean/peak, memory peak and settled footprint, energy metric with its unit/tool, elapsed readiness time, request count/bytes when observable, and errors. If profiling overhead changes behavior, use separate matched measurement passes. Do not equate battery percentage or a relative energy score with joules. For energy comparisons use sufficiently long matched windows and record actual duration, power connection and temperature; short sprint battery-percentage changes alone are not a reliable energy measurement.

Predeclare repetitions (at least three comparable observations per non-sprint scenario proposed, not an approved acceptance threshold), order and rest periods. Alternate baseline/candidate where possible, retain all failures and report median plus range, not only the fastest observation. Reuse the preplanned sprint slots rather than rerunning only failed or successful cases. Record unavailable metrics explicitly. No synthetic data or profiling session may be described as a completed physical gate.

**Evidence record (one row per measured scenario, keep traces local):**

| Candidate/build and device alias | Scenario / flags / population | Repetition and duration | CPU / memory / energy (unit + tool) | Ready time / requests / bytes | Functional result / failure | Evidence reference |
|---|---|---|---|---|---|---|
| Not run | — | — | — | — | Open | — |

Share only redacted aggregate measurements, never credentials, raw GPS, user identities or raw network traces. No new instrumentation or app dependency is required to begin this protocol. A TestFlight build may not permit every profiler; a differently signed development build is diagnostic only and must be identified separately. Keep the final signed-device acceptance open until the approved comparable evidence is available. The existing Performance 11/12, URE 8/10 and release 8/20 values do not change by preparing this procedure.

## Phase 6 — signed TestFlight candidate evidence (open)

V457 binds both macOS jobs to the project from the same preparation job. The upload step returns one numeric artifact ID. Preparation also publishes the SHA-256 of the compressed project inside the Actions ZIP. The receiver requests that ID and verifies the regular file against the preparation output before extracting or executing project code. A missing output, a symlink, an invalid ID or a swapped archive stops the job. The offline test executes the workflow shell snippets with disposable archives. Apple signing and a supervised run on macOS remain separate checks.

The manual signed archive/export path introduced in #607–609 now shares the existing compiled-product verifier with the simulator. The existing Apple signature, provisioning and entitlement checks remain mandatory; before any optional upload, the extracted IPA app must also match the prepared input hashes and complete bundled web tree/configuration/privacy/permission/executable checks. The signed marketing version and exact GitHub run-number build are validated. The workflow logs the bundle identifier, version, build number, exact source SHA, run ID/attempt and IPA SHA-256; no signing keys or full IPA are published as additional evidence artifacts. A successful export is not proof of TestFlight processing, tester assignment, installation or physical acceptance.

For an approved synthetic export rehearsal, choose **Actions → iOS preview preparation → Run workflow → develop**. Set `expected_commit` to the exact reviewed 40-character develop SHA, `build_testflight=true`, `test_backend=true`, `internal_beta=false`, `build_simulator=false` and `upload_testflight=false`. A simulator run uses `build_simulator=true` and `build_testflight=false`. Both require an approved synthetic project and authorized macOS minutes.

From V455, the dispatch validator rejects synthetic uploads before dependency installation and access to backend or signing credentials. The archive job independently blocks them. Changing the Supabase project changes the session key used by build 951 even with the same signed App ID. Only the explicitly authorized RUNNIT-BETA path below can upload. Match the workflow SHA, version and build against App Store Connect and both devices. Record processing, tester assignment and installation separately.

### Internal TestFlight field diagnostics — existing mixed-data RUNNIT-BETA

Operator approved this separate build path on 10 December 2026 after manual synthetic dispatch failed (run 48614069213). This is **not** R03 synthetic isolation evidence, a migration authorization, or external/production release approval. Use develop, exact selected commit, build_testflight=true, upload_testflight=true only when expressly authorized, build_simulator=false, test_backend=false, internal_beta=true. The existing Actions test ref and publishable-key settings are reused, but the ref must equal the known RUNNIT-BETA project; the synthetic confirmation variable is intentionally not passed into this path. Do not copy real data or execute migrations. The same read-only Auth preflight, bundle checks, exact checkout check, signature and IPA verification remain required. Production and any other project are rejected. Staged ELO, regions, legal and deletion flags stay false. Use only internal authorized testers and Ghost diagnostics; disable account saving for measurement comparisons. App Store Connect tester assignment and Apple processing must be verified by the operator; no external group assignment or App Store submission is requested. Existing synthetic rehearsal instructions remain applicable only to that separate path. No new sensor algorithm is included.

## V187 simulator evidence

The startup check now supersedes the stage 9 welcome marker. The signed build paths disable the smoke flag. An unsigned debug simulator still requires a fresh native nonce. For the fresh default-motion launch the manual job captures both the V172 title and guest Home. It acknowledges the title screenshot before the web view activates the real Start button. The report records the build SHA, offline or synthetic mode, dimensions and SHA-256 of both PNGs. It omits the nonce and page contents. Review the screenshots against the pinned V172 reference separately. The job exercises neither device touch input nor live GPS or account recovery. See [startup checks](street-qa.md#simulatorstart-ab-v187).

## V361 · TestFlight upload retries

A workflow rerun keeps the original build number. The dispatch validator and the signed archive job therefore require the first run attempt for an upload. Rehearsals without upload can still be repeated. If Apple’s response was unclear, check processing and the existing build in App Store Connect. If another upload is needed, start a new approved dispatch from the verified develop commit and check its new build number. Retain the current tester assignments until the replacement has been processed and verified. The current internal diagnostic path does not authorize external distribution.

## V368 · Offline-Prüfung der Webinhalte für Geräte

`node scripts/qa-device-web.mjs` baut den regulären Einstieg vorübergehend mit Testtexten und der Oberfläche zur Kontoanfrage. Das Skript verlangt einen Checkout ohne lokale Vite-Konfiguration. Der Build übernimmt nur den Suchpfad für Programme und die expliziten Testwerte. Das Ziel bleibt `runnit-preview.invalid`. Der Simulatorstart und die experimentelle Streckenfreigabe sind ausgeschaltet. Es entsteht keine Vercel-Identität. Nach der Prüfung der Dateien wird das temporäre Verzeichnis entfernt.

Die Browserprobe für die Wiederherstellung der Anmeldung startet diese Prüfung mit einem separaten Chromium-Kontext. Anfragen werden lokal beantwortet oder verworfen. Die Probe prüft drei öffentliche Seiten und die Statusabfrage nach einer mehrdeutigen Antwort auf eine einzelne synthetische Löschanfrage. Der eingegebene Bestätigungstext darf nach dem Fehler nicht mehr im Formular stehen.

Die Aktivierung in der regulären iOS-Pipeline bleibt unverändert. Dieses Verfahren erzeugt weder ein natives Archiv noch eine Bestätigung über eine ausgeführte Kontolöschung. Vor einer externen Freigabe bleiben die [Betriebsprüfung](account-deletion-release-gate.md), geprüfte Rechtstexte, Gerätetests und die Apple-Prüfung erforderlich.

## V370 · Build auf dem iPhone erkennen

Unter **Profil → Konto & Datenschutz → Kontoeinstellungen** und unter dem Anmeldeformular zeigt der reguläre iOS-Einstieg die App-Version und die Buildnummer. Aufklappen zeigt den vollständigen Git-Stand für den Testbericht. Ein PR-Lauf kann den temporären Merge-Commit verwenden. Für die spätere signierte Verteilung zählt nur der geprüfte develop-Commit.

Die Projektvorbereitung schreibt `runnit-ios-build.json` vor der Prüfsummenbildung in beide privaten Paketkopien. Sie verwendet die Versionskonstante, die Workflow-Laufnummer und den Git-Stand des Workflows. Vorhandene oder verlinkte Dateien werden abgelehnt. Projektvorgaben, kompilierte Versionsangaben und Dateiinhalt müssen zusammenpassen. Die lokale Offline-Vorgabe 952 erhält keine solche Kennzeichnung. Der alte Simulator-Vorgänger 951 bleibt unverändert.

Der Abruf geht ausschließlich an den lokalen Capacitor-Host und überträgt keine Kontodaten. Bei fehlender oder fehlerhafter Datei entfällt die Anzeige. Eine sichtbare Nummer belegt weder Signierung noch TestFlight-Verfügbarkeit. Die Browserprobe verwendet die erfundene Nummer 1234 und eine künstliche Revision.

### V371 · Vorbereitete Eingaben abgleichen

Nach erfolgreichem Vergleich der Projektdateien und Prüfsummen gibt `--verify` bei Workflow-Builds die drei öffentlichen Felder der tatsächlich vorbereiteten JSON-Datei und deren SHA-256 aus. Die Reihenfolge für den Vergleich ist `version`, `build`, `commit`. Alle drei Werte sind Zeichenketten. Kompaktes JSON ohne Leerzeichen und ohne abschließenden Zeilenumbruch verwenden. Die Prüfsumme betrifft diese kleine Datei, nicht das vollständige App-Paket oder die Signatur.

[Run 1153](https://github.com/Tokioace/Runnit/actions/runs/50077039520/job/154387386436) prepared version 1.1 at the PR merge revision `cf61aca1ddb3c5a5409e5cb1e031741ba69f6a0a` for branch head `6d99a96ceee323dde65b1146b2da46b2b106ba86`. The logged build number matched the run number, the receipt commit matched the checkout and recomputing SHA-256 over its compact JSON yielded `63dbe15ddf6a537f06dd74f56c3d74eecc9c3f0205290b33a3b6c197eb5e212b`. This was offline preparation. The simulator and signed jobs were skipped.

## V449 · Capacitor im Xcode-Projekt

Die erzeugte Swift-Paketdatei muss nach `cap sync ios` auf die gleiche Version von Capacitor verweisen wie die drei gesperrten npm-Pakete. Die aktuelle Vorlage der CLI 8.6.2 enthält vor der Synchronisierung eine offene Untergrenze. Der Projektprüfer verlangt danach die exakte Version 8.6.2 aus dem offiziellen Swift-Paket, die Referenz auf das lokale Paket CapApp-SPM im Xcode-Projekt und keine zusätzliche direkte Remote-Paketreferenz. Bei einem beabsichtigten Update die Abhängigkeiten, das erzeugte Manifest und den Prüfer gemeinsam prüfen.

Lokaler Nachweis mit dem regulären Offline-Webbuild, den vorhandenen npm-Paketen und einem neu erzeugten Projekt. Nach Installation der Swift-Brücke bestanden `--prepare` und `--verify`. Der Wechsel zu `from: "8.0.0"` in der Wegwerfkopie wurde abgelehnt. Nach Rückkehr zur unveränderten Datei bestand die Prüfung erneut. Das belegt die Eingabedateien. Xcode-Auflösung, Kompilierung, Signatur und Gerätelauf bleiben eigene Schritte.

## V446 · Profilgültigkeit beim Export

Beim Aufruf mit `--verify-signed-app` prüft das bestehende Skript das eingebettete Verteilungsprofil für die Exportprobe und vor einem Upload. Ab der in UTC gespeicherten Erstellung bis ausschließlich zum Ablauf muss das Profil gültig sein. Fehlende, vertauschte oder falsch typisierte Datumsfelder stoppen die Prüfung. Für den historischen Identitätsnachweis mit `--verify-951` darf ein inzwischen abgelaufenes Profil untersucht werden. Die bisherigen Prüfungen von App-ID, Signatur und Keychain bleiben bestehen.

## V382 · Keychain-Zugriff beim Update von 951

Die bestehende App nutzt für den Sitzungstresor die Standardgruppe der Keychain. Für den Upload die vollständige signierte `application-identifier` aus einem unabhängig nachvollziehbaren Nachweis zu 1.0 (951) als GitHub-Actions-Secret `RUNNIT_SIGNED_IDENTIFIER_951` hinterlegen. Geeignet ist die Signatur des damals exportierten, verifizierten App-Bundles. Dabei auch bestätigen, dass 951 die implizite Standardgruppe oder ausschließlich seine eigene App-ID verwendet. Das Präfix kann von der Team-ID abweichen. Weder Team-ID noch neues Profil noch die Simulator-App belegen diesen historischen Wert. Keine Signaturdateien, Rohprotokolle oder Zugangsdaten einchecken.

Der [Lauf 951](https://github.com/Tokioace/Runnit/actions/runs/48654038078/job/149537277096) belegt im zugänglichen Protokoll nur den Suffix- und Profilvergleich. Der historische Wert ist hier nicht nachgewiesen. Die Vorbereitung eines Uploads prüft daher bereits unter Linux, dass die Angabe vorhanden und formal gültig ist. Beim signierten Export prüft der Workflow Bundle, Team, vollständige App-ID, Profilpräfix, Verteilungstyp und die tatsächlich signierten Gruppen. Ein Platzhalter des Profils autorisiert keine zusätzliche Gruppe in der App. Ohne historische Angabe bleibt eine ausdrücklich gewählte Exportprobe ohne Upload möglich. In diesem Fall gibt der Workflow eine Warnung aus und prüft nur die Konsistenz des Exports.

Die Übereinstimmung der Signatur ersetzt den echten Updateversuch nicht. Auf einem Testgerät mit bestehender Sitzung die Vorgängerversion ohne vorheriges Abmelden überinstallieren. Nach Neustart Konto, Archiv und Einstellungen prüfen, anschließend kontrolliert abmelden und das Ausbleiben einer Wiederherstellung im falschen Konto prüfen. Signierung, bestehende App Store Connect App und Bundle-ID bleiben unverändert.

### Historische App-ID auf dem Mac prüfen

Voraussetzung ist eine nachweislich zum damaligen Upload gehörende IPA. Zuerst ihre Herkunft anhand der eigenen Exportunterlagen prüfen. Für die folgenden Befehle das unveränderte `.app` aus dem bereits entpackten Ordner `Payload` wählen. Die erwartete zehnstellige `APPLE_TEAM_ID` unabhängig aus dem Apple-Entwicklerkonto übernehmen. Ein nachträglicher Neubau desselben Commits, ein unsigniertes Archiv und eine Simulator-App eignen sich dafür nicht.

Im Projektverzeichnis auf macOS den Pfad anpassen und die Team-ID als lokale Shellvariable setzen. Der erste Aufruf meldet nur das Prüfergebnis.

```bash
APP_951="/Pfad/zum/entpackten/Upload/Payload/App.app"
python3 -B scripts/verify-ios-project.py --verify-951 "$APP_951" "${APPLE_TEAM_ID:?Apple-Team-ID fehlt}"
```

Die Prüfung verwendet die macOS-Werkzeuge `codesign` und `security`. Sie verlangt die signierte iPhone-App `app.runnit.ios` in Version 1.0 (951), die Apple-Verteilungssignatur des erwarteten Teams und ein eingebettetes iOS-Verteilungsprofil mit dem Signaturzertifikat. Die App-ID und ihre Keychain-Standardgruppe müssen zu den signierten Berechtigungen und dem Profil passen. Der Befehl erzeugt keine Ausgabedatei, ändert keine GitHub-Variable und lädt die App nicht hoch.

Nur für die Übernahme in `RUNNIT_SIGNED_IDENTIFIER_951` im eigenen Terminal die vollständige Kennung ausgeben. Der zweite Aufruf wiederholt die Prüfung. Keine Ausgabe in öffentliche Protokolle oder Screenshots übernehmen.

```bash
python3 -B scripts/verify-ios-project.py --verify-951 "$APP_951" "${APPLE_TEAM_ID:?Apple-Team-ID fehlt}" --show-identifier
```

Bei fehlendem Original oder fehlgeschlagener Prüfung den Wert offenlassen. Ein positives Ergebnis belegt die Eigenschaften der vorgelegten Datei. Ob genau diese Datei hochgeladen wurde, ob TestFlight sie noch anbietet und ob die Sitzung auf dem Gerät erhalten bleibt, ist separat zu belegen. Die automatisierten Tests verwenden synthetische Plists und simulierte Werkzeugantworten.

## V412 · Signatur des TestFlight-Exports

Die bisherige Prüfung des neuen Exports kontrollierte die signierte App-Kennung, das Team und die Keychain-Gruppen. Den Abgleich des tatsächlichen Apple-Verteilungszertifikats mit dem eingebetteten Profil führte nur die lokale Prüfung von 951 aus. Jetzt prüft derselbe Code beide entpackten Apps. Er validiert alle Architekturen und eingebetteten Komponenten. Nur die Haupt-App muss die Kennung `app.runnit.ios` und ein im iOS-Verteilungsprofil aufgeführtes Apple-Distribution-Zertifikat des erwarteten Teams tragen. Das Profil muss TestFlight unterstützen.

Vor dem Upload verlangt `--verify-signed-app` zwingend die unabhängig bestätigte Kennung von 951. Nur ein ausdrücklich ausgewählter Probelauf ohne Upload darf bei fehlendem Altbeleg mit Warnung fortfahren. Ein widersprüchlicher Beleg sperrt auch den Probelauf. Buildnummer, Version, Workflow-Commit und gebündelte Webdateien bleiben separat geprüft. Der signierte Schritt läuft weiterhin ausschließlich bei manueller Anforderung auf develop. Die Linux-Tests simulieren die Antworten der macOS-Werkzeuge. Ein realer Zertifikatsabgleich und die Geräteabnahme bleiben offen.

## V468

Bei ausgeschalteten Rechtstexten stand ein synthetischer Prüfwert aus `VITE_APPROVED_LEGAL_PAGES_JSON` in der JavaScript-Einstiegsdatei eines lokalen Offline-Builds. Der Aufruf der Prüffunktion übergab die Daten an den Client, obwohl die Seiten unsichtbar waren. Jetzt prüft die App die Aktivierung vor dem Zugriff auf den Text. Der native Einstieg überschreibt zusätzlich geerbte Dokumentdaten mit einer leeren Zeichenkette. Der Prüfwert war im erneut erstellten Paket nicht mehr enthalten. Kein Nachweis über Inhalte früher verteilter Builds.

`node scripts/qa-device-web.mjs` baut nun über denselben npm-Aufruf und dieselben Paketprüfungen wie die iOS-Vorbereitung. Ausschließlich der temporäre Offline-Test verwendet die synthetischen Kontoseiten zusammen mit der 951-Serverprüfung. Die Probe behält den reservierten Host, deaktivierte Simulator- und Streckenfreigaben und ein leeres temporäres Ausgabeverzeichnis. Die reguläre Konfiguration, das Signing und die Uploadbedingungen bleiben unverändert.

Der zugehörige Browserlauf prüft den öffentlichen Aufruf der Dokumente, die neue Anmeldung im Testkonto, eine archivierte Eigenzeit ohne fremde Daten und die Statusabfrage nach einer mehrdeutigen Antwort auf den Löschantrag. Die synthetische Altzeit von 12,34 s darf kein erneutes Rennen über 75 m, keine Zeitkarte, keine gegnerische Zeit und keine Rangliste anbieten. Eine echte externe Freigabe erfordert weiterhin geprüfte Dokumente und den betriebsbereiten [Kontoprozess](account-deletion-release-gate.md).

## V471

Fehlte beim Laden von `capacitor://localhost` die Methode `nativePromise`, wählte die bisherige Speicheranbindung dauerhaft Arbeitsspeicher. Eine bestehende Sitzung aus 951 blieb dadurch unsichtbar. Ein bloßer Lesefehler im Adapter genügte im Gegentest ebenfalls nicht. Bei der Initialisierung konnte das SDK außerhalb der expliziten Sitzungsabfrage unbehandelte Fehler erzeugen.

Der native Einstieg wartet in diesem Fall auf „Erneut versuchen“. Er zeigt bis dahin keine Kontodaten und bietet keine erneute Anmeldung an. Sobald die Brücke bereit ist, startet der reguläre Client genau einmal mit dem bisherigen Projektschlüssel. Startseite und Rangliste beziehen ihren Zugriff nach der Initialisierung. Im Web bleiben Persistenz und automatische Erneuerung erhalten. Der isolierte Street-Client gehört weiterhin nur zur lokalen Browserprobe.

Die Offline-Probe startet den vorhandenen SDK-Client mit verzögerter Verbindung und prüft die Sitzung sowie die 60-m-Kennung bei Lese- und Duellzugriffen. Eine unabhängige Node-Prüfung mit Auth-Abonnement und automatischer Erneuerung fand bei gültiger sowie abgelaufener Testsitzung keine unbehandelten Fehler. Im zweiten Fall wurde die Sitzung mit simuliertem Server genau einmal erneuert. Das ist kein Nachweis über die Verfügbarkeit des iOS-Schlüsselbunds. Eine vorhandene Brücke mit ausgefallenem Speicher ist ein separater Fehlerfall.

## V482 · Geprüfte Kontofunktionen im selben iOS-Build

Für `app.runnit.ios` bleibt der vorhandene manuelle Workflow auf dem geprüften `develop`-Commit zuständig. `reviewed_account` ist standardmäßig aus. Der Schalter ist ausschließlich mit `internal_beta=true`, `build_testflight=true`, `test_backend=false`, `build_simulator=false` und dem vollständigen `expected_commit` zulässig. Zur Archivprüfung bleibt `upload_testflight=false`. Upload, Signatur, bisherige App-ID und Testerkreis haben weiterhin eigene Prüfungen.

Vor dem Einschalten die öffentlichen Texte rechtlich prüfen und die Bearbeitung von Löschanträgen samt Zuständigkeit, Berechtigungen und Rückmeldung am richtigen Projekt belegen. Erst dann im bestehenden GitHub-Projekt zwei Actions-Secrets für den geprüften Stand bereitstellen.

- `RUNNIT_NATIVE_LEGAL_PAGES_JSON` enthält maximal 48 KiB UTF-8. Nur `version` und die Seiten `privacy`, `terms`, `imprint` mit jeweils `title` und `sections` aus `heading` und `body` übergeben. Alle Textfelder ohne äußere Leerzeichen. Der Inhalt wird öffentlich lesbarer Teil der App. Keine internen Notizen, Zugangsdaten oder Testtexte eintragen.
- `RUNNIT_NATIVE_ACCOUNT_REVIEW` hält die Bestätigung der zuständigen Person im Format `<40-stelliger develop-SHA>:jyimbfnrqszduomisvfj:<SHA-256 der exakten JSON-Bytes in kleinen Hexziffern>` fest. Nach einer Änderung des Commits oder der Bytes erneut prüfen. Dieser Abgleich allein beweist weder eine rechtliche Prüfung noch die Bearbeitung eines Antrags.

Der erste Schritt prüft Optionen und Checkout ohne Dokumente. Nur der ausgewählte Build liest die beiden Secrets. Er prüft zusätzlich zur E-Mail-Anmeldung die anonyme Sprint-Kennung auf RUNNIT-BETA. Die Vorprüfung legt weder einen Nutzer noch einen Löschantrag an. Sie gibt keine Texte oder Antworten des Servers aus. Fehlt ein Nachweis, endet der gewählte Build vor der Signierung. Die beiden Funktionen erscheinen gemeinsam. Für Simulator, getrennte Tests und Webvorschauen bleiben die bisherigen Einstellungen erhalten.

## V483 · Identität von 951 und neuer Export

Der Workflow liest die historische App-Kennung ausschließlich aus dem Actions-Secret `RUNNIT_SIGNED_IDENTIFIER_951`. Eine früher hinterlegte Variable wird ignoriert. Vor einem Upload ist der Nachweis zwingend. Für den neuen Export müssen sowohl das eingebettete Verteilungsprofil als auch die signierte Haupt-App `beta-reports-active` als boolesches `true` enthalten. Die historische Identitätsprüfung akzeptiert weiterhin ein inzwischen abgelaufenes Profil und verlangt dieses zusätzliche Merkmal nur im Profil der alten Version. Eine lokale Testdatei ersetzt keine Signaturprüfung am echten Export.

## V486 · Gemeinsame Replays im bestehenden iOS-Workflow

Der manuelle Eingang `reviewed_replay` ist standardmäßig aus. Nur zusammen mit `reviewed_account` im bereits bestehenden signierten internen Build für RUNNIT-BETA wählen. Unveränderte Anforderungen für den exakten `develop`-Commit, Kontoprüfung, Signatur und Upload. Für die Archivprobe `upload_testflight=false` lassen. Keine zusätzliche App oder Verteilung anlegen.

Vor einer Auswahl am Zielprojekt den aktuellen Sprintvertrag, den [Replay-Katalog](duel-replay.md), den tatsächlich laufenden Bereinigungsdienst und die Ergebnisse der Zustimmungs-, Sperr- und Widerrufsprüfungen einschließlich eines zweiten Geräts belegen. Die geprüften Kontotexte müssen die kurzzeitige Freigabe und das optionale Teilen des Looks abdecken. Für den geprüften Stand benötigt ausschließlich der Web-Bauschritt das Actions-Secret `RUNNIT_NATIVE_REPLAY_REVIEW`. Sein Wert ist das Präfix `replay-v1:` gefolgt vom vollständigen Wert von `RUNNIT_NATIVE_ACCOUNT_REVIEW`. Das ist eine getrennte Bestätigung der zuständigen Person. Dieser Abgleich verifiziert weder die Serverinstallation noch den laufenden Löschdienst.

Der Build prüft die Auswahl vor dem Signieren. Vite erhält nur eine interne Markierung für den geprüften Stand. In den JavaScript-Dateien müssen Schnittstelle, Freigabe und Widerruf gemeinsam enthalten oder gemeinsam ausgeschlossen sein. Bei ausbleibender Sprintbestätigung darf die App keine neue Freigabe anbieten. Der Widerruf bleibt erreichbar. Der Server prüft jede Aktion, insbesondere die aktualisierte Bereinigung vor einer neuen Speicherung. Einzelwiedergabe und Ghost benötigen keine Freigabe für gemeinsame 1v1-Replays.

## V488 · Serverbestätigung vor dem Upload

Bei jedem ausgewählten TestFlight-Upload prüft die Webvorbereitung am bestätigten RUNNIT-BETA-Ziel nach der E-Mail-Anmeldungskonfiguration auch die Sprintfähigkeit. Nur HTTP 200 und die exakte Antwort als JSON-Zeichenkette `runnit/sprint-60-v1` ohne Weiterleitung erlauben die Fortsetzung. Die Anfrage sendet keine Sitzung und legt keinen Lauf an. Ein deaktivierter Kontoschalter darf die Prüfung für den Upload nicht auslassen.

Der Export ohne Upload kann weiter die Kompatibilität mit 951 erproben. Bei aktivierter Kontoprüfung bleibt der Nachweis auch dort Pflicht. Schutz der vorhandenen Keychain-Identität, Geräteprüfung, Apple-Verarbeitung und Verfügbarkeit in den bisherigen Testergruppen separat belegen.

## V503 · Serverprüfung vor der Übertragung

Die Vorbereitung unter Linux und die Prüfung unmittelbar vor dem Upload verwenden dieselbe Anmelde- und Sprintprüfung. Nach der Prüfung der Signatur und der eingebetteten Dateien liest der macOS-Job das Projekt und den öffentlichen Schlüssel aus dem entpackten IPA. Der Prüfprozess erhält nur den Suchpfad. Er führt kein JavaScript aus dem App-Paket aus. Ein anderes Projekt, mehrdeutige Angaben, deaktivierte E-Mail-Anmeldung oder eine fehlende Bestätigung für 60 m stoppen den Upload vor dem Apple-Aufruf. Die reine Exportprobe bleibt möglich.

Die Tests simulieren eine Serverumstellung zwischen Vorbereitung und Upload. Für die spätere Geräteprüfung bleiben der vorherige Build, die Keychain, der tatsächliche Upload und die Testergruppe separat nachzuweisen.

## V505 · Integrität der Serverprüfung

Die vorbereitete Dateiliste enthält auch `check-ios-backend.mjs` und dessen Import `synthetic-test-target.mjs`. Beide liegen außerhalb der IPA. Bei der Vorbereitung, vor der Kompilierung und nach dem Export müssen die Originaldateien vorliegen. Fehlende Dateien, symbolische Links und nachträglich geänderte Inhalte stoppen die Prüfung. Der Test arbeitet in einem temporären Verzeichnis ohne Zugang zu Apple oder Supabase. Die tatsächliche Antwort des Beta-Servers bleibt unmittelbar vor dem Upload separat zu prüfen.

## V512

Die Paketprüfung liest die erzeugten JavaScript-Dateien als Syntaxbaum, ohne sie auszuführen. Bei aktivierten Rechtsseiten müssen die vorgesehenen Dokumente als identischer Text und die drei Pfade für Datenschutz, Nutzungsbedingungen und Impressum enthalten sein. Für den Löschantrag werden das Bestätigungselement und die Aufrufe zum Lesen und Anlegen des Antrags geprüft. Bei deaktivierter Funktion müssen die entsprechenden Merkmale fehlen. Die Prüfung gibt keine Dokumentinhalte aus.

Diese statische Prüfung ergänzt die Browserprobe. Sie belegt keine Rechtsfreigabe, bearbeitete Löschanträge oder externe TestFlight-Verfügbarkeit. Die Vorgaben für signierte Builds und den bestehenden Kontenzugang bleiben unverändert.

## V517 · Externe TestFlight-Gruppen nach dem Upload

Für den bereits signierten und hochgeladenen Build 1.1 die Nummer aus dem erfolgreichen Uploadprotokoll verwenden. Dort auch den ausgewählten develop-Commit, die IPA-Prüfsumme und die Übereinstimmung mit der signierten 951-Identität prüfen. Die Laufnummer einer reinen Vorbereitung reicht dafür nicht. Die bisherige Verteilung und die Vorgänger-App während der Prüfung erhalten.

`scripts/check-testflight.mjs` ist eine **optionale, rein lesende Abfrage** in der privaten Sitzung des Apple-Betreibers mit Node 22 oder neuer. Sie nimmt die numerische Apple-App-ID, die Buildnummer und die vollständige Liste der vorgesehenen externen Gruppen-IDs entgegen. Die Gruppenliste vorab mit der bisherigen Verteilung vergleichen. Die eingegebene Liste ist die Sollverteilung für die [Prüfung ab V538](#v538). Für jede Gruppe liest es höchstens eine Mitgliedskennung ohne Profil. Es ändert keine Zuordnung und verschickt keine Einladung.

Ein kurzlebiges, für diese GET-Aufrufe zugelassenes App-Store-Connect-Token direkt aus dem privaten Aussteller per Pipe zuführen. Im Beispiel steht `private_token_provider` für diesen eigenen Aussteller. Keine Schlüssel oder Tokens in Argumenten, im Repository, in CI, im Chat oder in Protokollen ablegen.

```sh
private_token_provider | node scripts/check-testflight.mjs "$APPLE_APP_ID" "$SIGNED_BUILD" "${EXTERNAL_GROUP_IDS[@]}"
```

Abfrage über [Builds](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-builds) mit den verknüpften App-, Versions-, Test-, Review- und Gruppenressourcen. Die [generierten Schnittstellen](https://github.com/AvdLee/appstoreconnect-swift-sdk/tree/e8cd653aba7f5fe28f75351e6ef686fe13f7cc82/Sources/OpenAPI/Generated) dienen als zweite Referenz. Die externen Gruppen müssen genau der vorgesehenen Liste entsprechen. Bei mehr als 50 Gruppen oder unvollständiger Darstellung die Zuordnung direkt in App Store Connect prüfen. Jeder fehlende Nachweis führt zum Abbruch. Für jede Gruppe muss die Beziehung zu mindestens einer Testperson bestehen. Anschließend werden derselbe Apple-Build, die Ablaufzeit und alle Zuordnungen erneut geprüft.

Der Bericht enthält bei Erfolg den Zeitpunkt, die Version, den Build, den Ablaufzeitpunkt, die Anzahl der geprüften Gruppen und den externen Status `IN_BETA_TESTING`. Ein vorhandener Review muss genehmigt sein. Bei explizit leerer Beziehung bleibt `review` null. Der Bericht ist eine Momentaufnahme. Die Abfragen sind nicht atomar. Die Teilnahme einer bestimmten Person, der Erhalt der Einladung und ein funktionierendes Update mit erhaltener Sitzung sind separat auf dem iPhone zu belegen. Diese Prüfung selbst ist noch nicht mit einem echten Apple-Konto abgenommen.

## V523

Seit [V525](#v525) ersetzt die zweite Version die hier dokumentierte erste Antwort.

Für jeden ausgewählten Upload fragt die bestehende Prüfung nach E-Mail-Konfiguration und Sprintvertrag auch `runnit_street_capability()` auf RUNNIT-BETA ab. Nur HTTP 200 ohne Weiterleitung und die JSON-Zeichenkette `"runnit/street-v1"` gelten als Bestätigung. Die Prüfung läuft im Vorbereitungsjob und erneut direkt vor dem Upload mit der geprüften Konfiguration aus dem signierten Paket. Der reine Export behält seine bisherigen Bedingungen.

`python3 -B scripts/build-street-capability.py` gibt den separaten SQL-Kandidaten zur Prüfung aus. Der Generator verbindet sich mit keiner Datenbank. Der Kandidat gehört nach den Street-Diensten ans Ende ihrer geprüften Transaktion. Er übernimmt den [Katalogabgleich](../db/release-candidates/street_contract_preflight.sql) und berechnet das Ergebnis bei jedem Aufruf neu. Die Funktion läuft mit den Rechten des Aufrufers. Nur die anonyme Rolle erhält neben dem Eigentümer das Ausführungsrecht. Die Antwort enthält weder Einzelbefunde noch Kontodaten.

Der [Wiederherstellungstest](street-qa.md#v523) erprobt diesen Schritt nur auf der isolierten Kopie. Der Katalogabgleich bestätigt weder das Verhalten aller Funktionen noch ihre Erreichbarkeit über den aktuell geladenen PostgREST-Katalog. Vor dem verbundenen Test die einzelnen Wege mit getrennten Testkonten, Freigaben und Widerruf prüfen. Die Schutzmaßnahmen für 951, die bisherigen Freigabeentscheidungen und die Abnahme auf iPhones bleiben erforderlich.

## V525

Vorbereitung und Upload des verbundenen Builds verlangen für `runnit_street_capability()` jetzt ausschließlich die JSON-Zeichenkette `"runnit/street-v2"`. Eine veraltete Installation mit der ersten Kennung stoppt den Upload. Der geprüfte SQL-Kandidat aus [V523](#v523) ist weiterhin für die Erstinstallation am Ende der geprüften Street-Transaktion vorgesehen. Er überschreibt keine vorhandene Funktion.

Der [Katalogabgleich](../db/release-candidates/street_contract_preflight.sql) vergleicht die exakten UTF-8-Funktionskörper der 16 öffentlichen Schnittstellen, ihre Sprache und die erwarteten Standardwerte. Bei Nachrichten und Crews müssen sowohl die öffentlichen Prüfungen als auch die beiden ins private Schema verschobenen Implementierungen passen. Auch Leerraum im Funktionskörper zählt. Bei Abweichungen die geprüften Quellen vergleichen und die [isolierte Probe](street-qa.md#v525) wiederholen. Keine Prüfsumme aus einem ungeprüften Zielsystem übernehmen.

Die Abfrage führt keine dieser Anwendungsfunktionen aus. Das Ergebnis bestätigt weder die laufende Moderation und Bereinigung noch Berechtigungen aller Tabellen, reale Kontenzugriffe oder den Ablauf mit zwei Geräten. Für gemeinsames Replay gelten die separaten Anforderungen aus V486.

## Geteilte Strecken im Paket

Die bestehende Auswahl für Community-Strecken bleibt unverändert. Nur der Offline-Aufbau und das ausdrücklich synthetische Testziel dürfen die Freigabeoberfläche laden. Wenn die Funktion ausgeschaltet ist, entfernt der Build bereits die dynamischen Importe. Die Vorbereitung kontrolliert auch nachgeladene JavaScript-Dateien auf bekannte Kennzeichen der Schnittstelle und ihrer Bedienelemente. Die Upload-Prüfung führt denselben Abgleich vor jeder Netzwerkanfrage im verifizierten App-Verzeichnis durch. Der Abgleich erkennt bekannte Paketfehler und ist kein Nachweis von Serverrechten.

Der [zugehörige Test](street-qa.md#streckenfreigaben-im-ios-paket) prüft ein Paket mit einer überzähligen Datei. Bestehende private Strecken und das separat geregelte gemeinsame Duell-Replay bleiben unabhängig davon.

## Leserechte für private Strecken

Die Upload-Prüfung und der getrennte Test der gehosteten Anmeldung erwarten für `runnit_street_capability()` jetzt die JSON-Zeichenkette `"runnit/street-v8"`. Version 4 prüfte die gemeinsame Startuhr. Version 5 verlangt zusätzlich die private Reservierungstabelle samt Spalten, Primärschlüssel und Zugriffsrechten sowie die beiden Sperrfunktionen und die Einfügeregel für Duelle. Bei einer Abweichung meldet der interne Bericht für `route_training_slot` den Status `training-access`. [Prüfung des Startschutzes](street-qa.md#gemeinsamer-startschutz). Die App liest private Strecken direkt aus der Tabelle. Die beiden Funktionen zum Speichern und Löschen können noch vorhanden sein, wenn dieser Leseweg bereits fehlt.

Der [Katalogabgleich](../db/release-candidates/street_contract_preflight.sql) prüft deshalb auch die sieben Spalten von `private_courses`, die Leserechte, die Eigentümerregel mit aktiver Sitzung und die zugehörige Sitzungsfunktion. Bei Abweichung zeigt der interne Bericht für die betroffenen Funktionen `course-access`. Der anonyme Aufruf gibt nur die Kennung oder einen leeren Wert zurück. Die Prüfung liest keine Strecken. Sie ersetzt weder den Test mit zwei Konten noch die Bestätigung der Sicherung.

Bei einer älteren Installation vor der Umstellung die Unterschiede im Katalog prüfen. Der Generator überschreibt weiterhin keine vorhandene Funktion. Die neue Kennung gehört nur zum Serververtrag. Weder die Bundle-ID noch die bestehende Installation auf dem iPhone wechseln.

## Serverprüfung für gemeinsames Replay

Wenn für einen Upload das separat geprüfte gemeinsame Replay ausgewählt ist, verlangt die Vorbereitung zusätzlich zu Sprint und Street die Antwort `"runnit/replay-v2"` von `runnit_replay_capability()`. Unmittelbar vor der Übertragung prüft der Signierjob das erneut. Er erkennt die Auswahl an den drei bereits abgeglichenen Bestandteilen des Pakets für Schnittstelle, Einwilligung und Widerruf. Fehlt nur ein Teil, bricht die Prüfung ab. Bei einem Paket ohne gemeinsames Replay bleiben die bisherigen Anforderungen für Sprint und Street bestehen.

Der [Generator](../scripts/build-street-capability.py) enthält die zusätzliche Funktion im vorbereiteten SQL für die Erstinstallation. Sie läuft mit den Rechten des aufrufenden Gasts und verwendet die [sieben Katalogprüfungen](../db/release-candidates/duel_replay_preflight.sql). Die Antwort enthält nur die Kennung oder einen leeren Wert. Die Abfrage liest keine Läufe, Konten oder Auftragsprotokolle. Ein früherer Server ohne die Funktion bestätigt die Auswahl nicht.

Die frühere Kennung `runnit/replay-v1` bestätigt die Verknüpfung mit dem Duell und beiden Konten nicht. Beide Upload-Prüfungen lehnen sie ab. Die gesonderte Zustimmung zur Funktion bleibt an den ausgewählten Commit und die geprüften Kontotexte gebunden. Der Wechsel der Serverkennung ändert weder die App-Identität noch die Zustimmung der Teilnehmer.

Vor der Aktivierung separat den [Löschlauf](../db/release-candidates/duel_replay_worker_health.sql) und das Verhalten mit zwei angemeldeten Teilnehmern prüfen. Die Kennung belegt weder einen aktiven Zeitplan noch eine Zustimmung oder eine Freigabe zur Übertragung.

## Ergebnisprüfung für das 1v1

Die Kennung `runnit/street-v6` setzt zusätzlich die [geprüfte Ergebnisfunktion](../db/release-candidates/duel_result_preflight.sql) für Ziel und Verlauf voraus. Vorbereitung und Upload lehnen ältere Antworten ab. Die Prüfung vergleicht den Katalog und liest keine Duelle. Die [Probe mit zwei Konten](street-qa.md#duellergebnisse-vor-dem-upload) bleibt erforderlich.

## Serverzeit für das 1v1

Der Generator liest zusätzlich die [bestehende Prüfung der Serveruhr](../db/release-candidates/duel_server_clock_preflight.sql) ein. Die Freigabe erfordert genau einen Treffer mit dem Ergebnis `matched`. Der anonyme Aufruf prüft über den Katalog, ob die authentifizierte App die vorgesehene Uhr verwenden darf. Er ruft die Uhr selbst nie auf. Auch beim Ausfall zwischen Vorbereitung und Upload muss die Prüfung scheitern.

Vor einer Umstellung auf RUNNIT-BETA die Zeitquelle und die Berechtigungen separat prüfen. Die [HTTP-Probe](street-qa.md#gemeinsame-startzeit) in der isolierten Umgebung ersetzt keinen Netzwechsel und keinen Countdown auf zwei Geräten.

## V538

Seit V538 prüft das Skript für den gewählten Build alle gelieferten Gruppen vor und nach dem Lesen der Mitgliedschaften. Eine zusätzliche externe Gruppe führt zum Abbruch. Eindeutig interne Gruppen dürfen zusätzlich vorhanden sein. Ihre Mitgliedschaften werden nicht abgefragt. Für die Vollständigkeit zählen interne und externe Gruppen zusammen. Bei einer Folgeseite, einer widersprüchlichen Gesamtzahl oder 50 Einträgen ohne Gesamtzahl bleibt der Nachweis offen. Die Zuordnung dann direkt in App Store Connect mit der vollständigen bisherigen externen Verteilung abgleichen.

## Einladungen vor dem Wechsel prüfen

Die Standardabfrage ohne Option belegt nur eine Mitgliedschaft je Gruppe. Vor der Ablösung der bisherigen Beta mit denselben privaten Eingaben die Einladungen für die vorgesehenen Gruppen prüfen. 951 darf währenddessen weiter verfügbar sein.

```sh
private_token_provider | node scripts/check-testflight.mjs --check-invitations "$APPLE_APP_ID" "$SIGNED_BUILD" "${EXTERNAL_GROUP_IDS[@]}"
```

Diese Option und die Abschlussprüfung mit `--only-active` fordern bei [Apple](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-betagroups-_id_-betatesters) nur das Feld `state` für die ersten maximal 50 Mitglieder pro externer Gruppe an. Keine Namen, E-Mail-Adressen oder Geräteangaben anfordern. Die Antwort enthält auch Kennungen, die weder gespeichert noch ausgegeben werden. Pro Gruppe muss mindestens eine Einladung offen (`INVITED`) oder angenommen (`ACCEPTED`, `INSTALLED`) sein. `NOT_INVITED` und `REVOKED` zählen nicht. Fehlen auf dieser Seite Belege oder ist ein Status unbekannt, die Gruppe in App Store Connect prüfen. [Abfrage](https://github.com/AvdLee/appstoreconnect-swift-sdk/blob/e8cd653aba7f5fe28f75351e6ef686fe13f7cc82/Sources/OpenAPI/Generated/Paths/PathsV1BetaGroupsWithIDBetaTesters.swift) und [Statuswerte](https://github.com/AvdLee/appstoreconnect-swift-sdk/blob/e8cd653aba7f5fe28f75351e6ef686fe13f7cc82/Sources/OpenAPI/Generated/Entities/BetaTesterState.swift) in der generierten Schnittstelle.

`groupsWithObservedAcceptance` zählt Gruppen mit mindestens einer beobachteten Annahme. Der Wert kann bei offenen Einladungen null sein. Auch `INSTALLED` belegt hier keine Installation genau dieses Builds. Den tatsächlichen Zugang und das Update über 951 mit bestehendem Konto und Laufverlauf gesondert auf dem iPhone prüfen. Der Aufruf versendet keine Einladungen und ändert die Verteilung nicht.

## Gemeinsame Testgruppen während des Updates

Für den Wechsel vom [nachgewiesenen Upload 1.0 (951)](https://github.com/Tokioace/Runnit/actions/runs/48654038078/job/149537277096) auf 1.1 ist eine zusätzliche, rein lesende Prüfung möglich. An einem iPhone oder iPad in [App Store Connect](https://appstoreconnect.apple.com/apps) unter RUNNIT → TestFlight → iOS beide Builds öffnen. Jeweils Version und Buildnummer, externen Teststatus, Ablaufdatum und die zugeordneten externen Gruppen vergleichen. Die Gruppen müssen mit der vorgesehenen Liste übereinstimmen. Unter den externen Gruppen zusätzlich prüfen, ob Einladungen offen oder angenommen sind. Keine Einladungen verschicken und den bisherigen Build während der Prüfung aktiv lassen.

Alternativ kann die berechtigte Person mit dem [privaten Zugang](#v517--externe-testflight-gruppen-nach-dem-upload) und der Nummer des tatsächlich hochgeladenen Builds 1.1 beide Zuordnungen zusammen prüfen.

```sh
private_token_provider | node scripts/check-testflight.mjs --check-handover "$APPLE_APP_ID" "$SIGNED_BUILD" "${EXTERNAL_GROUP_IDS[@]}"
```

Diese Option prüft zunächst 1.1 und 1.0 (951) einzeln und gleicht beide mit der vollständigen Liste der gültigen, extern geeigneten, nicht abgelaufenen iOS-Builds ab. Nach der [Einladungsprüfung](#einladungen-vor-dem-wechsel-prüfen) pro Gruppe liest sie die beiden Builds in umgekehrter Reihenfolge und dann die Gesamtliste erneut. In beiden Listen müssen genau 951 und der ausgewählte Build von 1.1 extern aktiv sein. Die Apple-Kennungen der Builds, Versionen und Statusangaben sowie die Ablaufzeiten müssen mit den Einzelabfragen übereinstimmen. Andere inaktive Builds bleiben zulässig.

Bei Erfolg meldet das Skript `activeExternalIOSBuildCount` mit dem Wert 2, `sameExternalGroups` mit dem Wert `true` und unter `previousExternalBuild` die Nummer und den Ablaufzeitpunkt von 951. Eine weitere aktive Beta, unbekannte Zustände oder eine unvollständige Liste verhindern die Bestätigung. Am iPhone oder iPad auch bei der manuellen Prüfung alle iOS-Versionen in App Store Connect vor und nach der Gruppenprüfung kontrollieren. Bei mehr als 200 Treffern alle Seiten dort lesen.

Ist 951 abgelaufen oder wurden andere Gruppen zugeordnet, den tatsächlichen Zugang in App Store Connect klären. Die Einzelprüfung für 1.1 bleibt verfügbar. Die beiden Momentaufnahmen belegen weder lückenlosen Zugang noch eine Installation.

Auf einem iPhone mit installierter 951 vor dem Update die bestehende Anmeldung, das Profil und wiedererkennbare Läufe prüfen. Ohne vorheriges Löschen der App auf den ausgewählten Build aktualisieren, dieselben Daten erneut kontrollieren und nach einem Neustart nochmals vergleichen. Die [Abschlussprüfung](#einzige-aktive-externe-ios-beta) gehört erst hinter den kontrollierten Wechsel.

## Einzige aktive externe iOS-Beta

Während des Übergangs die [Einladungen prüfen](#einladungen-vor-dem-wechsel-prüfen). Den Zugang zur bisherigen Beta erhalten, bis der neue Build verfügbar und das Update über 951 mit bestehender Anmeldung und gespeicherten Läufen auf dem iPhone bestätigt ist. Erst nach dem kontrollierten Wechsel kann der Betreiber in derselben privaten Umgebung die abschließende Prüfung ausführen.

```sh
private_token_provider | node scripts/check-testflight.mjs --only-active "$APPLE_APP_ID" "$SIGNED_BUILD" "${EXTERNAL_GROUP_IDS[@]}"
```

Die Option ergänzt zwei lesende [Build-Abfragen](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-builds) vor und nach der Prüfung der Gruppenmitglieder. Sie umfassen alle Versionsnummern der App auf iOS. Apple muss den ausgewählten Build als einzigen gültigen, nicht abgelaufenen, extern geeigneten Build im [Status](https://github.com/AvdLee/appstoreconnect-swift-sdk/blob/e8cd653aba7f5fe28f75351e6ef686fe13f7cc82/Sources/OpenAPI/Generated/Entities/ExternalBetaState.swift) `IN_BETA_TESTING` ausweisen. Eine zweite aktive Version, ein unbekannter Status, eine fehlende Gesamtzahl, eine Folgeseite oder widersprüchliche Beziehungen verhindern die Bestätigung. Bei mehr als 200 Treffern alle Seiten direkt in App Store Connect prüfen.

Nur nach beiden erfolgreichen Abgleichen enthält der Bericht `onlyActiveExternalIOSBuild: true`. Die Momentaufnahme ändert weder die Verteilung noch den Ablauf eines Builds. Sie ersetzt keine Installation auf einem Gerät. Der Ablauf wurde mit simulierten Apple-Antworten geprüft. Der Nachweis in App Store Connect steht aus.

Die Abfrage verändert die Verteilung nicht. Auch bei einer passenden Gruppenliste muss das Update mit bestehender Anmeldung auf dem Gerät separat geprüft werden.
