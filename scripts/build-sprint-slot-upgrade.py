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
    ('public.list_beta_runnit_elo(integer)', '3710b036d8867eb78f152c0867841691794d7476ecd8b0a73e87eee33c700b4f', 1),
    ('public.list_beta_runnit_regional_elo(integer,text,text,text)',
     '947fd2e935f72bdbbb87f50986cc4549815a6c3ea1beff4626530a0426477c1b', 1),
)

# Apply only these two exact edits to the legacy finish body in addition
# to the distance list. Check both the input and complete output digests.
FINISH = 'public.submit_duel_result(uuid,integer,integer,double precision,double precision,double precision,double precision,jsonb)'
FINISH_POST = '10e1dfe04d7cc5f8abe77b18f30de5819f43c3bfb9fd92abe3e66db3de54b74a'
ACTOR = '  v_actor uuid := auth.uid();\n'
RETRY = """  SELECT * INTO v_result FROM public.duel_results
   WHERE duel_id=p_duel_id AND user_id=v_actor;
  IF FOUND THEN RETURN v_result; END IF;
"""
FINISH_EDITS = (
    (ACTOR, ACTOR + '  v_session_end timestamptz;\n'),
    (RETRY, """  -- Pin the actor FK and session without waiting behind an erasure.
  PERFORM 1 FROM public.users u WHERE u.id = v_actor FOR KEY SHARE NOWAIT;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
  END IF;
  SELECT s.not_after INTO v_session_end FROM auth.sessions s
    WHERE s.id = (auth.jwt()->>'session_id')::uuid AND s.user_id = v_actor
    FOR SHARE NOWAIT;
  IF NOT FOUND OR v_session_end <= clock_timestamp() THEN
    RAISE EXCEPTION 'Login required' USING ERRCODE='42501';
  END IF;
""" + RETRY + """
  -- Only new finishes require a compatible client and an open recovery window.
  IF v_duel.target_distance_m = 60 AND NOT runnit_session_private.supports_sprint_60() THEN
    RAISE EXCEPTION 'Update RUNNIT for 60 m' USING ERRCODE='23514';
  END IF;
  IF v_duel.start_at <= clock_timestamp() - interval '4 hours' THEN
    RAISE EXCEPTION 'Duel finish recovery window expired' USING ERRCODE='23514';
  END IF;
"""),
)

PREFLIGHT = """-- Review candidate only. Supply ONE explicit transaction and fail-fast execution.
-- Transaction ownership remains with the caller, including a rehearsal savepoint.
-- Autocommit loses the local marker. Keep all guards and DDL in ONE statement
-- so a client continuing after an error cannot run a later fragment of the delta.
-- The Ghost constraint validates existing rows under an exclusive lock.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
SELECT pg_catalog.set_config('runnit.sprint_upgrade_xid',pg_catalog.pg_current_xact_id()::text,true);
DO $sprint$
DECLARE
 entry record; fn oid; src text; ddl text; changed text;
 spaced_count integer;
BEGIN
 IF pg_catalog.current_setting('runnit.sprint_upgrade_xid',true)
      IS DISTINCT FROM pg_catalog.pg_current_xact_id()::text
 THEN RAISE EXCEPTION 'Explicit sprint upgrade transaction required' USING ERRCODE='25P01'; END IF;
@FIXTURE_GUARD@
 LOCK TABLE public.duels, public.ghost_run_sessions IN ACCESS EXCLUSIVE MODE;
 IF current_user<>'postgres' OR current_setting('transaction_isolation')<>'read committed'
 OR pg_catalog.has_any_column_privilege(current_user,pg_catalog.to_regclass('auth.sessions'),'UPDATE') IS NOT TRUE
 OR pg_catalog.has_any_column_privilege(current_user,pg_catalog.to_regclass('public.users'),'UPDATE') IS NOT TRUE
 OR has_schema_privilege('anon','runnit_session_private','USAGE')
 OR NOT has_schema_privilege('authenticated','runnit_session_private','USAGE')
 OR has_schema_privilege('authenticated','runnit_session_private','CREATE')
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='runnit_session_private'::regnamespace
           AND proname IN ('supports_sprint_60','can_enter_duel'))
 OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace
           AND proname='runnit_sprint_capability')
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
     AND t.tgnargs=0 AND cardinality(t.tgattr)=0
     AND (t.tgname,t.tgfoid,t.tgtype) IN (
      ('guard_duel_cancellation','public.guard_duel_cancellation()'::regprocedure,19),
      ('runnit_duel_lifecycle_guard','public.runnit_duel_lifecycle_guard()'::regprocedure,23)))<>2
 OR NOT EXISTS(SELECT 1 FROM pg_index i WHERE i.indrelid='public.duels'::regclass
     AND i.indexrelid=to_regclass('public.duels_one_inflight_host_uidx') AND i.indisvalid AND i.indisunique AND i.indisready
     AND pg_get_indexdef(i.indexrelid)='CREATE UNIQUE INDEX duels_one_inflight_host_uidx ON public.duels USING btree (host_user_id) WHERE ((host_user_id IS NOT NULL) AND (status = ANY (ARRAY[''open''::text, ''matched''::text])))')
 THEN RAISE EXCEPTION 'Duel lifecycle enforcement missing'; END IF;
@SESSION_POLICY@
 -- Keep RLS enabled. A filtered operator view cannot establish that all
 -- duels are terminal, including lobbies awaiting expiry reconciliation.
 IF pg_catalog.row_security_active('public.duels'::regclass) IS NOT FALSE
 THEN RAISE EXCEPTION 'Unfiltered duel inventory required' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.duels
           WHERE status IS NULL OR status NOT IN ('completed','cancelled','expired','abandoned'))
 THEN RAISE EXCEPTION 'Unresolved duels prevent sprint upgrade' USING ERRCODE='RN951'; END IF;
 -- Deparse only pinned PL/pgSQL bodies. Keep the original argument names,
 -- defaults, ownership, security settings and grants. No new ranking RPC.
 FOR entry IN SELECT * FROM (VALUES
@CONTRACT@
 ) AS expected(signature,hash,occurrences) LOOP
   fn:=to_regprocedure(entry.signature);
   SELECT p.prosrc, pg_get_functiondef(p.oid) INTO src,ddl
   FROM pg_proc p WHERE p.oid=fn AND p.prokind='f' AND p.prosecdef
    -- The body digest cannot detect STRICT on nullable RPCs.
    AND (NOT p.proisstrict OR p.proname NOT IN ('submit_duel_result','list_beta_duel_leaderboard',
      'list_beta_runnit_regional_records','list_beta_runnit_regional_elo'))
    AND (split_part(entry.signature,'(',1)<>'public.submit_duel_result' OR p.provolatile='v')
    AND p.proowner=current_user::regrole AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='plpgsql')
    AND (SELECT count(*) FROM pg_proc other WHERE other.pronamespace=p.pronamespace AND other.proname=p.proname)=1
    AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0);
   IF NOT FOUND OR encode(sha256(convert_to(src,'UTF8')),'hex') IS DISTINCT FROM entry.hash
      -- Both Elo readers and the private finish RPC contain one list.
      -- Only the pinned public ranking readers may be called by guests.
      OR has_function_privilege('anon',fn,'EXECUTE') IS DISTINCT FROM starts_with(entry.signature,'public.list_beta_')
      OR NOT has_function_privilege('authenticated',fn,'EXECUTE')
   THEN RAISE EXCEPTION 'Unexpected sprint RPC or grants: %',entry.signature; END IF;
   IF entry.occurrences=0 THEN CONTINUE; END IF;
   -- Each legacy records function has one spaced and one compact list.
   -- The exact body digest and both occurrence counts must agree.
   spaced_count:=CASE WHEN split_part(entry.signature,'(',1) IN
     ('public.list_beta_runnit_records','public.list_beta_runnit_regional_records') THEN 1 ELSE 0 END;
   IF cardinality(string_to_array(src,'(50, 75, 100)'))<>spaced_count+1 OR
      cardinality(string_to_array(src,'(50,75,100)'))<>entry.occurrences-spaced_count+1 OR
      cardinality(string_to_array(ddl,src))<>2
   THEN RAISE EXCEPTION 'Unexpected sprint distance expression: %',entry.signature; END IF;
   changed:=replace(replace(src,'(50, 75, 100)','(50, 60, 100)'),'(50,75,100)','(50,60,100)');
   -- All aggregations and new result writes share the active domain.
   -- The pinned finish still returns the owner's saved result first.
@FINISH_GUARDS@
   EXECUTE replace(ddl,src,changed);
   IF (SELECT prosrc FROM pg_proc WHERE oid=fn) IS DISTINCT FROM changed
   THEN RAISE EXCEPTION 'Sprint RPC replacement failed: %',entry.signature; END IF;
 END LOOP;
@DELTA@
 -- The mixed 951 project still grants DELETE to authenticated. The
 -- original and upgraded clients cancel by UPDATE or a checked RPC.
 IF has_table_privilege('authenticated','public.duels','DELETE WITH GRANT OPTION')
 THEN RAISE EXCEPTION 'Unexpected duel client privileges'; END IF;
 REVOKE DELETE ON TABLE public.duels FROM authenticated;
 IF (
   WITH roles AS (SELECT 'authenticated'::regrole::oid AS app,'anon'::regrole::oid AS guest)
@DUEL_ACL@
 ) IS NOT TRUE THEN RAISE EXCEPTION 'Unexpected duel client privileges'; END IF;
 -- Older clients already let PostgreSQL assign the storage timestamp.
 -- Narrow only a table-wide privilege. Do not fill gaps in partial ACLs.
 IF has_table_privilege('authenticated','public.ghost_run_sessions','INSERT') THEN
   -- Require the plain legacy grant. Revoking it would also erase
   -- direct per-column grants, masking a changed baseline.
   IF has_any_column_privilege('authenticated','public.ghost_run_sessions','INSERT WITH GRANT OPTION')
      OR EXISTS (SELECT 1 FROM pg_attribute t CROSS JOIN LATERAL aclexplode(t.attacl) a
        WHERE t.attrelid='public.ghost_run_sessions'::regclass AND t.attnum>0 AND NOT t.attisdropped
        AND a.privilege_type='INSERT' AND a.grantee='authenticated'::regrole)
   THEN RAISE EXCEPTION 'Unexpected training write privileges'; END IF;
   REVOKE INSERT ON TABLE public.ghost_run_sessions FROM authenticated;
@TRAINING_INSERT@
 END IF;
 IF (
@TRAINING_ACL@
 ) IS NOT TRUE THEN RAISE EXCEPTION 'Unexpected training write privileges'; END IF;
 -- Advertise support only with the completed upgrade. Never replace an
 -- existing endpoint or allow extra EXECUTE grants from default privileges.
 CREATE FUNCTION public.runnit_sprint_capability() RETURNS text
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'pg_catalog'
 AS $capability$SELECT 'runnit/sprint-60-v1'::text$capability$;
 REVOKE ALL ON FUNCTION public.runnit_sprint_capability() FROM PUBLIC, anon, authenticated, service_role;
 GRANT EXECUTE ON FUNCTION public.runnit_sprint_capability() TO anon, authenticated;
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace
     AND proname='runnit_sprint_capability')<>1
 OR EXISTS(SELECT 1 FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
           WHERE p.oid='public.runnit_sprint_capability()'::regprocedure AND a.grantee<>p.proowner
           AND (a.grantee NOT IN ('anon'::regrole,'authenticated'::regrole) OR a.is_grantable))
 THEN RAISE EXCEPTION 'Unexpected sprint capability overload or grants'; END IF;
END
$sprint$;
"""

FIXTURE_ONLY = """-- SYNTHETIC DIGESTS. Disposable CI database only.
 IF (current_database()<>'runnit_schema_test' AND (
       current_database()<>'runnit_951_restored' OR
       current_setting('test.upgrade_restored_xid',true) IS DISTINCT FROM pg_current_xact_id()::text))
 OR current_user<>'postgres' OR to_regnamespace('runnit_rehearsal_fixture') IS NULL
 OR public.runnit_test_erasure_gate() IS NOT TRUE
 THEN RAISE EXCEPTION 'Disposable sprint fixture required'; END IF;
"""


def section(source, start, end):
    if source.count(start) != 1 or source.count(end) != 1 or source.index(start) >= source.index(end):
        raise ValueError(f'Candidate boundary changed: {start}')
    return source[source.index(start):source.index(end)].strip() + '\n'


def patched_finish(source):
    """Offline mirror for the archived Git input and disposable test double."""
    if (source.count('(50,75,100)') != 1 or '(50, 75, 100)' in source
            or any(source.count(anchor) != 1 for anchor, _ in FINISH_EDITS)
            or source.index(ACTOR) >= source.index(RETRY)):
        raise ValueError('Unexpected sprint finish anchors')
    changed = source.replace('(50,75,100)', '(50,60,100)')
    for anchor, replacement in FINISH_EDITS:
        changed = changed.replace(anchor, replacement)
    return changed


def finish_guards(digest):
    edits = []
    for anchor, replacement in FINISH_EDITS:
        if '$' in anchor + replacement:
            raise ValueError('Unexpected sprint finish delimiter')
        old = '$anchor$' + anchor + '$anchor$'
        new = '$patch$' + replacement + '$patch$'
        edits.append(f"""     IF cardinality(string_to_array(changed,{old}))<>2
     THEN RAISE EXCEPTION 'Unexpected sprint finish anchor'; END IF;
     changed:=replace(changed,{old},{new});""")
    guard = '\n'.join(edits)
    return f"""   IF entry.signature='{FINISH}' THEN
{guard}
     IF encode(sha256(convert_to(changed,'UTF8')),'hex') IS DISTINCT FROM '{digest}'
     THEN RAISE EXCEPTION 'Unexpected sprint finish output'; END IF;
   END IF;"""


def fixture_body(signature):
    test = (SOURCE / 'test_seed_951.sql').read_text(encoding='utf-8')
    tag = '$' + signature.split('(')[0].split('.')[1] + '$'
    if test.count(tag) != 2:
        raise ValueError(f'Synthetic RPC body missing: {signature}')
    return test.split(tag)[1]


def upgrade(*, fixture=False):
    finish_post = FINISH_POST
    signatures = []
    for signature, digest, count in CONTRACT:
        if fixture and count:
            body = fixture_body(signature)
            digest = sha256(body.encode()).hexdigest()
            if signature == FINISH:
                finish_post = sha256(patched_finish(body).encode()).hexdigest()
        signatures.append(f"   ('{signature}','{digest}',{count})")
    guard = PREFLIGHT.replace('@CONTRACT@', ',\n'.join(signatures))
    policies = (SOURCE / 'verify_installed_session_policies.sql').read_text(encoding='utf-8')
    source = (SOURCE / 'session_access_guard.sql').read_text(encoding='utf-8')
    transition = (SOURCE / 'sprint_transition_preflight.sql').read_text(encoding='utf-8')
    duel_acl = section(transition, '-- Duel client contract.', '-- End duel client contract.')
    training_acl = section(transition, '-- Training write contract.', '-- End training write contract.')
    # Keep the client columns in sync with the fresh installation, including
    # the optional acceleration measurement if that column already exists.
    training_insert = section(source, 'GRANT INSERT (id,user_id,target_distance_m', '-- The optional acceleration')
    training_insert += section(source, 'DO $ghost_optional_acl$', 'END\n$ghost_optional_acl$;').split('BEGIN\n', 1)[1]
    delta = section(source, '-- Experiment only. Preserve 75 m rows verbatim.', '-- Match the existing private History validator.')
    delta += section(source, 'CREATE OR REPLACE FUNCTION public.join_duel(', '-- Add session validation to the existing public entry point only.')
    delta += section(source, 'REVOKE ALL ON FUNCTION public.join_duel(uuid)', 'REVOKE ALL ON FUNCTION public.submit_duel_result(')
    if ';' in duel_acl + training_acl or training_insert.count('GRANT INSERT (') != 2:
        raise ValueError('Unexpected client privilege contract boundary')
    fragments = policies + delta + duel_acl + training_acl + training_insert
    if re.search(r'(?im)^\s*(?:\\|(?:BEGIN|COMMIT|ROLLBACK|END TRANSACTION)\s*;)', fragments):
        raise ValueError('Unexpected transaction control or psql command')
    if delta.count('CREATE POLICY ') != 4 or delta.count('CREATE OR REPLACE FUNCTION ') != 4:
        raise ValueError('Unexpected sprint candidate boundaries')
    # Embed the reviewed session assertions as a nested PL/pgSQL block.
    # A new closing tag in either input could expose DDL outside the guard.
    policy_block = re.fullmatch(
        r'(?:--[^\n]*\n)*DO \$session_policy_contract\$\n(DECLARE tab text;\nBEGIN\n.*\nEND)\n\$session_policy_contract\$;\n?',
        policies, re.DOTALL)
    if not policy_block or '$sprint$' in fragments:
        raise ValueError('Unexpected sprint transaction boundary')
    return (guard.replace('@FIXTURE_GUARD@', FIXTURE_ONLY if fixture else '')
            .replace('@FINISH_GUARDS@', finish_guards(finish_post))
            .replace('@SESSION_POLICY@', policy_block[1] + ';')
            .replace('@TRAINING_INSERT@', training_insert.rstrip())
            .replace('@DUEL_ACL@', duel_acl.rstrip())
            .replace('@TRAINING_ACL@', training_acl.rstrip())
            .replace('@DELTA@', delta.rstrip()))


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
