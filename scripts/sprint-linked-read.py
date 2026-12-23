"""Internal reader for verify-sprint-restore.sh --probe-linked only."""
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile


def approved(name, digest):
    data = Path(name).read_bytes()
    if sha256(data).hexdigest() != digest:
        raise SystemExit('STOP_PRUEFDATEI')
    return data


def query(ref, directory, sql):
    # The CLI's SELECT-only parser rejects BEGIN, SET LOCAL, DO and ROLLBACK.
    # Only the two pinned, explicitly read-only transactions can reach it.
    cmd = ['npx', '--yes', 'supabase@3.7.0', 'db', 'query', '--profile', 'supabase',
           '--remote=' + ref, '--agent=no', '-o', 'json', '--yes']
    result = subprocess.run(cmd, input=sql, cwd=directory, capture_output=True,
                            env={'HOME': os.environ['HOME'], 'PATH': os.environ['PATH']},
                            timeout=150)
    if result.returncode:
        if any(key in result.stderr.lower() for key in
               (b'401', b'login', b'access token', b'log in')):
            raise SystemExit('STOP_ANMELDUNG')
        raise SystemExit('STOP_SUPABASE')
    rows = json.loads(result.stdout)
    if not isinstance(rows, list) or len(rows) != 1 or not isinstance(rows[0], dict):
        raise SystemExit('STOP_ANTWORT')
    return rows[0]


# The canonical digest remains first. Only the optional diagnostic reads
# append hashes of fixed categories, in the same repeatable-read snapshot.
# Accept only the pinned query and require every anchor exactly once.
def with_sections(inventory):
    sql = inventory.decode('utf-8')
    for anchor, expanded in (
        ("sequence_state jsonb;",
         """sequence_state jsonb;
  sections jsonb := '{}'::jsonb;
  category text;
  entries text[];"""),
        ("manifest := manifest || to_jsonb(t)::text || digest;",
         """manifest := manifest || to_jsonb(t)::text || digest;
    category := CASE
      WHEN t.nspname='auth' AND t.relname IN ('users','identities') THEN 'AUTH_KONTEN'
      WHEN t.nspname='auth' AND t.relname IN ('sessions','refresh_tokens') THEN 'AUTH_SITZUNGEN'
      WHEN t.nspname='auth' AND t.relname='schema_migrations' THEN 'AUTH_VERSION'
      WHEN t.nspname='auth' THEN 'AUTH_SONSTIGE'
      WHEN t.nspname='public' AND t.relname='users' THEN 'PROFILE'
      WHEN t.nspname='public' AND t.relname IN ('duels','duel_results') THEN 'DUELLE'
      WHEN t.nspname='public' AND t.relname IN ('ghost_runs','ghost_run_sessions') THEN 'GHOST'
      ELSE 'WEITERE_DATEN' END;
    sections := sections || jsonb_build_object(category,
      coalesce(sections->>category,'') || jsonb_build_array(t.nspname,t.relname,digest)::text);
    sections := sections || jsonb_build_object('TABELLEN',
      coalesce(sections->>'TABELLEN','') || to_jsonb(t)::text);"""),
        ("manifest := manifest || to_jsonb(t)::text || sequence_state::text;",
         """manifest := manifest || to_jsonb(t)::text || sequence_state::text;
    sections := sections || jsonb_build_object('SEQUENZEN',
      coalesce(sections->>'SEQUENZEN','') || to_jsonb(t)::text || sequence_state::text);"""),
        ("    INTO STRICT digest\n    FROM (",
         """    , array_agg(item)
    INTO STRICT digest, entries
    FROM ("""),
        ("  PERFORM set_config('runnit.restore_inventory',digest,true);",
         """  SELECT sections || coalesce(jsonb_object_agg(label,content),'{}'::jsonb)
    INTO STRICT sections
    FROM (
      SELECT CASE WHEN jsonb_typeof(val::jsonb)='object' THEN 'policy'
                  WHEN val::jsonb->>0='grant' THEN 'grant_' || (val::jsonb->>1)
                  ELSE val::jsonb->>0 END AS label,
             string_agg(val,'' ORDER BY val COLLATE "C") AS content
      FROM unnest(entries) AS items(val) GROUP BY 1
    ) groups_by_kind;
  SELECT digest || ':' || string_agg(
    encode(sha256(convert_to(coalesce(sections->>label,''),'UTF8')),'hex'),':' ORDER BY ord)
    INTO STRICT digest FROM unnest(ARRAY['AUTH_KONTEN','AUTH_SITZUNGEN','AUTH_VERSION','AUTH_SONSTIGE','PROFILE','DUELLE','GHOST','WEITERE_DATEN','TABELLEN','SEQUENZEN','policy','gateway_membership','database_connect','publication','extension','schema','view','default_grant','routine','trigger','index','constraint','column','grant_relation','grant_schema','grant_routine','grant_column']) WITH ORDINALITY AS labels(label,ord);
  -- All labels and their order are fixed. No object names or SQL leave
  -- PostgreSQL. Count and fingerprint each group inside the same snapshot.
  WITH raw AS (
    SELECT val, val::jsonb AS j FROM unnest(entries) AS items(val)
  ), classified AS (
    SELECT val, CASE j->>0
      WHEN 'trigger' THEN CASE
        WHEN j->>1='auth.users' AND split_part(j->>3,' ',3)='on_auth_user_created' THEN 'TRG_KONTO'
        WHEN j->>1 LIKE 'auth.%' THEN 'TRG_AUTH_REST'
        WHEN j->>1='public.users' THEN 'TRG_PROFIL'
        WHEN j->>1='public.duels' THEN 'TRG_DUELL'
        ELSE 'TRG_REST' END
      WHEN 'index' THEN CASE
        WHEN j->>1 LIKE '% ON auth.users %' THEN 'IDX_AUTH_USER'
        WHEN j->>1 LIKE '% ON auth.sessions %' OR j->>1 LIKE '% ON auth.refresh_tokens %' THEN 'IDX_AUTH_SESSION'
        WHEN j->>1 LIKE '% ON auth.%' THEN 'IDX_AUTH_REST'
        WHEN j->>1 LIKE '% ON public.duels %' OR j->>1 LIKE '% ON public.duel_results %' THEN 'IDX_DUELL'
        ELSE 'IDX_APP_REST' END
      WHEN 'default_grant' THEN CASE j->>2 WHEN 'auth' THEN 'STD_AUTH'
        WHEN 'public' THEN 'STD_PUBLIC' ELSE 'STD_REST' END
      WHEN 'grant' THEN CASE j->>1
        WHEN 'relation' THEN CASE
          WHEN j->>2 LIKE 'auth.%' THEN 'TAB_AUTH'
          WHEN j->>2 IN ('public.duels','public.duel_results') THEN 'TAB_DUELLE'
          WHEN j->>2='public.users' THEN 'TAB_PROFILE'
          WHEN j->>2 IN ('public.ghost_runs','public.ghost_run_sessions') THEN 'TAB_GHOST'
          ELSE 'TAB_REST' END
        WHEN 'routine' THEN CASE
          WHEN j->>2 LIKE 'auth.%' THEN 'FN_AUTH'
          WHEN j->>2 LIKE 'public.%' THEN 'FN_PUBLIC'
          ELSE 'FN_PRIVAT' END END
    END AS label FROM raw
    UNION ALL
    SELECT val, (CASE j->>1 WHEN 'relation' THEN 'TAB_' ELSE 'FN_' END) ||
      CASE j->>5 WHEN 'anon' THEN 'ANON' WHEN 'authenticated' THEN 'MITGLIED'
        WHEN 'service_role' THEN 'SERVICE' ELSE 'ROLLEN' END
    FROM raw WHERE j->>0='grant' AND j->>1 IN ('relation','routine')
  ), counts AS (
    SELECT label,count(*) AS n,string_agg(val,'' ORDER BY val COLLATE "C") AS content
    FROM classified WHERE label IS NOT NULL GROUP BY label
  )
  SELECT digest || ':' || string_agg(coalesce(n,0)::text || '-' ||
    encode(sha256(convert_to(coalesce(content,''),'UTF8')),'hex'),':' ORDER BY ord)
    INTO STRICT digest FROM unnest(ARRAY[
      'TRG_KONTO','TRG_AUTH_REST','TRG_PROFIL','TRG_DUELL','TRG_REST',
      'IDX_AUTH_USER','IDX_AUTH_SESSION','IDX_AUTH_REST','IDX_DUELL','IDX_APP_REST',
      'STD_AUTH','STD_PUBLIC','STD_REST','TAB_AUTH','TAB_DUELLE',
      'TAB_PROFILE','TAB_GHOST','TAB_REST','FN_AUTH','FN_PUBLIC',
      'FN_PRIVAT','TAB_ANON','TAB_MITGLIED','TAB_SERVICE','TAB_ROLLEN',
      'FN_ANON','FN_MITGLIED','FN_SERVICE','FN_ROLLEN'
    ]) WITH ORDINALITY AS labels(label,ord) LEFT JOIN counts USING(label);
  PERFORM set_config('runnit.restore_inventory',digest,true);"""),
    ):
        if sql.count(anchor) != 1:
            raise SystemExit('STOP_PRUEFDATEI')
        sql = sql.replace(anchor, expanded)
    return sql.encode('utf-8')


def main():
    if sys.argv[1:] not in ([], ['--probe-linked'], ['--diagnose-linked'], ['--sections-sql']):
        raise SystemExit('STOP_KONTEXT')
    if os.getenv('CI') or os.getenv('GITHUB_ACTIONS') or not stat.S_ISFIFO(os.fstat(1).st_mode):
        raise SystemExit('STOP_KONTEXT')
    preflight = approved('sprint_slot_input_preflight.sql',
                         '95bf19d453e6ae9e580627e3004b2d4b98a001e5d114f8e9f6ff3cf0eab3cbd4')
    inventory = approved('sprint_restore_inventory.sql',
                         'cc761a77c7462a47148ddcf9e0f899584e954d12a2ff0698c2bb64517eb2e300')
    detailed = sys.argv[1:] in (['--diagnose-linked'], ['--sections-sql'])
    if detailed:
        inventory = with_sections(inventory)
    if sys.argv[1:] == ['--sections-sql']:
        sys.stdout.buffer.write(inventory)
        return
    link = Path.home() / 'runnit-check/supabase/.temp/project-ref'
    if not link.is_file() or link.is_symlink():
        raise SystemExit('STOP_PROJEKT')
    ref = link.read_text().strip()
    if not re.fullmatch('[a-z0-9]{20}', ref):
        raise SystemExit('STOP_PROJEKT')
    with tempfile.TemporaryDirectory(dir=Path.home()) as directory:
        checks = query(ref, directory, b'BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY;\n'
                       b"SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='60s';\n"
                       + preflight + b'\nROLLBACK;\n')
        if len(checks) != 18 or not all(value is True for value in checks.values()):
            raise SystemExit('STOP_SERVER_951')
        row = query(ref, directory, inventory)
        pattern = '[0-9a-f]{64}' + ('(:[0-9a-f]{64}){27}(:(0|[1-9][0-9]{0,8})-[0-9a-f]{64}){29}' if detailed else '')
        if (set(row) != {'encode', 'current_setting'}
                or not isinstance(row['encode'], str) or not re.fullmatch('[0-9a-f]{64}', row['encode'])
                or not isinstance(row['current_setting'], str) or not re.fullmatch(pattern, row['current_setting'])):
            raise SystemExit('STOP_SERVER_INVENTAR')
        # stdout is the private pipe to the parent shell. Never print diagnostics here.
        print('|'.join(['t'] * 18))
        print(row['encode'] + '|' + row['current_setting'])


if __name__ == '__main__':
    try:
        main()
    except Exception:
        sys.exit('STOP_CLI')
