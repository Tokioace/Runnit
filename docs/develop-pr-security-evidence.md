# Develop PR security evidence gate (read-only runbook)

This checklist is for an autonomous **single new PR** based on the exact GitHub `develop` HEAD captured at the start of its run. It is not a replacement for independent checks or an authorization to change CI, policies or production settings.

## Capture and compare identities

Record the complete initial `develop` commit SHA, the PR number, `base.ref` (must be `develop`), `base.sha`, and the complete `head.sha`. Do not take implementation code from unmerged PRs. Immediately before any merge, fetch all three values again. If `develop` moved, rebuild the candidate from current `develop`, rerun all relevant checks for its new exact head, and review the diff again. Never merge another pre-existing PR as part of this cycle.

## Required evidence for the exact candidate head

| Gate | Evidence to capture | Fail-closed condition |
| --- | --- | --- |
| TypeScript | Successful workflow job and its run URL, head SHA | Missing, skipped, cancelled, failed, or different SHA |
| Production build | Successful build job and run URL, head SHA | Vercel READY alone, missing build, or different SHA |
| Tests | Existing test suite command, counts and failures, run URL | Not run or failures unexplained |
| Independent CodeQL | CodeQL workflow/check run, conclusion, head SHA and scanning alerts reviewed | No independent scan, pending/failed scan, or unexplained relevant alerts |
| Dependency security | Audit/Dependabot findings with package, advisory, affected versions, disposition and expiry of any exception | Any high/critical finding or unsuccessful audit |
| Changed-file risk | Full diff against current develop, including generated/lock files | Secrets, auth/RLS/Supabase production config, private geolocation, deploy/CI security, major upgrades, or untested large features |
| Deployment guard | Read `docs/vercel-manual-deploy.md` from develop and inspect branch deployment policy | Uncertain production branch or feature-branch deployment side effects |

A successful combined commit status, Vercel deployment or a green Quality job **does not** establish that CodeQL ran independently. Record each separately. The historical temporary `picomatch` GHSA-fc5q-39xc-vjpf exception (original expiry 2026-12-02) is retired by the strict audit policy. The baseline audit [46061795695](https://github.com/Tokioace/Runnit/actions/runs/46061795695) reported zero runtime vulnerabilities and no full-audit high/critical findings. This is registry evidence at that time, not independent proof that the advisory was patched. The audit must now reject every high/critical finding, including any recurrence of that advisory. Review current Dependabot/CodeQL findings separately before release.

## F05 evidence on 2026-12-09
On develop `36b0acfb6758f8a8868929f6af45e4fc390b684f` (merge #827), [dependency audit](https://github.com/Tokioace/Runnit/actions/runs/48330440689/job/148397148482) reports 0 runtime vulnerabilities and no high/critical full-audit findings; no exceptions. [Independent CodeQL](https://github.com/Tokioace/Runnit/actions/runs/48330440886/job/148397148409) completed successfully. These results do not prove that the repository alert queue is empty. The authorized GitHub fetch interface rejected both GET /repos/Tokioace/Runnit/dependabot/alerts?state=open&per_page=100 and GET /repos/Tokioace/Runnit/code-scanning/alerts?state=open&per_page=100 as unsupported endpoints (HTTP 400/INVALID_ARGUMENT), not an empty response. Open/dismissed alerts and advisory-specific dispositions remain unverified. Review the [Dependabot alerts](https://github.com/Tokioace/Runnit/security/dependabot) and [code scanning alerts](https://github.com/Tokioace/Runnit/security/code-scanning) with authorized access before F05/release acceptance; do not treat green jobs as a substitute. No dependency or alert settings changed.

## F05 consolidated review (09.12.2026)

Integrated baseline: develop `8397cf185600d2ba37b0677c518abc65beaa03a6`, merge #832. The ten merged PRs #823–832 and the latest 30 merged PR titles were retrieved from GitHub; exact merge check runs for #823–832 were inspected. No failed check was observed, and any pending check is explicitly not counted as passed. Current merge Quality: 1450/1450 tests, no failures or skipped tests; runtime audit zero vulnerabilities, full audit no high/critical findings or exceptions. Exact merge evidence at review:

- [Signed TestFlight archive and optional upload](https://github.com/Tokioace/Runnit/actions/runs/48338555357/job/148427030077): skipped
- [Unsigned iOS simulator compilation and startup smoke test](https://github.com/Tokioace/Runnit/actions/runs/48338555357/job/148427029377): skipped
- [Fresh schema and combined release candidates](https://github.com/Tokioace/Runnit/actions/runs/48338555428/job/148426277802): success
- [PostgreSQL duel guard execution](https://github.com/Tokioace/Runnit/actions/runs/48338555428/job/148426277233): success
- [npm audit (high and critical)](https://github.com/Tokioace/Runnit/actions/runs/48338555554/job/148426276111): success
- [Generate and validate actual native iOS project](https://github.com/Tokioace/Runnit/actions/runs/48338555357/job/148426275421): success
- [CodeQL JavaScript/TypeScript scan](https://github.com/Tokioace/Runnit/actions/runs/48338555237/job/148426275251): success
- [TypeScript and production build](https://github.com/Tokioace/Runnit/actions/runs/48338555223/job/148426275151): success

| Scope | Integrated evidence | Remaining boundary |
| --- | --- | --- |
| #823 request lifetime | Account-bound request/readback and bounded transport | Hosted fulfillment and notification |
| #824–825 erasure and survivor archive | Regional membership count checks and transactional rollback fixture | Disposable backend and production migration approval |
| #826–827 session | Consolidated handoff and synthetic Auth/PostgREST denial proof | Real hosted execution, refresh, writes/RPC, Realtime and GraphQL |
| #828–829 location and export | Rounded city lookup, restricted fetch, native diagnostic temp cleanup | Physical iOS and provider behavior |
| #830–831 local recovery/auth | Startup expiry/invalid value cleanup, per-key failure isolation | Restricted storage/cross-tab limits, signed device test |
| #832 Photon/OAuth | Redirect denial, provider and auto-location documentation | Actual provider enablement, third-party revocation, retention and legal approval |

A source discrepancy in the internal erasure operator was found during this review: the CLI always supplied a session probe, but the core could report a successful dry run without it. The follow-up requires the same complete probe contract and successful preflight in both modes, without adding requests to the existing CLI or executing any deletion. Regression tests cover missing/malformed probes and failed preflight in both modes; dry-run success never invokes post-deletion proof.

The authorized alert endpoints were retried at this review and still returned HTTP 400 INVALID_ARGUMENT (not an allowed endpoint). No alert-list result or independent disposition of open/dismissed alerts is available. The [Dependabot](https://github.com/Tokioace/Runnit/security/dependabot) and [code scanning](https://github.com/Tokioace/Runnit/security/code-scanning) reviews remain necessary. Do not mark F05 complete or infer zero alerts. Phase 4 remains 4/6; release tracker #399 remains 8/20. Hosted and legal release gates remain separately open; no production mutation.

## F05 owner-supplied alert evidence and branch disposition (09.12.2026)

The repository owner supplied authenticated UI screenshots of Dependabot (11 open, 13 closed) and Code Scanning (0 open, 40 closed in the displayed query/filter scope; visible rows for develop explicitly closed as fixed, including #1/#2 and #14–16). This is owner-supplied point-in-time evidence, not an API export or verification of every historical closure reason. The direct alert endpoints remain unsupported by the integration. No alert was dismissed or modified.

The default branch is main. Exact read-only lockfile comparison: main `0b03b406235a12f63d96d69f382c59d004529fbd` native lock blob `9768c649a697041dce1918003a879ba9ddcd8938` resolves cross-spawn 7.0.6, tar 7.5.23 and minimatch 11.0.9. Integrated develop `3a4bd3d3e58334a62147b6a3bda7a6c2810605f3` native lock blob `79c7c3dff08468e95826042a93b73b80f9fed70b` resolves only cross-spawn 7.1.2, tar 8.0.5 and minimatch 11.0.10 (all dev-only in this lock). Existing native lock changes were integrated in #626 and #682; no repeated upgrade or new dependency is necessary for these findings.

All 11 displayed Dependabot findings were mapped by their visible titles/IDs to public advisories; severity is the screenshot classification. Their older main versions are affected; current develop resolves versions outside the reviewed affected ranges. The native lock matches the exact lock tested by the [#832 native preparation](https://github.com/Tokioace/Runnit/actions/runs/48338555357/job/148426275421) which ran npm ci and npm audit with zero vulnerabilities. The root audit is a separate job and does not by itself establish native lock security.

| Repo alert | Package | Displayed severity | Public advisory | Patched version | Develop |
| --- | --- | --- | --- | --- | --- |
| [#25](https://github.com/Tokioace/Runnit/security/dependabot/25) | cross-spawn | High | [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) | 7.1.0 | 7.1.2 |
| [#20](https://github.com/Tokioace/Runnit/security/dependabot/20) | tar | High | [GHSA-jmj2-9c5q-vw73](https://github.com/advisories/GHSA-jmj2-9c5q-vw73) | 8.0.0 | 8.0.5 |
| [#19](https://github.com/Tokioace/Runnit/security/dependabot/19) | tar | High | [GHSA-3wwj-8j6r-q339](https://github.com/advisories/GHSA-3wwj-8j6r-q339) | 8.0.0 | 8.0.5 |
| [#18](https://github.com/Tokioace/Runnit/security/dependabot/18) | tar | High | [GHSA-4pf9-5fpx-xmr6](https://github.com/advisories/GHSA-4pf9-5fpx-xmr6) | 8.0.0 | 8.0.5 |
| [#16](https://github.com/Tokioace/Runnit/security/dependabot/16) | tar | High | [GHSA-6wwr-g865-f46r](https://github.com/advisories/GHSA-6wwr-g865-f46r) | 8.0.0 | 8.0.5 |
| [#21](https://github.com/Tokioace/Runnit/security/dependabot/21) | tar | High | [GHSA-rgjp-p5j7-w36x](https://github.com/advisories/GHSA-rgjp-p5j7-w36x) | 8.0.0 | 8.0.5 |
| [#22](https://github.com/Tokioace/Runnit/security/dependabot/22) | tar | High | [GHSA-ph3c-p786-j4rp](https://github.com/advisories/GHSA-ph3c-p786-j4rp) | 7.5.24 | 8.0.5 |
| [#15](https://github.com/Tokioace/Runnit/security/dependabot/15) | tar | High | [GHSA-98v3-7xjr-fg83](https://github.com/advisories/GHSA-98v3-7xjr-fg83) | 8.0.0 | 8.0.5 |
| [#14](https://github.com/Tokioace/Runnit/security/dependabot/14) | tar | High | [GHSA-25mm-r35j-6hgm](https://github.com/advisories/GHSA-25mm-r35j-6hgm) | 8.0.0 | 8.0.5 |
| [#23](https://github.com/Tokioace/Runnit/security/dependabot/23) | tar | Moderate | [GHSA-p96f-8xj2-g85p](https://github.com/advisories/GHSA-p96f-8xj2-g85p) | 8.0.0 | 8.0.5 |
| [#24](https://github.com/Tokioace/Runnit/security/dependabot/24) | minimatch | Low | [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w) | 11.0.10 | 11.0.10 |

**Disposition:** the 11 reported dependencies have fixes already integrated on develop; open default-branch alerts are not considered resolved repository-wide. Recheck the unfiltered alert inventory, exact final lockfiles, all current advisories, closure reasons/relevant exceptions and the exact release candidate before production promotion (R10/R12); confirm actual alert closure after an expressly approved main update. No premature main promotion, production change or alert dismissal. No claim of absence of other vulnerabilities, nor that all 40 historical CodeQL closure reasons were inspected.

#834 merged on develop `3a4bd3d3e58334a62147b6a3bda7a6c2810605f3`; 11 PR and 6 exact merge checks succeeded, [Quality](https://github.com/Tokioace/Runnit/actions/runs/48341524349/job/148436984417) 1451/1451 tests, 0 failures/skips; [strict root audit](https://github.com/Tokioace/Runnit/actions/runs/48341524416/job/148436985111) zero runtime vulnerabilities, no high/critical or exceptions; [independent CodeQL](https://github.com/Tokioace/Runnit/actions/runs/48341524306/job/148436983924) passed; both SQL jobs passed. The #834 transport guard is integrated; no actual erasure operator run. Based on available alert evidence, verified lock versions and integrated regressions, F05 technical review of develop is complete subject to this evidence PR's merge/CI; repository-wide release and hosted/device/legal gates remain separate. F06 technical overall acceptance follows; no release criterion is incremented.

## F06 integrated technical acceptance (09.12.2026)

Review baseline: exact develop `5a3f60950edaab0e263ee72f16af02753702f429`, merged #835 (PR head `f278a9767a148f1704299004eb30baab6e69873f`, six successful PR checks). Latest 40 merged PR titles #796–835 retrieved, F02/F03/F04 acceptance merge check runs for #808/#815/#822 individually rechecked, and F05 evidence #823–835 cross-referenced above. This is a consolidated review of the documented protections and executed regression contracts, not a new line-by-line penetration test or a claim that every possible vulnerability is absent.

- [Fresh schema and combined release candidates](https://github.com/Tokioace/Runnit/actions/runs/48342741338/job/148441414197): success
- [CodeQL JavaScript/TypeScript scan](https://github.com/Tokioace/Runnit/actions/runs/48342741615/job/148441399364): success
- [TypeScript and production build](https://github.com/Tokioace/Runnit/actions/runs/48342741421/job/148441398504): success
- [npm audit (high and critical)](https://github.com/Tokioace/Runnit/actions/runs/48342741347/job/148441398390): success
- [PostgreSQL duel guard execution](https://github.com/Tokioace/Runnit/actions/runs/48342741338/job/148441398340): success

The exact #835 merge Quality log reports 1451/1451 tests, zero failures, skips or cancellations, successful TypeScript and web/Beta production-mode builds. Root audit reports zero runtime vulnerabilities, no high/critical findings or exceptions. The PostgreSQL job ran all eight existing fixtures with ON_ERROR_STOP, including lifecycle/concurrent finishes, server clock, Elo, regional membership, deletion requests, shared erasure and revoked/mismatched sessions. Fresh PostGIS replay ran manifest verification, install/rollback rehearsal, actual-schema finish/erasure and stale cleanup, and archived the disposable bundle. The native preparation of #832 verified the same native lock (recorded above); no signed iPhone test. All five exact #835 merge jobs are successful.

| Gate | Integrated implementation and evidence | Still open for actual release |
| --- | --- | --- |
| F01 | #804 trust boundaries; existing inventory in AGENTS section 4 | Runtime environment and actual deployment configuration |
| F02 | #805–808 effective table/column/default ACL, 21 RPC signatures at that stage, private trigger/helper boundary, ownership and stale session negative tests; combined replay and rollback | R03/R09 actual GoTrue, PostgREST, global defaults, Realtime publication/DELETE and revocation behavior |
| F03 | #809–815 shared private submit core, 4h server recovery admission, motion aggregate consistency, private Ghost write/state/created_at protection, legacy public write denial; existing session, finish and Ghost/1v1 regression paths | U09/U10/R04–R07 physical measurements, two-device recovery, plausible fabricated telemetry and historical Ghost data |
| F04 | #816–822 private scope/eligibility source, opt-in and replay/ACL matrices, top-segment/own-rank contract, regional owner/session negative tests; actual SQL replay and client regressions | R03/R07 hosted rankings, actual fair-play evidence and explicit ranking activation approval |
| F05 | #823–835 account-bound request, survivor archive rollback, region counts, synthetic positive/negative JWT proof, local retention and provider boundaries, admin test-origin guard; owner-supplied alert evidence and exact branch lock comparison | R03/R09 hosted fulfillment, session/refresh/write/Realtime/GraphQL checks, provider revocation and notification; R10/R12 final unfiltered alert review and default-branch closure; R11 device |
| F06 | This integrated review and exact CI evidence, subject to all required merge checks | No practical or release gate inferred from technical acceptance |

No unresolved critical technical finding is identified **within the reviewed develop scope**. This does not resolve the older main dependency alerts, prove a deployed schema matches the candidates, guarantee tamper-proof client measurements or permit official rankings, account deletion activation, production migration, main promotion or release. Keep all existing feature flags and gates unchanged.

Decision: after the required CI and merge of this evidence PR, Phase 4 technical checklist is 6/6; R01–R12 remain unearned in #399 (8/20 = 40%), U09/U10 and D01–D12 remain open. No new code/SQL/dependencies or duplicate fixtures. Phase 5 begins with the already documented performance 11/12 and exact build evidence, not a new measurement implementation.

Phase 5 starting measurement from the same Quality log (Vite output, decimal kB): web main JS 1895.97 minified / 535.34 gzip, CSS 384.61 / 73.11 gzip, MapLibre worker 519.75 minified (no gzip size emitted); synthetic Beta main JS 1896.33 / 535.49 gzip. Both builds warn about chunks over 500 kB. This is build output, not measured page load, RAM, CPU or battery. Next: inventory entry/route loading, actual import graph and existing chunking/caches, investigate avoidable initial loading before changes; keep design and race logic unchanged. No speculative chunk-size limit change, new network request or performance claim. Physical measurement remains the open historical performance criterion.

## Read-only database/privacy audit (do not mutate production)

For the merged `runner_stats_preferences` migration, inspect the migration SQL, RLS enablement and user-bound policies. Verify actual applied migration/policies only with explicitly authorized read-only access. If live status is unavailable, record **not verified**; do not infer it from a successful frontend build. Treat `SECURITY DEFINER` leaderboard functions, anonymous execute grants and opt-in visibility as separate security review items. Do not export user data, precise GPS traces or credentials to logs, comments or test fixtures.

## Field evidence remains separate

Unit tests and build cannot prove GPS accuracy, iOS background sensor delivery, or synchronized two-device results. Record device model, browser/PWA mode, test action, observed state on both devices, expected state, and reproducibility **without** storing raw location coordinates. For walking GPS-lab tests, use walking cadence and avoid classifying low walking speed or absent IMU steps alone as cheating.

## Night handoff template

- Starting develop SHA; current develop SHA; PR base/head SHA
- Scope and changed files; overlapping open PRs reviewed (not copied)
- TypeScript / build / tests / independent CodeQL / dependency audit: result + exact-head evidence URL for each
- Outstanding security alerts and exceptions, including expiry
- iPhone field tests: performed vs not performed
- Merge decision and why; no production or main change
- Next independent task, with owner/PR overlap to avoid

**Fail closed:** no automatic merge when any required evidence is missing, pending, failed, stale, or ambiguous. Do not trigger Vercel CLI/API deployments from an autonomous cycle. Keep parked redesign work untouched.
