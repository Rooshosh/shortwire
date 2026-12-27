#!/bin/sh
# Builds the three helpers. Usage: build_tools.sh OUT
set -e
cd "$(dirname "$0")"
out=$1
mkdir -p "$out/ntfy.app"
sim="xcrun -sdk iphonesimulator clang -arch arm64 -mios-simulator-version-min=27.0 -fobjc-arc"
$sim -framework Foundation library.m -o "$out/library"
$sim -framework UIKit -framework UserNotifications stub_ntfy.m -o "$out/ntfy.app/ntfy"
clang -fobjc-arc -framework Foundation -framework CoreGraphics -framework Vision read_screen.m -o "$out/read_screen"
cat > "$out/ntfy.app/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>io.heckel.ntfy</string>
<key>CFBundleName</key><string>ntfy</string>
<key>CFBundleExecutable</key><string>ntfy</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1</string>
<key>CFBundleVersion</key><string>1</string>
<key>MinimumOSVersion</key><string>27.0</string>
<key>UILaunchScreen</key><dict/>
<key>UIApplicationSceneManifest</key><dict><key>UIApplicationSupportsMultipleScenes</key><false/></dict>
</dict></plist>
PLIST
codesign -s - -f "$out/library" "$out/ntfy.app"
