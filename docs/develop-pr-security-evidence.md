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
