"""Exercise operator control flow with a local stand-in and no database."""
from hashlib import sha256
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
CHECK = ROOT / 'scripts' / 'verify-sprint-restore.sh'
INVENTORY = ROOT / 'db' / 'release-candidates' / 'sprint_restore_inventory.sql'


class RestoreTests(unittest.TestCase):
    def test_new_runner_exercises_every_street_contract_entry(self):
        catalog = (INVENTORY.parent / 'street_contract_preflight.sql').read_text()
        probe = (INVENTORY.parent / 'test_sprint_new_runner.sql').read_text()
        expected = set(re.findall(r"^\s*\('(\w+)', '\(", catalog, re.M))
        self.assertEqual(len(expected), 16)
        gateway = probe.split('SET LOCAL ROLE authenticated;', 1)[1]
        self.assertEqual(set(re.findall(r'\bpublic\.(\w+)\(', gateway)), expected)
        self.assertTrue(probe.rstrip().endswith('ROLLBACK;'))
        self.assertNotRegex(probe, r'(?im)^\s*(COMMIT|END)\s*;')

    def test_postgis_bodies_come_from_the_951_query(self):
        migration = (ROOT / 'db/one_active_event_60min_lifecycle.sql').read_text()
        body = migration.split('CREATE OR REPLACE FUNCTION public.get_duels_nearby(', 1)[1].split('$fn$')[1]
        qualified = (body.replace('ST_DWithin(', 'extensions.ST_DWithin(')
                         .replace('ST_MakePoint(', 'extensions.ST_MakePoint(')
                         .replace('::geography', '::extensions.geography'))
        inventory = INVENTORY.read_text()
        for schema, sql in [('public', body), ('extensions', qualified)]:
            digest = sha256(sql.encode()).hexdigest()
            self.assertIn(f"WHEN '{schema}' THEN '{digest}'", inventory)
        self.assertIn("extnamespace=ANY(schema_ids) OR extname='postgis'", inventory)

    def exercise(self, case, *, ci=False, extra=()):
        with tempfile.TemporaryDirectory() as temp:
            psql = Path(temp, 'psql')
            psql.write_text("""#!/bin/bash
set -eu
[[ -z ${PGDATABASE:-} && -z ${PGPASSWORD:-} && -z ${PGHOST:-} ]]
[[ "$*" == '-X -qAtw -v ON_ERROR_STOP=1 -d service=runnit_beta_'*' sslmode=verify-full gssencmode=disable -f sprint_restore_951.sql' ]]
echo sensitive-diagnostic >&2
case=$(cat "$HOME/case")
service=${6#service=runnit_beta_}
service=${service%% *}
echo "$service" >> "$HOME/calls"
instance=a
data=b
if [[ $service == recovery ]]; then
  [[ $case == same ]] || instance=c
  [[ $case != drift ]] || data=d
  [[ $case != failure ]] || exit 4
  [[ $case != malformed ]] || echo sensitive-output
elif [[ $case == changed && $(wc -l < "$HOME/calls") == 3 ]]; then
  data=d
fi
flags=t
for ((i=1;i<18;i++)); do flags+='|t'; done
count=$(wc -l < "$HOME/calls")
case "$case:$((count))" in
  invalid:1) flags=f${flags:1} ;;
  invalid_copy:2) flags=${flags%t}f ;;
  invalid_after:3) flags=${flags%t}f ;;
  null:2) flags=${flags%t} ;;
  short:2) flags=${flags:2} ;;
  extra:2) flags+='|t' ;;
  duplicate:2) echo "$flags" ;;
esac
[[ $case == missing && $service == recovery ]] || echo "$flags"
printf '%064d|%064d\\n' "0x$instance" "0x$data"
""", encoding='utf-8')
            psql.chmod(0o700)
            Path(temp, 'case').write_text(case)
            env = dict(HOME=temp, PATH=temp + os.pathsep + '/usr/bin:/bin',
                       PGDATABASE='unexpected', PGHOST='unexpected', PGPASSWORD='unexpected')
            if ci:
                env['CI'] = 'true'
            result = subprocess.run(['bash', '-x', str(CHECK), *extra], env=env,
                                    capture_output=True, text=True, timeout=6)
            output = result.stdout + result.stderr
            self.assertNotIn('sensitive', output)
            self.assertNotIn('0'*24, output)
            calls = Path(temp, 'calls')
            return result.returncode, calls.read_text().splitlines() if calls.exists() else []

    def test_disposable_cluster_rejects_bad_copies_before_upgrading(self):
        # Substitute every database executable. No Docker or sockets here.
        script = INVENTORY.with_name('test_sprint_cluster_restore.sh').read_text()
        wrapper = INVENTORY.with_name('test_sprint_transition_preflight.sh').read_text()
        self.assertLess(wrapper.index('HostConfig.NetworkMode'), wrapper.index('docker exec --user postgres'))
        self.assertIn('test_sprint_cluster_restore.sh', wrapper)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            program = script.replace('/tmp/db/release-candidates', temp).replace('/tmp/runnit-cluster.', temp + '/c.')
            (root / 'test_sprint_duel.sh').write_text("""set -eu
[[ $# == 1 && -f $1/data/postmaster.pid && -f checked && -f restarted ]]
echo duel >>calls
touch finished
[[ $CASE != duel ]]
""")
            fake = root / 'fake'
            fake.write_text(r"""#!/bin/bash
set -eu
case "${0##*/}" in
  id) echo postgres ;;
  initdb) mkdir "$2" ;;
  pg_ctl)
    case "${!#}" in
      start) touch "$2/postmaster.pid" ;;
      restart)
        [[ -f "$2/postmaster.pid" && -f written && $* == *"listen_addresses='' -k "* ]]
        if [[ -f rotated ]]; then
          [[ -f all_reopened ]]
          echo restart_auth >>calls
          touch auth_reopened
        elif [[ -f hundred ]]; then
          [[ -f fifty && -f resumed ]]
          echo restart_all >>calls
          touch all_reopened
        elif [[ -f planned ]]; then
          [[ -f reopened ]]
          echo restart_plan >>calls
          touch resumed
        elif [[ -f restarted ]]; then
          [[ -f finished ]]
          echo reopen >>calls
          touch reopened
        else echo restart >>calls; fi
        touch restarted ;;
      stop) echo stopped >>calls ;;
      *) exit 2 ;;
    esac ;;
  createdb) [[ $* == *'--template=template0 runnit_951_restored' ]] ;;
  pg_dump)
    [[ $* == *'-h /var/run/postgresql --format=custom --dbname=runnit_951_source' ]]
    echo payload
    [[ $CASE != broken ]] ;;
  pg_restore)
    [[ $* != *'/var/run/postgresql'* && $* == *'--single-transaction --exit-on-error --dbname=runnit_951_restored' ]]
    grep -qx payload ;;
  psql)
    source=false
    [[ $* != *'/var/run/postgresql'* ]] || source=true
    case "${!#}" in
      postgres) cat >/dev/null ;;
      sprint_restore_951.sql)
        sys=1; data=2
        if ! $source; then
          [[ $CASE == same ]] || sys=3
          [[ $CASE != drift ]] || data=4
        elif [[ -e read && $CASE == changed ]]; then data=4
        else touch read; fi
        printf 't'; printf '|t%.0s' {1..17}
        printf '\n%064d|%064d\n' "$sys" "$data" ;;
      test_sprint_training_60.sql)
        [[ $source == false && $* == *'-d runnit_951_restored '* ]]
        touch written
        echo training >>calls ;;
      'SELECT pg_postmaster_start_time()')
        [[ $source == false && -f written ]]
        if [[ -f auth_reopened && $CASE != stale_auth ]]; then echo 6
        elif [[ -f all_reopened && $CASE != stale_all ]]; then echo 5
        elif [[ -f resumed && $CASE != stale_plan ]]; then echo 4
        elif [[ -f reopened && $CASE != stale_duel ]]; then echo 3
        elif [[ -f restarted && $CASE != stale ]]; then echo 2
        else echo 1; fi ;;
      street_contract_preflight.sql)
        [[ $source == false && -f restarted && $* == *'-d runnit_951_restored '* ]]
        if [[ -f reopened ]]; then echo street_again >>calls; else echo street >>calls; fi
        if [[ $CASE == missing_rpc || ( -f reopened && $CASE == drift_rpc ) ]]; then echo 'f|{}'
        elif [[ $CASE == extra_rpc ]]; then printf 't|{}\nt|{}\n'
        else echo 't|{"rival_calendar": "matched"}'; fi ;;
      test_street_courses_after_restart.sql)
        [[ $source == false && -f restarted && $* == *'-d runnit_951_restored '* ]]
        echo courses >>calls
        [[ $CASE != courses ]] ;;
      'SELECT id FROM public.duels '*)
        [[ $source == false && -f reopened && $* == *'target_distance_m=60'* ]]
        echo race >>calls
        if [[ $CASE != absent ]]; then echo 30000000-0000-4000-8000-000000000060; fi ;;
      test_sprint_rematch_restore.sql)
        [[ $source == false && -f reopened && $* == *'-d runnit_951_restored '* ]]
        if [[ $* == *'save=true '* ]]; then
          echo plan >>calls
          touch planned
          [[ $CASE != plan ]] || exit 1
          [[ $CASE != empty_plan ]] || exit 0
        else
          [[ $* == *'save=false '* && -f resumed ]]
          echo rejoin >>calls
          [[ $CASE != cancelled ]] || exit 1
          if [[ $CASE == different_plan ]]; then printf '%064d\n' 8; exit 0; fi
        fi
        printf '%064d\n' 7 ;;
      test_sprint_mixed_finishes.sql)
        [[ $source == false && -f resumed && $* == *'-d runnit_951_restored '* ]]
        if [[ $* == *'meters=50 '* ]]; then
          echo finish50 >>calls
          touch fifty
          [[ $CASE != first_finish ]]
        else
          [[ $* == *'meters=100 '* && -f fifty ]]
          echo finish100 >>calls
          touch hundred
          [[ $CASE != second_finish ]]
        fi ;;
      test_sprint_auth_rotation.sql)
        [[ $source == false && -f all_reopened && $* == *'-d runnit_951_restored '* ]]
        if [[ $* == *'rotate=true '* ]]; then
          echo rotation >>calls
          touch rotated
          [[ $CASE != no_access ]]
        else
          [[ $* == *'rotate=false '* && -f auth_reopened ]]
          echo verify_auth >>calls
          [[ $CASE != missing_link ]]
        fi ;;
      test_sprint_new_runner.sql)
        [[ $source == false && -f auth_reopened && $* == *'-d runnit_951_restored '* ]]
        echo new_runner >>calls
        [[ $CASE != broken_signup ]] ;;
      test_sprint_all_distances.sql)
        [[ $source == false && -f all_reopened && $* == *'-d runnit_951_restored '* ]]
        if [[ -f auth_reopened ]]; then
          echo after_auth >>calls
          [[ $CASE != lost_standings ]]
        else
          echo standings >>calls
          [[ $CASE != bad_standings ]]
        fi ;;
      test_sprint_duel_history.sql)
        [[ $source == false && -f reopened && $* == *'-d runnit_951_restored '* &&
           $* == *'race=30000000-0000-4000-8000-000000000060 '* ]]
        for x in "$@"; do
          case $x in client=*) client=${x#*=} ;; runner=*) runner=${x#*=} ;; esac
        done
        echo "$client-$runner" >>calls
        [[ $CASE != missing_history || $client != current || $runner != 72 ]] ;;
      test_sprint_reconnect.sql|test_sprint_duel_mixed.sql|test_sprint_after_restart.sql)
        [[ $source == false && -f restarted && $* == *'-d runnit_951_restored '* ]]
        case "$*" in
          *'client=legacy '*) echo legacy >>calls ;;
          *'client=current '*) echo current >>calls; [[ $CASE != disconnect ]] ;;
          *'phase=50 '*) echo 50 >>calls ;;
          *'phase=100 '*) echo 100 >>calls ;;
          *test_sprint_after_restart.sql) echo slots >>calls; touch checked ;;
          *) exit 2 ;;
        esac ;;
      test_sprint_history_rows.sql|test_sprint_restore_check.sql)
        echo rows
        if ! $source && [[ -f written ]]; then
          if [[ $CASE != lost || ! -e restarted ]]; then echo training; fi
          if [[ $CASE == leak && -e checked ]]; then echo leaked; fi
          if [[ -e finished && $CASE != missing_commit ]]; then echo duel; fi
          if [[ -e reopened && $CASE == changed_finish ]]; then echo replaced; fi
          if [[ -e resumed && $CASE == leaked_rematch ]]; then echo extra; fi
          if [[ -e hundred && $CASE != missing_mixed ]]; then echo mixed; fi
          if [[ -e all_reopened && $CASE == leaked_consent ]]; then echo opt_in; fi
          if [[ -e rotated && $CASE == changed_profile ]]; then echo profile; fi
          if [[ -e rotated && $* != *'exclude_refresh=true '* && $CASE != no_rotation ]]; then echo auth; fi
          if [[ -e auth_reopened && $CASE == changed_auth ]]; then echo unexpected; fi
        fi
        if ! $source && [[ $CASE == altered && ${!#} == test_sprint_history_rows.sql ]]; then echo changed; fi ;;
      test_sprint_restored_upgrade.sql)
        ! $source || exit 1
        [[ $* == *'-d runnit_951_restored '* ]]
        echo upgrade >>calls ;;
      sprint_transition_preflight.sql)
        [[ $CASE != invalid ]] || exit 1
        if [[ -f checked ]]; then
          echo rechecked >>calls
          if [[ $CASE == permissions ]]; then echo f; exit 0; fi
        fi
        printf 't'; printf '|t%.0s' {1..15} ;;
      *) exit 2 ;;
    esac ;;
  *) exit 2 ;;
esac
""")
            fake.chmod(0o700)
            for name in ('id', 'psql', 'initdb', 'pg_ctl', 'createdb', 'pg_dump', 'pg_restore'):
                (root / name).symlink_to(fake)
            # Last successfully reached stage for each simulated outcome.
            order = ['upgrade', 'training', 'restart', 'street', 'legacy', 'current', '50', '100',
                     'slots', 'courses', 'rechecked', 'duel', 'reopen', 'street_again', 'race',
                     'legacy-71', 'legacy-72', 'current-71', 'current-72', 'plan', 'restart_plan', 'rejoin',
                     'finish50', 'finish100', 'restart_all', 'standings',
                     'rotation', 'restart_auth', 'verify_auth', 'after_auth', 'new_runner']
            for case, last in {
                'same': None, 'drift': None, 'changed': None, 'broken': None,
                'invalid': 'upgrade', 'altered': 'upgrade', 'stale': 'restart',
                'lost': 'restart', 'disconnect': 'current', 'leak': 'rechecked',
                'permissions': 'rechecked', 'missing_rpc': 'street', 'extra_rpc': 'street',
                'courses': 'courses', 'duel': 'duel', 'missing_commit': 'duel',
                'stale_duel': 'reopen', 'drift_rpc': 'street_again', 'absent': 'race',
                'changed_finish': 'current-72', 'missing_history': 'current-72',
                'plan': 'plan', 'empty_plan': 'plan', 'stale_plan': 'restart_plan',
                'different_plan': 'rejoin', 'cancelled': 'rejoin', 'leaked_rematch': 'rejoin',
                'first_finish': 'finish50', 'second_finish': 'finish100', 'missing_mixed': 'finish100',
                'stale_all': 'restart_all', 'bad_standings': 'standings', 'leaked_consent': 'standings',
                'no_access': 'rotation', 'changed_profile': 'rotation', 'no_rotation': 'rotation',
                'stale_auth': 'restart_auth', 'missing_link': 'verify_auth',
                'lost_standings': 'after_auth', 'broken_signup': 'new_runner',
                'changed_auth': 'new_runner', 'match': 'new_runner',
            }.items():
                with self.subTest(case=case):
                    (root/'calls').write_text('')
                    for state in ('read', 'written', 'restarted', 'checked', 'finished', 'reopened', 'planned', 'resumed',
                                  'fifty', 'hundred', 'all_reopened', 'rotated', 'auth_reopened'):
                        (root/state).unlink(missing_ok=True)
                    env = dict(PATH=temp + ':/usr/bin:/bin', PG_MAJOR='17', POSTGRES_USER='postgres',
                               POSTGRES_DB='runnit_schema_test', CASE=case)
                    result = subprocess.run(['bash','-x'], input=program, env=env, text=True,
                                            capture_output=True, timeout=6)
                    self.assertEqual(result.returncode == 0, case == 'match', result.stderr)
                    self.assertNotIn('0'*24, result.stdout + result.stderr)
                    expected = order[:order.index(last)+1] if last else []
                    self.assertEqual((root/'calls').read_text().splitlines(), expected + ['stopped'])

    def local_copy(self, case, *args, **settings):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'case').write_text(case)
            commands = root / 'calls'
            stub = root / 'docker'
            stub.write_text(r"""#!/bin/bash
set -eu
[[ -z ${DOCKER_HOST:-} && -z ${PGHOST:-} && -z ${PGPASSWORD:-} ]]
scenario=$(cat "$HOME/case")
[[ $0 == */docker ]] || echo private-diagnostic >&2
instance=a
data=b
if [[ $0 == */docker ]]; then
  [[ $1 == --host && $2 == unix:///var/run/docker.sock ]]
  shift 2
  id=$(printf '%064d' 1)
  if [[ $1 == inspect ]]; then
    if [[ $6 == supabase_db_runnit-check ]]; then
      [[ $scenario == absent ]] && exit 1
      echo "$id"
    else
      [[ $6 == "$id" ]]
      case "$scenario" in
        none) echo 'true 1 none none' ;;
        spoof) echo 'true 1 none' ;;
        mixed) echo 'true 2 none none' ;;
        host) echo 'true 0 host' ;;
        shared) echo 'true 0 container:other' ;;
        connected) echo 'true 1 bridge' ;;
        stopped) echo 'false 0 bridge' ;;
        reconnected) [[ -f $HOME/sql ]] && echo 'true 1 bridge' || echo 'true 0 bridge' ;;
        *) echo 'true 0 supabase_network_runnit-check' ;;
      esac
    fi
    exit 0
  fi
  [[ $1 == exec && $2 == -i && $3 == "$id" ]]
  [[ "$*" == *'default_transaction_read_only=on'* && "$*" == *'-h /var/run/postgresql -U postgres -d postgres -f -' ]]
  echo copy >> "$HOME/calls"
  cat > "$HOME/sql"
  [[ $scenario == same ]] || instance=c
  [[ $scenario != drift ]] || data=d
  [[ $scenario != failure ]] || { echo private-error; exit 1; }
  [[ $scenario != realtime ]] || { echo 'ERROR:  RN442' >&2; exit 1; }
  [[ $scenario != runner-link ]] || { echo 'private-result ERROR:  RNHIS' >&2; exit 1; }
  [[ $scenario != extra ]] || echo private-result
else
  [[ "$*" == *'service=runnit_beta_source sslmode=verify-full gssencmode=disable'* ]]
  echo source >> "$HOME/calls"
  if [[ $scenario == changed && $(wc -l < "$HOME/calls") == 3 ]]; then data=d; fi
fi
case "$scenario" in
  acl) printf 't|f|t|t|t|t|t|t|t|t|f|f|f|t|t|t|t|t' ;;
  all-false) printf 'f|f|f|f|f|f|f|f|f|f|f|f|f|f|f|f|f|f' ;;
  malformed) printf 'f|private-row' ;;
  *) printf t
     for ((i=1;i<18;i++)); do printf '|t'; done
     [[ $scenario != invalid ]] || printf '|f' ;;
esac
printf '\n%064d|%064d' "0x$instance" "0x$data"
if grep -q 'groups_by_kind' "$HOME/sql"; then
  for ((i=1;i<=27;i++)); do
    value=b
    if [[ $scenario == drift && ( $i == 2 || $i == 24 || $i == 27 ) ]]; then value=d; fi
    if [[ $scenario == incomplete && $i == 27 ]]; then break; fi
    printf ':%064d' "0x$value"
  done
  for ((i=1;i<=29;i++)); do
    n=2
    value=b
    if [[ $scenario == drift ]]; then
      case $i in
        1) n=0 ;;
        6) value=d ;;
        11) n=1 ;;
        14) n=3 ;;
        29) n=1 ;;
      esac
    fi
    [[ $scenario != badcount || $i != 1 ]] || n='private-row'
    printf ':%s-%064d' "$n" "0x$value"
  done
fi
printf '\n'
""")
            stub.chmod(0o700)
            (root / 'psql').symlink_to(stub)
            link = root / 'runnit-check/supabase/.temp'
            link.mkdir(parents=True)
            # Use the reviewed target file format, with fixture references only.
            scripts = root / 'scripts'
            scripts.mkdir()
            db = root / 'db/release-candidates'
            db.mkdir(parents=True)
            for name in ('verify-sprint-restore.sh', 'sprint-restore-docker.sh', 'sprint-linked-read.py', 'sprint-copy-catalog.sh'):
                shutil.copyfile(CHECK.with_name(name), scripts / name)
            for name in ('sprint_slot_input_preflight.sql', 'sprint_restore_951.sql', INVENTORY.name):
                shutil.copyfile(INVENTORY.with_name(name), db / name)
            definitions = CHECK.with_name('synthetic-test-target.mjs').read_text()
            expected = 'replayfixtureprojref'
            production = 'p' * 20
            for var, value in [('MIXED_BETA_REF', expected), ('PRODUCTION_REF', production)]:
                pattern = rf"^export const {var}='[a-z0-9]{{20}}';$"
                definitions, matched = re.subn(pattern, f"export const {var}='{value}';", definitions, flags=re.M)
                self.assertEqual(matched, 1)
            if case == 'duplicate-project':
                definitions += f"\nexport const MIXED_BETA_REF='{expected}';\n"
            if case == 'ambiguous-project':
                definitions = definitions.replace(production, expected)
            (scripts / 'synthetic-test-target.mjs').write_text(definitions)
            project = link / 'project-ref'
            if case == 'symlink':
                (root / 'other').write_text(expected)
                project.symlink_to(root / 'other')
            elif case != 'unlinked':
                project.write_bytes({'production': production, 'other-project': 'x' * 20,
                                     'extra-line': expected + '\n' + production,
                                     'newline': expected + '\r\n'}.get(case, expected).encode())
            cli = root / 'npx'
            cli.write_text(r"""#!/usr/bin/env python3
from pathlib import Path
import json, re, sys
home = Path.home()
case = (home / 'case').read_text()
(home / 'cli-started').touch()
assert sys.argv[1:] == ['--yes', 'supabase@3.7.0', 'db', 'query', '--profile', 'supabase',
                       '--remote=replayfixtureprojref', '--agent=no', '-o', 'json', '--yes']
sql = sys.stdin.read()
assert sql.strip().endswith('ROLLBACK;')
print('private-diagnostic', file=sys.stderr)
if 'BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY;' in sql:
    step = 'checks'
    fields = re.findall(r' AS ([a-z0-9_]+),?$', sql.rsplit('\nSELECT\n', 1)[-1], re.M)
    assert len(fields) == 18
    result = dict.fromkeys(reversed(fields), True)
    if case == 'denied':
        print('401', file=sys.stderr)
        sys.exit(1)
    if case == 'false-flag':
        result['live_session_rls'] = False
    if case == 'wrong-fields':
        result['unrelated'] = result.pop('live_session_rls')
    if case == 'duplicate-field':
        print('[{"live_session_rls":false,' + json.dumps(result)[1:] + ']')
        sys.exit(0)
else:
    assert 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;' in sql
    step = 'inventory'
    result = {'encode': '0'*62+'10', 'current_setting': '0'*62+'11'}
    if case == 'changed' and (home/'sql').exists():
        result['current_setting'] = 'f'*64
    if 'groups_by_kind' in sql:
        (home/'sections').write_text(sql)
        result['current_setting'] += (':' + '0'*62 + '11') * (26 if case == 'short-server' else 27)
        result['current_setting'] += (':2-' + '0'*62 + '11') * 28
        result['current_setting'] += (':0-' if case == 'drift' else ':2-') + '0'*62 + '11'
    if case == 'bad-json':
        print('private-result')
        sys.exit(0)
if (case, step) in [('relink-before-inventory', 'checks'), ('relink-after-inventory', 'inventory')]:
    (home/'runnit-check/supabase/.temp/project-ref').write_text('p' * 20)
with (home/'calls').open('a') as f:
    print(step, file=f)
print(json.dumps([result]))
""")
            cli.chmod(0o700)
            env = dict(HOME=tmp, PATH=tmp + os.pathsep + '/usr/bin:/bin',
                       DOCKER_HOST='tcp://invalid', PGHOST='invalid', PGPASSWORD='private', **settings)
            proc = subprocess.run(['bash', '-x', str(scripts / CHECK.name), *args], env=env,
                                  capture_output=True, text=True, timeout=15)
            output = proc.stdout + proc.stderr
            self.assertNotIn('private-', output)
            self.assertNotIn(expected, output)
            self.assertNotIn(production, output)
            if args == ('--check-link',) or case in ('unlinked', 'production', 'other-project', 'extra-line',
                                                   'duplicate-project', 'ambiguous-project', 'symlink'):
                self.assertFalse((root / 'cli-started').exists())
            self.assertNotIn('0'*24, output)
            if (root / 'sql').exists():
                expected = INVENTORY.with_name('sprint_restore_951.sql').read_text()
                for path in (INVENTORY.with_name('sprint_slot_input_preflight.sql'), INVENTORY):
                    expected = expected.replace(r'\ir ' + path.name + '\n', path.read_text())
                if args in (('--diagnose-linked',), ('--align-local-copy',)):
                    parts = (root / 'sections').read_text()
                    self.assertIn('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;', parts)
                    self.assertIn('AS label,', parts)
                    self.assertTrue(parts.endswith('ROLLBACK;\n'))
                    expected = expected.replace(INVENTORY.read_text(), parts)
                self.assertEqual((root / 'sql').read_text(), expected)
            return proc.returncode, commands.read_text().splitlines() if commands.exists() else [], output

    def test_local_inventory_is_private_and_never_opens_the_source(self):
        code, calls, output = self.local_copy('match', '--local-copy')
        self.assertEqual((code, calls), (0, ['copy']))
        self.assertIn('LOKAL_OK', output)
        for case in ('failure', 'realtime', 'runner-link', 'invalid', 'extra', 'reconnected'):
            with self.subTest(case=case):
                code, calls, output = self.local_copy(case, '--local-copy')
                self.assertEqual((code, calls), (1, ['copy']))
                self.assertNotIn('LOKAL_OK', output)
                if case == 'realtime':
                    self.assertIn('STOP_REALTIME', output)
                if case == 'runner-link':
                    self.assertIn('STOP_LAUFVERLAUF', output)
                    self.assertNotIn('private-result', output)

    def test_failed_checks_show_only_known_local_labels_in_query_order(self):
        import re
        query = INVENTORY.with_name('sprint_slot_input_preflight.sql').read_text()
        output_columns = query.rsplit('\nSELECT\n', 1)[1]
        names = re.findall(r' AS ([a-z0-9_]+),?$', output_columns, re.M)
        self.assertEqual(len(names), 18)
        for case, expected in [('all-false', names), ('malformed', []), ('invalid', []),
                               ('acl', ['session_schema_acl', 'join_duel', 'ready_for_duel',
                                        'submit_duel_result'])]:
            with self.subTest(case=case):
                code, calls, output = self.local_copy(case, '--local-copy')
                self.assertEqual((code, calls), (1, ['copy']))
                self.assertEqual(output.split('STOP_951\n', 1)[1].splitlines(), expected)

    def test_docker_none_is_allowed_only_with_its_null_attachment(self):
        self.assertEqual(self.local_copy('none', '--local-copy')[:2], (0, ['copy']))
        self.assertEqual(self.local_copy('none', '--compare-local')[:2],
                         (0, ['source', 'copy', 'source']))

    def test_local_rejects_network_and_overrides_before_reads(self):
        for mode in ('--local-copy', '--compare-local', '--probe-linked'):
            for case in ('absent', 'connected', 'host', 'shared', 'stopped', 'mixed', 'spoof'):
                with self.subTest(mode=mode, case=case):
                    self.assertEqual(self.local_copy(case, mode)[:2], (1, []))
            self.assertEqual(self.local_copy('match', mode, CI='true')[:2], (2, []))
            self.assertEqual(self.local_copy('match', mode, GITHUB_ACTIONS='true')[:2], (2, []))
            self.assertEqual(self.local_copy('match', mode, 'other')[:2], (2, []))

    def test_local_comparison_requires_two_stable_source_reads(self):
        for case in ('match', 'same', 'drift', 'changed', 'failure'):
            with self.subTest(case=case):
                code, calls, _ = self.local_copy(case, '--compare-local')
                self.assertEqual(code, 0 if case == 'match' else 1)
                self.assertEqual(calls, ['source', 'copy'] + ([] if case == 'failure' else ['source']))

    def test_beta_link_check_is_offline_and_blocks_unintended_projects(self):
        for case in ('match', 'newline'):
            code, calls, output = self.local_copy(case, '--check-link')
            self.assertEqual((code, calls), (0, []))
            self.assertIn('PROJEKT_OK', output)
        for case in ('production', 'other-project', 'unlinked', 'symlink', 'extra-line',
                     'duplicate-project', 'ambiguous-project'):
            for mode in ('--check-link', '--probe-linked', '--diagnose-linked', '--align-local-copy'):
                with self.subTest(case=case, mode=mode):
                    code, calls, output = self.local_copy(case, mode)
                    self.assertEqual((code, calls), (1, []))
                    self.assertIn('STOP_PROJEKT', output)
                    self.assertNotIn('PROJEKT_OK', output)
        self.assertEqual(self.local_copy('match', '--check-link', CI='true')[:2], (2, []))
        self.assertEqual(self.local_copy('match', '--check-link', 'extra')[:2], (2, []))

    def test_relinked_source_stops_before_reading_the_copy(self):
        for case, expected in [('relink-before-inventory', ['checks']),
                               ('relink-after-inventory', ['checks', 'inventory'])]:
            code, calls, output = self.local_copy(case, '--probe-linked')
            self.assertEqual((code, calls), (1, expected))
            self.assertIn('STOP_PROJEKT', output)

    def test_linked_snapshot_rejects_changes_and_redacts_all_data(self):
        for case, message in [('match', 'MOMENTAUFNAHME_OK'), ('drift', 'INVENTAR_ABWEICHEND'),
                              ('same', 'STOP_GLEICHER_CLUSTER'), ('changed', 'STOP_SERVER_GEAENDERT'),
                              ('denied', 'STOP_ANMELDUNG'), ('false-flag', 'STOP_SERVER_951'),
                              ('wrong-fields', 'STOP_SERVER_951'), ('duplicate-field', 'STOP_ANTWORT'),
                              ('bad-json', 'STOP_CLI')]:
            with self.subTest(case=case):
                code, calls, output = self.local_copy(case, '--probe-linked')
                self.assertIn(message, output)
                self.assertEqual(code, 0 if case == 'match' else 1)
                if case in ('match', 'drift', 'same', 'changed'):
                    self.assertEqual(calls, ['checks', 'inventory', 'copy', 'checks', 'inventory'])
                else:
                    self.assertNotIn('copy', calls)

    def test_copy_alignment_never_writes_on_unrelated_drift_or_ci(self):
        for case, message in [('match', 'MOMENTAUFNAHME_OK'), ('drift', 'STOP_ANDERE_ABWEICHUNG'),
                              ('changed', 'STOP_SERVER_GEAENDERT'), ('connected', 'STOP_NETZ'),
                              ('same', 'STOP_GLEICHER_CLUSTER'), ('denied', 'STOP_ANMELDUNG')]:
            with self.subTest(case=case):
                code, calls, output = self.local_copy(case, '--align-local-copy')
                self.assertIn(message, output)
                self.assertEqual(code, 0 if case == 'match' else 1)
                self.assertLessEqual(calls.count('copy'), 1)
        self.assertEqual(self.local_copy('match', '--align-local-copy', CI='true')[:2], (2, []))

    def test_catalogue_display_order_matches_sql(self):
        reader = CHECK.with_name('sprint-linked-read.py').read_text()
        sql_labels = reader.split('FROM unnest(ARRAY[')[-1].split(']) WITH ORDINALITY', 1)[0]
        labels = [word.strip().strip("'") for word in sql_labels.split(',')]
        shell_labels = CHECK.read_text().split('    groups=(', 1)[1].split(')', 1)[0].split()
        self.assertEqual(len(set(labels)), 29)
        self.assertEqual(labels, shell_labels)

    def test_linked_sections_preserve_checks_and_report_only_fixed_labels(self):
        for case, message in [('match', 'MOMENTAUFNAHME_OK'), ('changed', 'STOP_SERVER_GEAENDERT'),
                              ('same', 'STOP_GLEICHER_CLUSTER'), ('incomplete', 'STOP_INVENTAR'),
                              ('short-server', 'STOP_SERVER_INVENTAR'), ('denied', 'STOP_ANMELDUNG'),
                              ('connected', 'STOP_NETZ'), ('reconnected', 'STOP_NETZ'),
                              ('badcount', 'STOP_INVENTAR'), ('drift', 'ABWEICHUNG AUTH_SITZUNGEN')]:
            with self.subTest(case=case):
                code, calls, output = self.local_copy(case, '--diagnose-linked')
                self.assertEqual(code, 0 if case == 'match' else 1)
                self.assertIn(message, output)
                if case != 'drift':
                    self.assertNotIn('ABWEICHUNG ', output)
                    self.assertNotIn('TRG_KONTO', output)
                else:
                    self.assertEqual(output[output.index('INVENTAR_ABWEICHEND'):].splitlines(), [
                        'INVENTAR_ABWEICHEND', 'ABWEICHUNG AUTH_SITZUNGEN',
                        'ABWEICHUNG TABELLENRECHTE', 'ABWEICHUNG SPALTENRECHTE',
                        'FEHLT TRG_KONTO', 'ANDERS IDX_AUTH_USER', 'WENIGER STD_AUTH',
                        'MEHR TAB_AUTH', 'ZUSAETZLICH FN_ROLLEN'])
                if case in ('match', 'changed', 'same', 'drift'):
                    self.assertEqual(calls, ['checks', 'inventory', 'copy', 'checks', 'inventory'])
                if case in ('short-server', 'denied', 'connected'):
                    self.assertNotIn('copy', calls)
        self.assertEqual(self.local_copy('match', '--diagnose-linked', CI='true')[:2], (2, []))

    def test_requires_distinct_clusters_and_stable_source(self):
        self.assertEqual(self.exercise('match'), (0, ['source', 'recovery', 'source']))
        for case in ('same', 'changed', 'drift', 'failure', 'malformed'):
            with self.subTest(case=case):
                self.assertEqual(self.exercise(case)[0], 1)

    def test_requires_all_18_legacy_checks_on_every_read(self):
        for case, count in [('invalid', 1), ('invalid_after', 3), ('invalid_copy', 2),
                            ('missing', 2), ('null', 2), ('short', 2), ('extra', 2), ('duplicate', 2)]:
            with self.subTest(case=case):
                self.assertEqual(self.exercise(case), (1, ['source', 'recovery', 'source'][:count]))

    def test_legacy_read_uses_its_required_isolation_before_the_inventory(self):
        sql = INVENTORY.with_name('sprint_restore_951.sql').read_text()
        steps = ['BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY;', r'\ir sprint_slot_input_preflight.sql',
                 'ROLLBACK;', r'\ir sprint_restore_inventory.sql']
        positions = [sql.index(step) for step in steps]
        self.assertEqual(positions, sorted(positions))
        self.assertEqual(sql.count(r'\ir '), 2)

    def test_no_operator_connections_in_ci_or_via_arguments(self):
        self.assertEqual(self.exercise('match', ci=True), (2, []))
        self.assertEqual(self.exercise('match', extra=('override',)), (2, []))

    def test_inventory_does_not_apply_or_persist_changes(self):
        sql = INVENTORY.read_text()
        self.assertIn('REPEATABLE READ READ ONLY', sql)
        self.assertIn('SET LOCAL row_security = off', sql)
        self.assertIn('FROM ONLY %I.%I', sql)
        self.assertIn('aclexplode(g.acl)', sql)
        self.assertTrue(sql.rstrip().endswith('ROLLBACK;'))
        # Privilege names are catalog arguments, never statements.
        for privilege in ('INSERT', 'UPDATE', 'DELETE'):
            probe = f"has_table_privilege(r.oid,c.oid,'{privilege}')"
            self.assertIn(probe, sql)
            sql = sql.replace(probe, '')
        for probe in (
            "has_schema_privilege(r.oid,n.oid,'CREATE')",
            "has_schema_privilege(r.oid,'public','CREATE')",
            "has_table_privilege(r.oid,s.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN')",
            "has_any_column_privilege(r.oid,s.oid,'INSERT,UPDATE,REFERENCES')",
        ):
            self.assertEqual(sql.count(probe), 1)
            sql = sql.replace(probe, '')
        # This exact literal compares the catalog expression, without calling it.
        probe = "pg_get_expr(d.adbin,d.adrelid)=format('nextval(%L::regclass)',s.seqrelid::regclass::text)"
        self.assertIn(probe, sql)
        sql = sql.replace(probe, '')
        self.assertNotRegex(sql, r'(?i)\b(?:INSERT|UPDATE|DELETE|TRUNCATE|ALTER|DROP|CREATE|COPY|COMMIT|nextval|setval)\b')

    def test_postgrest_requires_effective_connect_and_preserves_distinct_grants(self):
        guard, digest = INVENTORY.read_text().split("USING ERRCODE='RNCON';")
        self.assertIn("SELECT FROM pg_roles WHERE rolname='authenticator'", guard)
        self.assertIn("has_database_privilege(oid,current_database(),'CONNECT')", guard)
        for clause in ['rolcanlogin', 'rolconnlimit<>0', 'NOT rolsuper', 'NOT rolbypassrls',
                       "target.rolname IN ('anon','authenticated','service_role')", 'NOT rolinherit',
                       "pg_has_role(pg_roles.oid,target.oid,'SET')",
                       "NOT pg_has_role(pg_roles.oid,target.oid,'USAGE')",
                       'm.set_option AND NOT m.inherit_option AND NOT m.admin_option',
                       'datallowconn AND datconnlimit<>0']:
            self.assertIn(clause,guard)
        self.assertIn("jsonb_build_array('gateway_membership',pg_get_userbyid(m.roleid)", digest)
        self.assertIn("pg_get_userbyid(m.grantor),m.set_option,m.inherit_option,m.admin_option", digest)
        acl = digest.split("jsonb_build_array('database_connect',")[1].split('UNION ALL')[0]
        self.assertIn("aclexplode(coalesce(d.datacl,acldefault('d',d.datdba)))", acl)
        self.assertIn("d.datname=current_database() AND a.privilege_type='CONNECT'", acl)
        self.assertIn('CASE WHEN a.grantee=0 THEN NULL ELSE pg_get_userbyid(a.grantee) END', acl)
        self.assertIn('pg_get_userbyid(a.grantor)', acl)
        self.assertIn('a.is_grantable', acl)
        caller = INVENTORY.with_name('test_sprint_restore.sh').read_text()
        self.assertIn('$report != *RNCON', caller)
        steps = ['expect_connect_refusal "$restored_db"', 'CREATE ROLE authenticator NOLOGIN',
                 'ALTER ROLE authenticator LOGIN', 'GRANT authenticated TO authenticator',
                 'GRANT anon TO authenticator', 'LOGIN CONNECTION LIMIT 0', 'CONNECTION LIMIT -1 BYPASSRLS',
                 'ALTER ROLE authenticator NOBYPASSRLS',
                 'original_inventory=$(inventory "$source_db")', 'createdb --template="$restored_db" runnit_951_drift',
                 'GRANT CONNECT ON DATABASE runnit_951_drift TO authenticator',
                 'REVOKE CONNECT ON DATABASE runnit_951_drift FROM PUBLIC',
                 'REVOKE CONNECT ON DATABASE runnit_951_drift FROM authenticator',
                 'expect_connect_refusal runnit_951_drift', 'GRANT CONNECT ON DATABASE runnit_951_drift TO PUBLIC',
                 '[[ $previous == "$changed_auth" ]]']
        positions = [caller.index(step) for step in steps]
        self.assertEqual(positions, sorted(positions))
        self.assertNotRegex(caller, r"CONNECT ON DATABASE (?!runnit_951_drift )")

    def test_realtime_contract_on_both_copies_and_after_upgrade(self):
        sql = INVENTORY.read_text()
        guard = sql.split("USING ERRCODE='RN442';", 1)[0]
        for condition in ("p.pubname='supabase_realtime' AND p.pubinsert AND p.pubupdate",
                          "c.oid='public.duels'::regclass", "c.relreplident='d'",
                          "i.indisprimary AND i.indisvalid", "i.indnkeyatts=1 AND i.indkey[0]=a.attnum",
                          "r.prqual IS NULL AND r.prattrs IS NULL", "FROM pg_publication_tables"):
            self.assertIn(condition, guard)
        self.assertNotIn('p.pubdelete', guard)
        self.assertIn('p.pubinsert,p.pubupdate,p.pubdelete,p.pubtruncate,p.pubviaroot', sql)
        caller = INVENTORY.with_name('test_sprint_restore.sh').read_text()
        steps = ['original_inventory=$(inventory "$source_db")', 'restored_inventory=$(inventory "$restored_db")',
                 'createdb --template="$restored_db" runnit_951_drift', 'reject_realtime()',
                 '-f test_sprint_restored_upgrade.sql', 'inventory "$restored_db" >/dev/null',
                 'bash test_sprint_duel.sh']
        position = 0
        for step in steps:
            position = caller.index(step, position) + len(step)
        probe = caller.split('reject_realtime() {', 1)[1].split('\n}', 1)[0]
        self.assertNotIn('$source_db', probe)
        self.assertNotIn('$restored_db', probe)
        self.assertIn('-d runnit_951_drift -v VERBOSITY=sqlstate', probe)
        self.assertIn('$report != *RN442', probe)

    def test_view_metadata_and_default_grants_without_reading_views(self):
        sql = INVENTORY.read_text()
        self.assertIn('c.relispopulated,pg_get_viewdef(c.oid,false)', sql)
        self.assertIn('unnest(c.reloptions)', sql)
        self.assertIn("relkind IN ('r','p','S','v','m')", sql)
        self.assertEqual(sql.count("c.relkind IN ('r','p','v','m') AND a.attnum>0"), 2)
        row_scan = sql.split('FOR t IN SELECT', 1)[1].split('LOOP', 1)[0]
        self.assertIn("c.relkind IN ('r','p')", row_scan)
        self.assertIn('pg_get_userbyid(d.defaclrole)', sql)
        self.assertIn('LEFT JOIN LATERAL aclexplode(d.defaclacl)', sql)
        self.assertIn('d.defaclnamespace=0 OR d.defaclnamespace=ANY(schema_ids)', sql)

    def test_sequence_state_and_private_permissions_are_checked_without_exposing_them(self):
        sql = INVENTORY.read_text()
        self.assertIn("ARRAY['public','auth','runnit_private','runnit_session_private']", sql)
        self.assertIn('jsonb_build_array(last_value,is_called)', sql)
        self.assertNotIn('log_cnt', sql)
        self.assertIn("acldefault('n',nspowner)", sql)
        self.assertIn("acldefault('f',proowner)", sql)
        self.assertIn('pg_get_functiondef(oid)', sql)
        self.assertIn('tgenabled,pg_get_triggerdef(oid)', sql)
        self.assertIn('pg_get_indexdef(indexrelid),indisvalid,indisready', sql)
        self.assertNotRegex(sql, r'(?i)\b(?:NOTICE|WARNING|RAISE INFO|RAISE LOG)\b')
        self.assertEqual(sql.split('$inventory$;')[1].strip(),
                         "SELECT encode(sha256(convert_to(system_identifier::text,'UTF8')),'hex'),\n"
                         "       current_setting('runnit.restore_inventory') FROM pg_control_system();\nROLLBACK;")


if __name__ == '__main__':
    unittest.main()
