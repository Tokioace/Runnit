#!/usr/bin/env python3
"""Generate the narrow legacy sprint upgrade for review. Never connect or commit."""
import argparse
from hashlib import sha256
from pathlib import Path
import re

SOURCE = Path(__file__).resolve().parents[1] / 'db/release-candidates'
# Pinned SHA-256 of UTF-8 pg_proc.prosrc. Only metadata, never hosted function bodies.
# The reviewed legacy RPCs implement eligibility and submission inline. Do not
# overwrite those implementations with fresh-install helpers or loosen checks.
CONTRACT = (
    ('runnit_session_private.has_live_session()', 'f75b026a80ff0514d09994bcc7bb94567ca69f63eb2ea9143fde81959e420842', 0),
    ('public.join_duel(uuid)', '2c9adc111e911d5f676c35abb1756a081bd4fdb67c98a835889398209efb0ed5', 0),
    ('public.ready_for_duel(uuid)', '14bf55172ec45f3cc68b2b9a0e92e4312f0b491ce2182d9ee43353a1fdb9105f', 0),
    ('public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)',
     '143db5872dc16b5d499d760e496bbdac345f537acfa4ea55b143354983c0198c', 1),
    ('public.list_beta_duel_leaderboard(integer,integer)', '57f166517a8d6504c6979b77d33adf5b2f44756d8b595934a38eb8691beddb48', 2),
    ('public.list_beta_runnit_records(text,integer,integer)', 'c67f56b6c99c6435b09023d1bce90788634eec9233f466e0502ebde7d799e3f2', 2),
    ('public.list_beta_runnit_regional_records(text,integer,integer,text,text,text)',
     '17b02217826acf2f7ff85132865f65d97bb4ddee50d9d4e24390533ccb7bd4d8', 2),
)

PREFLIGHT = """-- Candidate only. Use inside ONE explicit transaction with fail-fast execution.
-- No COMMIT here. LOCK rejects autocommit. The replacement Ghost check validates
-- existing rows, so budget an exclusive maintenance window for that scan.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
LOCK TABLE public.duels, public.ghost_run_sessions IN ACCESS EXCLUSIVE MODE;
DO $sprint$
DECLARE
 entry record; fn oid; src text; ddl text; changed text;
 old_list text; new_list text;
BEGIN
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR has_schema_privilege('anon','runnit_session_private','USAGE')
 OR NOT has_schema_privilege('authenticated','runnit_session_private','USAGE')
 OR has_schema_privilege('authenticated','runnit_session_private','CREATE')
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='runnit_session_private'::regnamespace
           AND proname IN ('supports_sprint_60','can_enter_duel'))
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace IN (to_regnamespace('runnit_private'),'public'::regnamespace)
           AND proname IN ('submit_duel_result_core','beta_eligible_pairs','beta_record_scores'))
 OR EXISTS(SELECT 1 FROM pg_policy WHERE polrelid IN ('public.duels'::regclass,'public.ghost_run_sessions'::regclass)
           AND polname IN ('runnit_active_distance','runnit_compatible_read'))
 THEN RAISE EXCEPTION 'Unexpected sprint baseline, role or private schema access'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint c
   WHERE c.conrelid='public.ghost_run_sessions'::regclass AND c.contype='c' AND c.convalidated
   AND c.conname='ghost_run_sessions_target_distance_m_check'
   AND regexp_replace(pg_get_expr(c.conbin,c.conrelid),'[[:space:]]','','g')
     ='(target_distance_m=ANY(ARRAY[50,75,100]))')
 THEN RAISE EXCEPTION 'Unexpected Ghost history domain'; END IF;
 IF (SELECT count(*) FROM pg_trigger t WHERE t.tgrelid='public.duels'::regclass
     AND NOT t.tgisinternal AND t.tgenabled IN ('O','A') AND t.tgqual IS NULL
     AND (t.tgname,t.tgfoid,t.tgtype) IN (
      ('guard_duel_cancellation','public.guard_duel_cancellation()'::regprocedure,19),
      ('runnit_duel_lifecycle_guard','public.runnit_duel_lifecycle_guard()'::regprocedure,23)))<>2
 OR NOT EXISTS(SELECT 1 FROM pg_index i WHERE i.indrelid='public.duels'::regclass
     AND i.indexrelid=to_regclass('public.duels_one_inflight_host_uidx') AND i.indisvalid AND i.indisunique)
 THEN RAISE EXCEPTION 'Duel lifecycle enforcement missing'; END IF;
 -- Deparse only pinned PL/pgSQL bodies. Keep the original argument names,
 -- defaults, ownership, security settings and grants. No new ranking RPC.
 FOR entry IN SELECT * FROM (VALUES
@CONTRACT@
 ) AS expected(signature,hash,occurrences) LOOP
   fn:=to_regprocedure(entry.signature);
   SELECT p.prosrc, pg_get_functiondef(p.oid) INTO src,ddl
   FROM pg_proc p WHERE p.oid=fn AND p.prokind='f' AND p.prosecdef
    AND p.proowner=current_user::regrole AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='plpgsql')
    AND (SELECT count(*) FROM pg_proc other WHERE other.pronamespace=p.pronamespace AND other.proname=p.proname)=1
    AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0);
   IF NOT FOUND OR encode(sha256(convert_to(src,'UTF8')),'hex') IS DISTINCT FROM entry.hash
      OR has_function_privilege('anon',fn,'EXECUTE') IS DISTINCT FROM (entry.occurrences=2)
      OR NOT has_function_privilege('authenticated',fn,'EXECUTE')
   THEN RAISE EXCEPTION 'Unexpected sprint RPC or grants: %',entry.signature; END IF;
   IF entry.occurrences=0 THEN CONTINUE; END IF;
   old_list:=CASE WHEN entry.signature LIKE 'public.list_beta_runnit_%' THEN '(50, 75, 100)' ELSE '(50,75,100)' END;
   new_list:=replace(old_list,'50,','50,60,');
   IF cardinality(string_to_array(src,old_list))<>entry.occurrences+1 OR
      cardinality(string_to_array(ddl,src))<>2
   THEN RAISE EXCEPTION 'Unexpected sprint distance expression: %',entry.signature; END IF;
   changed:=replace(src,old_list,new_list);
   EXECUTE replace(ddl,src,changed);
   IF (SELECT prosrc FROM pg_proc WHERE oid=fn) IS DISTINCT FROM changed
   THEN RAISE EXCEPTION 'Sprint RPC replacement failed: %',entry.signature; END IF;
 END LOOP;
END
$sprint$;
"""

FIXTURE_ONLY = """-- SYNTHETIC DIGESTS. Disposable CI database only.
DO $guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR NOT public.runnit_test_erasure_gate()
 THEN RAISE EXCEPTION 'Disposable sprint fixture required'; END IF;
END
$guard$;
"""


def section(source, start, end):
    if source.count(start) != 1 or source.count(end) != 1 or source.index(start) >= source.index(end):
        raise ValueError(f'Candidate boundary changed: {start}')
    return source[source.index(start):source.index(end)].strip() + '\n'


def upgrade(*, fixture=False):
    signatures = []
    for signature, digest, count in CONTRACT:
        if fixture and count:
            test = (SOURCE / 'test_upgrade_sprint_slots.sql').read_text(encoding='utf-8')
            tag = '$' + signature.split('(')[0].split('.')[1] + '$'
            if test.count(tag) != 2:
                raise ValueError(f'Synthetic RPC body missing: {signature}')
            digest = sha256(test.split(tag)[1].encode()).hexdigest()
        signatures.append(f"   ('{signature}','{digest}',{count})")
    guard = PREFLIGHT.replace('@CONTRACT@', ',\n'.join(signatures))
    policies = (SOURCE / 'verify_installed_session_policies.sql').read_text(encoding='utf-8')
    source = (SOURCE / 'session_access_guard.sql').read_text(encoding='utf-8')
    delta = section(source, '-- Experiment only. Preserve 75 m rows verbatim.', '-- Match the existing private History validator.')
    delta += section(source, 'CREATE OR REPLACE FUNCTION public.join_duel(', '-- Add session validation to the existing public entry point only.')
    delta += section(source, 'REVOKE ALL ON FUNCTION public.join_duel(uuid)', 'REVOKE ALL ON FUNCTION public.submit_duel_result(')
    if re.search(r'(?im)^\s*(?:\\|(?:BEGIN|COMMIT|ROLLBACK|END TRANSACTION)\s*;)', policies + delta):
        raise ValueError('Unexpected transaction control or psql command')
    if delta.count('CREATE POLICY ') != 4 or delta.count('CREATE OR REPLACE FUNCTION ') != 4:
        raise ValueError('Unexpected sprint candidate boundaries')
    return (FIXTURE_ONLY if fixture else '') + guard + policies + delta


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--fixture-output', type=Path)
    args = parser.parse_args()
    if args.fixture_output and args.output.resolve() == args.fixture_output.resolve():
        parser.error('Separate review and test outputs required')
    args.output.write_text(upgrade(), encoding='utf-8')
    if args.fixture_output:
        args.fixture_output.write_text(upgrade(fixture=True), encoding='utf-8')
