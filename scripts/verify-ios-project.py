#!/usr/bin/env python3
"""Validate generated preview project and record its exact inputs; no credentials."""
import hashlib
import json
import os
import plistlib
import re
import stat
import subprocess
from datetime import datetime, timezone
from pathlib import Path
import sys

ROOT = Path(".")
APP = ROOT / "ios/App/App"
PLIST = APP / "Info.plist"
SCENE = APP / "SceneDelegate.swift"
PROJECT = ROOT / "ios/App/App.xcodeproj/project.pbxproj"
CAPACITOR_VERSION = "8.6.2"
MANIFEST = ROOT / "preview-input-hashes.json"
PURPOSES = {
    "NSLocationWhenInUseUsageDescription": "RUNNIT verwendet deinen Standort für die Kartensuche und experimentelle Laufmessungen.",
    "NSMotionUsageDescription": "RUNNIT verwendet Bewegungssensoren zur experimentellen Schritt- und Sprintmessung.",
}
REQUIRED = ("RunnitBridgeViewController()", "registerPluginInstance(RunnitSessionVault())",
            "private weak var runnitSnapshotCover: UILabel?", "extension SceneDelegate {",
            "func sceneWillResignActive(", "func sceneDidEnterBackground(", "func sceneDidBecomeActive(",
            "window.addSubview(cover)", "runnitSnapshotCover?.removeFromSuperview()",
            "registerPluginInstance(RunnitSensorProbe())", "registerPluginInstance(RunnitTimeCard())",
            "registerPluginInstance(RunnitHaptics())", "class RunnitHaptics: CAPPlugin, CAPBridgedPlugin",
            "class RunnitTimeCard: CAPPlugin, CAPBridgedPlugin", "struct RunnitSprintEstimator",
            "struct RunnitMotionCapture")

def validate_bundled_assets(web: Path, bundled: Path, *, exact: bool = False):
    """Every original web asset must be copied byte-for-byte into the native app."""
    assert web.is_dir() and not web.is_symlink(), "missing or linked web asset directory"
    assert bundled.is_dir() and not bundled.is_symlink(), "missing or linked bundled asset directory"
    assert (web / "index.html").is_file(), "missing web entry"
    for tree in (web, bundled):
        assert not any(p.is_symlink() for p in tree.rglob("*")), "linked web assets forbidden"
    for source in sorted(web.rglob("*")):
        if not source.is_file():
            continue
        relative = source.relative_to(web)
        destination = bundled / relative
        assert destination.is_file(), "missing bundled asset: " + str(relative)
        assert hashlib.sha256(source.read_bytes()).digest() == hashlib.sha256(destination.read_bytes()).digest(), "bundled asset mismatch: " + str(relative)
    if exact:
        expected = {p.relative_to(web) for p in web.rglob("*") if p.is_file()}
        actual = {p.relative_to(bundled) for p in bundled.rglob("*") if p.is_file()}
        assert actual == expected, "unexpected compiled bundled asset"
    # During preparation Capacitor may add its own generated support files.

def read_config(path: Path):
    assert path.is_file() and not path.is_symlink(), "missing or linked Capacitor config"
    def unique(pairs):
        result = {}
        for key, value in pairs:
            assert key not in result, "duplicate Capacitor config key"
            result[key] = value
        return result
    config = json.loads(path.read_text(), object_pairs_hook=unique)
    assert isinstance(config, dict), "invalid Capacitor config"
    return config

def validate_source_config(config):
    assert config.get("appId") == "app.runnit.ios", "unexpected bundle identifier"
    assert config.get("webDir") == "www", "unexpected web directory"
    assert config.get("server") == {"hostname": "localhost", "iosScheme": "capacitor"}, "unexpected native server configuration"
    assert config.get("ios", {}).get("webContentsDebuggingEnabled") is False, "native WebView debugging must remain disabled"
    assert config.get("loggingBehavior") == "none", "native logging must remain disabled"

def validate_native_config(source: Path, native: Path):
    expected = read_config(source)
    validate_source_config(expected)
    actual = read_config(native)
    # Capacitor CLI adds its generated iOS plugin registration list.
    assert "packageClassList" not in expected, "unexpected source plugin class list"
    classes = actual.pop("packageClassList", [])
    assert isinstance(classes, list) and all(isinstance(name, str) and name for name in classes), "invalid generated plugin class list"
    assert json.dumps(actual, sort_keys=True) == json.dumps(expected, sort_keys=True), "native Capacitor configuration mismatch"

def validate_compiled_config(source: Path, generated: Path, compiled: Path):
    validate_native_config(source, generated)
    validate_native_config(source, compiled)
    assert json.dumps(read_config(generated), sort_keys=True) == json.dumps(read_config(compiled), sort_keys=True), "compiled Capacitor configuration differs from prepared project"

PRIVACY_NAME = "PrivacyInfo.xcprivacy"
PRIVACY_REF = "A7A941C7123456789ABCD001"
PRIVACY_BUILD = "A7A941C7123456789ABCD002"
PRIVACY_ENTRIES = (
    ("/* Begin PBXBuildFile section */", "\n\t\t" + PRIVACY_BUILD + " /* PrivacyInfo.xcprivacy in Resources */ = {isa = PBXBuildFile; fileRef = " + PRIVACY_REF + " /* PrivacyInfo.xcprivacy */; };"),
    ("/* Begin PBXFileReference section */", "\n\t\t" + PRIVACY_REF + " /* PrivacyInfo.xcprivacy */ = {isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = \"<group>\"; };"),
    ("\t\t\t\t504EC3131FED79650016851F /* Info.plist */,", "\n\t\t\t\t" + PRIVACY_REF + " /* PrivacyInfo.xcprivacy */,"),
    ("\t\t\t\t50379B232058CBB4000EE86E /* capacitor.config.json in Resources */,", "\n\t\t\t\t" + PRIVACY_BUILD + " /* PrivacyInfo.xcprivacy in Resources */,"),
)

def read_preview_privacy(path: Path):
    assert path.is_file() and not path.is_symlink(), "missing or linked preview privacy manifest"
    value = plistlib.loads(path.read_bytes())
    assert value == {"NSPrivacyAccessedAPITypes": [{
        "NSPrivacyAccessedAPIType": "NSPrivacyAccessedAPICategorySystemBootTime",
        "NSPrivacyAccessedAPITypeReasons": ["35F9.1"],
    }]}, "unexpected preview privacy declarations"
    return value

def install_preview_privacy(source: Path, target: Path, project: Path):
    read_preview_privacy(source)
    content = project.read_text()
    assert not target.exists() and not target.is_symlink(), "privacy manifest already installed"
    assert all(item not in content for item in (PRIVACY_NAME, PRIVACY_REF, PRIVACY_BUILD)), "privacy manifest reference already present"
    for anchor, entry in PRIVACY_ENTRIES:
        assert content.count(anchor) == 1, "unknown Xcode resource template"
        content = content.replace(anchor, anchor + entry, 1)
    target.write_bytes(source.read_bytes())
    project.write_text(content)

def validate_preview_privacy(source: Path, target: Path, project: Path | None = None):
    assert read_preview_privacy(source) == read_preview_privacy(target), "preview privacy manifest differs"
    if project is not None:
        content = project.read_text()
        for anchor, entry in PRIVACY_ENTRIES:
            assert content.count(anchor + entry) == 1, "privacy manifest not registered in Xcode resources"

ICON_NAME = "Runnit-AppIcon.png"
ICON_SHA256 = "f4f31b29a3c178792cb92610526117357918dfec41d950880ce828ae256c053d"
ICON_SET = APP / "Assets.xcassets/AppIcon.appiconset"

def read_app_icon(path):
    assert path.is_file() and not path.is_symlink(), "missing approved RUNNIT icon"
    data = path.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n" and data[12:16] == b"IHDR", "invalid icon PNG"
    assert int.from_bytes(data[16:20], "big") == int.from_bytes(data[20:24], "big") == 1024, "icon must be square 1024"
    assert data[24:26] == bytes((8, 2)), "icon must be opaque 8-bit RGB"
    assert hashlib.sha256(data).hexdigest() == ICON_SHA256, "approved icon changed"
    return data

def icon_catalog():
    return {"images": [{"filename": ICON_NAME, "idiom": "universal", "platform": "ios", "size": "1024x1024"}],
            "info": {"author": "xcode", "version": 1}}

def install_app_icon():
    data = read_app_icon(ROOT / ICON_NAME)
    assert ICON_SET.is_dir() and not ICON_SET.is_symlink(), "missing app icon catalog"
    for entry in ICON_SET.iterdir():
        assert entry.is_file() and not entry.is_symlink(), "unexpected app icon catalog entry"
        entry.unlink()
    (ICON_SET / ICON_NAME).write_bytes(data)
    (ICON_SET / "Contents.json").write_text(json.dumps(icon_catalog(), indent=2) + "\n")

def validate_app_icon():
    assert read_app_icon(ROOT / ICON_NAME) == read_app_icon(ICON_SET / ICON_NAME)
    assert json.loads((ICON_SET / "Contents.json").read_text()) == icon_catalog(), "incorrect icon catalog"
    assert "ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;" in PROJECT.read_text(), "app icon not selected"

# Current beta classification: system HTTPS/WebKit and Apple Keychain.
# Reassess whenever app or third-party encryption changes.
def validate_export_compliance(manifest):
    assert manifest.get("ITSAppUsesNonExemptEncryption") is False, "missing or incorrect export compliance declaration"

ORIENTATION_KEYS = ("UISupportedInterfaceOrientations", "UISupportedInterfaceOrientations~ipad")

def configure_street_portrait(manifest, enabled):
    # Explicit experiment opt-in. The standard preview keeps the Capacitor defaults.
    if enabled:
        for key in ORIENTATION_KEYS:
            manifest[key] = ["UIInterfaceOrientationPortrait"]
        manifest["UIRequiresFullScreen"] = True

def validate_street_portrait(manifest):
    for key in ORIENTATION_KEYS:
        assert manifest.get(key) == ["UIInterfaceOrientationPortrait"], "expected portrait-only Street Rivals preview"
    assert manifest.get("UIRequiresFullScreen") is True, "expected full-screen Street Rivals preview"

# Capacitor regenerates Debug and Release from its pinned template. Stamp both
# before recording hashes. The signed workflow also sets CURRENT_PROJECT_VERSION
# on the xcodebuild command line and verifies the exported IPA against its run.
MARKETING_VERSION = "1.1"
LAST_CONFIRMED_UPLOAD = 951
BUILD_METADATA = "runnit-ios-build.json"

def check_build_number(number):
    assert re.fullmatch(r"[1-9][0-9]*", number), "invalid expected build number"
    assert int(number) > LAST_CONFIRMED_UPLOAD, "build must follow the previous TestFlight upload"

def workflow_identity():
    number = os.getenv("GITHUB_RUN_NUMBER")
    commit = os.getenv("GITHUB_SHA")
    if number is None and commit is None and os.getenv("GITHUB_ACTIONS") != "true":
        return None
    assert number and commit, "missing workflow build identity"
    check_build_number(number)
    assert re.fullmatch(r"[0-9a-f]{40}", commit), "invalid workflow commit"
    return {"version": MARKETING_VERSION, "build": number, "commit": commit}

def project_number(identity):
    # Local offline preparation needs an Xcode number but has no source receipt.
    return identity["build"] if identity else str(LAST_CONFIRMED_UPLOAD + 1)

def metadata_bytes(identity):
    return json.dumps(identity, separators=(",", ":")).encode("ascii")

def install_build_metadata(web: Path, bundled: Path, identity):
    for folder in (web, bundled):
        assert folder.is_dir() and not folder.is_symlink(), "invalid build metadata directory"
        path = folder / BUILD_METADATA
        assert not path.exists() and not path.is_symlink(), "preexisting build metadata"
    if identity:
        for folder in (web, bundled):
            with (folder / BUILD_METADATA).open("xb") as target:
                target.write(metadata_bytes(identity))

def validate_build_metadata(folder: Path, identity):
    path = folder / BUILD_METADATA
    assert not path.is_symlink(), "linked build metadata"
    if identity is None:
        assert not path.exists(), "unexpected local build metadata"
    else:
        assert path.is_file() and path.read_bytes() == metadata_bytes(identity), "workflow build metadata mismatch"

def validate_project_version(source, identity):
    for name, value in (("MARKETING_VERSION", MARKETING_VERSION), ("CURRENT_PROJECT_VERSION", project_number(identity))):
        assert source.count(f"{name} = {value};") == source.count(name + " = ") == 2, "wrong Xcode version settings"

def versioned_project(source, number):
    check_build_number(number)
    for name, old, new in (("MARKETING_VERSION", "1.0", MARKETING_VERSION),
                           ("CURRENT_PROJECT_VERSION", "1", number)):
        setting = f"{name} = {old};"
        assert source.count(setting) == 2 and source.count(name + " = ") == 2, "unexpected Xcode version settings"
        source = source.replace(setting, f"{name} = {new};")
    return source

def validate_bridge_scene(scene: str):
    assert all(scene.count(item) == 1 for item in REQUIRED), "native bridge/estimator missing or duplicate"

def validate_spm_dependency(manifest: Path, project: str):
    # The unmodified CLI template allows upgrades from 8.0.0. After sync,
    # Xcode must consume the exact same Capacitor release as the npm shell.
    assert manifest.is_file() and not manifest.is_symlink() and not manifest.parent.is_symlink(), "missing or linked Swift manifest"
    assert (project.count('relativePath = "CapApp-SPM";') == 1
            and "isa = XCRemoteSwiftPackageReference;" not in project), "unexpected Xcode package reference"
    source = manifest.read_text()
    pin = f'.package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", exact: "{CAPACITOR_VERSION}")'
    assert (len(re.findall(r"\.package\s*\(", source)) == 1
            and re.search(r"\bdependencies:\s*\[\s*" + re.escape(pin) + r"\s*\]", source)), "unexpected Capacitor Swift dependency"

def validate():
    validate_app_icon()
    validate_bridge_scene(SCENE.read_text())
    project = PROJECT.read_text()
    assert "SceneDelegate.swift" in project, "scene not registered in Xcode project"
    validate_spm_dependency(APP.parent / "CapApp-SPM/Package.swift", project)
    validate_native_config(ROOT / "capacitor.config.json", APP / "capacitor.config.json")
    validate_preview_privacy(ROOT / PRIVACY_NAME, APP / PRIVACY_NAME, PROJECT)
    manifest = plistlib.loads(PLIST.read_bytes())
    assert manifest.get("CFBundleShortVersionString") == "$(MARKETING_VERSION)", "marketing version override"
    assert manifest.get("CFBundleVersion") == "$(CURRENT_PROJECT_VERSION)", "build number override"
    identity = workflow_identity()
    validate_project_version(project, identity)
    if os.getenv("RUNNIT_STREET_PORTRAIT") == "1":
        validate_street_portrait(manifest)
    validate_export_compliance(manifest)
    for key, value in PURPOSES.items():
        assert manifest.get(key) == value, "permission description missing"
    assert not any(key in manifest for key in (
        "NSLocationAlwaysUsageDescription", "NSLocationAlwaysAndWhenInUseUsageDescription",
        "NSMicrophoneUsageDescription", "UIBackgroundModes")), "unexpected background/extra permissions"
    validate_bundled_assets(ROOT / "www", APP / "public")
    validate_build_metadata(ROOT / "www", identity)
    validate_build_metadata(APP / "public", identity)
    assert "app.runnit.ios" in project, "preview bundle identifier missing"
    lock = json.loads((ROOT / "package-lock.json").read_text())
    for name in ("@capacitor/core", "@capacitor/ios", "@capacitor/cli"):
        assert lock["packages"]["node_modules/" + name]["version"] == CAPACITOR_VERSION, "Capacitor version drift"
    for name, entry in lock["packages"].items():
        if name:
            assert entry.get("resolved", "").startswith("https://registry.npmjs.org/"), "unexpected npm source"
            assert entry.get("integrity", "").startswith("sha512-"), "missing npm integrity"

def validate_compiled_app(web: Path, app: Path, source_config: Path, generated_config: Path):
    """Check the actual compiled product before launching or packaging it."""
    assert app.is_dir() and not app.is_symlink(), "compiled app missing"
    info = app / "Info.plist"
    assert info.is_file() and not info.is_symlink(), "compiled Info.plist missing or linked"
    manifest = plistlib.loads(info.read_bytes())
    # Check what actually shipped even if the build step had a different environment.
    prepared_info = generated_config.parent / "Info.plist"
    if prepared_info.is_file():
        source = plistlib.loads(prepared_info.read_bytes())
        if source.get(ORIENTATION_KEYS[0]) == ["UIInterfaceOrientationPortrait"]:
            validate_street_portrait(source)
            validate_street_portrait(manifest)
    validate_export_compliance(manifest)
    assert manifest.get("CFBundleIdentifier") == "app.runnit.ios", "compiled bundle identifier mismatch"
    identity = workflow_identity()
    assert manifest.get("CFBundleShortVersionString") == MARKETING_VERSION, "compiled marketing version mismatch"
    assert manifest.get("CFBundleVersion") == project_number(identity), "compiled build number mismatch"
    for key, value in PURPOSES.items():
        assert manifest.get(key) == value, "compiled permission description mismatch"
    assert not any(key in manifest for key in (
        "NSLocationAlwaysUsageDescription", "NSLocationAlwaysAndWhenInUseUsageDescription",
        "NSMicrophoneUsageDescription", "UIBackgroundModes")), "unexpected compiled background/extra permissions"
    executable = manifest.get("CFBundleExecutable")
    assert isinstance(executable, str) and executable not in ("", ".", "..") and Path(executable).name == executable, "invalid compiled executable name"
    binary = app / executable
    assert binary.is_file() and not binary.is_symlink() and binary.stat().st_size > 0, "compiled executable missing"
    assert binary.stat().st_mode & stat.S_IXUSR, "compiled executable permission missing"
    validate_bundled_assets(web, app / "public")
    # Compare against the prepared native public tree, including generated scripts.
    prepared_public = generated_config.parent / "public"
    validate_bundled_assets(web, prepared_public)
    validate_bundled_assets(prepared_public, app / "public", exact=True)
    validate_build_metadata(app / "public", identity)
    validate_compiled_config(source_config, generated_config, app / "capacitor.config.json")
    validate_preview_privacy(source_config.parent / PRIVACY_NAME, app / PRIVACY_NAME)

def verify_signed_access(info, ent, profile, team, previous_app_id):
    """Check the signed export against the independently confirmed 951 App ID."""
    if not all(isinstance(item, dict) for item in (info, ent, profile)):
        raise ValueError("Invalid signing metadata")
    # Older App ID prefixes can differ from the signing team. Never derive
    # the previous Keychain identity from the candidate's own profile.
    if not isinstance(previous_app_id, str) or not re.fullmatch(r"[A-Z0-9]{10}\.app\.runnit\.ios", previous_app_id):
        raise ValueError("Missing or invalid previous App ID")
    prefix = previous_app_id.split(".", 1)[0]
    allowed = profile.get("Entitlements")
    teams = profile.get("TeamIdentifier")
    if (not isinstance(team, str) or not re.fullmatch(r"[A-Z0-9]{10}", team)
            or ent.get("com.apple.developer.team-identifier") != team
            or not isinstance(teams, list) or team not in teams):
        raise ValueError("Signing team mismatch")
    if (info.get("CFBundleIdentifier") != "app.runnit.ios"
            or ent.get("application-identifier") != previous_app_id
            or not isinstance(allowed, dict) or allowed.get("application-identifier") != previous_app_id
            or profile.get("ApplicationIdentifierPrefix") != [prefix]):
        raise ValueError("Signed app or profile differs from previous App ID")
    if (ent.get("get-task-allow", False) is not False or allowed.get("get-task-allow", False) is not False
            or profile.get("ProvisionedDevices") or profile.get("ProvisionsAllDevices")):
        raise ValueError("Expected an App Store distribution profile and signature")

    # The vault uses the default group. Only the profile can use a wildcard.
    groups = ent.get("keychain-access-groups", [])
    if groups == []:
        return
    if groups != [previous_app_id]:
        raise ValueError("Unexpected signed Keychain access groups")
    grants = allowed.get("keychain-access-groups")
    if (not isinstance(grants, list) or not all(isinstance(group, str) for group in grants)
            or not (previous_app_id in grants or prefix + ".*" in grants)):
        raise ValueError("Profile does not authorize the signed Keychain group")

def _read_signing_tool(label, *command):
    # Keep certificate details, identifiers and local paths out of diagnostics.
    try:
        return subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, check=True, timeout=60).stdout
    except (OSError, subprocess.SubprocessError):
        raise ValueError(label + " failed") from None

def _read_signing_plist(data, source):
    error = "Invalid signing metadata in " + source
    try:
        value = plistlib.loads(data)
    except Exception:
        # XML and binary decoders raise different errors, including errors
        # that repeat offending data. Never forward their raw messages.
        raise ValueError(error) from None
    if not isinstance(value, dict):
        raise ValueError(error)
    return value

def _utc_now():
    return datetime.now(timezone.utc)

def _verify_distribution_app(app: Path, team: str, version: str, build: str, previous_app_id, *, require_current_profile: bool):
    """Bind the actual main signer to the profile in the extracted IPA."""
    if sys.platform != "darwin":
        raise ValueError("The signed export must be checked on macOS")
    if not isinstance(team, str) or not re.fullmatch(r"[A-Z0-9]{10}", team):
        raise ValueError("Expected the independently confirmed Apple team")
    app = app.absolute()
    info_path = app / "Info.plist"
    mobile = app / "embedded.mobileprovision"
    if (app.suffix != ".app" or not app.is_dir() or app.is_symlink()
            or any(p.is_symlink() or not p.is_file() for p in (info_path, mobile))):
        raise ValueError("Expected an extracted signed iPhone app with an embedded profile")
    verify = ("/usr/bin/codesign", "--verify", "--strict", "--all-architectures")
    _read_signing_tool("Bundle signature check", *verify, "--deep", str(app))
    info = _read_signing_plist(info_path.read_bytes(), "Info.plist")
    if (info.get("CFBundleShortVersionString") != version or info.get("CFBundleVersion") != build
            or info.get("CFBundlePackageType") != "APPL" or info.get("CFBundleSupportedPlatforms") != ["iPhoneOS"]):
        raise ValueError("Expected the selected iPhone release")
    # Request a plist explicitly. Modern codesign can otherwise print a human-readable tree.
    ent = _read_signing_plist(
        _read_signing_tool("Reading signed entitlements", "/usr/bin/codesign",
                           "--display", "--entitlements", "-", "--xml", str(app)),
        "signed entitlements")
    profile = _read_signing_plist(
        _read_signing_tool("Decoding distribution profile", "/usr/bin/security", "cms", "-D", "-i", str(mobile)),
        "distribution profile")
    app_id = ent.get("application-identifier")
    verify_signed_access(info, ent, profile, team, app_id if previous_app_id is None else previous_app_id)
    allowed = profile["Entitlements"]
    platforms = profile.get("Platform")
    certs = profile.get("DeveloperCertificates")
    if (not isinstance(platforms, list) or "iOS" not in platforms
            or allowed.get("com.apple.developer.team-identifier") != team
            or allowed.get("beta-reports-active") is not True
            or not isinstance(certs, list) or not certs
            or not all(isinstance(cert, bytes) and cert for cert in certs)):
        raise ValueError("Expected an iOS App Store distribution profile with signing certificates")

    if require_current_profile:
        # The profile authorizes TestFlight, but the exported candidate must
        # also carry the entitlement. The 951 check only recovers its identity.
        if ent.get("beta-reports-active") is not True:
            raise ValueError("Missing or invalid signed TestFlight entitlement")
        # plistlib decodes XML and binary dates as naive UTC by default.
        # Never interpret those timestamps in the build machine's local zone.
        created = profile.get("CreationDate")
        expires = profile.get("ExpirationDate")
        if (not isinstance(created, datetime) or not isinstance(expires, datetime)
                or not created.replace(tzinfo=timezone.utc) <= _utc_now() < expires.replace(tzinfo=timezone.utc)):
            raise ValueError("Distribution profile missing valid dates or outside its validity period")

    # Apply the app-specific requirement only to the main signer. Nested code
    # has its own identifiers. Apple requirements use SHA-1 for certificate
    # references, independently of the signature's code digest algorithm.
    # Apple's requirement grammar only accepts unquoted keys made of dotted
    # identifiers and numbers. The hyphen in application-identifier needs quotes.
    signers = " or ".join('certificate leaf = H"' + hashlib.sha1(cert).hexdigest() + '"' for cert in certs)
    requirement = ('anchor apple generic and identifier "app.runnit.ios"'
                   ' and certificate 1[field.1.2.840.113635.100.6.2.1] exists'
                   ' and certificate leaf[field.1.2.840.113635.100.6.1.4] exists'
                   f' and certificate leaf[subject.OU] = "{team}"'
                   f' and entitlement["application-identifier"] = "{app_id}" and ({signers})')
    _read_signing_tool("Apple distribution signer and profile match", *verify, "-R=" + requirement, str(app))
    return app_id

def verify_951_app(app: Path, team: str):
    """Inspect an original signed export locally, independent of the current build."""
    return _verify_distribution_app(app, team, "1.0", "951", None, require_current_profile=False)

def verify_candidate_signature(app: Path, expected_build: str):
    check_build_number(expected_build)
    upload = os.getenv("UPLOAD_TESTFLIGHT")
    previous = os.getenv("PREVIOUS_APP_ID")
    if upload not in ("true", "false"):
        raise ValueError("Missing or invalid TestFlight upload selection")
    if not previous:
        if upload != "false":
            raise ValueError("Missing independently confirmed 951 App ID")
        print("::warning::Export rehearsal only. Keychain continuity with 951 is unverified.")
        previous = None
    _verify_distribution_app(app, os.getenv("APPLE_TEAM_ID"), MARKETING_VERSION, expected_build, previous,
                             require_current_profile=True)

def check_951_cli(args):
    if len(args) not in (2, 3) or (len(args) == 3 and args[2] != "--show-identifier"):
        raise SystemExit("Use --verify-951 APP TEAM [--show-identifier]")
    try:
        identifier = verify_951_app(Path(args[0]), args[1])
    except ValueError as error:
        raise SystemExit(str(error)) from None
    except OSError:
        raise SystemExit("Could not read the original app bundle") from None
    if len(args) == 3:
        print(identifier)
    else:
        print("Verified local signed iPhone export 1.0 (951) and default Keychain access.")

def signed_build_identity(app: Path, expected_build: str):
    """The exported build number must match the exact authorized workflow run."""
    check_build_number(expected_build)
    info = plistlib.loads((app / "Info.plist").read_bytes())
    version = info.get("CFBundleShortVersionString")
    assert isinstance(version, str) and re.fullmatch(r"[0-9]+(?:\.[0-9]+){0,2}", version), "invalid signed marketing version"
    assert version == MARKETING_VERSION, "signed marketing version differs from candidate"
    assert info.get("CFBundleVersion") == expected_build, "signed build number differs from workflow"
    identity = workflow_identity()
    assert identity and identity["build"] == expected_build, "signed build requires matching workflow identity"
    validate_build_metadata(app / "public", identity)
    return {"bundleIdentifier": info["CFBundleIdentifier"], "version": version, "build": expected_build}

BACKEND_CHECKS = ("check-ios-backend.mjs", "synthetic-test-target.mjs")

def hashes():
    files = [ROOT / "package.json", ROOT / "package-lock.json", ROOT / "capacitor.config.json",
             ROOT / "build-ios-preview.sh", ROOT / "verify-ios-project.py", ROOT / "smoke-ios-preview.sh", ROOT / PRIVACY_NAME, ROOT / ICON_NAME]
    # These modules run on the signing host after export, outside the IPA.
    files.extend(ROOT / name for name in BACKEND_CHECKS)
    assert all(p.is_file() and not p.is_symlink() for p in files), "missing or linked preview input"
    for folder in (ROOT / "www", ROOT / "ios"):
        files.extend(p for p in folder.rglob("*") if p.is_file() and not p.is_symlink())
    return {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(files)}

def verify_prepared_build_inputs(recorded, current):
    """Xcode may generate new workspace metadata, but must not change checked inputs."""
    assert isinstance(recorded, dict) and recorded, "invalid prepared hash manifest"
    assert all(current.get(path) == digest for path, digest in recorded.items()), "prepared project input changed during compilation"
    app_prefixes = ("www/", "ios/App/App/")
    assert not any((path.startswith(app_prefixes) or path in BACKEND_CHECKS)
                   and path not in recorded for path in current), "unexpected application input after compilation"

if __name__ == "__main__":
    if sys.argv[1:2] == ["--verify-951"]:
        check_951_cli(sys.argv[2:])
        raise SystemExit(0)
    if not __debug__:
        raise SystemExit("Preview integrity assertions must be enabled")
    if sys.argv[1:] == ["--prepare"]:
        assert not MANIFEST.exists(), "already prepared"
        identity = workflow_identity()
        PROJECT.write_text(versioned_project(PROJECT.read_text(), project_number(identity)))
        manifest = plistlib.loads(PLIST.read_bytes())
        manifest.update(PURPOSES)
        configure_street_portrait(manifest, os.getenv("RUNNIT_STREET_PORTRAIT") == "1")
        manifest['ITSAppUsesNonExemptEncryption'] = False
        PLIST.write_bytes(plistlib.dumps(manifest, sort_keys=False))
        install_preview_privacy(ROOT / PRIVACY_NAME, APP / PRIVACY_NAME, PROJECT)
        install_app_icon()
        install_build_metadata(ROOT / "www", APP / "public", identity)
        validate()
        MANIFEST.write_text(json.dumps(hashes(), indent=2, sort_keys=True) + "\n")
    elif sys.argv[1:] == ["--verify"]:
        validate()
        assert json.loads(MANIFEST.read_text()) == hashes(), "prepared project input changed"
        # Compare this digest with the three public fields displayed on
        # the phone. This is a prepared input, never a signing receipt.
        identity = workflow_identity()
        if identity:
            receipt = (APP / "public" / BUILD_METADATA).read_bytes()
            assert receipt == metadata_bytes(identity), "build receipt changed"
            print("Prepared iOS input only", receipt.decode("ascii"), "sha256", hashlib.sha256(receipt).hexdigest())
    elif sys.argv[1:] == ["--verify-built-app"] or (len(sys.argv) == 4 and sys.argv[1] == "--verify-signed-app"):
        signed = sys.argv[1] == "--verify-signed-app"
        product = Path(sys.argv[2]) if signed else ROOT / "derived/Build/Products/Debug-iphonesimulator/App.app"
        if signed:
            try:
                verify_candidate_signature(product, sys.argv[3])
            except ValueError as error:
                raise SystemExit(str(error)) from None
            except OSError:
                raise SystemExit("Could not read the exported iPhone app") from None
        validate()
        verify_prepared_build_inputs(json.loads(MANIFEST.read_text()), hashes())
        validate_compiled_app(ROOT / "www", product, ROOT / "capacitor.config.json", APP / "capacitor.config.json")
        if signed:
            print("Signed candidate identity: " + json.dumps(signed_build_identity(product, sys.argv[3]), sort_keys=True))
    else:
        raise SystemExit("Use --prepare, --verify, --verify-built-app, --verify-signed-app APP BUILD_NUMBER or --verify-951 APP TEAM [--show-identifier]")
    print("Preview project structure and input integrity verified")
