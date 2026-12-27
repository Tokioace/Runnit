#!/usr/bin/env python3
"""Build reviewable, disposable-CI-only SQL bundles. Never connect to a database."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import runpy
import tempfile

ORDER = (
    "duel_result_guard.sql", "beta_ranking_guard.sql",
    "account_deletion_requests.sql", "account_erasure_guard.sql",
    "shared_duel_erasure.sql", "session_access_guard.sql", "history_pair_batch.sql",
    "history_owner_recent_index.sql", "duels_active_challenger_index.sql",
    "beta_elo.sql", "regional_elo.sql", "regional_records.sql", "regional_session_guard.sql",
)

# Only the rolled-back partial-beta path exercises these candidates. They
# must never become part of ORDER, the commit path or the archived bundle.
REMATCH_ORDER = ("rival_contacts.sql", "rival_duel_plans.sql", "rival_duel_start.sql")

def digest(data):
    return hashlib.sha256(data).hexdigest()

def read_candidate(source, name):
    raw = (source / name).read_bytes()
    sql = raw.decode("utf-8").strip()
    # Conservative source contract: not a general-purpose SQL parser.
    if re.search(r"(?im)^\s*(?:BEGIN|COMMIT|ROLLBACK|START TRANSACTION|END TRANSACTION)\s*;", sql):
        raise ValueError("Candidate owns transaction: " + name)
    if re.search(r"(?m)^\s*\\", sql):
        raise ValueError("Unexpected psql command: " + name)
    return raw, sql


def generate(source, output):
    output.mkdir(parents=True, exist_ok=False)
    inputs = {}
    bodies = []
    for name in ("release_preflight.sql", *ORDER):
        raw, sql = read_candidate(source, name)
        inputs[name] = digest(raw)
        if name == "release_preflight.sql":
            if not sql.endswith(";"):
                raise ValueError("Preflight must end in semicolon")
            preflight = sql[:-1]
        else:
            bodies.append("-- Source: " + name + "\n" + sql)
    prefix = """-- DISPOSABLE CI REHEARSAL ONLY. NOT A PRODUCTION MIGRATION.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $runnit_bundle_guard$
BEGIN
 IF current_database() <> 'runnit_schema_test' OR current_user <> 'postgres'
    OR NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='runnit_rehearsal_fixture') THEN
  RAISE EXCEPTION 'Disposable CI fixture required';
 END IF;
END
$runnit_bundle_guard$;
-- Keep the baseline stable throughout this isolated rehearsal.
LOCK TABLE auth.users, auth.sessions, public.users, public.duels,
 public.duel_results, public.ghost_runs, public.ghost_run_sessions,
 public.runner_stats_preferences IN ACCESS EXCLUSIVE MODE;
DO $runnit_bundle_preflight$
DECLARE passed boolean;
BEGIN
 SELECT preflight_pass INTO STRICT passed FROM (
""" + preflight + """
 ) AS checks;
 IF passed IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'Release preflight failed';
 END IF;
END
$runnit_bundle_preflight$;
"""
    payload = prefix + "\n\n".join(bodies) + "\n"
    outputs = {}
    for name, ending in (("rehearse-rollback.sql", "ROLLBACK;"), ("rehearse-install.sql", "COMMIT;")):
        raw = (payload + ending + "\n").encode("utf-8")
        (output / name).write_bytes(raw)
        outputs[name] = digest(raw)
    manifest = {"scope": "disposable-ci-only", "order": list(ORDER),
                "input_sha256": inputs, "output_sha256": outputs}
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")

def verify(source, bundle):
    """Rebuild from reviewed source and compare every artifact, not just its manifest."""
    expected_names = {"manifest.json", "rehearse-install.sql", "rehearse-rollback.sql"}
    if bundle.is_symlink() or not bundle.is_dir():
        raise ValueError("Expected a regular rehearsal bundle directory")
    if {item.name for item in bundle.iterdir()} != expected_names:
        raise ValueError("Unexpected or missing rehearsal bundle files")
    with tempfile.TemporaryDirectory() as tmp:
        expected = Path(tmp) / "expected"
        generate(source, expected)
        for name in sorted(expected_names):
            actual = bundle / name
            if actual.is_symlink() or not actual.is_file():
                raise ValueError("Invalid rehearsal bundle file: " + name)
            if actual.read_bytes() != (expected / name).read_bytes():
                raise ValueError("Rehearsal bundle differs from reviewed source: " + name)

def split_candidate(sql, anchor):
    # Split only at a unique reviewed top-level boundary, never rewrite a
    # function body or discard a CI-only guard.
    if sql.count(anchor) != 1:
        raise ValueError("Partial rehearsal source boundary changed: " + anchor)
    before, after = sql.split(anchor)
    if not before.rstrip().endswith(";"):
        raise ValueError("Partial rehearsal boundary must follow a statement")
    return before.rstrip(), anchor + after


def partial_rival_probe(source):
    # Load the fixed sibling only on the rollback path. Neither the source
    # directory nor the archived bundle can select the probe implementation.
    probe = runpy.run_path(str(Path(__file__).with_name("rival_upgrade_probe.py")))
    return probe["generate"](source, read_candidate)


def partial_rematch_probe(source):
    """Upgrade two synthetic former opponents with an occupied training slot."""
    def reviewed(name):
        return "-- Rematch probe: " + name + "\n" + read_candidate(source, name)[1] + "\n"
    return r"""
DO $rematch_guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR current_setting('transaction_isolation')<>'read committed'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR to_regclass('pg_temp.partial_rows_before') IS NULL
 OR (SELECT evidence FROM partial_beta_rows) IS DISTINCT FROM (SELECT evidence FROM partial_rows_before)
 OR (SELECT count(*) FROM auth.users)<>1
 OR NOT EXISTS(SELECT FROM auth.users WHERE id='90000000-0000-4000-8000-000000000081'
                AND email='partial-beta@example.invalid')
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 THEN RAISE EXCEPTION 'Expected isolated partial-beta account'; END IF;
END
$rematch_guard$;
CREATE TEMP TABLE rematch_base AS TABLE release_catalog_snapshot;
SAVEPOINT rematch_fixture;
""" + reviewed("route_training_slots.sql") + reviewed("partial_rematch_fixture.sql") + r"""
SAVEPOINT rematch_upgrade;
""" + "".join(reviewed(name) for name in REMATCH_ORDER) + reviewed("partial_rematch_assertions.sql") + r"""
ROLLBACK TO SAVEPOINT rematch_upgrade;
DO $rematch_restored$
BEGIN
 IF (SELECT evidence FROM rematch_snapshot) IS DISTINCT FROM (SELECT evidence FROM rematch_before)
 OR (SELECT catalog FROM release_catalog_snapshot) IS DISTINCT FROM (SELECT catalog FROM rematch_before)
 OR EXISTS(SELECT FROM pg_class WHERE relnamespace='runnit_private'::regnamespace
           AND relname IN ('rival_contacts','rival_duel_plans','rival_duel_arrivals','rival_duel_matches'))
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
           AND proname IN ('rival_contacts','rival_duel_plans','rival_duel_start'))
 THEN RAISE EXCEPTION 'Rematch rollback changed accounts, history, slots or schema'; END IF;
END
$rematch_restored$;
ROLLBACK TO SAVEPOINT rematch_fixture;
RELEASE SAVEPOINT rematch_fixture;
DO $rematch_clean$
BEGIN
 IF (SELECT catalog FROM release_catalog_snapshot) IS DISTINCT FROM (SELECT catalog FROM rematch_base)
 OR (SELECT evidence FROM partial_beta_rows) IS DISTINCT FROM (SELECT evidence FROM partial_rows_before)
 OR EXISTS(SELECT FROM public.duels) OR EXISTS(SELECT FROM public.duel_results)
 OR to_regclass('runnit_private.route_training_slots') IS NOT NULL
 OR to_regprocedure('public.route_training_slot(uuid,text,uuid,integer)') IS NOT NULL
 THEN RAISE EXCEPTION 'Rematch fixture changed partial-beta baseline'; END IF;
END
$rematch_clean$;
\echo [partial-rematch] synthetic accounts, history, training slot, private pairing and rollback verified
"""


def partial_rehearsal(source, *, commit=False):
    """Build a disposable model of already installed beta objects, not a hosted installer."""
    reviewed = {name: read_candidate(source, name)[1] for name in ORDER}
    session_setup, session_delta = split_candidate(reviewed["session_access_guard.sql"],
        "-- Explicit client ACL allowlists;")
    region_setup, region_delta = split_candidate(reviewed["regional_elo.sql"],
        "-- Staged candidate only; do not apply to production without separate approval.")
    region_policy, region_acl = split_candidate(reviewed["regional_session_guard.sql"],
        "-- Remove inherited high-risk privileges")
    setup = {
        "account_deletion_requests.sql": reviewed["account_deletion_requests.sql"],
        "account_erasure_guard.sql": reviewed["account_erasure_guard.sql"],
        "shared_duel_erasure.sql": reviewed["shared_duel_erasure.sql"],
        "session_access_guard.sql": session_setup,
        "regional_elo.sql": region_setup,
        "regional_session_guard.sql": region_policy,
    }
    delta = {name: reviewed[name] for name in ORDER if name not in setup}
    delta.update({"session_access_guard.sql": session_delta,
                  "regional_elo.sql": region_delta,
                  "regional_session_guard.sql": region_acl})
    def ordered_sections(sections):
        return "\n\n".join("-- Reviewed source: " + name + "\n" + sections[name]
                           for name in ORDER if name in sections)
    # The rollback and committed paths use identical setup, delta and assertions.
    # Only the committed path persists the fixture before the delta transaction.
    setup_end = r"""
COMMIT;
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
LOCK TABLE auth.users, auth.sessions, public.users, public.duels,
 public.duel_results, public.ghost_runs, public.ghost_run_sessions,
 public.runner_stats_preferences, public.account_deletion_requests,
 public.archived_personal_duel_times, public.runner_ranking_regions IN ACCESS EXCLUSIVE MODE;
DO $partial_baseline$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR (SELECT catalog FROM release_catalog_snapshot)
    IS DISTINCT FROM (SELECT catalog FROM partial_catalog_before)
 OR (SELECT evidence FROM partial_beta_rows)
    IS DISTINCT FROM (SELECT evidence FROM partial_rows_before)
 THEN RAISE EXCEPTION 'Committed partial baseline differs before delta'; END IF;
END
$partial_baseline$;
""" + partial_preflight_assertion(source) if commit else ""
    payload = r"""-- DISPOSABLE CI ONLY. NOT A HOSTED MIGRATION.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $partial_guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR to_regclass('pg_temp.release_catalog_snapshot') IS NULL
 OR to_regclass('public.account_deletion_requests') IS NOT NULL
 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM public.users)
 THEN RAISE EXCEPTION 'Pristine disposable partial-beta rehearsal required'; END IF;
END
$partial_guard$;
""" + ordered_sections(setup) + r"""
\ir partial_beta_fixture.sql
\ir verify_installed_session_policies.sql
""" + partial_preflight_assertion(source) + r"""
-- Negative control: an active synthetic lobby must block the upgrade.
SAVEPOINT partial_preflight_negative;
INSERT INTO public.duels(host_user_id,location,max_distance_km,target_distance_m,status)
 VALUES('90000000-0000-4000-8000-000000000081',ST_GeogFromText('SRID=4326;POINT(0 0)'),1,50,'open');
""" + partial_preflight_assertion(source, expected=False) + r"""
ROLLBACK TO SAVEPOINT partial_preflight_negative;
RELEASE SAVEPOINT partial_preflight_negative;
CREATE TEMP TABLE partial_catalog_before AS SELECT catalog FROM release_catalog_snapshot;
CREATE TEMP TABLE partial_rows_before AS SELECT evidence FROM partial_beta_rows;
""" + setup_end + r"""
SAVEPOINT partial_delta;
""" + ordered_sections(delta) + r"""
\ir verify_installed_session_policies.sql
\ir verify_installed_acl.sql
\ir partial_beta_assertions.sql
"""
    if commit:
        return payload + r"""
COMMIT;
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
\ir verify_installed_session_policies.sql
\ir verify_installed_acl.sql
\ir partial_beta_assertions.sql
\ir partial_beta_cleanup.sql
COMMIT;
DROP TABLE partial_catalog_before;
DROP TABLE partial_rows_before;
DROP VIEW partial_beta_rows;
\echo [partial-beta-commit] committed delta reverified and synthetic fixture removed; full suite follows
"""
    return payload + partial_rival_probe(source) + partial_rematch_probe(source) + r"""
ROLLBACK TO SAVEPOINT partial_delta;
DO $partial_restored$
BEGIN
 IF (SELECT catalog FROM release_catalog_snapshot)
    IS DISTINCT FROM (SELECT catalog FROM partial_catalog_before)
 OR (SELECT evidence FROM partial_beta_rows)
    IS DISTINCT FROM (SELECT evidence FROM partial_rows_before)
 THEN RAISE EXCEPTION 'Partial beta rollback changed catalog or fixture rows'; END IF;
END
$partial_restored$;
ROLLBACK;
DO $pristine_restored$
BEGIN
 IF (SELECT catalog FROM release_catalog_snapshot)
    IS DISTINCT FROM (SELECT catalog FROM release_catalog_before)
 OR EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM public.users)
 THEN RAISE EXCEPTION 'Partial rehearsal changed pristine baseline'; END IF;
END
$pristine_restored$;
\echo [partial-beta-rehearsal] installed contract, preserved objects and rows, both rollbacks verified
"""


def partial_preflight_query(source):
    """Reuse the existing aggregate data checks, but expect installed prerequisites."""
    _, sql = read_candidate(source, "release_preflight.sql")
    if not sql.startswith("-- Read-only preflight") or not sql.endswith(";"):
        raise ValueError("Unexpected release preflight shape")
    # Keep the original SELECT and its invariant checks as the single source.
    # This gate supplements, never replaces, exact catalog/ACL/backup checks.
    return """WITH existing_checks AS (
""" + sql[:-1] + """
), partial_checks AS (
 SELECT c.*, (SELECT count(*) FROM public.duels
   WHERE status='open' AND expires_at>statement_timestamp()) AS active_open_events
 FROM existing_checks c
)
SELECT orphan_profiles,active_matches,active_open_events,duplicate_result_groups,
 incomplete_result_links,nonparticipant_results,orphan_results,protected_tables,
 expected_rpcs,auth_session_columns,lifecycle_triggers,existing_candidate_fk,
 existing_candidate_policies,candidate_tables_absent,
 (orphan_profiles=0 AND active_matches=0 AND active_open_events=0
 AND duplicate_result_groups=0 AND incomplete_result_links=0
 AND nonparticipant_results=0 AND orphan_results=0 AND protected_tables=6
 AND expected_rpcs=9 AND auth_session_columns=3 AND lifecycle_triggers=2
 AND existing_candidate_fk=1 AND existing_candidate_policies=6
 AND NOT candidate_tables_absent) AS partial_preflight_pass
FROM partial_checks;
"""


def partial_preflight_assertion(source, *, expected=True):
    query = partial_preflight_query(source).strip()
    expected_sql = "true" if expected else "false"
    return """DO $partial_preflight$
DECLARE passed boolean;
BEGIN
 SELECT partial_preflight_pass INTO STRICT passed FROM (
""" + query[:-1] + """
 ) AS checks;
 IF passed IS DISTINCT FROM """ + expected_sql + """ THEN
  RAISE EXCEPTION 'Partial upgrade data preflight unexpected result';
 END IF;
END
$partial_preflight$;
"""


def catalog_fingerprint_query(source):
    """Reuse the CI catalog projection as a read-only, target-local fingerprint."""
    sql = (source / "test_fresh_schema.sql").read_text(encoding="utf-8")
    start = "CREATE TEMP VIEW release_catalog_snapshot AS\n"
    end = "\nCREATE TEMP TABLE release_catalog_before AS SELECT catalog FROM release_catalog_snapshot;"
    if sql.count(start) != 1 or sql.count(end) != 1:
        raise ValueError("Catalog snapshot boundary changed")
    _, tail = sql.split(start)
    if end not in tail:
        raise ValueError("Catalog snapshot boundary order changed")
    query, _ = tail.split(end)
    query = query.strip()
    if not query.startswith("WITH relations AS (") or not query.endswith(") AS catalog;"):
        raise ValueError("Catalog snapshot shape changed")
    # This is the reviewed SELECT, not an arbitrary SQL parser or a migration.
    # Fail closed on any additional top-level statement / psql directive.
    if ";" in query[:-1] or re.search(r"(?m)^\s*\\", query):
        raise ValueError("Unexpected statement in catalog snapshot")
    return ("SELECT encode(sha256(convert_to(catalog::text,'UTF8')),'hex') AS catalog_sha256 FROM (\n"
            + query[:-1] + "\n) AS reviewed_catalog;\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=Path("db/release-candidates"))
    operation = parser.add_mutually_exclusive_group(required=True)
    operation.add_argument("--output", type=Path)
    operation.add_argument("--verify", type=Path)
    operation.add_argument("--partial-output", type=Path)
    operation.add_argument("--partial-commit-output", type=Path)
    operation.add_argument("--catalog-fingerprint-output", type=Path)
    operation.add_argument("--partial-preflight-output", type=Path)
    args = parser.parse_args()
    if args.partial_preflight_output is not None:
        args.partial_preflight_output.write_text(partial_preflight_query(args.source), encoding="utf-8")
    elif args.catalog_fingerprint_output is not None:
        args.catalog_fingerprint_output.write_text(catalog_fingerprint_query(args.source), encoding="utf-8")
    elif args.partial_output is not None:
        args.partial_output.write_text(partial_rehearsal(args.source), encoding="utf-8")
    elif args.partial_commit_output is not None:
        args.partial_commit_output.write_text(partial_rehearsal(args.source, commit=True), encoding="utf-8")
    elif args.verify is not None:
        verify(args.source, args.verify)
        print("Disposable rehearsal bundle matches reviewed source")
    else:
        generate(args.source, args.output)
