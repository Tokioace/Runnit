# Hosted synthetic Auth and REST smoke

Manual only, on `develop` once it contains the reviewed candidate checks. Verify the selected commit includes the three-distance checks in V540 and both public version checks in V548 before dispatch. Never configure production credentials. Use an independently approved disposable Supabase project containing only synthetic data, with the candidate schema and session guard installed. No project is provisioned by this change. In the GitHub environment runnit-synthetic-api-test configure RUNNIT_NATIVE_TEST_REF, RUNNIT_NATIVE_TEST_DATA_CONFIRMED=synthetic-only (variables), and the publishable key plus RUNNIT_API_TEST_EMAIL_A/B, RUNNIT_API_TEST_PASSWORD_A/B, RUNNIT_API_TEST_ID_A/B (secrets). Create two confirmed email/password accounts with runnit-test- prefixed addresses and distinct exact Auth UUIDs. Ensure both have their own runner_stats_preferences row. Give account A one synthetic private course and completed private 50, 60 and 100 m sessions before dispatch. Never copy real users or use an administrator key.

Dispatch Hosted synthetic Auth API smoke on develop with confirm_synthetic=true. After both anonymous version checks pass, the script signs into A twice and B once, checks exact identities and own preference rows, denies cross-account and anonymous preference reads, logs out one A session locally, retries its original bearer against protected REST rows, and verifies the second A session and B remain active. Logout cleanup targets only sessions created by this run. No app row writes, signup, admin key, data export, or secret logging. It creates/revokes real test sessions when explicitly run. The script uses bounded HTTPS requests without redirects and rejects both the known production ref and mixed-data RUNNIT-BETA, before any HTTP request, even with synthetic-only confirmation. Synthetic confirmation and exact accounts do not prove that an arbitrary other project contains only synthetic data; operator review is mandatory. Failed network/server responses are not accepted as privacy denial. Real Auth/API verification remains pending until a configured test project runs this workflow. Unit tests mock transport and verify failures, not real GoTrue behavior. OTP email, OAuth, Realtime, GraphQL, native Keychain and physical sensors are separate gates.

References: https://supabase.com/docs/guides/auth/sessions and https://supabase.com/docs/guides/auth/signout .

## Refresh rotation follow-up
PR #256 passed the mocked transport tests. The hosted smoke now also decodes the returned JWT session_id/sub for test correlation only (not authorization), verifies three distinct sessions, rotates the first A refresh token and checks stable session ID with changed refresh token, then logs out that session and verifies both access token generations fail protected reads. It retries the last refresh credential after logout and requires an explicit Auth rejection code; an erroneously accepted refresh fails the test and is tracked for cleanup. The second A session must retain its private row access and refresh successfully. Deliberately does not replay rotated tokens while a session is active because Supabase documents a default ten-second reuse window and a parent-token recovery exception. Network failures, rate limits, arbitrary 400s and 5xx are not accepted as revocation. See https://supabase.com/docs/guides/auth/sessions . The updated automated tests still mock the transport. Real hosted execution needs configured synthetic accounts and the staged schema; not dispatched by this change. No change to actual application auth or production data.

## Profile column privacy — release gate R03
Both synthetic public profiles must have a non-null nickname and distinct known IDs. In addition to the private preference checks, the smoke verifies each authenticated account can retrieve the other's id and username, with no extra fields. Each account then attempts explicit reads of location, city, country, joined_at and wildcard on its own and the other synthetic profile. Every restricted request must return HTTP 403 with PostgreSQL insufficient privilege code 42501. Successful empty results, unrelated errors and missing columns do not prove column-level privilege denial. Anonymous profile ID visibility is also checked. Only synthetic fixtures may be used; no response body, nickname or coordinates are logged, and no app data is written. See the checked-in privacy migration and https://supabase.com/docs/guides/database/postgres/column-level-security. Mocked transport tests are not hosted API evidence. The approved synthetic environment and actual smoke run remain outstanding. No production policy, schema or deployment changes.

## Revocation evidence before JWT expiry
Before local logout, both the original and refreshed A access tokens must successfully read the protected own preference and profile rows. Their JWT `exp` claims must leave at least 30 seconds of validity at the beginning and end of the positive and negative checks, using the runner clock. A missing/invalid expiry, already rejected token, or token expiring during the proof fails the smoke instead of counting as successful revocation. The operator must keep the clock synchronized and use a test JWT lifetime long enough for the checks. Supabase access JWTs can remain valid after logout until expiry: https://supabase.com/docs/guides/auth/signout . This is a hosted-test evidence safeguard, not a new runtime authorization rule. The real synthetic hosted run remains pending.

## Own ranking consent

The smoke requests `id,leaderboard_opt_in` from each synthetic account's own profile, matching the profile screen. Each result must contain exactly one matching ID and a boolean consent value. Both true and false are valid. The report records only that both reads passed. The test never requests the other account's consent or updates either preference.

A negative protected read can return a successful empty array under row-level security. For HTTP 401 or 403 the response must contain the PostgreSQL insufficient privilege code `42501` in a JSON object. A gateway error, malformed body or unrelated token error fails the check. The stricter restricted-column check still requires 403 and `42501`. Offline transport fixtures cover these cases. A hosted run with two synthetic accounts remains outstanding.

## V372 · Compatibility during the 951 upgrade

The fixture and assertions below include the [V540 extension](#v540).

Prepare at least one synthetic Ghost session per distance (50, 60 and 100 m) owned by account A, with the reviewed sprint upgrade installed on the isolated target. Use completed runs with positive integer times in milliseconds. See [V557](#v557) for the exact fields checked on each read. The smoke never inserts a run.

The same account must see both 50 and 100 m with or without a compatibility header. It must see 60 m only with the current `X-Client-Info: runnit/sprint-60-v1` value. The negative controls send no header and `supabase-js-web/legacy` respectively, on either side of the current client's reads. Both require HTTP 200 and an empty array at 60 m. Account B, anonymous access and both logged-out credentials must not read A's sessions even when they send the current header. The independent login must still see all three distances after refreshing. Only boolean outcomes are logged.

The transport tests exercise these cases offline. The browser test checks the actual app header separately. Neither proves that a hosted gateway forwards this header to PostgreSQL. RUNNIT-BETA remains excluded from the synthetic smoke.

## V540

Use only the separately approved synthetic target described above. Include a completed 100 m session owned by account A before starting the probe. The client requests each distance separately for the owner. It checks both credential generations before local logout, then confirms that an independent session can still read all three distances after refresh. A missing 100 m row or a 50 m row returned for 100 m fails the test.

For the other account, guest and both logged-out credentials the query includes all three distances in a single filter. Any visible row fails the test. The query limits the result to one row, so a failed run need not enumerate all exposed rows. The [offline regression](street-qa.md#v540) uses simulated HTTP responses. The hosted check remains a separate manual operation.

## V541

The [isolated SQL job](street-qa.md#v541) exercises HTTP over a private Unix socket with a disposable PostgREST instance and a clone of the upgraded synthetic 951 database. A fixture-only pre-request function maps the verified synthetic claims into the two transaction-local settings used by the existing Auth stubs. The signing key and database login are unique to the run. There is no hosted endpoint or external credential input. The test covers version discovery, two training inserts, owner visibility and privacy after changing clients and identities. Keep the separately approved hosted Auth and REST check above as a release requirement.

## V548

Before sending either account's credentials, the smoke calls `runnit_sprint_capability` and `runnit_street_capability` with the publishable key, the current client header and an empty JSON object. The gateway must return HTTP 200 and the exact JSON strings `runnit/sprint-60-v1` and `runnit/street-v8` respectively. Street v8 verifies that the private course timestamp is a regular non-null column with the server default `clock_timestamp()`. It also requires the private contact cleanup triggers and their six protected tables. It checks the single-duel result definition and its permissions as well as the training reservation table, the shared actor lock and the duel admission policy. A missing or mismatched response stops the run before login. Check the target and installed migrations before retrying.

These version checks alone cannot prove that every RPC is installed or that the hosted gateway enforces account isolation. The [transport tests](street-qa.md#v548) use simulated replies. Keep the hosted test pending until a separate synthetic project is approved and the full run succeeds.

## V555

Keep at least one private course owned by A on the approved synthetic project. Use an invented path. The smoke never creates, edits, publishes or deletes a course. It selects only the owner ID and course ID, with a one-row limit. The initial read orders by ID. All further requests use that exact pair of IDs so a different course cannot satisfy the recovery check.

B and a guest must have no access. Both generations of A's first login must read the course immediately before local logout and lose access afterwards while unexpired. The refreshed independent login must still read it. A successful report contains only boolean results, including `privateCourseIsolation` and `privateCourseRetained`. These checks establish visibility of the same row. They do not compare geometry or prove a backup restore. Run only on the approved synthetic project after the reviewed checks have reached develop.

## V556

Check account B, the anonymous reader and both revoked bearers with each of the three client variants. Omit the compatibility header, send the current value, then send the legacy value. All twelve requests must deny access to A's training history. Keep the existing one-row limit. The isolated PostgREST write test uses a separate disposable database and must never run on the hosted target.

## V557

Select one finished synthetic result for each distance, ordered by ID on the first successful read. Fetch only the owner, distance, run ID, state and elapsed milliseconds. Compare the same ID and exact time on all subsequent authorized reads, including the independent login after the first login signs out. Each distance must have a distinct run ID. The report includes only boolean outcomes, including `sprintFinishesRetained`. The comparison covers three selected results within this test. It cannot establish a full backup restore.

Keep every denial read free of run ID and state filters. Even an interrupted run must remain private. The old client and the reader without a version header must still see zero 60 m rows.
