"""Synthetic web asset copy regression tests; no iOS SDK needed."""
import importlib.util
import io
import json
import plistlib
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    "verify_ios_project", Path(__file__).resolve().parents[3] / "scripts/verify-ios-project.py"
)
verifier = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verifier)

WORKFLOW = {"GITHUB_ACTIONS": "true", "GITHUB_RUN_NUMBER": "1002", "GITHUB_SHA": "ab" * 20}


class NativeBridgeTest(unittest.TestCase):
    template = """class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func connect() {
        window?.rootViewController = CAPBridgeViewController()
    }
}
"""

    def setUp(self):
        self.scene = self.install(self.template)

    def install(self, template):
        folder = Path(__file__).resolve().parents[1]
        install_spec = importlib.util.spec_from_file_location(
            "install_ios_vault", folder.parents[1] / "scripts/install-ios-vault.py")
        installer = importlib.util.module_from_spec(install_spec)
        install_spec.loader.exec_module(installer)
        with tempfile.TemporaryDirectory() as temp:
            scene = Path(temp) / "SceneDelegate.swift"
            scene.write_text(template)
            installer.install(scene, folder / "RunnitSessionVault.swift", folder / "RunnitSensorProbe.swift",
                              folder / "RunnitSprintEstimator.swift")
            return scene.read_text()

    def test_installer_preserves_all_native_bridges(self):
        verifier.validate_bridge_scene(self.scene)

    def test_unknown_snapshot_lifecycle_requires_review(self):
        for conflict in ("sceneWillResignActive", "sceneDidBecomeActive", "sceneDidEnterBackground"):
            with self.assertRaisesRegex(ValueError, "Unexpected Capacitor"):
                self.install(self.template + f"extension SceneDelegate {{ func {conflict}(_ scene: UIScene) {{}} }}")
        for fragment in ("    var window: UIWindow?\n", "window?.rootViewController = CAPBridgeViewController()"):
            for replacement in ("", fragment * 2):
                with self.assertRaisesRegex(ValueError, "Unexpected Capacitor"):
                    self.install(self.template.replace(fragment, replacement))

    def test_missing_or_duplicate_snapshot_protection_is_rejected(self):
        for marker in ("private weak var runnitSnapshotCover: UILabel?", "func sceneWillResignActive(",
                       "func sceneDidBecomeActive(", "func sceneDidEnterBackground(",
                       "window.addSubview(cover)", "runnitSnapshotCover?.removeFromSuperview()"):
            for modified in (self.scene.replace(marker, ""), self.scene + marker):
                with self.assertRaisesRegex(AssertionError, "missing or duplicate"):
                    verifier.validate_bridge_scene(modified)

    @unittest.skipUnless(shutil.which("swiftc"), "Swift compiler required")
    def test_installed_switcher_callbacks_with_synthetic_windows(self):
        # Exercise the installed extension without an iOS SDK. Only UIKit can
        # verify real snapshot timing, visual opacity and system presentations.
        start = self.scene.index("extension SceneDelegate {")
        end = self.scene.index("enum RunnitInstallation {", start)
        harness = Path(__file__).with_name("snapshotWindows.swift").read_text()
        delegate = self.scene[:self.scene.index("    func connect()")] + "}\n"
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            source = path / "main.swift"
            source.write_text(harness.replace("// Installed delegate", delegate + self.scene[start:end]))
            subprocess.run(["swiftc", source, "-o", path / "check"], cwd=path, check=True)
            subprocess.run([path / "check"], cwd=path, check=True)

    def test_vault_checks_installation_before_resetting_the_service(self):
        self.assertIn("try RunnitInstallation.prepare(in: folder) {", self.scene)
        self.assertNotIn("!fm.fileExists(atPath: marker.path)", self.scene)
        self.assertEqual(self.scene.count("SecItemDelete(query() as CFDictionary)"), 1)

    @unittest.skipUnless(shutil.which("swiftc"), "Swift compiler required")
    def test_real_installation_marker_on_disk(self):
        # Compile the exact Foundation-only code from the installed scene.
        start = self.scene.index("enum RunnitInstallation {")
        end = self.scene.index("final class RunnitBridgeViewController:", start)
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            source = path / "main.swift"
            source.write_text("import Foundation\n" + self.scene[start:end] + """
let fm = FileManager.default
let parent = URL(fileURLWithPath: fm.currentDirectoryPath)
let folder = parent.appendingPathComponent("RunnitAuth")
let marker = folder.appendingPathComponent("installation-v1")
var resets = 0
func prepare() throws {
    try RunnitInstallation.prepare(in: folder) { resets += 1 }
}
func refuse() {
    let before = resets
    do { try prepare(); fatalError("accepted unknown installation") } catch {}
    precondition(resets == before)
}
refuse() // no readable parent
try fm.createDirectory(at: folder, withIntermediateDirectories: false)
do {
    try RunnitInstallation.prepare(in: folder) { throw CocoaError(.fileWriteNoPermission) }
    fatalError("failed Keychain reset accepted")
} catch {}
precondition(!fm.fileExists(atPath: marker.path))
try prepare()
let bytes = try Data(contentsOf: marker)
precondition(bytes == Data([1]) && resets == 1)
try prepare()
precondition(resets == 1)
for data in [Data(), Data([2]), Data([1,1])] {
    try data.write(to: marker)
    refuse()
}
try fm.removeItem(at: marker)
let other = parent.appendingPathComponent("other")
try fm.createSymbolicLink(at: marker, withDestinationURL: other)
refuse()
try Data([1]).write(to: other)
refuse()
try fm.removeItem(at: marker)
try fm.createDirectory(at: marker, withIntermediateDirectories: false)
refuse()
""")
            subprocess.run(["swiftc", source, "-o", path / "check"], cwd=path, check=True)
            subprocess.run([path / "check"], cwd=path, check=True)

    def test_installed_card_pins_stats_separately_from_training_and_duel_routes(self):
        card = self.scene.split("@objc(RunnitTimeCard)", 1)[1].split("@objc(RunnitSessionVault)", 1)[0]
        self.assertIn('let path = parts.percentEncodedPath', card)
        self.assertIn('if path == "/routes"', card)
        self.assertIn('parts.fragment == nil, let query = parts.percentEncodedQuery', card)
        self.assertIn('return path + "?" + query', card)
        self.assertIn('guard path == "/ghost-run" || path == "/map" || path == "/stats" else', card)
        for method, source in [('share', 'race'), ('shareStats', 'stats'), ('shareRoute', 'route')]:
            self.assertRegex(card, r'func '+method+r'\(_ call: CAPPluginCall\) \{\s+presentCard\(call, source: \.'+source+r'\)')
        self.assertRegex(card, r'let path = self.cardPath\(\),\s+\(path == "/stats"\) == \(source == \.stats\),')
        self.assertIn('path.hasPrefix("/routes?run=") == (source == .route)', card)
        self.assertEqual(card.count("self.cardPath()"), 3)
        self.assertNotIn('call.getString("path")', card)

    def test_missing_or_duplicate_haptics_plugin_is_rejected(self):
        for marker in ("registerPluginInstance(RunnitHaptics())",
                       "class RunnitHaptics: CAPPlugin, CAPBridgedPlugin"):
            for modified in (self.scene.replace(marker, ""), self.scene + marker):
                with self.assertRaisesRegex(AssertionError, "missing or duplicate"):
                    verifier.validate_bridge_scene(modified)

    def test_missing_or_duplicate_time_card_registration_is_rejected(self):
        registration = "registerPluginInstance(RunnitTimeCard())"
        for modified in (self.scene.replace(registration, ""), self.scene + registration):
            with self.assertRaisesRegex(AssertionError, "missing or duplicate"):
                verifier.validate_bridge_scene(modified)


class BundledAssetsTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.web = root / "www"
        self.bundled = root / "public"
        for tree in (self.web, self.bundled):
            (tree / "assets").mkdir(parents=True)
            (tree / "index.html").write_text("<html></html>")
            (tree / "assets/app.js").write_bytes(b"script")
            (tree / "assets/style.css").write_bytes(b"style")
            (tree / "assets/runner.png").write_bytes(b"image")

    def verify(self):
        verifier.validate_bundled_assets(self.web, self.bundled)

    def test_matching_assets_and_native_generated_support_file(self):
        (self.bundled / "capacitor.js").write_bytes(b"native")
        self.verify()

    def test_build_metadata_contains_only_workflow_identity(self):
        with patch.dict(verifier.os.environ, WORKFLOW):
            identity = verifier.workflow_identity()
        verifier.install_build_metadata(self.web, self.bundled, identity)
        expected = b'{"version":"1.1","build":"1002","commit":"' + b'ab' * 20 + b'"}'
        for folder in (self.web, self.bundled):
            self.assertEqual((folder / "runnit-ios-build.json").read_bytes(), expected)
            verifier.validate_build_metadata(folder, identity)
        with self.assertRaisesRegex(AssertionError, "preexisting"):
            verifier.install_build_metadata(self.web, self.bundled, identity)

    def test_local_preparation_must_not_claim_a_workflow_revision(self):
        with patch.dict(verifier.os.environ, {}, clear=True):
            identity = verifier.workflow_identity()
        self.assertIsNone(identity)
        verifier.install_build_metadata(self.web, self.bundled, identity)
        for folder in (self.web, self.bundled):
            self.assertFalse((folder / verifier.BUILD_METADATA).exists())
        (self.bundled / verifier.BUILD_METADATA).write_bytes(b"{}")
        with self.assertRaisesRegex(AssertionError, "unexpected local"):
            verifier.validate_build_metadata(self.bundled, identity)

    def test_reject_incomplete_or_invalid_workflow(self):
        for env in ({"GITHUB_ACTIONS": "true"}, {"GITHUB_RUN_NUMBER": "1002"}, {"GITHUB_SHA": "a" * 40},
                    {**WORKFLOW, "GITHUB_RUN_NUMBER": "951"}, {**WORKFLOW, "GITHUB_RUN_NUMBER": "01002"},
                    *({**WORKFLOW, "GITHUB_SHA": value} for value in ("", "b"*39, "C"*40, "a"*40+"\n"))):
            with self.subTest(env=env), patch.dict(verifier.os.environ, env, clear=True):
                with self.assertRaises(AssertionError):
                    verifier.workflow_identity()

    def test_existing_or_linked_second_target_rejected_before_first_write(self):
        target = self.bundled / verifier.BUILD_METADATA
        external = self.bundled.parent / "missing"
        with patch.dict(verifier.os.environ, WORKFLOW):
            identity = verifier.workflow_identity()
        for link in (False, True):
            if link:
                target.symlink_to(external)
            else:
                target.write_bytes(b"existing")
            with self.assertRaisesRegex(AssertionError, "preexisting"):
                verifier.install_build_metadata(self.web, self.bundled, identity)
            self.assertFalse((self.web / verifier.BUILD_METADATA).exists())
            self.assertFalse(external.exists())
            target.unlink()

    def test_missing_nested_asset_fails(self):
        (self.bundled / "assets/style.css").unlink()
        with self.assertRaisesRegex(AssertionError, "missing bundled asset"):
            self.verify()

    def test_changed_binary_asset_fails(self):
        (self.bundled / "assets/runner.png").write_bytes(b"other")
        with self.assertRaisesRegex(AssertionError, "bundled asset mismatch"):
            self.verify()

    def test_changed_script_fails_even_when_html_is_unchanged(self):
        (self.bundled / "assets/app.js").write_bytes(b"changed")
        with self.assertRaisesRegex(AssertionError, "bundled asset mismatch"):
            self.verify()

    def test_source_and_destination_links_fail(self):
        for tree in (self.web, self.bundled):
            link = tree / "assets/linked.js"
            link.symlink_to(tree / "assets/app.js")
            with self.assertRaisesRegex(AssertionError, "linked web assets"):
                self.verify()
            link.unlink()

    def test_missing_entry_fails(self):
        (self.web / "index.html").unlink()
        with self.assertRaisesRegex(AssertionError, "missing web entry"):
            self.verify()


class SignedAccessTest(unittest.TestCase):
    def setUp(self):
        self.team = "TEAM000001"
        self.prefix = "OLDID00001"
        self.app_id = self.prefix + ".app.runnit.ios"
        self.info = {"CFBundleIdentifier": "app.runnit.ios"}
        self.ent = {"application-identifier": self.app_id, "com.apple.developer.team-identifier": self.team}
        self.allowed = {"application-identifier": self.app_id}
        self.profile = {"TeamIdentifier": [self.team], "ApplicationIdentifierPrefix": [self.prefix],
                        "Entitlements": self.allowed}

    def verify(self, **changes):
        args = dict(info=self.info, ent=self.ent, profile=self.profile, team=self.team, previous_app_id=self.app_id)
        verifier.verify_signed_access(**{**args, **changes})

    def reject(self, **changes):
        with self.assertRaises(ValueError) as failure:
            self.verify(**changes)
        for value in (self.prefix, self.team):
            self.assertNotIn(value, str(failure.exception))

    def test_implicit_default_group_and_distinct_historical_prefix(self):
        self.verify()
        self.ent["keychain-access-groups"] = []
        self.verify()

    def test_explicit_default_group_requires_profile_permission(self):
        self.ent["keychain-access-groups"] = [self.app_id]
        self.reject()
        for grant in ([self.app_id], [self.prefix + ".*", "com.apple.token"]):
            self.allowed["keychain-access-groups"] = grant
            self.verify()
        for grant in ([], self.app_id, ["*"], [self.team + ".*"], [self.prefix + ".app.*"], [self.app_id, 1]):
            self.allowed["keychain-access-groups"] = grant
            self.reject()

    def test_profile_wildcard_does_not_authorize_an_extra_signed_group(self):
        self.allowed["keychain-access-groups"] = [self.prefix + ".*"]
        other = self.prefix + ".other"
        for groups in (None, self.app_id, [other], [self.prefix + ".*"], [self.app_id, other],
                       [other, self.app_id], [self.app_id, self.app_id]):
            self.ent["keychain-access-groups"] = groups
            self.reject()

    def test_matching_new_signature_and_profile_cannot_replace_previous_app_id(self):
        changed = self.team + ".app.runnit.ios"
        self.ent["application-identifier"] = self.allowed["application-identifier"] = changed
        self.profile["ApplicationIdentifierPrefix"] = [self.team]
        self.reject()
        self.verify(previous_app_id=changed)

    def test_missing_or_malformed_previous_app_id_fails_even_if_repeated(self):
        for candidate in (None, "", self.app_id.lower(), self.app_id + "\n", self.app_id[1:],
                          "A" + self.app_id, self.app_id.replace(".app.", ".other.")):
            self.ent["application-identifier"] = self.allowed["application-identifier"] = candidate
            self.profile["ApplicationIdentifierPrefix"] = [candidate.split(".")[0] if candidate else ""]
            self.reject(previous_app_id=candidate)

    def test_bundle_team_profile_and_app_id_checks(self):
        self.reject(info={"CFBundleIdentifier": "app.other.ios"})
        self.reject(team="")
        for field in ("application-identifier", "com.apple.developer.team-identifier"):
            self.reject(ent={**self.ent, field: "other"})
        for key, bad in (("TeamIdentifier", [self.prefix]), ("TeamIdentifier", self.team),
                         ("ApplicationIdentifierPrefix", [self.team]), ("ApplicationIdentifierPrefix", self.prefix),
                         ("ApplicationIdentifierPrefix", [self.prefix, self.team]), ("Entitlements", {}),
                         ("Entitlements", {"application-identifier": self.prefix + ".*"})):
            self.reject(profile={**self.profile, key: bad})
        for key in ("info", "ent", "profile"):
            self.reject(**{key: None})

    def test_development_ad_hoc_and_enterprise_exports_rejected(self):
        self.ent["get-task-allow"] = self.allowed["get-task-allow"] = False
        self.verify()
        for bad in (True, 0, "false"):
            self.reject(ent={**self.ent, "get-task-allow": bad})
            self.reject(profile={**self.profile, "Entitlements": {**self.allowed, "get-task-allow": bad}})
        self.reject(profile={**self.profile, "ProvisionedDevices": ["test-device"]})
        self.reject(profile={**self.profile, "ProvisionsAllDevices": True})


class HistoricalExportTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.app = Path(temp.name) / "Original export.app"
        self.app.mkdir()
        self.team = "TEAM000001"
        self.app_id = "OLDID00001.app.runnit.ios"
        self.info = {"CFBundleIdentifier": "app.runnit.ios", "CFBundleShortVersionString": "1.0",
                     "CFBundleVersion": "951", "CFBundlePackageType": "APPL",
                     "CFBundleSupportedPlatforms": ["iPhoneOS"]}
        self.ent = {"application-identifier": self.app_id, "com.apple.developer.team-identifier": self.team,
                    "keychain-access-groups": [self.app_id]}
        self.now = datetime(2026, 12, 18, 12, 0)
        self.profile_format = plistlib.FMT_BINARY
        self.profile = {"Platform": ["iOS"], "TeamIdentifier": [self.team],
                        "CreationDate": self.now - timedelta(days=1), "ExpirationDate": self.now + timedelta(days=1),
                        "DeveloperCertificates": [b"abc"], "ApplicationIdentifierPrefix": ["OLDID00001"],
                        "Entitlements": {**self.ent, "keychain-access-groups": ["OLDID00001.*"],
                                         "beta-reports-active": True}}
        self.mobile = self.app / "embedded.mobileprovision"
        self.mobile.write_bytes(b"synthetic profile")
        self.write_info()
        self.fail_step = None
        self.tool_outputs = {}
        self.calls = []
        self.stdout = io.StringIO()
        for mock in (patch.object(verifier.sys, "platform", "darwin"),
                     patch.object(verifier, "_utc_now", return_value=self.now.replace(tzinfo=timezone.utc)),
                     patch.object(verifier.sys, "stdout", self.stdout),
                     patch.object(verifier.subprocess, "run", side_effect=self.tool)):
            mock.start()
            self.addCleanup(mock.stop)

    def write_info(self):
        (self.app / "Info.plist").write_bytes(plistlib.dumps(self.info, fmt=plistlib.FMT_BINARY))

    def tool(self, command, **options):
        self.calls.append(command)
        self.assertTrue(options["check"])
        self.assertEqual(options["stderr"], subprocess.DEVNULL)
        self.assertEqual(options["stdin"], subprocess.DEVNULL)
        self.assertEqual(options["stdout"], subprocess.PIPE)
        self.assertGreater(options["timeout"], 0)
        if self.fail_step == len(self.calls):
            raise subprocess.CalledProcessError(1, command, stderr=self.app_id.encode())
        output = b""
        if "--display" in command:
            # Recent codesign versions default to a human-readable description.
            output = (plistlib.dumps(self.ent) if "--xml" in command else
                      b"[Dict]\n\t[Key] application-identifier\n\t[Value]\n\t\t[String] " + self.app_id.encode())
        elif "cms" in command:
            output = plistlib.dumps(self.profile, fmt=self.profile_format)
        return subprocess.CompletedProcess(command, 0, self.tool_outputs.get(command[1], output))

    def cli(self, *extra):
        verifier.check_951_cli([str(self.app), self.team, *extra])

    def reject(self, *extra):
        with self.assertRaises(SystemExit) as failure:
            self.cli(*extra)
        self.assertNotIn(self.app_id, str(failure.exception))
        self.assertNotIn(self.team, str(failure.exception))
        self.assertEqual(self.stdout.getvalue(), "")

    def test_local_commands_pin_apple_distribution_team_and_profile_signer(self):
        self.cli()
        self.assertIn("1.0 (951)", self.stdout.getvalue())
        self.assertNotIn(self.app_id, self.stdout.getvalue())
        self.assertNotIn(self.team, self.stdout.getvalue())
        verify = ("/usr/bin/codesign", "--verify", "--strict", "--all-architectures")
        self.assertEqual(len(self.calls), 4)
        self.assertEqual(self.calls[0], (*verify, "--deep", str(self.app)))
        self.assertEqual(self.calls[1], ("/usr/bin/codesign", "--display", "--entitlements", "-", "--xml", str(self.app)))
        self.assertEqual(self.calls[2], ("/usr/bin/security", "cms", "-D", "-i", str(self.mobile)))
        self.assertEqual(self.calls[3][:-2], verify)
        self.assertEqual(self.calls[3][-1], str(self.app))
        requirement = self.calls[3][-2]
        self.assertTrue(requirement.startswith('-R=anchor apple generic and identifier "app.runnit.ios"'))
        for part in ('certificate 1[field.1.2.840.113635.100.6.2.1] exists',
                     'certificate leaf[field.1.2.840.113635.100.6.1.4] exists',
                     f'certificate leaf[subject.OU] = "{self.team}"',
                     f'entitlement[application-identifier] = "{self.app_id}"',
                     'certificate leaf = H"a9993e364706816aba3e25717850c26c9cd0d89d"'):
            self.assertIn(part, requirement)

    def candidate(self, *, signed_beta=True, **overrides):
        if signed_beta is None:
            self.ent.pop("beta-reports-active", None)
        else:
            self.ent["beta-reports-active"] = signed_beta
        self.info.update(CFBundleShortVersionString="1.1", CFBundleVersion="1002")
        self.write_info()
        env = {"UPLOAD_TESTFLIGHT": "true", "APPLE_TEAM_ID": self.team, "PREVIOUS_APP_ID": self.app_id}
        with patch.dict(verifier.os.environ, {**env, **overrides}, clear=True):
            verifier.verify_candidate_signature(self.app, "1002")

    def test_profile_authorization_cannot_replace_signed_testflight_entitlement(self):
        for upload in ("false", "true"):
            for value in (None, False, 1, "true"):
                with self.subTest(upload=upload, value=value):
                    with self.assertRaisesRegex(ValueError, "signed TestFlight entitlement"):
                        self.candidate(signed_beta=value, UPLOAD_TESTFLIGHT=upload)
        self.assertEqual(self.stdout.getvalue(), "")

    def test_candidate_rejects_unreadable_tool_output_without_disclosing_it(self):
        for action, source in (("--display", "signed entitlements"), ("cms", "distribution profile")):
            for damaged in (b"", b"[Dict]\n\t[String] " + self.app_id.encode(), plistlib.dumps([self.app_id])):
                with self.subTest(source=source), patch.dict(self.tool_outputs, {action: damaged}):
                    with self.assertRaises(ValueError) as failure:
                        self.candidate(UPLOAD_TESTFLIGHT="false")
                    self.assertEqual(str(failure.exception), "Invalid signing metadata in " + source)
        self.assertEqual(self.stdout.getvalue(), "")

    def test_candidate_accepts_creation_instant_but_rejects_expiration_instant(self):
        second = timedelta(seconds=1)
        for fmt in (plistlib.FMT_XML, plistlib.FMT_BINARY):
            with self.subTest(fmt=fmt):
                self.profile_format = fmt
                self.profile.update(CreationDate=self.now, ExpirationDate=self.now + second)
                self.candidate()
                for start, end in ((-1, 0), (-2, -1), (1, 2), (0, 0), (1, -1)):
                    self.profile.update(CreationDate=self.now + start * second, ExpirationDate=self.now + end * second)
                    with self.assertRaisesRegex(ValueError, "validity period"):
                        self.candidate()

    def test_candidate_rejects_missing_or_mistyped_dates_without_disclosure(self):
        for field in ("CreationDate", "ExpirationDate"):
            for value in (None, self.app_id, True, 0):
                with self.subTest(field=field, kind=type(value)), patch.dict(self.profile):
                    if value is None:
                        self.profile.pop(field)
                    else:
                        self.profile[field] = value
                    with self.assertRaisesRegex(ValueError, "valid dates") as failure:
                        self.candidate()
                    self.assertNotIn(self.app_id, str(failure.exception))
        self.assertEqual(self.stdout.getvalue(), "")

    def test_expired_profile_allowed_only_as_historical_evidence(self):
        self.profile["ExpirationDate"] = self.now - timedelta(seconds=1)
        self.cli()
        self.assertIn("1.0 (951)", self.stdout.getvalue())
        for previous in (self.app_id, ""):
            with self.assertRaisesRegex(ValueError, "validity period"):
                self.candidate(UPLOAD_TESTFLIGHT="false", PREVIOUS_APP_ID=previous)

    def test_candidate_requires_apple_distribution_signer_from_its_own_profile(self):
        self.profile["DeveloperCertificates"].append(b"second certificate")
        self.candidate()
        self.assertEqual(len(self.calls), 4)
        self.assertIn("--deep", self.calls[0])
        self.assertIn("--all-architectures", self.calls[-1])
        self.assertNotIn("--deep", self.calls[-1])
        requirement = self.calls[-1][-2]
        self.assertIn('certificate leaf = H"a9993e364706816aba3e25717850c26c9cd0d89d" or certificate leaf = H"', requirement)
        self.assertIn('entitlement[application-identifier] = "' + self.app_id + '"', requirement)
        self.assertEqual(self.stdout.getvalue(), "")

    def test_candidate_rejects_unrelated_or_incomplete_distribution_profiles(self):
        for source, field, value in (
                (self.profile, "Platform", ["macOS"]), (self.profile, "DeveloperCertificates", []),
                (self.profile, "DeveloperCertificates", [b"abc", b""]),
                (self.profile["Entitlements"], "beta-reports-active", False),
                (self.profile["Entitlements"], "com.apple.developer.team-identifier", "OTHER00001"),
                (self.info, "CFBundleSupportedPlatforms", ["iPhoneSimulator"]),
                (self.info, "CFBundlePackageType", "FMWK")):
            with self.subTest(field=field), patch.dict(source, {field: value}), self.assertRaises(ValueError):
                self.candidate()

    def test_candidate_fails_closed_when_signer_is_not_in_profile(self):
        self.fail_step = 4
        with self.assertRaisesRegex(ValueError, "signer and profile match failed") as failure:
            self.candidate()
        for private in (self.team, self.app_id, str(self.app), "certificate leaf"):
            self.assertNotIn(private, str(failure.exception))
        self.assertEqual(self.stdout.getvalue(), "")

    def test_candidate_upload_never_infers_historical_identifier(self):
        for env in ({"PREVIOUS_APP_ID": ""}, {"PREVIOUS_APP_ID": "ALTID00001.app.runnit.ios"},
                    {"UPLOAD_TESTFLIGHT": ""}, {"UPLOAD_TESTFLIGHT": "FALSE"},
                    {"PREVIOUS_APP_ID": "ALTID00001.app.runnit.ios", "UPLOAD_TESTFLIGHT": "false"}):
            with self.subTest(fields=list(env)), self.assertRaises(ValueError):
                self.candidate(**env)
        self.assertEqual(self.stdout.getvalue(), "")
        self.calls.clear()
        self.candidate(PREVIOUS_APP_ID="", UPLOAD_TESTFLIGHT="false")
        self.assertIn("Keychain continuity with 951 is unverified", self.stdout.getvalue())
        self.assertEqual(len(self.calls), 4)

    def test_only_explicit_output_discloses_the_confirmed_identifier(self):
        self.reject("--show")
        self.reject("--show-identifier", "extra")
        self.ent.pop("keychain-access-groups")
        self.cli("--show-identifier")
        self.assertEqual(self.stdout.getvalue(), self.app_id + "\n")

    def test_any_tool_failure_stops_before_disclosure(self):
        for step in range(1, 5):
            self.calls.clear()
            self.fail_step = step
            self.reject("--show-identifier")
            self.assertEqual(len(self.calls), step)

    def test_only_original_device_app_accepted(self):
        for field, value in (("CFBundleIdentifier", "other"), ("CFBundleVersion", "952"),
                             ("CFBundleVersion", 951), ("CFBundleShortVersionString", "1.1"),
                             ("CFBundleSupportedPlatforms", ["iPhoneSimulator"]), ("CFBundlePackageType", "FMWK")):
            with patch.dict(self.info, {field: value}):
                self.write_info()
                self.reject("--show-identifier")

    def test_reject_incompatible_profile_team_groups_or_distribution(self):
        for source, field, value in (
                (self.profile, "DeveloperCertificates", []), (self.profile, "DeveloperCertificates", ["abc"]),
                (self.profile, "Platform", ["macOS"]), (self.profile, "ProvisionedDevices", ["test"]),
                (self.profile["Entitlements"], "beta-reports-active", False),
                (self.profile["Entitlements"], "com.apple.developer.team-identifier", "OTHER00001"),
                (self.ent, "keychain-access-groups", [self.app_id, "OLDID00001.other"]),
                (self.ent, "com.apple.developer.team-identifier", "OTHER00001")):
            with patch.dict(source, {field: value}):
                self.reject("--show-identifier")

    def test_reject_untrusted_inputs_without_running_tools(self):
        with patch.object(verifier.sys, "platform", "linux"):
            self.reject()
        with patch.object(self, "team", "invalid"):
            self.reject()
        self.mobile.unlink()
        self.reject()
        self.mobile.symlink_to(self.app / "Info.plist")
        self.reject()
        self.assertEqual(self.calls, [])

    def test_malformed_plist_does_not_disclose_identifiers(self):
        for damaged in (b"<plist><dict>", self.app_id.encode(), plistlib.dumps([self.app_id])):
            (self.app / "Info.plist").write_bytes(damaged)
            self.reject("--show-identifier")


class CompiledAppTest(unittest.TestCase):
    def setUp(self):
        env = patch.dict(verifier.os.environ, {}, clear=True)
        env.start()
        self.addCleanup(env.stop)
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.web = root / "www"
        self.app = root / "App.app"
        for folder in (self.web, self.app / "public"):
            folder.mkdir(parents=True)
            (folder / "index.html").write_bytes(b"html")
            (folder / "app.js").write_bytes(b"script")
        self.manifest = {"CFBundleIdentifier": "app.runnit.ios",
                         "CFBundleShortVersionString": "1.1", "CFBundleVersion": "952",
                         "CFBundleExecutable": "App", "ITSAppUsesNonExemptEncryption": False, **verifier.PURPOSES}
        self.write_manifest()
        (self.app / "App").write_bytes(b"synthetic binary")
        (self.app / "App").chmod(0o755)
        self.privacy_source = root / verifier.PRIVACY_NAME
        self.privacy_source.write_bytes((Path(__file__).resolve().parents[1] / verifier.PRIVACY_NAME).read_bytes())
        (self.app / verifier.PRIVACY_NAME).write_bytes(self.privacy_source.read_bytes())
        self.source_config = root / "capacitor.config.json"
        self.generated_config = root / "generated" / "capacitor.config.json"
        self.prepared_public = self.generated_config.parent / "public"
        self.prepared_public.mkdir(parents=True)
        for folder in (self.prepared_public, self.app / "public"):
            (folder / "index.html").write_bytes(b"html")
            (folder / "app.js").write_bytes(b"script")
            (folder / "cordova.js").write_bytes(b"generated support")
        self.compiled_config = self.app / "capacitor.config.json"
        self.config = {"appId": "app.runnit.ios", "webDir": "www",
                       "server": {"hostname": "localhost", "iosScheme": "capacitor"},
                       "ios": {"webContentsDebuggingEnabled": False}, "loggingBehavior": "none"}
        self.source_config.write_text(json.dumps(self.config))
        for path in (self.generated_config, self.compiled_config):
            path.write_text(json.dumps({**self.config, "packageClassList": []}))

    def write_manifest(self):
        (self.app / "Info.plist").write_bytes(plistlib.dumps(self.manifest))

    def verify(self):
        verifier.validate_compiled_app(self.web, self.app, self.source_config, self.generated_config)

    def test_valid_compiled_app(self):
        self.verify()

    def test_portrait_requires_explicit_experiment(self):
        original = self.manifest.copy()
        verifier.configure_street_portrait(self.manifest, False)
        self.assertEqual(self.manifest, original)

    def test_portrait_must_survive_compilation(self):
        verifier.configure_street_portrait(self.manifest, True)
        (self.generated_config.parent / "Info.plist").write_bytes(plistlib.dumps(self.manifest))
        self.write_manifest()
        self.verify()
        for key in verifier.ORIENTATION_KEYS:
            with self.subTest(key=key):
                self.manifest[key].append("UIInterfaceOrientationLandscapeLeft")
                self.write_manifest()
                with self.assertRaisesRegex(AssertionError, "portrait-only"):
                    self.verify()
                self.manifest[key].pop()
        self.manifest.pop("UIRequiresFullScreen")
        self.write_manifest()
        with self.assertRaisesRegex(AssertionError, "full-screen"):
            self.verify()

    def test_prepared_version_keeps_identity_and_requires_both_configurations(self):
        settings = "MARKETING_VERSION = 1.0; CURRENT_PROJECT_VERSION = 1; PRODUCT_BUNDLE_IDENTIFIER = app.runnit.ios;"
        prepared = verifier.versioned_project(settings * 2, "1002")
        self.assertEqual(prepared.count("MARKETING_VERSION = 1.1;"), 2)
        self.assertEqual(prepared.count("CURRENT_PROJECT_VERSION = 1002;"), 2)
        self.assertEqual(prepared.count("PRODUCT_BUNDLE_IDENTIFIER = app.runnit.ios;"), 2)
        with patch.dict(verifier.os.environ, WORKFLOW):
            identity = verifier.workflow_identity()
        verifier.validate_project_version(prepared, identity)
        for setting in ("MARKETING_VERSION", "CURRENT_PROJECT_VERSION"):
            with self.assertRaisesRegex(AssertionError, "wrong Xcode"):
                verifier.validate_project_version(prepared.replace(setting, "OTHER", 1), identity)
        for unexpected in (settings, settings * 3, prepared):
            with self.assertRaisesRegex(AssertionError, "unexpected Xcode version"):
                verifier.versioned_project(unexpected, "1003")

    def test_reject_previous_marketing_version_and_previous_upload_number(self):
        self.manifest.update(CFBundleShortVersionString="1.0", CFBundleVersion="1002")
        self.write_manifest()
        with self.assertRaisesRegex(AssertionError, "signed marketing version differs"):
            verifier.signed_build_identity(self.app, "1002")
        for number in ("951", "950"):
            with self.assertRaisesRegex(AssertionError, "previous TestFlight upload"):
                verifier.signed_build_identity(self.app, number)

    def prepare_workflow(self):
        self.manifest.update(CFBundleShortVersionString="1.1", CFBundleVersion="1002")
        self.write_manifest()
        verifier.install_build_metadata(self.web, self.prepared_public, verifier.workflow_identity())
        (self.app / "public" / verifier.BUILD_METADATA).write_bytes((self.web / verifier.BUILD_METADATA).read_bytes())

    @patch.dict(verifier.os.environ, WORKFLOW)
    def test_signed_build_identity_matches_workflow(self):
        self.prepare_workflow()
        self.verify()
        self.assertEqual(verifier.signed_build_identity(self.app, "1002"),
                         {"bundleIdentifier": "app.runnit.ios", "version": "1.1", "build": "1002"})

    @patch.dict(verifier.os.environ, WORKFLOW)
    def test_same_tampering_in_all_asset_copies_cannot_override_workflow_identity(self):
        self.prepare_workflow()
        for folder in (self.web, self.prepared_public, self.app / "public"):
            path = folder / verifier.BUILD_METADATA
            path.write_bytes(path.read_bytes().replace(b'ab' * 20, b'ba' * 20))
        with self.assertRaisesRegex(AssertionError, "workflow build metadata"):
            self.verify()
        with self.assertRaisesRegex(AssertionError, "workflow build metadata"):
            verifier.signed_build_identity(self.app, "1002")

    @patch.dict(verifier.os.environ, WORKFLOW)
    def test_compiled_identity_must_match_even_on_simulator(self):
        self.prepare_workflow()
        for key, value in (("CFBundleVersion", "1003"), ("CFBundleShortVersionString", "1.0")):
            with patch.dict(self.manifest, {key: value}):
                self.write_manifest()
                with self.assertRaisesRegex(AssertionError, "compiled .* mismatch"):
                    self.verify()

    def test_signed_build_needs_matching_run_and_revision(self):
        self.verify()
        for env in ({}, WORKFLOW):
            with patch.dict(verifier.os.environ, env):
                with self.assertRaisesRegex(AssertionError, "matching workflow identity"):
                    verifier.signed_build_identity(self.app, "952")

    def test_signed_build_identity_rejects_mismatched_build(self):
        self.manifest.update(CFBundleShortVersionString="1.1", CFBundleVersion="1001")
        self.write_manifest()
        with self.assertRaisesRegex(AssertionError, "signed build number differs"):
            verifier.signed_build_identity(self.app, "1002")

    def test_signed_build_identity_rejects_invalid_versions(self):
        self.manifest["CFBundleVersion"] = "1002"
        for version in (None, "1.0\nInjected", "", 1, "1.0.0.1"):
            self.manifest["CFBundleShortVersionString"] = version if version is not None else ""
            self.write_manifest()
            with self.assertRaisesRegex(AssertionError, "invalid signed marketing version"):
                verifier.signed_build_identity(self.app, "1002")
        self.manifest["CFBundleShortVersionString"] = "1.1"
        self.write_manifest()
        for number in ("", "0", "001", "123\n", "-1"):
            with self.assertRaisesRegex(AssertionError, "invalid expected build number"):
                verifier.signed_build_identity(self.app, number)

    def test_export_compliance_requires_boolean_false(self):
        for value in (None, True, "false", 0):
            if value is None:
                self.manifest.pop("ITSAppUsesNonExemptEncryption", None)
            else:
                self.manifest["ITSAppUsesNonExemptEncryption"] = value
            self.write_manifest()
            with self.assertRaisesRegex(AssertionError, "export compliance declaration"):
                self.verify()

    def test_wrong_bundle_id(self):
        self.manifest["CFBundleIdentifier"] = "com.example.other"
        self.write_manifest()
        with self.assertRaisesRegex(AssertionError, "compiled bundle identifier mismatch"):
            self.verify()

    def test_missing_permission(self):
        del self.manifest["NSMotionUsageDescription"]
        self.write_manifest()
        with self.assertRaisesRegex(AssertionError, "compiled permission description mismatch"):
            self.verify()

    def test_unexpected_background_permission(self):
        self.manifest["UIBackgroundModes"] = ["location"]
        self.write_manifest()
        with self.assertRaisesRegex(AssertionError, "unexpected compiled background"):
            self.verify()

    def test_missing_executable(self):
        (self.app / "App").unlink()
        with self.assertRaisesRegex(AssertionError, "compiled executable missing"):
            self.verify()

    def test_non_executable_binary_fails(self):
        (self.app / "App").chmod(0o644)
        with self.assertRaisesRegex(AssertionError, "compiled executable permission"):
            self.verify()

    def test_linked_info_plist_fails(self):
        info = self.app / "Info.plist"
        external = self.app.parent / "external.plist"
        info.rename(external)
        info.symlink_to(external)
        with self.assertRaisesRegex(AssertionError, "compiled Info.plist missing or linked"):
            self.verify()

    def test_invalid_executable_path(self):
        self.manifest["CFBundleExecutable"] = "../outside"
        self.write_manifest()
        with self.assertRaisesRegex(AssertionError, "invalid compiled executable name"):
            self.verify()

    def test_corrupt_compiled_asset(self):
        (self.app / "public/app.js").write_bytes(b"corrupt")
        with self.assertRaisesRegex(AssertionError, "bundled asset mismatch"):
            self.verify()



    def test_missing_generated_support_file_in_compiled_app(self):
        (self.app / "public/cordova.js").unlink()
        with self.assertRaisesRegex(AssertionError, "missing bundled asset"):
            self.verify()

    def test_modified_generated_support_file_in_compiled_app(self):
        (self.app / "public/cordova.js").write_bytes(b"modified")
        with self.assertRaisesRegex(AssertionError, "bundled asset mismatch"):
            self.verify()

    def test_unexpected_compiled_script_fails(self):
        (self.app / "public/unexpected.js").write_bytes(b"unexpected")
        with self.assertRaisesRegex(AssertionError, "unexpected compiled bundled asset"):
            self.verify()

    def test_prepared_asset_must_match_web_source(self):
        (self.prepared_public / "app.js").write_bytes(b"modified")
        with self.assertRaisesRegex(AssertionError, "bundled asset mismatch"):
            self.verify()

    def test_remote_url_in_generated_config(self):
        self.generated_config.write_text(json.dumps({**self.config, "server": {"url": "https://example.invalid"}}))
        with self.assertRaisesRegex(AssertionError, "native Capacitor configuration mismatch"):
            self.verify()

    def test_debugging_enabled_only_in_compiled_config(self):
        self.compiled_config.write_text(json.dumps({**self.config, "ios": {"webContentsDebuggingEnabled": True}}))
        with self.assertRaisesRegex(AssertionError, "native Capacitor configuration mismatch"):
            self.verify()

    def test_changed_plugin_registration_in_compiled_config(self):
        self.compiled_config.write_text(json.dumps({**self.config, "packageClassList": ["UnexpectedPlugin"]}))
        with self.assertRaisesRegex(AssertionError, "compiled Capacitor configuration differs"):
            self.verify()

    def test_remote_url_in_source_and_native_copies(self):
        self.config["server"]["url"] = "https://example.invalid"
        for path in (self.source_config, self.generated_config, self.compiled_config):
            path.write_text(json.dumps(self.config))
        with self.assertRaisesRegex(AssertionError, "unexpected native server configuration"):
            self.verify()

    def test_missing_compiled_config(self):
        self.compiled_config.unlink()
        with self.assertRaisesRegex(AssertionError, "missing or linked Capacitor config"):
            self.verify()

    def test_duplicate_native_config_key(self):
        self.compiled_config.write_text('{"server": {}, "server": {}}')
        with self.assertRaisesRegex(AssertionError, "duplicate Capacitor config key"):
            self.verify()

    def test_config_serialization_order_is_not_significant(self):
        self.compiled_config.write_text(json.dumps({"packageClassList": [], **self.config}, sort_keys=True, indent=2))
        self.verify()


    def test_missing_compiled_privacy_manifest(self):
        (self.app / verifier.PRIVACY_NAME).unlink()
        with self.assertRaisesRegex(AssertionError, "missing or linked preview privacy manifest"):
            self.verify()

    def test_wrong_compiled_privacy_reason(self):
        (self.app / verifier.PRIVACY_NAME).write_bytes(plistlib.dumps({"NSPrivacyAccessedAPITypes": []}))
        with self.assertRaisesRegex(AssertionError, "unexpected preview privacy declarations"):
            self.verify()


class PrivacyRegistrationTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.source = Path(__file__).resolve().parents[1] / verifier.PRIVACY_NAME
        self.target = root / verifier.PRIVACY_NAME
        self.project = root / "project.pbxproj"
        self.template = "\n".join([
            "/* Begin PBXBuildFile section */",
            "/* Begin PBXFileReference section */",
            "\t\t\t\t504EC3131FED79650016851F /* Info.plist */,",
            "\t\t\t\t50379B232058CBB4000EE86E /* capacitor.config.json in Resources */,",
        ])
        self.project.write_text(self.template)

    def test_manifest_registered_and_verified(self):
        verifier.install_preview_privacy(self.source, self.target, self.project)
        verifier.validate_preview_privacy(self.source, self.target, self.project)
        self.assertEqual(self.target.read_bytes(), self.source.read_bytes())
        with self.assertRaisesRegex(AssertionError, "already installed"):
            verifier.install_preview_privacy(self.source, self.target, self.project)

    def test_unknown_template_does_not_install(self):
        self.project.write_text("unknown template")
        with self.assertRaisesRegex(AssertionError, "unknown Xcode resource template"):
            verifier.install_preview_privacy(self.source, self.target, self.project)
        self.assertFalse(self.target.exists())
        self.assertEqual(self.project.read_text(), "unknown template")

    def test_missing_resource_registration_fails(self):
        verifier.install_preview_privacy(self.source, self.target, self.project)
        self.project.write_text(self.template)
        with self.assertRaisesRegex(AssertionError, "not registered in Xcode resources"):
            verifier.validate_preview_privacy(self.source, self.target, self.project)


class PreparedInputTest(unittest.TestCase):
    def test_upload_checks_are_immutable_from_preparation_through_export(self):
        modules = ("check-ios-backend.mjs", "synthetic-test-target.mjs")
        with tempfile.TemporaryDirectory() as temp, patch.object(verifier, "ROOT", Path(temp)):
            for name in ("package.json", "package-lock.json", "capacitor.config.json",
                         "build-ios-preview.sh", "verify-ios-project.py", "smoke-ios-preview.sh",
                         verifier.PRIVACY_NAME, verifier.ICON_NAME, *modules):
                (Path(temp) / name).write_text(name)
            recorded = verifier.hashes()
            verifier.verify_prepared_build_inputs(recorded, verifier.hashes())
            for name in modules:
                with self.subTest(module=name):
                    self.assertIn(name, recorded)
                    with self.assertRaisesRegex(AssertionError, "unexpected application input"):
                        verifier.verify_prepared_build_inputs(
                            {k: v for k, v in recorded.items() if k != name}, verifier.hashes())
                    path = Path(temp) / name
                    path.write_text("changed")
                    with self.assertRaisesRegex(AssertionError, "input changed"):
                        verifier.verify_prepared_build_inputs(recorded, verifier.hashes())
                    path.unlink()
                    with self.assertRaisesRegex(AssertionError, "missing or linked"):
                        verifier.hashes()
                    copy = path.with_suffix(".copy")
                    copy.write_text(name)
                    path.symlink_to(copy)
                    with self.assertRaisesRegex(AssertionError, "missing or linked"):
                        verifier.hashes()
                    path.unlink()
                    copy.rename(path)

    def test_new_workspace_metadata_allowed_but_checked_inputs_immutable(self):
        recorded = {"www/index.html": "a", "ios/App/App/public/cordova.js": "b",
                    "ios/App/App/SceneDelegate.swift": "c"}
        verifier.verify_prepared_build_inputs(recorded, {
            **recorded, "ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved": "d"})
        for path in recorded:
            with self.assertRaisesRegex(AssertionError, "input changed"):
                verifier.verify_prepared_build_inputs(recorded, {**recorded, path: "changed"})
            with self.assertRaisesRegex(AssertionError, "input changed"):
                verifier.verify_prepared_build_inputs(recorded, {k: v for k, v in recorded.items() if k != path})

    def test_new_app_inputs_rejected(self):
        recorded = {"www/index.html": "a"}
        for path in ("www/new.js", "ios/App/App/new.swift"):
            with self.assertRaisesRegex(AssertionError, "unexpected application input"):
                verifier.verify_prepared_build_inputs(recorded, {**recorded, path: "b"})


class NativeDependencyTest(unittest.TestCase):
    def test_swift_package_matches_locked_capacitor_and_rejects_unsynced_template(self):
        root = Path(__file__).resolve().parents[1]
        packages = json.loads((root / "package-lock.json").read_text())["packages"]
        version = packages["node_modules/@capacitor/ios"]["version"]
        project = 'relativePath = "CapApp-SPM";'
        pin = f'.package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", exact: "{version}")'
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp, "CapApp-SPM", "Package.swift")
            path.parent.mkdir()
            source = f'let package = Package(\n    dependencies: [\n        {pin}\n    ],\n    targets: []\n)'
            path.write_text(source)
            verifier.validate_spm_dependency(path, project)
            for other in (pin.replace(f'exact: "{version}"', 'from: "8.0.0"'),
                          pin.replace("exact:", "from:"), pin.replace(version, "8.6.1"),
                          pin.replace("ionic-team", "other"), "// " + pin,
                          pin + ',\n        .package(path: "../extra")'):
                with self.subTest(other=other), self.assertRaisesRegex(AssertionError, "Swift dependency"):
                    path.write_text(source.replace(pin, other))
                    verifier.validate_spm_dependency(path, project)
            path.write_text(source)
            for changed in ("", project + "\nisa = XCRemoteSwiftPackageReference;"):
                with self.assertRaisesRegex(AssertionError, "Xcode package reference"):
                    verifier.validate_spm_dependency(path, changed)
            path.unlink()
            with self.assertRaisesRegex(AssertionError, "Swift manifest"):
                verifier.validate_spm_dependency(path, project)
            copy = Path(temp, "linked.swift")
            copy.write_text(source)
            path.symlink_to(copy)
            with self.assertRaisesRegex(AssertionError, "Swift manifest"):
                verifier.validate_spm_dependency(path, project)

    def test_native_build_tools_use_patched_locked_versions(self):
        root = Path(__file__).resolve().parents[1]
        manifest = json.loads((root / "package.json").read_text())
        packages = json.loads((root / "package-lock.json").read_text())["packages"]
        for name, minimum in (("cross-spawn", (7, 1, 2)), ("minimatch", (11, 0, 10)),
                              ("plist", (5, 0, 1))):
            entries = [entry for path, entry in packages.items()
                       if path.endswith("node_modules/" + name)]
            self.assertTrue(entries, name)
            for entry in entries:
                self.assertGreaterEqual(tuple(map(int, entry["version"].split("."))), minimum)
                self.assertEqual(entry["resolved"],
                                 f"https://registry.npmjs.org/{name}/-/{name}-{entry['version']}.tgz")
                self.assertRegex(entry["integrity"], r"^sha512-[A-Za-z0-9+/]{86}==$")
        for name in ("cross-spawn", "plist"):
            self.assertEqual(manifest["overrides"][name], packages["node_modules/" + name]["version"])


if __name__ == "__main__":
    unittest.main()
