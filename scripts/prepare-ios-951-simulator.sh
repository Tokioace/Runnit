#!/usr/bin/env bash
# Build an isolated offline predecessor for one in-place simulator upgrade.
# No signing credentials, generated project patches or installed app changes.
set -euo pipefail
umask 077
[[ $# == 2 && "$(uname -s)" == Darwin ]] || { echo "Expected macOS, pinned source and empty output directory"; exit 1; }
readonly commit=42b5e79ab4439a0a3bd2f7c7eb74814665fe76c5
tools="$(cd "$(dirname "$0")" && pwd -P)"
checkout="$(cd "$1" && pwd -P)"
export GIT_NO_REPLACE_OBJECTS=1
[[ "$(git -C "$checkout" rev-parse --show-toplevel)" == "$checkout" ]]
[[ "$(git -C "$checkout" rev-parse --verify HEAD)" == "$commit" ]]
status="$(git -C "$checkout" status --porcelain=v1 --untracked-files=all)"
[[ -z "$status" ]] || { echo "Expected clean historical checkout"; exit 1; }
[[ ! -L "$2" ]]
mkdir -p "$2"
target="$(cd "$2" && pwd -P)"
[[ "$target/" != "$checkout/"* && -z "$(ls -A "$target")" ]] || { echo "Expected empty separate destination"; exit 1; }
major="$(xcodebuild -version | awk '/^Xcode / {split($2,v,".");print v[1]}')"
[[ "$major" =~ ^[0-9]+$ && "$major" -ge 26 ]] || { echo "Xcode 26+ required"; exit 1; }

# The historic tree also tracks stale dist and node_modules. Export only
# pinned inputs from the commit, never copy the working tree or dotenv files.
work="$target/source"
mkdir "$work" "$target/www"
git -C "$checkout" archive "$commit" -- src public native/ios-preview scripts index.html \
  package.json package-lock.json vite.config.ts tsconfig.json tailwind.config.js postcss.config.js |
  tar -xf - -C "$work"
python3 -B "$tools/instrument-ios-951.py" "$work"
(
  cd "$work"
  # Exclude Vite, release and runner variables inherited from the current job.
  clean=(env -i "HOME=$HOME" "PATH=$PATH" "TMPDIR=${TMPDIR:-/tmp}" CI=true RUNNIT_NATIVE_BACKEND_MODE=offline)
  "${clean[@]}" npm ci --ignore-scripts --no-fund --no-audit
  "${clean[@]}" node scripts/build-native-preview-web.mjs
  python3 -B "$tools/instrument-ios-951.py" "$work" --verify-built-web
  grep -q -F 'sb-runnit-upgrade951-auth-token' dist/assets/*.js
  grep -q -F 'sb-runnit-preview-auth-token' dist/assets/*.js
  grep -q -F 'runnit-ios-offline-account-v1' dist/assets/*.js
  cp -R dist/. "$target/www/"
)
cd "$target"
printf '{"schema":"runnit-ios-upgrade-source-v1","commit":"%s","webInstrumented":true}\n' "$commit" > www/upgrade-951-source.json
for file in package.json package-lock.json capacitor.config.json PrivacyInfo.xcprivacy Runnit-AppIcon.png \
            RunnitSessionVault.swift RunnitSensorProbe.swift RunnitSprintEstimator.swift; do
  cp "$work/native/ios-preview/$file" .
done
for file in build-ios-preview.sh smoke-ios-preview.sh verify-ios-project.py install-ios-vault.py; do
  cp "$work/scripts/$file" .
done

npm ci --ignore-scripts --no-fund --no-audit
cmp package-lock.json "$work/native/ios-preview/package-lock.json"
bash build-ios-preview.sh --prepare-only
python3 verify-ios-project.py --verify
plutil -lint ios/App/App/Info.plist

# The 951 workflow supplied the build number only on the archive command.
# Use that one setting on the original Debug simulator invocation instead.
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$target/derived" CURRENT_PROJECT_VERSION=951 \
  CODE_SIGNING_ALLOWED=YES CODE_SIGNING_REQUIRED=YES CODE_SIGN_IDENTITY="-" CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM="" build
python3 verify-ios-project.py --verify-built-app
app=derived/Build/Products/Debug-iphonesimulator/App.app
codesign --verify "$app"
[[ ! -e "$app/embedded.mobileprovision" ]]
[[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")" == app.runnit.ios ]]
[[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$app/Info.plist")" == 1.0 ]]
[[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleVersion' "$app/Info.plist")" == 951 ]]
cmp www/upgrade-951-source.json "$app/public/upgrade-951-source.json"
cmp www/index.html "$app/public/index.html"
echo "Verified offline simulator predecessor 1.0 (951), original native sources and instrumented web build."
