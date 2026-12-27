#!/bin/sh
# Builds every Shortcut and signs it into dist-shortcuts/. iPhones add only signed files.
# Needs a Mac that is signed in to iCloud; Apple's tool sends the file to Apple. Usage: packs/sign.sh [--untested]
set -e
cd "$(dirname "$0")/.."
out=dist-shortcuts
[ "$1" = --untested ] && out=dist-shortcuts/untested
rm -rf build
python3 packs/build.py "$@" build
mkdir -p "$out"
rm -f "$out"/*.shortcut
for file in build/*.shortcut; do
  # The file name becomes the name of the Shortcut, and Shortwire runs packs by name. So do not rename these.
  shortcuts sign --mode anyone --input "$file" --output "$out/$(basename "$file")"
  echo "signed $(basename "$file")"
done
