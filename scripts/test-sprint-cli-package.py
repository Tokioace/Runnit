#!/usr/bin/env python3
"""Build a rollback-only CLI rehearsal in scratch space, never migrations/ in this checkout."""
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SQL = ROOT / 'db/release-candidates'
STAGES = (
    'route_training_slots', 'private_courses', 'rival_contacts', 'rival_messages',
    'rival_reports', 'rival_duel_plans', 'rival_duel_start', 'rival_inbox',
    'rival_calendar', 'rival_crews', 'rival_crew_reporting', 'rival_crew_messages',
    'shared_courses', 'duel_replay',
)
BOUNDARY = re.compile(r'(?im)^\s*(?:\\|(?:BEGIN|START TRANSACTION|COMMIT|ROLLBACK|END TRANSACTION)\s*;)')

def read(name):
    return (SQL / (name + '.sql')).read_text(encoding='utf-8')

def clock():
    definition = read('duel_server_clock')
    prefix = '-- Staged candidate only. No table access or writes.\nBEGIN;\n'
    if not definition.startswith(prefix) or not definition.endswith('COMMIT;\n'):
        raise ValueError('Unexpected server clock wrapper')
    return definition[len(prefix):-len('COMMIT;\n')]

def contract(name, size):
    query = read(name).strip()
    if not query.endswith(';') or BOUNDARY.search(query):
        raise ValueError('Unexpected preflight boundary')
    return f"""DO $checks$
DECLARE result jsonb;
BEGIN
 SELECT to_jsonb(t) INTO STRICT result FROM (
{query[:-1]}
 ) AS t;
 IF (SELECT count(*)={size} AND bool_and(value = 'true'::jsonb)
     FROM jsonb_each(result)) IS NOT TRUE THEN
   RAISE EXCEPTION 'Preflight {name} failed';
 END IF;
END
$checks$;"""

START = """-- CI only. No data leaves this disposable 951 clone.
BEGIN ISOLATION LEVEL READ COMMITTED;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
SET LOCAL transaction_timeout='120s';
DO $rehearsal$
BEGIN
 IF current_database()<>'runnit_951_cli_check' OR current_user<>'postgres'
 OR inet_client_addr() IS NOT NULL
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR to_regprocedure('public.runnit_test_erasure_gate()') IS NULL
 OR NOT EXISTS (SELECT FROM public.ghost_run_sessions
  WHERE id='20000000-0000-4000-8000-000000000075' AND target_distance_m=75 AND elapsed_ms=12340)
 THEN RAISE EXCEPTION 'Isolated 951 test copy required'; END IF;
 PERFORM set_config('test.cli_check_xid',pg_current_xact_id()::text,true);
END
$rehearsal$;"""

END = """SET LOCAL ROLE anon;
DO $results$
BEGIN
 IF current_setting('test.cli_check_xid',true) IS DISTINCT FROM pg_current_xact_id()::text
 OR public.runnit_sprint_capability() IS DISTINCT FROM 'runnit/sprint-60-v1'
 OR public.runnit_street_capability() IS DISTINCT FROM 'runnit/street-v8'
 OR public.runnit_replay_capability() IS DISTINCT FROM 'runnit/replay-v2'
 THEN RAISE EXCEPTION 'Incomplete CLI rehearsal'; END IF;
END
$results$;
RESET ROLE;
SELECT 'sprint_cli_checks_passed';
ROLLBACK;
"""

def render(generated):
    parts = [generated('upgrade_sprint_slots'), clock(), *map(read, STAGES),
             generated('street_upload_capability')]
    for part in parts:
        if BOUNDARY.search(part) or any(t in part for t in
                ('runnit_test_erasure_gate', 'cron.schedule(', 'get_duel_history_pairs(')):
            raise ValueError('Unexpected fixture, transaction control, batch or scheduler')
    return '\n'.join([START, contract('sprint_slot_input_preflight', 18),
                      *parts, contract('sprint_transition_preflight', 16), END]).encode()

def main():
    scratch = Path(os.environ['RUNNER_TEMP']).resolve(strict=True)
    if ROOT == scratch or ROOT in scratch.parents:
        raise ValueError('Working directory must be outside the repository')
    body = render(lambda name: (scratch / (name + '.sql')).read_text(encoding='utf-8'))
    with tempfile.TemporaryDirectory(dir=scratch) as root:
        temporary = Path(root)
        cli = ['npx', '--yes', 'supabase@3.7.0', 'migration', 'new', 'sprint_951_check']
        subprocess.run(cli, cwd=temporary, check=True, input=body, timeout=100,
                       stdout=subprocess.DEVNULL, env={'HOME': root, 'PATH': os.environ['PATH'],
                       'SUPABASE_TELEMETRY_DISABLED': 'true', 'CI': 'true'})
        folder = temporary / 'supabase/migrations'
        paths = list(folder.iterdir())
        if len(paths) != 1 or not re.fullmatch(r'\d{14}_sprint_951_check\.sql', paths[0].name):
            raise ValueError('Expected exactly one CLI migration')
        actual = paths[0].read_bytes()
        if actual.rstrip(b'\n') != body.rstrip(b'\n'):
            raise ValueError('CLI modified the rehearsal payload')
        print('[sprint-cli] Supabase CLI 3.7.0, 17 stages, sha256=' +
              hashlib.sha256(actual).hexdigest(), file=sys.stderr)
        sys.stdout.buffer.write(actual)

if __name__ == '__main__':
    main()
