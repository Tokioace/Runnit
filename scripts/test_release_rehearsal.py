"""Offline tests for the actual disposable SQL bundle generator and verifier."""
import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location(
    "rehearsal", Path(__file__).with_name("build-release-rehearsal.py")
)
rehearsal = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rehearsal)


class RehearsalVerificationTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.source = root / "source"
        self.source.mkdir()
        (self.source / "release_preflight.sql").write_text("SELECT true AS preflight_pass;\n")
        for name in rehearsal.ORDER:
            (self.source / name).write_text("SELECT 1;\n")
        self.bundle = root / "bundle"
        rehearsal.generate(self.source, self.bundle)

    def verify(self):
        rehearsal.verify(self.source, self.bundle)

    def test_original_bundle_matches(self):
        self.verify()

    def test_modified_sql_fails(self):
        with (self.bundle / "rehearse-install.sql").open("a") as file:
            file.write("-- modified\n")
        with self.assertRaisesRegex(ValueError, "differs from reviewed source"):
            self.verify()

    def test_modified_manifest_fails(self):
        (self.bundle / "manifest.json").write_text("{}")
        with self.assertRaisesRegex(ValueError, "differs from reviewed source"):
            self.verify()

    def test_source_changed_since_generation_fails(self):
        (self.source / rehearsal.ORDER[0]).write_text("SELECT 2;\n")
        with self.assertRaisesRegex(ValueError, "differs from reviewed source"):
            self.verify()

    def test_missing_and_unexpected_files_fail(self):
        (self.bundle / "unexpected.sql").write_text("SELECT 3;")
        with self.assertRaisesRegex(ValueError, "Unexpected or missing"):
            self.verify()
        (self.bundle / "unexpected.sql").unlink()
        (self.bundle / "rehearse-rollback.sql").unlink()
        with self.assertRaisesRegex(ValueError, "Unexpected or missing"):
            self.verify()

    def test_linked_artifact_fails_even_if_contents_match(self):
        original = self.bundle / "rehearse-install.sql"
        target = self.bundle.parent / "linked.sql"
        original.rename(target)
        original.symlink_to(target)
        with self.assertRaisesRegex(ValueError, "Invalid rehearsal bundle file"):
            self.verify()


class PartialBetaRehearsalTest(unittest.TestCase):
    def setUp(self):
        self.source = Path(__file__).resolve().parents[1] / "db/release-candidates"

    def test_existing_creation_is_not_repeated_and_guards_remain(self):
        sql = rehearsal.partial_rehearsal(self.source)
        self.assertEqual(sql, rehearsal.partial_rehearsal(self.source))
        setup, delta = sql.split("SAVEPOINT partial_delta;", 1)
        for name in ("account_deletion_requests", "archived_personal_duel_times",
                     "runner_ranking_regions"):
            self.assertIn("CREATE TABLE public." + name, setup)
            self.assertNotIn("CREATE TABLE public." + name, delta)
        self.assertEqual(sql.count("CREATE POLICY runnit_live_session ON public."), 9)
        self.assertNotIn("CREATE POLICY runnit_live_session", delta)
        self.assertIn("Disposable session-guarded CI fixture required", delta)
        self.assertEqual(delta.count("Disposable CI fixture required"), 2)
        self.assertIn("ROLLBACK TO SAVEPOINT partial_delta;", delta)
        self.assertIn("\nROLLBACK;\n", delta)
        self.assertNotIn("\nCOMMIT;\n", sql)
        self.assertIn(r"\ir verify_installed_acl.sql", delta)

    def test_committed_delta_is_identical_to_rollback_delta(self):
        rolled_back = rehearsal.partial_rehearsal(self.source)
        committed = rehearsal.partial_rehearsal(self.source, commit=True)
        self.assertEqual(committed, rehearsal.partial_rehearsal(self.source, commit=True))
        def delta(sql):
            return sql.split("SAVEPOINT partial_delta;", 1)[1].split(
                r"\ir partial_beta_assertions.sql", 1)[0]
        self.assertEqual(delta(rolled_back), delta(committed))
        setup, remainder = committed.split("SAVEPOINT partial_delta;", 1)
        self.assertIn("\nCOMMIT;\nBEGIN;\n", setup)
        self.assertIn("Committed partial baseline differs before delta", setup)
        self.assertIn("ACCESS EXCLUSIVE MODE", setup)
        self.assertIn("\nCOMMIT;\nBEGIN;\n", remainder)
        self.assertEqual(remainder.count(r"\ir partial_beta_assertions.sql"), 2)
        self.assertIn(r"\ir partial_beta_cleanup.sql", remainder)
        self.assertIn("[partial-beta-commit]", remainder)
        self.assertNotIn("ROLLBACK TO SAVEPOINT partial_delta", remainder)

    def test_boundary_drift_fails_closed(self):
        with self.assertRaisesRegex(ValueError, "source boundary changed"):
            rehearsal.split_candidate("SELECT 1;", "-- boundary")
        with self.assertRaisesRegex(ValueError, "source boundary changed"):
            rehearsal.split_candidate("SELECT 1;-- boundary\nSELECT 2;-- boundary", "-- boundary")
        with self.assertRaisesRegex(ValueError, "must follow a statement"):
            rehearsal.split_candidate("SELECT -- boundary\n1;", "-- boundary")


if __name__ == "__main__":
    unittest.main()
