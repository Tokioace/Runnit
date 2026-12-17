"""Offline checks for transaction boundaries in both legacy upgrade outputs."""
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

    def test_restore_and_upgrade_use_the_same_isolated_seed(self):
        seed = 'test_seed_951.sql'
        for caller in ('test_upgrade_sprint_slots.sql', 'test_sprint_restore.sh'):
            self.assertEqual((sprint.SOURCE / caller).read_text().count(r'\ir ' + seed), 1)
        baseline = sprint.upgrade()
        synthetic = sprint.upgrade(fixture=True)
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)
            for name in ('session_access_guard.sql', 'verify_installed_session_policies.sql', seed):
                (source / name).write_bytes((sprint.SOURCE / name).read_bytes())
            with patch.object(sprint, 'SOURCE', source):
                body = (source / seed).read_text()
                (source / seed).write_text(body.replace('$submit_duel_result$\nBEGIN', '$submit_duel_result$\n BEGIN'))
                self.assertNotEqual(sprint.upgrade(fixture=True), synthetic)
                self.assertEqual(sprint.upgrade(), baseline)
                (source / seed).unlink()
                self.assertEqual(sprint.upgrade(), baseline)
                with self.assertRaises(FileNotFoundError):
                    sprint.upgrade(fixture=True)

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

    def test_source_cannot_end_the_guard_early(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)
            for name in ('session_access_guard.sql', 'verify_installed_session_policies.sql'):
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
