#!/usr/bin/env bash
# Optional macOS CI only. Fresh simulator, offline or approved synthetic backend.
set +x
set -euo pipefail
[[ "$(uname -s)" == Darwin ]]
bundle=app.runnit.ios
app=derived/Build/Products/Debug-iphonesimulator/App.app
[[ "${RUNNIT_SMOKE_MODE:-}" == offline || "${RUNNIT_SMOKE_MODE:-}" == synthetic ]]
[[ "${GITHUB_SHA:-}" =~ ^[0-9a-f]{40}$ ]]
unset SIMCTL_CHILD_RUNNIT_SMOKE_UPGRADE_951 SIMCTL_CHILD_RUNNIT_SMOKE_DENIED SIMCTL_CHILD_RUNNIT_SMOKE_NONCE
source_commit=42b5e79ab4439a0a3bd2f7c7eb74814665fe76c5
upgrade=0
if [[ -n "${RUNNIT_951_APP:-}" ]]; then
  [[ "$RUNNIT_SMOKE_MODE" == offline ]] || { echo "Upgrade requires offline smoke"; exit 1; }
  upgrade=1
fi
# Check both manifests before booting anything. The old project embeds its
# pinned source receipt before the verified Capacitor sync and simulator build.
python3 - "$bundle" "$app" "${RUNNIT_951_APP:-}" "$source_commit" <<'PY'
import json, plistlib, re, sys
from pathlib import Path
bundle, candidate, previous, commit = sys.argv[1:]
def info(path):
    app = Path(path)
    if app.suffix != ".app" or not app.is_dir():
        raise ValueError()
    manifest = plistlib.loads((app / "Info.plist").read_bytes())
    if manifest["CFBundleIdentifier"] != bundle:
        raise ValueError()
    return manifest
try:
    new = info(candidate)
    if previous:
        old = info(previous)
        receipt = json.loads((Path(previous) / "public/upgrade-951-source.json").read_text())
        if receipt != {"schema":"runnit-ios-upgrade-source-v1","commit":commit,"webInstrumented":True} or receipt["webInstrumented"] is not True:
            raise ValueError()
        if old["CFBundleShortVersionString"] != "1.0" or old["CFBundleVersion"] != "951":
            raise ValueError()
        build = new["CFBundleVersion"]
        if new["CFBundleShortVersionString"] != "1.1" or not re.fullmatch("[1-9][0-9]*",build) or int(build)<=951:
            raise ValueError()
except Exception:
    raise SystemExit("Unexpected simulator bundle, source or version")
PY
mkdir smoke
runtime_json="$(mktemp)"
device_json="$(mktemp)"
udid=""
cleanup() {
  code=$?
  trap - EXIT
  if [[ -n "$udid" ]]; then
    # Retain only known stage labels. Raw Simulator logs can contain device
    # identifiers, file paths and nonce-bearing marker names.
    xcrun simctl spawn "$udid" log show --last 10m --style compact --predicate 'eventMessage BEGINSWITH "RUNNIT_SMOKE"' 2>/dev/null |
      sed -nE 's/^.*RUNNIT_SMOKE (sensor ping|vault (read|write|remove)( failed)?|intro|home|denied|completion)$/\1/p' > smoke/native-stages.log || true
    cat smoke/native-stages.log 2>/dev/null || true
    if [[ "$code" != 0 ]]; then
      xcrun simctl io "$udid" screenshot smoke/failure.png >/dev/null 2>&1 || true
    fi
    xcrun simctl shutdown "$udid" >/dev/null 2>&1 || true
    xcrun simctl delete "$udid" >/dev/null 2>&1 || true
  fi
  rm -f "$runtime_json" "$device_json"
  exit "$code"
}
trap cleanup EXIT
xcrun simctl list runtimes -j > "$runtime_json"
xcrun simctl list devicetypes -j > "$device_json"
selection="$(python3 - "$runtime_json" "$device_json" <<'PY'
import json, sys
runtimes=json.load(open(sys.argv[1]))["runtimes"]
types=json.load(open(sys.argv[2]))["devicetypes"]
def version(r):
    return tuple(int(v) for v in r["version"].split("."))
available=sorted((r for r in runtimes if r.get("isAvailable") and
                  ".iOS-" in r["identifier"] and version(r)>=(26,)),key=version,reverse=True)
assert available, "No available iOS 26+ simulator runtime"
for runtime in available:
    supported={d["identifier"] for d in runtime.get("supportedDeviceTypes",[]) if "identifier" in d}
    candidates=[d for d in types if d.get("productFamily")=="iPhone" and
                (not supported or d["identifier"] in supported)]
    if candidates:
        device=next((d for d in candidates if d["name"]=="iPhone 17"),candidates[-1])
        print(runtime["identifier"],device["identifier"])
        break
else:
    raise SystemExit("No compatible iPhone simulator")
PY
)"
read -r runtime device <<< "$selection"
udid="$(xcrun simctl create "RUNNIT CI Preview" "$device" "$runtime" 2>/dev/null)"
[[ -n "$udid" ]]
echo "Booting selected iOS simulator"
xcrun simctl boot "$udid" >/dev/null 2>&1
xcrun simctl bootstatus "$udid" -b >/dev/null 2>&1
echo "Simulator boot completed; installing preview"

resolve_container() {
  data="$(xcrun simctl get_app_container "$udid" "$bundle" data 2>/dev/null)"
  [[ "$data" == /* && -d "$data" ]]
}
verify_installation() {
  # Data containers can move during replacement. Check the vault's original
  # one-byte marker and modification time, not the container path or inode.
  local stamp
  stamp="$(python3 - "$data" <<'PY'
import sys
from pathlib import Path
try:
    marker = Path(sys.argv[1], "Library/Application Support/RunnitAuth/installation-v1")
    if marker.is_symlink() or not marker.is_file() or marker.read_bytes() != bytes([1]):
        raise ValueError()
    print(marker.stat().st_mtime_ns)
except Exception:
    raise SystemExit("Vault installation did not survive")
PY
)"
  [[ "$stamp" == "${installation_stamp:-$stamp}" ]] || { echo "Vault installation changed"; exit 1; }
  installation_stamp="$stamp"
}
verify_surface() {
  local marker="$1" challenge="$2" stage="$3" i
  for ((i=0;i<60;i++)); do
    [[ ! -f "$marker" ]] || break
    sleep 1
  done
  [[ -f "$marker" && ! -L "$marker" ]] || { echo "No React/bridge/vault smoke marker for $stage"; exit 1; }
  python3 - "$marker" "$challenge" "$stage" "$RUNNIT_SMOKE_MODE" "$upgrade" <<'PY'
import json, sys
from pathlib import Path
path, nonce, surface, mode, upgrade = sys.argv[1:]
def unique(pairs):
    if len(dict(pairs)) != len(pairs):
        raise ValueError()
    return dict(pairs)
try:
    result=json.loads(Path(path).read_text(),object_pairs_hook=unique)
except Exception:
    raise SystemExit("Unreadable simulator evidence")
expected={"nonce":nonce,"sensorBridge":True,"vaultRoundTrip":True}
if surface=="legacy":
    expected.update(schema="runnit-ios-smoke-v1",welcome=True)
else:
    expected.update(schema="runnit-ios-smoke-v3" if mode=="offline" else "runnit-ios-smoke-v2",surface=surface)
    if upgrade=="1":
        expected.update(schema="runnit-ios-smoke-v4",upgrade951=True)
    if surface=="denied":
        expected["locationAuthorization"]="denied"
if result!=expected or any(result[key] is not True for key,value in expected.items() if value is True):
    raise SystemExit("Simulator startup marker mismatch")
PY
}
new_nonce() {
  python3 -c 'import secrets; print(secrets.token_hex(16))'
}
old_nonce=""
installation_stamp=""
if [[ "$upgrade" == 1 ]]; then
  xcrun simctl install "$udid" "$RUNNIT_951_APP" >/dev/null 2>&1
  resolve_container
  [[ ! -e "$data/Library/Application Support/RunnitAuth/installation-v1" ]]
  old_nonce="$(new_nonce)"
  old_marker="$data/Library/Caches/runnit-smoke-$old_nonce.json"
  [[ ! -e "$old_marker" ]]
  SIMCTL_CHILD_RUNNIT_SMOKE_NONCE="$old_nonce" xcrun simctl launch "$udid" "$bundle" >/dev/null 2>&1
  verify_surface "$old_marker" "$old_nonce" legacy
  verify_installation
  xcrun simctl terminate "$udid" "$bundle" >/dev/null 2>&1
  verify_installation
  echo "Offline predecessor completed; replacing app in place"
fi
xcrun simctl install "$udid" "$app" >/dev/null 2>&1
resolve_container
if [[ "$upgrade" == 1 ]]; then verify_installation; fi
surfaces=(intro home)
denied=0
if [[ "$RUNNIT_SMOKE_MODE" == offline ]]; then
  # Deny only in this new, disposable simulator. Swift also verifies the
  # actual authorization state before navigation and at the point of use.
  xcrun simctl privacy "$udid" revoke location "$bundle" >/dev/null 2>&1
  denied=1
  surfaces+=(denied)
fi
nonce="$(new_nonce)"
[[ -n "$nonce" && "$nonce" != "$old_nonce" ]]
prefix="$data/Library/Caches/runnit-smoke-$nonce"
for surface in "${surfaces[@]}"; do
  [[ ! -e "$prefix-$surface.json" && ! -e "$prefix-$surface.captured" ]]
done
if [[ "$upgrade" == 1 ]]; then
  export SIMCTL_CHILD_RUNNIT_SMOKE_UPGRADE_951=1
fi
SIMCTL_CHILD_RUNNIT_SMOKE_NONCE="$nonce" SIMCTL_CHILD_RUNNIT_SMOKE_DENIED="$denied" \
  xcrun simctl launch --terminate-running-process "$udid" "$bundle" >/dev/null 2>&1
unset SIMCTL_CHILD_RUNNIT_SMOKE_UPGRADE_951
echo "Preview launched; checking React/native marker"
for surface in "${surfaces[@]}"; do
  verify_surface "$prefix-$surface.json" "$nonce" "$surface"
  if [[ "$upgrade" == 1 ]]; then verify_installation; fi
  xcrun simctl io "$udid" screenshot "smoke/$surface.png" >/dev/null 2>&1
  if [[ "$surface" == intro || ( "$surface" == home && "$denied" == 1 ) ]]; then
    touch "$prefix-$surface.captured" 2>/dev/null
  fi
done
python3 - "$GITHUB_SHA" "$RUNNIT_SMOKE_MODE" "$upgrade" "$source_commit" <<'PY'
import hashlib, json, sys, struct, zlib
from pathlib import Path

def receipt(surface):
    data=Path("smoke",surface+".png").read_bytes()
    if data[:8]!=b"\x89PNG\r\n\x1a\n" or data[12:16]!=b"IHDR":
        raise SystemExit("Missing PNG header")
    width,height=struct.unpack(">II",data[16:24])
    if width<320 or height<=width:
        raise SystemExit("Expected portrait iPhone evidence")
    i=8
    compressed=bytearray()
    while i<len(data):
        size,kind=struct.unpack(">I4s",data[i:i+8])
        end=i+8+size
        if zlib.crc32(data[i+4:end])!=struct.unpack(">I",data[end:end+4])[0]:
            raise SystemExit("Screenshot checksum mismatch")
        if kind==b'IDAT':
            compressed.extend(data[i+8:end])
        i=end+4
        if kind==b'IEND':
            break
    if i!=len(data) or kind!=b'IEND' or not zlib.decompress(compressed):
        raise SystemExit("Incomplete screenshot")
    return dict(surface=surface,width=width,height=height,sha256=hashlib.sha256(data).hexdigest())

offline=sys.argv[2]=="offline"
screens=[receipt("intro"),receipt("home")]
if offline:
    screens.append(receipt("denied"))
if len({s["sha256"] for s in screens})!=len(screens) or len({(s["width"],s["height"]) for s in screens})!=1:
    raise SystemExit("Expected different screens on the same simulator")
report=dict(schema="runnit-ios-smoke-v3" if offline else "runnit-ios-smoke-v2",commit=sys.argv[1],mode=sys.argv[2],
            sensorBridge=True,vaultRoundTrip=True,screens=screens)
if offline:
    report["locationAuthorization"]="denied"
    print("Native sensor UI showed denied location in the offline simulator")
if sys.argv[3]=="1":
    if not offline:
        raise SystemExit("Invalid simulator upgrade mode")
    report.update(schema="runnit-ios-smoke-v4",upgrade951=True,sourceCommit=sys.argv[4])
Path("smoke/result.json").write_text(json.dumps(report,indent=2)+"\n")
print("Intro and Home captured after bridge and synthetic Keychain checks")
PY
