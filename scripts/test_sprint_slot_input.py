"""Offline regression checks against the actual legacy upgrade generator."""
from hashlib import sha256
from pathlib import Path
import re
import runpy
import sys
import unittest


builder = runpy.run_path(str(Path(__file__).with_name('build-sprint-slot-upgrade.py')))
read_candidate = runpy.run_path(str(Path(__file__).with_name('build-release-rehearsal.py')))['read_candidate']
street_order = ('route_training_slots.sql', 'private_courses.sql',
                *runpy.run_path(str(Path(__file__).with_name('rival_upgrade_probe.py')))['ORDER'], 'duel_replay.sql')
query = (builder['SOURCE'] / 'sprint_slot_input_preflight.sql').read_text(encoding='utf-8')
real = builder['upgrade']()
synthetic = builder['upgrade'](fixture=True)
controls = ('operator_context', 'session_schema_acl', 'no_slot_helpers', 'inline_baseline',
            'no_distance_policies', 'ghost_history_domain', 'duel_triggers',
            'inflight_host_index', 'live_session_rls')
rpc_names = tuple(sig.split('.')[1].split('(')[0] for sig, _, _ in builder['CONTRACT'])


def contract(sql):
    return sql.split('FOR entry IN SELECT * FROM (VALUES\n')[1].split('\n ) AS expected(')[0]


class SprintInputTest(unittest.TestCase):
    def test_client_roles_must_obey_rls_before_and_under_lock(self):
        roles = "WHERE rolname IN ('anon','authenticated') AND NOT rolsuper AND NOT rolbypassrls)"
        self.assertIn(roles+'=2', query.split(' AS live_session_rls')[0])
        inventory = (builder['SOURCE'] / 'sprint_restore_inventory.sql').read_text()
        self.assertIn(roles+'<>2',inventory.split("USING ERRCODE='RNCON'")[0])
        for candidate in (real, synthetic):
            locked = candidate.split(' LOCK TABLE ')[1].split('FOR entry IN')[0]
            self.assertIn(roles+'<>2', locked.split("USING ERRCODE='RNRLS'")[0])
            self.assertIn("USING ERRCODE='RNRLS'", locked)
        fixture = (builder['SOURCE'] / 'test_sprint_restore.sh').read_text()
        block = fixture.split('for client_role in anon authenticated; do')[1].split('done')[0]
        self.assertIn('expect_connect_refusal "$restored_db"',block)
        self.assertIn('$report != *RNRLS',block)
        self.assertIn('ALTER ROLE $client_role NOBYPASSRLS',block)

    def test_existing_operator_lock_privileges_required_before_and_under_lock(self):
        for relation in ('auth.sessions', 'public.users'):
            privilege = f"pg_catalog.has_any_column_privilege(current_user,pg_catalog.to_regclass('{relation}'),'UPDATE')"
            self.assertIn(privilege, query)
            for candidate in (real, synthetic):
                self.assertIn(privilege+' IS NOT TRUE', candidate.split('FOR entry IN')[0])

    def test_fixture_runs_once_before_install_and_preserves_rollback(self):
        fixture = (builder['SOURCE'] / 'test_upgrade_sprint_slots.sql').read_text()
        self.assertEqual(fixture.count(r'\ir sprint_slot_input_fixture.sql'), 1)
        self.assertIn('SAVEPOINT before_upgrade;\n\\ir upgrade_sprint_slots_fixture.sql', fixture)
        self.assertIn('ROLLBACK TO SAVEPOINT before_upgrade;', fixture)
        probe = fixture_probe()
        self.assertEqual(probe.count(contract(real)), 1)
        self.assertEqual(probe.split('$active_probe$')[0].count(contract(synthetic)), 1)
        self.assertIn('INTO STRICT status', probe)

    def test_locked_upgrade_rejects_unresolved_duels_before_any_replacement(self):
        fixture = (builder['SOURCE'] / 'test_upgrade_sprint_slots.sql').read_text()
        _, candidate, _ = fixture_probe().split('$active_probe$')
        self.assertEqual(candidate, synthetic)
        checks = [r'\ir sprint_slot_input_fixture.sql', 'SAVEPOINT active_probe;',
                  "SELECT pg_temp.expect_busy('open',75);", 'ROLLBACK TO SAVEPOINT active_probe;',
                  "SELECT pg_temp.expect_busy('matched',50);", 'RELEASE SAVEPOINT active_probe;',
                  'SAVEPOINT before_upgrade;', r'\ir upgrade_sprint_slots_fixture.sql']
        positions = [fixture.index(item) for item in checks]
        self.assertEqual(positions, sorted(positions))
        self.assertEqual(fixture.count('ROLLBACK TO SAVEPOINT active_probe;'), 2)
        self.assertIn("EXCEPTION WHEN SQLSTATE 'RN951' THEN NULL;", fixture)
        for output in (real, synthetic):
            locked = output[output.index(' LOCK TABLE'):output.index('   changed:=')]
            self.assertIn("pg_catalog.row_security_active('public.duels'::regclass) IS NOT FALSE", locked)
            self.assertIn("WHERE status IS NULL OR status NOT IN ('completed','cancelled','expired','abandoned')", locked)
            self.assertEqual(locked.count("ERRCODE='RN951'"), 1)
            self.assertNotIn('DISABLE ROW LEVEL SECURITY', output)
            self.assertNotIn('expect_busy', output)

    def test_street_candidates_only_inside_nested_disposable_savepoint(self):
        source = builder['SOURCE']
        fixture = (source / 'test_upgrade_sprint_slots.sql').read_text(encoding='utf-8')
        before, inside = fixture.split('SAVEPOINT street_upgrade;\n', 1)
        inside, after = inside.split('ROLLBACK TO SAVEPOINT street_upgrade;\n')
        self.assertIn('\\ir upgrade_sprint_slots_fixture.sql\nDO $preserved$', before)
        self.assertIn('DO $street_absent$', before)
        self.assertIn("WHERE value IS DISTINCT FROM 'missing-signature'", before)
        self.assertEqual(re.findall(r'^\\ir (.+)$', inside, re.M), list(street_order))
        self.assertIn('SELECT all_signatures_match FROM sprint_street_contract', inside)
        self.assertIn('DO $street_owner$', inside)
        self.assertTrue(after.startswith('RELEASE SAVEPOINT street_upgrade;\nDO $street_restored$'))
        self.assertLess(after.index('DO $owner$'), after.index('ROLLBACK TO SAVEPOINT before_upgrade;'))
        self.assertEqual(after.count('\nROLLBACK;'), 1)
        for name in street_order:
            self.assertEqual(fixture.count('\\ir ' + name + '\n'), 1)
            self.assertNotIn(name, real + synthetic)
        inventory = (source / 'street_contract_preflight.sql').read_text(encoding='utf-8').strip()
        self.assertIn('CREATE TEMP VIEW sprint_street_contract AS\n' + inventory, fixture_probe())
        self.assertNotIn('sprint_street_contract', real + synthetic)

    def test_anonymous_street_check_uses_the_reviewed_catalog_query(self):
        generate = runpy.run_path(str(Path(__file__).with_name('build-street-capability.py')))['candidate']
        _, query = read_candidate(builder['SOURCE'], 'street_contract_preflight.sql')
        output = generate(query)
        body = output.split('$street$')[1]
        self.assertEqual(body.split('FROM (\n', 1)[1].split('\n) AS inventory')[0], query[:-1])
        self.assertIn('LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog', output)
        self.assertNotIn('CREATE OR REPLACE', output)
        self.assertNotIn('runnit_street_capability', real + synthetic)
        for injection in ('SELECT 1;', '$street$', '$install$', r'\ir other.sql'):
            with self.assertRaises(ValueError):
                generate(query.replace('FROM contract;', injection + '\nFROM contract;'))

    def test_upload_also_requires_the_reviewed_clock_without_executing_it(self):
        generate = runpy.run_path(str(Path(__file__).with_name('build-street-capability.py')))['candidate']
        _, inventory = read_candidate(builder['SOURCE'], 'street_contract_preflight.sql')
        _, clock = read_candidate(builder['SOURCE'], 'duel_server_clock_preflight.sql')
        body = generate(inventory, clock).split('$street$')[1]
        self.assertIn(re.sub(r'(?m)^\s*--[^\n]*', '', clock).strip()[:-1], body)
        self.assertIn("count(*)=1 AND bool_and(clock_status='matched')", body)
        self.assertNotIn('duel_server_clock()', body)
        for extra in ('SELECT 1;', '$street$', r'\ir other.sql'):
            with self.assertRaises(ValueError):
                generate(inventory, clock.replace('SELECT CASE', extra + '\nSELECT CASE'))

    def test_upload_requires_the_session_protected_result_without_reading_a_duel(self):
        generate = runpy.run_path(str(Path(__file__).with_name('build-street-capability.py')))['candidate']
        source = builder['SOURCE']
        _, inventory = read_candidate(source, 'street_contract_preflight.sql')
        report = (source / 'duel_result_preflight.sql').read_text(encoding='utf-8')
        guard = (source / 'session_access_guard.sql').read_text(encoding='utf-8')
        sql = guard.split('FUNCTION public.get_duel_results(', 1)[1].split('$function$')[1]
        self.assertIn(sha256(sql.encode()).hexdigest(), report)
        body = generate(inventory).split('$street$')[1]
        self.assertIn(re.sub(r'(?m)^\s*--[^\n]*', '', report).strip()[:-1], body)
        self.assertIn("AND clock_ready AND results_ready THEN 'runnit/street-v7'", body)
        self.assertNotIn('public.get_duel_results(', body)
        for extra in ('SELECT 1;', '$street$', '$install$', r'\ir other.sql'):
            with self.assertRaises(ValueError):
                generate(inventory, results=report.replace(') AS results_ready;', extra + '\n) AS results_ready;'))

    def test_optional_replay_probe_uses_the_same_private_catalog_checks(self):
        generate = runpy.run_path(str(Path(__file__).with_name('build-street-capability.py')))['candidate']
        _, inventory = read_candidate(builder['SOURCE'], 'street_contract_preflight.sql')
        report = (builder['SOURCE'] / 'duel_replay_preflight.sql').read_text()
        output = generate(inventory)
        body = output.split('$replay$')[1]
        self.assertIn(re.sub(r'(?m)^\s*--[^\n]*', '', report).strip()[:-1], body)
        self.assertIn("CASE WHEN replay_match THEN 'runnit/replay-v2'", body)
        self.assertNotIn('SECURITY DEFINER', output)
        self.assertNotIn('to_regprocedure(', body)
        self.assertNotIn('to_regclass(', body)
        for extra in ('SELECT 1;', '$replay$', '$install$', r'\ir other.sql'):
            with self.assertRaises(ValueError):
                generate(inventory, replay=report.replace('FROM checks;', extra + '\nFROM checks;'))

    def test_recovered_copy_uses_original_rpc_digests_and_unchanged_upgrade(self):
        source = builder['SOURCE']
        recovery = (source / 'test_sprint_restored_upgrade.sql').read_text(encoding='utf-8')
        self.assertEqual(re.findall(r'^\\ir (.+)$', recovery, re.M),
                         ['upgrade_sprint_slots.sql', 'history_pair_batch.sql', 'test_clock_in_transaction.sql', *street_order,
                          'street_upload_capability.sql'])
        self.assertTrue(recovery.endswith('COMMIT;\n'))
        self.assertIn("current_database()<>'runnit_951_restored'", recovery)
        self.assertIn("current_database()<>'runnit_951_restored'", synthetic)
        self.assertNotIn('runnit_951_restored', real)
        self.assertNotIn('test.upgrade_restored_xid', real)
        self.assertIn("current_setting('test.upgrade_restored_xid',true) IS DISTINCT FROM pg_current_xact_id()::text",
                      synthetic)
        self.assertLess(recovery.index("set_config('test.upgrade_restored_xid'"),
                        recovery.index(r'\ir upgrade_sprint_slots.sql'))
        self.assertNotIn('runnit_951_source', synthetic + recovery)
        for name in street_order:
            read_candidate(source, name)
        caller = (source / 'test_sprint_restore.sh').read_text(encoding='utf-8')
        self.assertIn('-d "$restored_db" -f test_sprint_restored_upgrade.sql', caller)
        self.assertIn('for client in legacy current;', caller)
        training = (source / 'test_sprint_training_60.sql').read_text()
        self.assertLess(training.index('INSERT INTO public.ghost_run_sessions'), training.index('COMMIT;'))
        self.assertLess(caller.index('-f test_sprint_training_60.sql'),
                        caller.index('-f test_sprint_reconnect.sql'))

    def test_restore_checks_archived_git_sources_against_every_real_rpc_pin(self):
        source = builder['SOURCE']
        archive = (source / 'test_sprint_inline_951.sql').read_bytes()
        for signature, digest, replacements in builder['CONTRACT']:
            if replacements:
                tag = ('$' + signature.split('.')[1].split('(')[0] + '$').encode()
                _, body, _ = archive.split(tag)
                self.assertEqual(sha256(body).hexdigest(), digest)
        caller = (source / 'test_sprint_restore.sh').read_text()
        steps = [r'\ir test_seed_951.sql', r'\ir test_sprint_inline_951.sql', 'pg_dump --format=custom',
                 'check_contract sprint_slot_input_preflight.sql', '-f test_sprint_restored_upgrade.sql',
                 'check_contract sprint_transition_preflight.sql', '-f test_sprint_reconnect.sql']
        positions = [caller.index(step) for step in steps]
        self.assertEqual(positions, sorted(positions))
        self.assertNotIn('upgrade_sprint_slots_fixture.sql', (source / 'test_sprint_restored_upgrade.sql').read_text())

    def test_replay_check_pins_all_four_bodies_and_reads_catalogs_only(self):
        source = builder['SOURCE']
        sql = (source / 'duel_replay.sql').read_bytes()
        report = (source / 'duel_replay_preflight.sql').read_text()
        for tag in (b'$rpc$', b'$cleanup$', b'$validate$', b'$stop$'):
            with self.subTest(tag=tag):
                _, body, _ = sql.split(tag)
                digest = sha256(body).hexdigest()
                self.assertIn(digest, report)
                if tag == b'$rpc$':
                    self.assertIn(digest, (source / 'duel_pair_preflight.sql').read_text())
        statement = re.sub(r'--[^\n]*', '', report).strip()
        self.assertRegex(statement, r'(?i)^WITH\s')
        self.assertEqual(statement.count(';'), 1)
        self.assertTrue(statement.endswith(';'))
        self.assertNotRegex(statement, r'(?i)\b(?:FROM|JOIN)\s+(?:public|runnit_private|auth)\.')
        caller = (source / 'test_sprint_restore.sh').read_text()
        step = caller.index('-d "$restored_db" -f test_duel_replay_preflight.sql')
        self.assertLess(caller.index('check_contract sprint_transition_preflight.sql'), step)
        self.assertLess(step, caller.index('bash test_sprint_duel.sh'))

    def test_replay_worker_uses_the_reviewed_private_sweep_and_matches_monitor(self):
        source = builder['SOURCE']
        worker = (source / 'duel_replay_worker.sql').read_text()
        health = (source / 'duel_replay_worker_health.sql').read_text()
        body = (source / 'duel_replay.sql').read_bytes().split(b'$cleanup$')[1]
        self.assertIn(sha256(body).hexdigest(), worker)
        for value in ("'runnit-replay-expiry'", "'* * * * *'",
                      "'SELECT runnit_private.cleanup_duel_replays(100);'"):
            self.assertIn(value, worker)
            self.assertIn(value, health)
        self.assertLess(worker.index("FROM cron.job WHERE jobname"), worker.index("SELECT cron.schedule("))
        self.assertNotRegex(worker, r'(?i)\b(?:GRANT|CREATE EXTENSION|cron\.unschedule|cron\.alter_job)\b')
        self.assertNotRegex(health, r'(?i)\b(?:INSERT|UPDATE|DELETE|CALL|DO|ALTER|CREATE|GRANT)\b')
        self.assertIn("interval '2 minutes'", health)
        self.assertIn("overdue=0", health)

    def test_clock_remains_in_the_same_recovery_transaction(self):
        source = builder['SOURCE']
        clock = (source / 'duel_server_clock.sql').read_text()
        generated = clock_fixture(clock)
        self.assertIn(clock.split('BEGIN;')[1].split('COMMIT;')[0], generated)
        self.assertIn((source / 'duel_server_clock_preflight.sql').read_text().strip(), generated)
        self.assertIn((source / 'duel_pair_preflight.sql').read_text().strip(), generated)
        self.assertIn("current_setting('test.upgrade_restored_xid',true)", generated)
        for change in ['COMMIT;', 'BEGIN;', 'ROLLBACK;', r'\quit', 'END TRANSACTION;']:
            with self.subTest(change=change), self.assertRaises(ValueError):
                clock_fixture(clock.replace('GRANT EXECUTE', change + '\nGRANT EXECUTE'))
        with self.assertRaises(ValueError):
            clock_fixture(clock.replace('1000', '1'))

    def test_duel_pair_probe_checks_exact_bodies_inside_rollback_only(self):
        source = builder['SOURCE']
        query = (source / 'duel_pair_preflight.sql').read_text().strip()
        self.assertIn('CREATE TEMP VIEW pair_preflight AS\n' + query, fixture_probe())
        for name, tag in [('duel_replay.sql', '$rpc$'), ('history_pair_batch.sql', '$batch$')]:
            _, body, _ = (source / name).read_bytes().split(tag.encode())
            self.assertEqual(query.count(sha256(body).hexdigest()), 1)
        for output in (real, synthetic):
            self.assertNotIn('pair_preflight', output)
            self.assertNotIn('public.duel_replay(', output)

    def test_rehearse_service_grant_only_in_recovery_fixture(self):
        source = builder['SOURCE']
        recovery = (source / 'test_sprint_restored_upgrade.sql').read_text()
        steps = ["RAISE EXCEPTION 'Missing isolated 951 recovery fixture'",
                 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role;',
                 r'\ir history_pair_batch.sql', r'\ir test_clock_in_transaction.sql',
                 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM service_role;',
                 "has_function_privilege('service_role','public.get_duel_history_pairs(uuid[])','EXECUTE')",
                 "has_function_privilege('service_role','public.duel_server_clock()','EXECUTE')"]
        positions = [recovery.index(step) for step in steps]
        self.assertEqual(positions, sorted(positions))
        for name in ['history_pair_batch.sql', 'duel_server_clock.sql']:
            self.assertIn('FROM PUBLIC, anon, authenticated, service_role;', (source / name).read_text())
        for output in (real, synthetic, (source / 'history_pair_batch.sql').read_text(),
                       (source / 'duel_server_clock.sql').read_text()):
            self.assertNotIn('ALTER DEFAULT PRIVILEGES', output)

    def test_pair_access_cannot_be_delegated_or_extended_to_another_reader(self):
        source = builder['SOURCE']
        report = (source / 'duel_pair_preflight.sql').read_text().strip()
        for generated in (fixture_probe(), clock_fixture((source / 'duel_server_clock.sql').read_text())):
            self.assertIn(report, generated)
        self.assertIn("a.grantee IS DISTINCT FROM pg_catalog.to_regrole('authenticated') OR a.is_grantable", report)
        self.assertIn("has_function_privilege('authenticated',p.oid,'EXECUTE WITH GRANT OPTION')", report)
        fixture = (source / 'test_upgrade_sprint_slots.sql').read_text()
        drift = fixture.split('ROLLBACK TO SAVEPOINT pair_contract;')[1]
        self.assertIn('TO authenticated WITH GRANT OPTION;', drift)
        self.assertIn('TO pg_monitor;', drift)
        self.assertEqual(drift.count("='unexpected-grants'"), 2)
        for output in (real, synthetic):
            self.assertNotIn('TO pg_monitor;', output)
            self.assertNotIn('TO authenticated WITH GRANT OPTION;', output)

    def test_mixed_logins_remain_inside_combined_rollback(self):
        fixture = (builder['SOURCE'] / 'test_upgrade_sprint_slots.sql').read_text(encoding='utf-8')
        before, inside = fixture.split('$street_owner$;\nRESET ROLE;\n')
        inside, after = inside.split('ROLLBACK TO SAVEPOINT street_upgrade;\n')
        self.assertIn('SAVEPOINT street_upgrade;', before)
        self.assertIn('DO $street_restored$', after)
        self.assertNotRegex(inside, r'(?im)^\s*(?:COMMIT|ROLLBACK|END TRANSACTION|GRANT|ALTER|DROP)\b')
        self.assertEqual(inside.count('SET LOCAL ROLE authenticated;'), 2)
        self.assertEqual(inside.count('RESET ROLE;'), 2)
        self.assertEqual(re.findall(r'^DO \$(mixed_\w+)\$', inside, re.M),
                         ['mixed_peer', 'mixed_951', 'mixed_expired', 'mixed_recovery'])
        for output in (real, synthetic):
            self.assertNotIn('test.mixed_race', output)
            self.assertNotIn('UPDATE auth.sessions', output)

    def test_transition_reverses_both_spellings_and_preserves_real_pins(self):
        transition = (builder['SOURCE'] / 'sprint_transition_preflight.sql').read_text()
        self.assertIn("replace(replace(p.prosrc,'(50, 60, 100)','(50, 75, 100)'),'(50,60,100)','(50,75,100)')", transition)
        self.assertIn("string_to_array(p.prosrc,'(50, 60, 100)'))=1+x.spaced_count", transition)
        self.assertIn("string_to_array(p.prosrc,'(50,60,100)'))=\n"
                      "       CASE WHEN e.signature='public.list_beta_duel_leaderboard(integer,integer)' THEN 3 ELSE 2 END", transition)
        self.assertIn("('public.list_beta_runnit_records','public.list_beta_runnit_regional_records') THEN 1 ELSE 0 END", transition)
        fixture = fixture_probe().split('CREATE TEMP VIEW sprint_fixture_transition AS')[1]
        self.assertIn("kind<>'inline' OR p.proname='submit_duel_result' THEN p.prosrc", transition)
        for signature, digest, count in builder['CONTRACT']:
            if count:
                if signature == builder['FINISH']:
                    self.assertNotIn(digest, transition)
                    digest = builder['FINISH_POST']
                    stub = builder['patched_finish'](builder['fixture_body'](signature))
                    self.assertIn(sha256(stub.encode()).hexdigest(), fixture)
                self.assertIn(digest, transition)
                self.assertNotIn(digest, fixture)

    def test_elo_eligibility_and_grants_in_both_transition_paths(self):
        source = builder['SOURCE']
        transition = (source / 'sprint_transition_preflight.sql').read_text()
        # Both Elo readers contain one compact list, like submit_duel_result,
        # yet only the public readers may be called by guests.
        for signature, digest, count in builder['CONTRACT']:
            if count:
                if signature == builder['FINISH']:
                    digest = builder['FINISH_POST']
                guest = 'true' if signature.startswith('public.list_beta_') else 'false'
                self.assertIn(f"('inline','{signature}',true,true,{guest},'{digest}')", transition)
                if '_elo(' in signature:
                    self.assertEqual(count, 1)
        core = (source / 'duel_result_guard.sql').read_bytes().split(b'$finish$')[1]
        self.assertIn(b'v_duel.target_distance_m NOT IN (50,60,100)', core)
        self.assertIn(sha256(core).hexdigest(), transition)
        files = {name: (source / name).read_bytes() for name in (
            'beta_elo.sql', 'regional_elo.sql', 'beta_ranking_guard.sql', 'regional_records.sql')}
        for file, signature, tag, grants in (
            ('beta_ranking_guard.sql', 'runnit_private.beta_eligible_pairs()', b'$eligible$', 'false,false,false'),
            ('beta_ranking_guard.sql', 'public.list_beta_duel_leaderboard(integer,integer)', b'$function$', 'true,true,true'),
            ('beta_ranking_guard.sql', 'public.list_beta_runnit_records(text,integer,integer)', b'$func$', 'true,true,true'),
            ('regional_records.sql', 'public.list_beta_runnit_regional_records(text,integer,integer,text,text,text)', b'$func$', 'true,true,true'),
            ('beta_elo.sql', 'runnit_private.replay_beta_elo()', b'$fn$', 'false,false,false'),
            ('beta_elo.sql', 'public.list_beta_runnit_elo(integer)', b'$fn$', 'true,true,true'),
            ('regional_elo.sql', 'runnit_private.validate_ranking_scope(text,text,text)', b'$scope$', 'false,false,false'),
            ('regional_elo.sql', 'public.list_beta_runnit_regional_elo(integer,text,text,text)', b'$fn$', 'true,true,true'),
        ):
            with self.subTest(signature=signature):
                declaration = ('CREATE OR REPLACE FUNCTION ' + signature.split('(')[0] + '(').encode()
                body = files[file].split(declaration)[1].split(tag)[1]
                self.assertIn(f"('fresh','{signature}',{grants},'{sha256(body).hexdigest()}')", transition)

    def test_exact_nine_reviewed_input_contracts(self):
        self.assertEqual(query.split(' VALUES\n')[1].split('\n), roles AS')[0], contract(real))
        self.assertEqual(len(set(rpc_names)), 9)
        self.assertEqual(len(re.findall(r"'[0-9a-f]{64}'", query)), 9)
        fixture = set(re.findall(r"'[0-9a-f]{64}'", contract(synthetic)))
        self.assertEqual(len(fixture.difference(re.findall(r"'[0-9a-f]{64}'", query))), 6)
        for name in rpc_names:
            self.assertIn(f"EXISTS(SELECT 1 FROM checked WHERE rpc='{name}' AND ok) AS {name}", query)

    def test_read_only_catalog_and_only_boolean_statuses(self):
        sql = re.sub(r'(?m)^--.*\n', '', query)
        self.assertTrue(sql.startswith('WITH expected('))
        self.assertTrue(sql.endswith('FROM roles r;\n'))
        self.assertEqual(sql.count(';'), 1)
        # The exact DDL string is a catalog comparison, never an executable statement.
        sql = sql.replace("pg_catalog.pg_get_indexdef(i.indexrelid)='CREATE UNIQUE INDEX ",
                          "pg_catalog.pg_get_indexdef(i.indexrelid)='")
        # Exempt only quoted catalog privilege lists, never SQL statements.
        privilege = r'(?:SELECT|INSERT|UPDATE|DELETE|TRUNCATE|REFERENCES|TRIGGER|MAINTAIN)(?: WITH GRANT OPTION)?'
        sql = re.sub(rf"'{privilege}(?:,{privilege})*'", "''", sql)
        self.assertNotRegex(sql.replace("'CREATE'", "''"), r'(?im)^\s*\\|\b(?:DO|CALL|SET|CREATE|ALTER|DROP|INSERT|UPDATE|DELETE|LOCK|COPY|INTO|set_config|pg_current_xact_id)\b')
        relations = set(re.findall(r'(?i)\b(?:FROM|JOIN)\s+([\w.]+)', sql))
        self.assertEqual(relations, {'expected', 'roles', 'checked', 'session_tables',
            'pg_catalog.pg_roles', 'pg_catalog.pg_proc', 'pg_catalog.pg_language', 'pg_catalog.pg_class',
            'pg_catalog.pg_policy', 'pg_catalog.pg_trigger', 'pg_catalog.pg_constraint',
            'pg_catalog.pg_attribute', 'pg_catalog.pg_attrdef', 'duel_acl', 'training_acl',
            'pg_catalog.pg_index', 'pg_catalog.unnest', 'pg_catalog.aclexplode', 'LATERAL'})
        projection = sql.split('\nSELECT\n')[1]
        self.assertEqual(tuple(re.findall(r' AS (\w+)(?:,|\n)', projection)), controls + rpc_names)
        self.assertNotRegex(projection, r'(?i)\b(?:prosrc|pg_get_functiondef|signature|hash|current_database)\b|SELECT \*')

    def test_nullable_rpc_guards_and_isolated_strict_drift(self):
        names = ('submit_duel_result', 'list_beta_duel_leaderboard',
                 'list_beta_runnit_regional_records', 'list_beta_runnit_regional_elo')
        source = builder['SOURCE']
        transition = (source / 'sprint_transition_preflight.sql').read_text()
        for sql in (query, real, synthetic, transition):
            guarded = sql.split('NOT p.proisstrict OR p.proname NOT IN (')[1].split(')')[0]
            helpers = ('submit_duel_result_core', 'validate_ranking_scope') if sql == transition else ()
            self.assertCountEqual(re.findall(r"'(\w+)'", guarded), names + helpers)
        fixture = (source / 'test_upgrade_sprint_slots.sql').read_text()
        probe = fixture.split('$strict_probe$;')[0].split('AS $strict_probe$')[1]
        for signature, _, _ in builder['CONTRACT']:
            if signature.split('.')[1].split('(')[0] in names:
                self.assertIn(f"'{signature}'", probe)
        self.assertIn("EXECUTE 'ALTER FUNCTION '||signature||' STRICT'", probe)
        self.assertIn('FROM sprint_fixture_input s', probe)
        self.assertIn('PERFORM pg_temp.expect_sprint_acl_refusal(signature)', probe)
        self.assertIn('distance_result_and_ranking_rpcs FROM sprint_fixture_transition', probe)
        before, after = fixture.split(r'\ir upgrade_sprint_slots_fixture.sql')
        self.assertIn('SELECT pg_temp.expect_strict_refusal(false);\nROLLBACK TO SAVEPOINT strict_input;', before)
        self.assertIn('SELECT pg_temp.expect_strict_refusal(true);\nROLLBACK TO SAVEPOINT strict_output;', after)

    def test_rpc_grants_and_replacement_guards(self):
        original = real.split('FROM pg_proc p WHERE p.oid=fn')[1].split('   changed:=')[0]
        checked = query.split('), checked AS (')[1].split('), session_tables AS (')[0]
        checked = checked.replace('pg_catalog.', '')
        normalized = checked.replace('p.prosrc', 'src').replace('e.signature', 'entry.signature')
        for guard in ("p.prokind='f' AND p.prosecdef", 'p.proowner=current_user::regrole',
                      "(split_part(entry.signature,'(',1)<>'public.submit_duel_result' OR p.provolatile='v')",
                      "p.prolang=(SELECT oid FROM pg_language WHERE lanname='plpgsql')",
                      '(SELECT count(*) FROM pg_proc other WHERE other.pronamespace=p.pronamespace AND other.proname=p.proname)=1',
                      "NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0)",
                      "encode(sha256(convert_to(src,'UTF8')),'hex')",
                      "CASE WHEN split_part(entry.signature,'(',1) IN",
                      "('public.list_beta_runnit_records','public.list_beta_runnit_regional_records') THEN 1 ELSE 0 END"):
            self.assertIn(guard, original)
            self.assertIn(guard, normalized)
        self.assertIn("has_function_privilege(r.guest,p.oid,'EXECUTE')=starts_with(e.signature,'public.list_beta_')", checked)
        self.assertIn("has_function_privilege('anon',fn,'EXECUTE') IS DISTINCT FROM starts_with(entry.signature,'public.list_beta_')", original)
        self.assertIn("has_function_privilege(r.app,p.oid,'EXECUTE')", checked)
        self.assertIn('THEN CASE WHEN e.occurrences=0 THEN true ELSE', checked)
        self.assertIn("string_to_array(p.prosrc,'(50, 75, 100)'))=1+spacing.spaced_count", checked)
        self.assertIn("string_to_array(p.prosrc,'(50,75,100)'))=1+e.occurrences-spacing.spaced_count", checked)
        self.assertIn("string_to_array(src,'(50, 75, 100)'))<>spaced_count+1", original)
        self.assertIn("string_to_array(src,'(50,75,100)'))<>entry.occurrences-spaced_count+1", original)
        self.assertIn("replace(replace(src,'(50, 75, 100)','(50, 60, 100)'),'(50,75,100)','(50,60,100)')", real)
        self.assertIn('cardinality(string_to_array(pg_get_functiondef(p.oid),p.prosrc))=2', checked)
        self.assertIn('END ELSE false END IS TRUE AS ok', checked)

    def test_session_and_legacy_catalog_requirements(self):
        # Require explicit review if the generator adds, removes or changes any
        # prerequisite, including the nested policy block imported from disk.
        before_ddl = real[real.index(' LOCK TABLE'):real.index('   changed:=')]
        self.assertEqual(sha256(before_ddl.encode()).hexdigest(),
                         '11bfb7f9acb86f68efc9c9e4295f5520a6b4f7f60e7c043709e46c54a282f1b1')
        tables = before_ddl.split('FOREACH tab IN ARRAY ')[1].split(' LOOP')[0]
        self.assertIn('unnest(' + tables + ')', query)
        self.assertEqual(query.count("'(SELECTrunnit_session_private.has_live_session()AShas_live_session)'"), 2)
        self.assertIn('p.polroles=ARRAY[r.app]', query)
        self.assertIn('=9 AS live_session_rls', query)
        for guard in ("current_user='postgres' AND current_setting('transaction_isolation')='read committed'",
                      "NOT has_schema_privilege(r.guest,r.session_schema,'USAGE')",
                      "AND has_schema_privilege(r.app,r.session_schema,'USAGE')",
                      "NOT has_schema_privilege(r.app,r.session_schema,'CREATE')",
                      "('guard_duel_cancellation',to_regprocedure('public.guard_duel_cancellation()'),19)",
                      "('runnit_duel_lifecycle_guard',to_regprocedure('public.runnit_duel_lifecycle_guard()'),23)"):
            self.assertIn(guard, query.replace('pg_catalog.', ''))
        for guard in ("('supports_sprint_60','can_enter_duel')",
                      "proname='runnit_sprint_capability'",
                      "('submit_duel_result_core','beta_eligible_pairs','beta_record_scores')",
                      "('runnit_active_distance','runnit_compatible_read')",
                      "c.contype='c' AND c.convalidated", "'(target_distance_m=ANY(ARRAY[50,75,100]))'",
                      "NOT t.tgisinternal AND t.tgenabled IN ('O','A') AND t.tgqual IS NULL",
                      "i.indexrelid=to_regclass('public.duels_one_inflight_host_uidx') AND i.indisvalid AND i.indisunique",
                      "p.polname='runnit_live_session' AND NOT p.polpermissive", "p.polcmd='*'"):
            self.assertIn(guard, before_ddl)
            self.assertIn(guard, query.replace('pg_catalog.', ''))

    def test_private_table_privileges_before_and_after_narrowing(self):
        transition = (builder['SOURCE'] / 'sprint_transition_preflight.sql').read_text()
        for name, operation in [('Duel client','DELETE'), ('Training write','INSERT')]:
            contract = builder['section'](transition, f'-- {name} contract.', f'-- End {name.lower()} contract.')
            for sql in (real, synthetic):
                after = sql.split('REVOKE '+operation+' ON TABLE public.')[1]
                self.assertIn(contract, after.split('CREATE FUNCTION public.runnit_sprint_capability()')[0])
            self.assertIn(f"a.privilege_type='{operation}' AND a.grantee<>r.app", query)
        for check in (query, transition):
            for token in ("'SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION,UPDATE WITH GRANT OPTION'",
                          "'TRUNCATE,REFERENCES,TRIGGER,MAINTAIN,DELETE WITH GRANT OPTION'",
                          "has_table_privilege('authenticated',g.id,'SELECT')",
                          "has_table_privilege('authenticated',g.id,'DELETE')",
                          "has_any_column_privilege('anon',g.id,'SELECT,INSERT,UPDATE,REFERENCES')",
                          "pg_get_expr(ad.adbin,ad.adrelid)='now()'"):
                self.assertIn(token, check)

    def test_duel_protection_is_identical_before_during_and_after_the_transition(self):
        transition = (builder['SOURCE'] / 'sprint_transition_preflight.sql').read_text()
        definition = ("pg_get_indexdef(i.indexrelid)='CREATE UNIQUE INDEX duels_one_inflight_host_uidx "
                      "ON public.duels USING btree (host_user_id) WHERE ((host_user_id IS NOT NULL) "
                      "AND (status = ANY (ARRAY[''open''::text, ''matched''::text])))'")
        for check in (query, real.split('   changed:=')[0], synthetic.split('   changed:=')[0], transition):
            for guard in (definition, 'i.indisvalid AND i.indisunique AND i.indisready',
                          't.tgnargs=0 AND cardinality(t.tgattr)=0'):
                self.assertIn(guard, check.replace('pg_catalog.', ''))


def fixture_probe():
    """Only for the guarded, disposable sprint fixture in test_upgrade_sprint_slots.sql."""
    # Apply the same transaction and psql boundary checks as the separate
    # partial-beta rehearsal before letting the fixture include these files.
    for name in street_order:
        read_candidate(builder['SOURCE'], name)
    _, inventory = read_candidate(builder['SOURCE'], 'street_contract_preflight.sql')
    _, pairs = read_candidate(builder['SOURCE'], 'duel_pair_preflight.sql')
    baseline = contract(real)
    if query.count(baseline) != 1:
        raise ValueError('Preflight no longer matches generator')
    stub_query = query.replace(baseline, contract(synthetic))
    if '$active_probe$' in synthetic:
        raise ValueError('Unexpected active probe delimiter')
    # Exactly six stub bodies must be refused by the unmodified inventory.
    # Run both queries directly, without copying stored procedure definitions.
    transition = (builder['SOURCE'] / 'sprint_transition_preflight.sql').read_text()
    for signature, digest, count in builder['CONTRACT']:
        if not count:
            continue
        if signature == builder['FINISH']:
            digest = builder['FINISH_POST']
            stub = builder['patched_finish'](builder['fixture_body'](signature))
            fixture_digest = sha256(stub.encode()).hexdigest()
        else:
            fixture_digest = contract(synthetic).split(f"('{signature}','")[1].split("'")[0]
        if transition.count(digest) != 1:
            raise ValueError(f'Legacy transition digest missing or ambiguous: {signature}')
        transition = transition.replace(digest, fixture_digest)
    return f"""DO $slot_guard$
BEGIN
 IF current_database()<>'runnit_schema_test' OR to_regclass('pg_temp.sprint_before') IS NULL
 THEN RAISE EXCEPTION 'Missing disposable sprint fixture'; END IF;
END
$slot_guard$;
CREATE TEMP VIEW sprint_input_report AS
{query}
CREATE TEMP VIEW sprint_fixture_input AS
{stub_query}
DO $slot_input$
DECLARE status jsonb;
BEGIN
 SELECT to_jsonb(probe) INTO STRICT status FROM sprint_input_report probe;
 IF (SELECT array_agg(key ORDER BY key) FROM jsonb_each(status) WHERE value IS DISTINCT FROM 'true'::jsonb)
    IS DISTINCT FROM ARRAY['list_beta_duel_leaderboard','list_beta_runnit_elo','list_beta_runnit_records',
                           'list_beta_runnit_regional_elo','list_beta_runnit_regional_records','submit_duel_result']::text[]
 THEN RAISE EXCEPTION 'Incorrect legacy / synthetic distinction %',status; END IF;
 SELECT to_jsonb(probe) INTO STRICT status FROM sprint_fixture_input probe;
 IF (SELECT count(*) FROM jsonb_each(status) WHERE value='true'::jsonb)<>18
 THEN RAISE EXCEPTION 'Incorrect legacy sprint input status %',status; END IF;
END
$slot_input$;
CREATE TEMP VIEW sprint_street_contract AS
{inventory}
CREATE TEMP VIEW pair_preflight AS
{pairs}
-- Run the identical synthetic upgrade inside an exception block without
-- switching off psql's fail-fast behavior or changing its success path.
CREATE TEMP VIEW sprint_refusal_sql AS SELECT $active_probe${synthetic}$active_probe$ AS candidate;
CREATE TEMP VIEW sprint_fixture_transition AS
{transition}
DO $before_slots$
BEGIN
 IF (SELECT distance_result_and_ranking_rpcs FROM sprint_fixture_transition) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Pre-upgrade fixture passed post-upgrade ranking checks'; END IF;
END
$before_slots$;
\\echo [sprint-input] 18 checks passed with pinned fixture, six synthetic bodies rejected by real contract
"""


def clock_fixture(clock):
    """Keep the original candidate's statements inside the restore transaction."""
    source = builder['SOURCE']
    _, clock_check = read_candidate(source, 'duel_server_clock_preflight.sql')
    _, pair_check = read_candidate(source, 'duel_pair_preflight.sql')
    start = '-- Staged candidate only. No table access or writes.\nBEGIN;'
    end = 'COMMIT;\n'
    if not clock.startswith(start) or not clock.endswith(end):
        raise ValueError('Clock candidate transaction changed')
    body = clock[len(start):-len(end)]
    if re.search(r'(?im)^\s*(?:\\|BEGIN\b|COMMIT\b|ROLLBACK\b|END\b|START TRANSACTION)', body):
        raise ValueError('Invalid transaction boundary in clock')
    _, implementation, _ = body.split('$clock$')
    if sha256(implementation.encode()).hexdigest() not in clock_check:
        raise ValueError('Clock implementation changed')
    return f"""DO $restore_clock$
BEGIN
 IF current_database()<>'runnit_951_restored' OR current_user<>'postgres'
 OR to_regnamespace('runnit_rehearsal_fixture') IS NULL OR public.runnit_test_erasure_gate() IS NOT TRUE
 OR current_setting('test.upgrade_restored_xid',true) IS DISTINCT FROM pg_current_xact_id()::text
 OR current_setting('runnit.sprint_upgrade_xid',true) IS DISTINCT FROM pg_current_xact_id()::text
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='duel_server_clock')
 THEN RAISE EXCEPTION 'Isolated recovery with missing clock required'; END IF;
END
$restore_clock$;
{body}
CREATE TEMP VIEW restored_clock AS
{clock_check}
CREATE TEMP VIEW restored_pair AS
{pair_check}
"""


if __name__ == '__main__':
    if sys.argv[1:] == ['--print-fixture']:
        print(fixture_probe())
    elif sys.argv[1:] == ['--print-clock']:
        print(clock_fixture((builder['SOURCE'] / 'duel_server_clock.sql').read_text()))
    else:
        unittest.main()
