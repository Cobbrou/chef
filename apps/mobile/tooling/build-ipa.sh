#!/usr/bin/env bash
# Builds Chef for iPhone without a signature: whoever installs the IPA signs it with their Apple ID.
# Needs Xcode, CocoaPods and the installed dependencies. Replaces apps/mobile/ios.
set -euo pipefail

output="${1:?Usage: build-ipa.sh <output.ipa>}"
mkdir -p "$(dirname "$output")"
output="$(cd "$(dirname "$output")" && pwd)/$(basename "$output")"
cd "$(dirname "$0")/.."
version="$(node -p 'require("./package.json").version')"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
export LANG=en_US.UTF-8

bunx expo prebuild --platform ios --clean --no-install
(cd ios && pod install)
xcodebuild -workspace ios/Chef.xcworkspace -scheme Chef -configuration Release \
  -sdk iphoneos -destination generic/platform=iOS -derivedDataPath "$work/build" \
  -quiet CODE_SIGNING_ALLOWED=NO build

mkdir "$work/Payload"
ditto "$work/build/Build/Products/Release-iphoneos/Chef.app" "$work/Payload/Chef.app"
app="$work/Payload/Chef.app"

plist() { /usr/libexec/PlistBuddy -c "Print :$1" "$app/Info.plist"; }
[[ "$(plist CFBundleIdentifier)" == dev.chef.mobile ]]
[[ "$(plist CFBundleShortVersionString)" == "$version" ]]
[[ "$(lipo -archs "$app/Chef")" == arm64 ]]
[[ -s "$app/main.jsbundle" ]]
for usage in NSCameraUsageDescription NSLocalNetworkUsageDescription NSPhotoLibraryUsageDescription; do
  plist "$usage" > /dev/null
done

rm -f "$output"
(cd "$work" && zip -qry "$output" Payload)
echo "Built $output: Chef $version ($(plist CFBundleVersion)), iOS $(plist MinimumOSVersion) or later"
