"""Offline checks for transaction boundaries in both legacy upgrade outputs."""
from hashlib import sha256
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('sprint', Path(__file__).with_name('build-sprint-slot-upgrade.py'))
sprint = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sprint)


class SprintTransactionTest(unittest.TestCase):
    def test_only_local_settings_precede_one_guarded_statement(self):
        for fixture in (False, True):
            with self.subTest(fixture=fixture):
                sql = sprint.upgrade(fixture=fixture)
                before, body, after = sql.split('$sprint$')
                self.assertEqual([line for line in before.splitlines() if not line.startswith('--')], [
                    "SET LOCAL lock_timeout='5s';",
                    "SET LOCAL statement_timeout='60s';",
                    "SELECT pg_catalog.set_config('runnit.sprint_upgrade_xid',pg_catalog.pg_current_xact_id()::text,true);",
                    'DO ',
                ])
                self.assertEqual(after, ';\n')
                self.assertNotRegex(body, r'(?im)^\s*(?:BEGIN|COMMIT|ROLLBACK|END TRANSACTION|SAVEPOINT)\b[^\n]*;')
                order = ["current_setting('runnit.sprint_upgrade_xid',true)", 'IS DISTINCT FROM pg_catalog.pg_current_xact_id()',
                         "ERRCODE='25P01'", 'LOCK TABLE', 'Installed session policy mismatch',
                         'Unexpected sprint RPC or grants', 'EXECUTE replace(ddl,src,changed)',
                         'ALTER TABLE', 'CREATE POLICY', 'GRANT EXECUTE ON FUNCTION public.ready_for_duel']
                if fixture:
                    order.insert(3, 'Disposable sprint fixture required')
                else:
                    self.assertNotIn('runnit_rehearsal_fixture', body)
                positions = [body.index(text) for text in order]
                self.assertEqual(positions, sorted(positions))

    def test_capability_is_created_last_and_visible_only_with_the_upgrade(self):
        signature = 'public.runnit_sprint_capability()'
        value = "SELECT 'runnit/sprint-60-v1'::text"
        transition = (sprint.SOURCE / 'sprint_transition_preflight.sql').read_text()
        self.assertIn(f"('capability','{signature}',false,true,true,'{sha256(value.encode()).hexdigest()}')", transition)
        for fixture in (False, True):
            sql = sprint.upgrade(fixture=fixture)
            guard, body, final = sql.split('$capability$')
            self.assertEqual(body, value)
            self.assertNotIn(f'CREATE OR REPLACE FUNCTION {signature}', sql)
            self.assertEqual(sql.count(f'CREATE FUNCTION {signature}'), 1)
            self.assertLess(guard.index("proname='runnit_sprint_capability'"), guard.index('EXECUTE replace'))
            self.assertLess(guard.index('REVOKE DELETE ON TABLE public.duels FROM authenticated;'),
                            guard.index(f'CREATE FUNCTION {signature}'))
            self.assertNotIn('DELETE FROM public.duels', guard)
            self.assertLess(guard.index('GRANT EXECUTE ON FUNCTION public.ready_for_duel'),
                            guard.index(f'CREATE FUNCTION {signature}'))
            self.assertTrue(guard.endswith(f"CREATE FUNCTION {signature} RETURNS text\n"
                                          " LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'pg_catalog'\n AS "))
            self.assertTrue(final.startswith(f";\n REVOKE ALL ON FUNCTION {signature} FROM PUBLIC, anon, authenticated, service_role;\n"
                                             f" GRANT EXECUTE ON FUNCTION {signature} TO anon, authenticated;"))
            self.assertIn("a.grantee NOT IN ('anon'::regrole,'authenticated'::regrole) OR a.is_grantable", final)
            self.assertNotRegex(final, r'(?i)\b(?:CREATE|ALTER|DROP)\b')
        fixture = (sprint.SOURCE / 'test_upgrade_sprint_slots.sql').read_text()
        before, rest = fixture.split('\nSAVEPOINT before_upgrade;')
        during, after = rest.split('ROLLBACK TO SAVEPOINT before_upgrade;')
        for part in (before, after):
            self.assertIn("EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace "
                          "AND proname='runnit_sprint_capability')", part)
        self.assertIn('CREATE FUNCTION public.runnit_sprint_capability(integer)', before)
        self.assertIn(f'REVOKE EXECUTE ON FUNCTION {signature} FROM anon;', during)
        reconnect = (sprint.SOURCE / 'test_sprint_reconnect.sql').read_text()
        for role in ('anon', 'authenticated'):
            section = reconnect.split(f'SET LOCAL ROLE {role};')[1].split('END\n')[0]
            self.assertIn(f"{signature} IS DISTINCT FROM 'runnit/sprint-60-v1'", section)

    def test_restore_and_upgrade_use_the_same_isolated_seed(self):
        seed = 'test_seed_951.sql'
        for caller in ('test_upgrade_sprint_slots.sql', 'test_sprint_restore.sh'):
            self.assertEqual((sprint.SOURCE / caller).read_text().count(r'\ir ' + seed), 1)
        baseline = sprint.upgrade()
        synthetic = sprint.upgrade(fixture=True)
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)
            for name in ('session_access_guard.sql', 'sprint_transition_preflight.sql', 'verify_installed_session_policies.sql', seed):
                (source / name).write_bytes((sprint.SOURCE / name).read_bytes())
            with patch.object(sprint, 'SOURCE', source):
                body = (source / seed).read_text()
                (source / seed).write_text(body.replace('$submit_duel_result$\nDECLARE', '$submit_duel_result$\n DECLARE'))
                self.assertNotEqual(sprint.upgrade(fixture=True), synthetic)
                self.assertEqual(sprint.upgrade(), baseline)
                (source / seed).unlink()
                self.assertEqual(sprint.upgrade(), baseline)
                with self.assertRaises(FileNotFoundError):
                    sprint.upgrade(fixture=True)

    def test_pinned_finish_edits_bracket_the_private_retry(self):
        for fixture, filename in ((False, 'test_sprint_inline_951.sql'), (True, 'test_seed_951.sql')):
            with self.subTest(fixture=fixture):
                _, original, _ = (sprint.SOURCE / filename).read_text().split('$submit_duel_result$')
                changed = sprint.patched_finish(original)
                digest = sha256(changed.encode()).hexdigest()
                self.assertEqual(digest == sprint.FINISH_POST, not fixture)
                sql = sprint.upgrade(fixture=fixture)
                guard = sql.split(f"IF entry.signature='{sprint.FINISH}' THEN")[1].split('EXECUTE replace')[0]
                self.assertIn(f"sha256(convert_to(changed,'UTF8')),'hex') IS DISTINCT FROM '{digest}'", guard)
                self.assertNotIn(original, sql)
                for anchor, edit in sprint.FINISH_EDITS:
                    old, new = '$anchor$' + anchor + '$anchor$', '$patch$' + edit + '$patch$'
                    self.assertEqual(guard.count(f'cardinality(string_to_array(changed,{old}))<>2'), 1)
                    self.assertEqual(guard.count(f'changed:=replace(changed,{old},{new})'), 1)
                    for broken in ('', anchor * 2):
                        with self.assertRaisesRegex(ValueError, 'finish anchors'):
                            sprint.patched_finish(original.replace(anchor, broken))
                with self.assertRaisesRegex(ValueError, 'finish anchors'):
                    sprint.patched_finish(original.replace(sprint.ACTOR, '') + sprint.ACTOR)
                sequence = ('has_live_session()', 'FOR UPDATE;', 'Not a duel participant',
                            'FOR KEY SHARE NOWAIT;', 's.user_id = v_actor', 'FOR SHARE NOWAIT;',
                            'v_session_end <= clock_timestamp()', sprint.RETRY,
                            'v_duel.target_distance_m = 60 AND NOT runnit_session_private.supports_sprint_60()',
                            "v_duel.start_at <= clock_timestamp() - interval '4 hours'", '(50,60,100)')
                positions = [changed.index(part) for part in sequence]
                self.assertEqual(positions, sorted(positions))
                if not fixture:
                    self.assertIn('v_duel.start_at > statement_timestamp()', changed)
                    self.assertIn('statement_timestamp() - v_duel.start_at', changed)

    def test_single_distance_lists_do_not_imply_guest_access(self):
        seed = (sprint.SOURCE / 'test_seed_951.sql').read_text()
        fixture = (sprint.SOURCE / 'test_upgrade_sprint_slots.sql').read_text()
        singles = {signature.split('(')[0]: signature
                   for signature, _, count in sprint.CONTRACT if count == 1}
        self.assertEqual(set(singles), {'public.submit_duel_result', 'public.list_beta_runnit_elo',
                                       'public.list_beta_runnit_regional_elo'})
        for name, signature in singles.items():
            with self.subTest(signature=signature):
                _, body, _ = seed.split('$' + name.split('.')[1] + '$')
                self.assertEqual(body.count('(50,75,100)'), 1)
                self.assertNotIn('(50, 75, 100)', body)
                self.assertIn(f"SELECT pg_temp.expect_sprint_acl_refusal('{signature}');", fixture)
                if name == 'public.submit_duel_result':
                    self.assertIn(f'GRANT EXECUTE ON FUNCTION {signature} TO anon;', fixture)
                else:
                    self.assertIn(f'REVOKE EXECUTE ON FUNCTION {signature} FROM anon;', fixture)
        for output in (sprint.upgrade(), sprint.upgrade(fixture=True)):
            self.assertIn("has_function_privilege('anon',fn,'EXECUTE') IS DISTINCT FROM "
                          "starts_with(entry.signature,'public.list_beta_')", output)
            self.assertNotIn('expect_sprint_acl_refusal', output)

    def test_readers_and_new_finishes_exclude_retired_distance(self):
        readers = [(signature, count) for signature, _, count in sprint.CONTRACT
                   if count and signature != sprint.FINISH]
        self.assertEqual(len(readers), 5)
        for fixture in (False, True):
            sql = sprint.upgrade(fixture=fixture)
            self.assertEqual(sql.count("changed:=replace(replace(src,'(50, 75, 100)','(50, 60, 100)'),'(50,75,100)','(50,60,100)')"), 1)
            self.assertNotIn("replace(src,'(50,75,100)','(50,60,75,100)')", sql)
            file = 'test_seed_951.sql' if fixture else 'test_sprint_inline_951.sql'
            source = (sprint.SOURCE / file).read_text()
            for signature, count in readers:
                with self.subTest(fixture=fixture, signature=signature):
                    self.assertTrue(signature.startswith('public.list_beta_'))
                    tag = '$' + signature.split('(')[0].split('.')[1] + '$'
                    before = source.split(tag)[1]
                    after = before.replace('(50, 75, 100)', '(50, 60, 100)').replace('(50,75,100)', '(50,60,100)')
                    self.assertNotIn('75', after)
                    self.assertEqual(after.replace(' ', '').count('(50,60,100)'), count)
                    if not fixture:
                        self.assertEqual(after.count('d.target_distance_m IN (50,60,100)'), 1)

    def test_storage_time_stays_server_owned_before_advertising_support(self):
        transition = (sprint.SOURCE / 'sprint_transition_preflight.sql').read_text()
        contract = sprint.section(transition, '-- Training write contract.', '-- End training write contract.')
        self.assertIn('sprint_writes AND (SELECT training_writes FROM training_acl)', transition)
        self.assertIn("attname='created_at'", contract)
        self.assertIn("'INSERT WITH GRANT OPTION'", contract)
        for fixture in (False, True):
            sql = sprint.upgrade(fixture=fixture)
            narrow = 'REVOKE INSERT ON TABLE public.ghost_run_sessions FROM authenticated;'
            before, checks = sql.split(narrow)
            self.assertIn("IF has_table_privilege('authenticated','public.ghost_run_sessions','INSERT') THEN", before)
            grants, after = checks.split(contract)
            self.assertNotIn('created_at', grants)
            self.assertIn('GRANT INSERT (max_accel_mps2)', grants)
            self.assertLess(after.index('Unexpected training write privileges'),
                            after.index('CREATE FUNCTION public.runnit_sprint_capability()'))

    def test_source_cannot_end_the_guard_early(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)
            for name in ('session_access_guard.sql', 'sprint_transition_preflight.sql', 'verify_installed_session_policies.sql'):
                (source / name).write_bytes((sprint.SOURCE / name).read_bytes())
            with patch.object(sprint, 'SOURCE', source):
                guard = source / 'session_access_guard.sql'
                original = guard.read_text()
                for unexpected in ('-- $sprint$;', 'COMMIT;', r'\quit'):
                    with self.subTest(unexpected=unexpected):
                        guard.write_text(original.replace('ALTER TABLE public.ghost_run_sessions',
                                                         unexpected + '\nALTER TABLE public.ghost_run_sessions'))
                        with self.assertRaises(ValueError):
                            sprint.upgrade()
                guard.write_text(original)
                with (source / 'verify_installed_session_policies.sql').open('a') as output:
                    output.write('SELECT true;\n')
                with self.assertRaisesRegex(ValueError, 'transaction boundary'):
                    sprint.upgrade()


if __name__ == '__main__':
    unittest.main()
