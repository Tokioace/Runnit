"""Offline checks on generated SQL. Only disposable PostGIS CI executes the probe."""
from pathlib import Path
import hashlib
import re
import runpy
import shutil
import tempfile
import unittest


HERE = Path(__file__).resolve().parent
SOURCE = HERE.parent / 'db/release-candidates'
BUILDER = runpy.run_path(str(HERE / 'build-release-rehearsal.py'))
MODULE = runpy.run_path(str(HERE / 'rival_upgrade_probe.py'))
SOURCES = ('street_contract_preflight.sql', 'route_training_slots.sql', 'partial_rematch_fixture.sql',
           'private_courses.sql', *MODULE['ORDER'],
           'partial_rematch_assertions.sql')


class RivalUpgradeProbeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sql = MODULE['generate'](SOURCE, BUILDER['read_candidate'])

    def test_only_rollback_path_includes_the_probe(self):
        generated = BUILDER['partial_rehearsal'](SOURCE)
        self.assertEqual(generated.count(self.sql), 1)
        before, after = generated.split(self.sql)
        self.assertIn(r'\ir partial_beta_assertions.sql', before)
        self.assertTrue(after.startswith(BUILDER['partial_rematch_probe'](SOURCE)))
        with tempfile.TemporaryDirectory() as tmp:
            bundle = Path(tmp) / 'bundle'
            BUILDER['generate'](SOURCE, bundle)
            BUILDER['verify'](SOURCE, bundle)
            for sql in [BUILDER['partial_rehearsal'](SOURCE, commit=True),
                        *(file.read_text(encoding='utf-8') for file in bundle.iterdir())]:
                self.assertNotIn('combined_fixture', sql)
                self.assertNotIn('shared_courses', sql)
                self.assertNotRegex(sql, r'\brival_\w+')

    def test_inventory_matches_all_public_rpcs_without_reading_user_data(self):
        inventory = (SOURCE / "street_contract_preflight.sql").read_text()
        query = re.sub(r'--.*', '', inventory).strip()
        self.assertEqual(query.count(';'), 1)
        self.assertTrue(query.startswith('WITH expected('))
        statements = query
        for acl in ('EXECUTE WITH GRANT OPTION', 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN',
                    'INSERT,UPDATE,REFERENCES'):
            statements = statements.replace("'" + acl + "'", "''")
        self.assertNotRegex(statements, r'(?i)\b(insert|update|delete|execute|do|alter|drop|create|call|copy|grant|revoke)\b(?!\x27)')
        self.assertNotRegex(query, r'(?i)\b(public|auth|runnit_private)\.\w')
        functions = set(re.findall(r'CREATE FUNCTION public\.(\w+)\(', self.sql))
        expected = re.findall(r"^  \('(\w+)',", query, re.M)
        self.assertEqual(len(expected), 16)
        self.assertEqual(set(expected), functions)

    def test_contact_cleanup_pins_the_five_private_trigger_bodies(self):
        inventory = (SOURCE / 'street_contract_preflight.sql').read_text()
        restore = (SOURCE / 'test_sprint_restored_upgrade.sql').read_text()
        for file, routine, tag, trigger in (
            ('rival_messages', 'purge_rival_messages', 'purge', 'rival_messages_contact_changed'),
            ('rival_duel_plans', 'purge_rival_duel_plans', 'purge', 'rival_duel_plans_contact_changed'),
            ('rival_duel_start', 'retire_duel_arrivals', 'retire', 'rival_duel_retired'),
            ('rival_crews', 'retire_crew_pair', 'retire', 'rival_crews_contact_changed'),
            ('rival_crews', 'rotate_crew_revision', 'rotate', 'rotate_crew_revision'),
        ):
            with self.subTest(routine=routine):
                _, body, _ = (SOURCE / (file + '.sql')).read_bytes().split(('$' + tag + '$').encode())
                self.assertIn(hashlib.sha256(body).hexdigest(), inventory)
                self.assertIn("'" + routine + "'", inventory)
                self.assertIn("'" + trigger + "'", inventory)
                self.assertIn('DISABLE TRIGGER ' + trigger + ';', restore)
        self.assertIn("THEN 'contact-cleanup'", inventory)

    def test_training_and_duel_entry_require_the_same_reviewed_lock(self):
        inventory = (SOURCE / 'street_contract_preflight.sql').read_text()
        source = (SOURCE / 'route_training_slots.sql').read_bytes()
        for tag in (b'$lock$', b'$slot$'):
            _, body, _ = source.split(tag)
            self.assertIn(hashlib.sha256(body).hexdigest(), inventory)
        self.assertIn("c.relname='route_training_slots'", inventory)
        self.assertIn("pol.polname='runnit_active_distance'", inventory)
        self.assertIn("THEN 'training-access'", inventory)

    def test_private_course_reads_require_the_reviewed_session_guard(self):
        inventory = (SOURCE / 'street_contract_preflight.sql').read_text()
        _, body, _ = (SOURCE / 'session_access_guard.sql').read_bytes().split(b'$session$')
        self.assertIn(hashlib.sha256(body).hexdigest(), inventory)
        self.assertIn("live.proname='has_live_session'", inventory)
        self.assertIn("pol.polname='read_own_courses'", inventory)
        self.assertIn("THEN 'course-access'", inventory)

    def test_default_acl_simulation_is_scoped_to_the_disposable_savepoint(self):
        before, inside = self.sql.split('SAVEPOINT combined_fixture;', 1)
        inside, after = inside.split('ROLLBACK TO SAVEPOINT combined_fixture;', 1)
        self.assertIn('FROM pg_default_acl', before)
        self.assertIn('FROM pg_default_acl', after)
        self.assertIn('IS DISTINCT FROM (SELECT defaults_before FROM combined_catalog)', after)
        setup, installed = inside.split('-- Combined probe: route_training_slots.sql', 1)
        defaults = 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public, runnit_private'
        for grant in ('EXECUTE ON FUNCTIONS', 'ALL ON TABLES'):
            self.assertIn(f'{defaults}\n GRANT {grant} TO anon, authenticated, service_role;', setup)
        for scope in (before, installed, after, BUILDER['partial_rehearsal'](SOURCE, commit=True)):
            self.assertNotIn(defaults, scope)
        for name in ('route_training_slots.sql', 'private_courses.sql', *MODULE['ORDER']):
            raw = (SOURCE / name).read_text()
            for revoke in re.findall(r'^REVOKE ALL ON [^;]+;', raw, re.M):
                with self.subTest(name=name, revoke=revoke):
                    self.assertRegex(revoke, r'\bservice_role\b')

    def test_negative_controls_cover_invocation_and_effective_access(self):
        inventory = (SOURCE / 'street_contract_preflight.sql').read_text()
        self.assertIn("pg_catalog.to_regrole('postgres')", inventory)
        self.assertNotIn('::regrole', inventory)
        self.assertIn("p.proisstrict OR p.provolatile<>'v'", inventory)
        self.assertIn("has_schema_privilege('authenticated',p.pronamespace,'USAGE')", inventory)
        negative = self.sql.split('SAVEPOINT incompatible_api;', 1)[1].split(
            'RELEASE SAVEPOINT incompatible_api;', 1)[0]
        delegation, calls, usage, end = negative.split('ROLLBACK TO SAVEPOINT incompatible_api;')
        self.assertIn('TO authenticated WITH GRANT OPTION;', delegation)
        self.assertIn('TO pg_monitor;', delegation)
        self.assertIn('ALTER FUNCTION runnit_private.rival_opponents(uuid) SECURITY DEFINER;', delegation)
        self.assertIn('ALTER FUNCTION public.rival_contacts(uuid,text,uuid,uuid) STRICT;', calls)
        self.assertIn('ALTER FUNCTION public.rival_messages(uuid,text,uuid,uuid,uuid,text,bigint) STABLE;', calls)
        self.assertIn('GRANT EXECUTE ON FUNCTION public.route_training_slot(uuid,text,uuid,integer) TO service_role;', calls)
        self.assertIn('"rival_contacts":"incompatible"', calls)
        self.assertIn('"rival_messages":"incompatible"', calls)
        self.assertIn('"route_training_slot":"unexpected-grants"', calls)
        self.assertIn('REVOKE USAGE ON SCHEMA public FROM PUBLIC, authenticated;', usage)
        self.assertIn("WHERE value='unexpected-grants')<>16", usage)
        self.assertFalse(end.strip())

    def test_street_inventory_pins_final_public_bodies_and_moved_delegates(self):
        # Later reporting candidates move the original implementations into
        # runnit_private and put permission checks at the public entry points.
        bodies = {}
        for name in ('route_training_slots.sql', 'private_courses.sql', *MODULE['ORDER']):
            source = (SOURCE / name).read_bytes()
            for match in re.finditer(rb'CREATE FUNCTION public\.(\w+)\((.*?)\bAS\s+(\$\w*\$)(.*?)\3', source, re.S):
                function, header, _, body = match.groups()
                language = b'sql' if function == b'rival_reporting_available' else b'plpgsql'
                self.assertIn(b'LANGUAGE ' + language + b' ', header)
                bodies.setdefault(function.decode(), []).append(hashlib.sha256(body).hexdigest())
        self.assertEqual(len(bodies), 16)
        self.assertEqual({name for name, versions in bodies.items() if len(versions)>1},
                         {'rival_messages', 'rival_crews'})
        inventory = (SOURCE / 'street_contract_preflight.sql').read_text()
        for name, versions in bodies.items():
            with self.subTest(function=name):
                self.assertLessEqual(len(versions), 2)
                row = inventory.split("  ('" + name + "',", 1)[1].split('\n  (', 1)[0].split('\n), training_helpers', 1)[0]
                self.assertEqual(re.findall(r"'([0-9a-f]{64})'", row), versions[::-1])

    def test_contact_inventory_pins_the_current_sprint_selector(self):
        _, body, _ = (SOURCE / 'rival_contacts.sql').read_bytes().split(b'$opponents$')
        self.assertIn(b'd.target_distance_m IN (50,60,100)', body)
        self.assertNotRegex(body, rb'\b75\b')
        check = (SOURCE / 'street_contract_preflight.sql').read_text()
        self.assertIn(hashlib.sha256(body).hexdigest(), check)
        self.assertIn("o.proname='rival_opponents'", check)
        self.assertIn("a.is_grantable", check)

    def test_exact_candidate_sources_in_order(self):
        # Optional receipts are exercised separately by the crew chat fixture.
        candidates = {file.name for file in SOURCE.glob('rival_*.sql')} | {'shared_courses.sql'}
        self.assertEqual(set(MODULE['ORDER']) | {'rival_chat_receipts.sql'}, candidates)
        self.assertEqual(re.findall(r'^-- Combined probe: (.+)$', self.sql, re.M), list(SOURCES))
        for name in SOURCES:
            raw = (SOURCE / name).read_text(encoding='utf-8').strip()
            self.assertEqual(self.sql.count(f'-- Combined probe: {name}\n{raw}\n'), 1)
        setup, installed = self.sql.split('SAVEPOINT combined_upgrade;', 1)
        self.assertIn('CREATE TEMP TABLE rematch_before', setup)
        self.assertIn('CREATE TABLE runnit_private.rival_contacts', installed)
        self.assertIn('SAVEPOINT combined_match;', installed)

    def test_optional_chat_receipts_are_scoped_to_the_crew_fixture(self):
        self.assertNotIn('rival_chat_receipts.sql', MODULE['ORDER'])
        crew = (SOURCE / 'test_rival_crew_messages.sql').read_text()
        self.assertIn(r'\ir test_rival_chat_receipts.sql', crew.splitlines())
        fixture = (SOURCE / 'test_rival_chat_receipts.sql').read_text()
        _, scope = fixture.split('SAVEPOINT receipt_fixture;')
        install, _ = scope.split('ROLLBACK TO receipt_fixture;')
        self.assertIn(r'\ir rival_chat_receipts.sql', install.splitlines())

    def test_reject_transaction_boundaries_and_psql_in_every_input(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in SOURCES:
                shutil.copyfile(SOURCE / name, root / name)
            for name in SOURCES:
                for command in ('COMMIT;', r'\ir unexpected.sql'):
                    with self.subTest(name=name, command=command):
                        with (root / name).open('a', encoding='utf-8') as file:
                            file.write('\n' + command + '\n')
                        with self.assertRaisesRegex(ValueError, re.escape(name)):
                            MODULE['generate'](root, BUILDER['read_candidate'])
                        shutil.copyfile(SOURCE / name, root / name)

    def test_disposable_schema_guards_and_savepoint_lifetimes(self):
        guard, rest = self.sql.split('SAVEPOINT combined_fixture;', 1)
        for token in ('runnit_schema_test', 'postgres', 'runnit_rehearsal_fixture',
                      'partial-beta@example.invalid', 'pg_temp.partial_rows_before'):
            self.assertIn(token, guard)
        self.assertNotRegex(self.sql, r'(?im)^\s*(BEGIN|ROLLBACK|COMMIT|END TRANSACTION)\s*;')
        self.assertEqual(re.findall(r'^\\(\w+)', self.sql, re.M), ['echo', 'ir', 'ir', 'echo'])
        stack = []
        for op, name in re.findall(r'^(ROLLBACK TO |RELEASE |)SAVEPOINT (\w+);', self.sql, re.M):
            if not op:
                self.assertNotIn(name, stack)
                stack.append(name)
            else:
                self.assertIn(name, stack)
                stack = stack[:stack.index(name) + int(op == 'ROLLBACK TO ')]
        self.assertEqual(stack, [])
        restored = rest.split('ROLLBACK TO SAVEPOINT combined_upgrade;')[1]
        self.assertIn('FROM rematch_before', restored)
        clean = restored.split('ROLLBACK TO SAVEPOINT combined_fixture;')[1]
        self.assertIn('FROM partial_rows_before', clean)
        self.assertIn('FROM combined_catalog', clean)

    def test_every_installed_public_rpc_is_exercised(self):
        install, checks = self.sql.split('SAVEPOINT combined_match;', 1)
        rpc = r'public\.((?:report_)?rival_\w+)\('
        declared = set(re.findall('CREATE FUNCTION ' + rpc, install))
        self.assertEqual(len(declared), 12)
        self.assertEqual(set(re.findall(rpc, checks)), declared)
        self.assertIn("public.rival_inbox(a,'seen'", checks)
        self.assertIn('ROLLBACK TO SAVEPOINT combined_match;', checks)
        erased = checks.split('SAVEPOINT combined_erasure;', 1)[1]
        self.assertIn("email='rematch-beta@example.invalid'", erased)
        self.assertIn('target_distance_m=75 AND time_ms=12340', erased)
        self.assertIn("evidence->'slots'", erased)

    def test_installed_security_and_surviving_observations(self):
        scope = self.sql.split('SAVEPOINT combined_upgrade;')[1].split('SAVEPOINT combined_match;')[0]
        self.assertIn(r'\ir verify_installed_acl.sql', scope)
        self.assertIn(r'\ir verify_installed_session_policies.sql', scope)
        self.assertIn("p.proowner<>'postgres'::regrole", scope)
        erased = self.sql.split('SAVEPOINT combined_erasure;')[1].split('ROLLBACK TO SAVEPOINT combined_erasure;')[0]
        self.assertIn("b.evidence->'results'", erased)
        self.assertIn('FROM public.archived_personal_duel_times)<>3', erased)
        self.assertIn("b.evidence->'duels'", erased)
        self.assertIn("d->>'id'=r->>'duel_id'", erased)
        self.assertIn("t.target_distance_m=(d->>'target_distance_m')::integer", erased)
        self.assertIn("FROM partial_rows_before) @> jsonb_build_array(to_jsonb(t))", erased)
        self.assertIn("IS DISTINCT FROM ARRAY[50,75]", erased)
        for key in ('created_at', 'time_ms', 'steps_count', 'distance_m'):
            self.assertIn(f"(r->>'{key}')", erased)

    def test_course_link_is_retired_only_after_synthetic_peer_erasure(self):
        self.assertIn('ALTER FUNCTION public.shared_courses(text,uuid,uuid) STRICT;', self.sql)
        self.assertIn('"shared_courses":"incompatible"', self.sql)
        social, erased = self.sql.split('SAVEPOINT combined_erasure;', 1)
        self.assertIn("public.shared_courses('publish',link_id,course_id)", social)
        self.assertIn("public.shared_courses('get',link_id)", social)
        self.assertEqual(social.count('Combined stop left course visible'), 3)
        self.assertEqual(social.count('FROM runnit_private.shared_courses)<>1'), 3)
        self.assertIn("public.shared_courses('report',current_setting('test.shared_link')::uuid)", erased)
        reported, removed = erased.split('DELETE FROM auth.users WHERE', 1)
        self.assertIn('JOIN runnit_private.shared_courses s USING(owner_id,course_id)', reported)
        self.assertIn('k.owner_id=s.owner_id AND k.digest=sha256(uuid_send(s.id))', reported)
        self.assertIn('FROM runnit_private.shared_course_keys WHERE owner_id IS NULL', removed)
        self.assertIn('EXISTS(SELECT FROM runnit_private.shared_course_reports)', erased)
        self.assertIn("to_regprocedure('public.shared_courses(text,uuid,uuid)') IS NOT NULL", erased)

    def test_each_report_restores_the_same_pre_stop_state(self):
        for table, body, retention in [('rival_reports', 'Direct only', 24),
                                       ('rival_crew_reports', 'Synthetic Crew', 48),
                                       ('rival_crew_message_reports', 'Group only', 72)]:
            case = self.sql.split(f'\nSAVEPOINT check_{table};')[1].split(
                f'ROLLBACK TO SAVEPOINT check_{table};')[0]
            self.assertEqual(case.count('public.report_rival_'), 1)
            self.assertIn(f"FROM runnit_private.{table} WHERE evidence='{body}'", case)
            self.assertIn(f"expires_at-reported_at=interval '{retention} hours'", case)
            self.assertIn('FROM rematch_before', case)
            for child in ('messages', 'inbox_seen', 'duel_plans', 'crew_guests'):
                self.assertIn(f'EXISTS(SELECT FROM runnit_private.rival_{child})', case)


if __name__ == '__main__':
    unittest.main()
