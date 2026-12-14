#!/usr/bin/env bash
# Optional macOS CI only. Fresh simulator, offline or approved synthetic backend.
set -euo pipefail
[[ "$(uname -s)" == Darwin ]]
bundle=app.runnit.ios
app=derived/Build/Products/Debug-iphonesimulator/App.app
[[ -d "$app" ]]
[[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")" == "$bundle" ]]
[[ "${RUNNIT_SMOKE_MODE:-}" == offline || "${RUNNIT_SMOKE_MODE:-}" == synthetic ]]
[[ "${GITHUB_SHA:-}" =~ ^[0-9a-f]{40}$ ]]
mkdir smoke
runtime_json="$(mktemp)"
device_json="$(mktemp)"
udid=""
cleanup() {
  code=$?
  trap - EXIT
  if [[ -n "$udid" ]]; then
    xcrun simctl spawn "$udid" log show --last 10m --style compact --predicate 'eventMessage BEGINSWITH "RUNNIT_SMOKE"' > smoke/native-stages.log 2>/dev/null || true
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
udid="$(xcrun simctl create "RUNNIT CI Preview" "$device" "$runtime")"
echo "Booting selected iOS simulator"
xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b
echo "Simulator boot completed; installing preview"
xcrun simctl install "$udid" "$app"
surfaces=(intro home)
denied=0
if [[ "$RUNNIT_SMOKE_MODE" == offline ]]; then
  # Deny only in this new, disposable simulator. Swift also verifies the
  # actual authorization state before navigation and at the point of use.
  xcrun simctl privacy "$udid" revoke location "$bundle"
  denied=1
  surfaces+=(denied)
fi
nonce="$(python3 -c 'import secrets; print(secrets.token_hex(16))')"
SIMCTL_CHILD_RUNNIT_SMOKE_NONCE="$nonce" SIMCTL_CHILD_RUNNIT_SMOKE_DENIED="$denied" \
  xcrun simctl launch --terminate-running-process "$udid" "$bundle"
echo "Preview launched; checking React/native marker"
data="$(xcrun simctl get_app_container "$udid" "$bundle" data)"
prefix="$data/Library/Caches/runnit-smoke-$nonce"
for surface in "${surfaces[@]}"; do
  marker="$prefix-$surface.json"
  for ((i=0;i<60;i++)); do
    [[ ! -f "$marker" ]] || break
    sleep 1
  done
  [[ -f "$marker" ]] || { echo "No React/bridge/vault smoke marker for $surface"; exit 1; }
  xcrun simctl io "$udid" screenshot "smoke/$surface.png"
  python3 - "$marker" "$nonce" "$surface" "$RUNNIT_SMOKE_MODE" <<'PY'
import json, sys
from pathlib import Path
result=json.loads(Path(sys.argv[1]).read_text())
schema="runnit-ios-smoke-v3" if sys.argv[4]=="offline" else "runnit-ios-smoke-v2"
expected={"nonce":sys.argv[2],"schema":schema,"surface":sys.argv[3],"sensorBridge":True,"vaultRoundTrip":True}
if sys.argv[3]=="denied":
    expected["locationAuthorization"]="denied"
if result != expected or result["sensorBridge"] is not True or result["vaultRoundTrip"] is not True:
    raise SystemExit("Simulator startup marker mismatch")
PY
  if [[ "$surface" == intro || ( "$surface" == home && "$denied" == 1 ) ]]; then
    touch "$prefix-$surface.captured"
  fi
done
python3 - "$GITHUB_SHA" "$RUNNIT_SMOKE_MODE" <<'PY'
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
Path("smoke/result.json").write_text(json.dumps(report,indent=2)+"\n")
print("Intro and Home captured after bridge and synthetic Keychain checks")
PY
