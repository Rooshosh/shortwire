#!/bin/sh
# Builds the Shortcuts and signs them into dist-shortcuts/. iPhones add only signed files.
# Needs a Mac that is signed in to iCloud; Apple's tool sends the file to Apple.
# Usage: packs/sign.sh [--untested] ["Shortwire" "Shortwire Device" ...]      without names: all of them
set -e
cd "$(dirname "$0")/.."
out=dist-shortcuts
untested=
if [ "$1" = --untested ]; then untested=$1; out=dist-shortcuts/untested; shift; fi
rm -rf build
python3 packs/build.py $untested build
mkdir -p "$out"
if [ $# = 0 ]; then
  rm -f "$out"/*.shortcut
  for file in build/*.shortcut; do set -- "$@" "$(basename "$file" .shortcut)"; done
fi
for name; do
  # The file name becomes the name of the Shortcut, and Shortwire runs packs by name. So do not rename these.
  shortcuts sign --mode anyone --input "build/$name.shortcut" --output "$out/$name.shortcut"
  echo "signed $name"
done
