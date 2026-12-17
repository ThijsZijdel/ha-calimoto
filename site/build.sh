#!/bin/sh
# Packs the committed integration into the download the page links to.
set -eu
cd "$(dirname "$0")/.."
version=$(git show HEAD:custom_components/calimoto/manifest.json | sed -n 's/.*"version": "\(.*\)".*/\1/p')
file="calimoto-$version.zip"
grep -q "/calimoto/$file" site/calimoto/index.html || { echo "The page doesn't link to $file" >&2; exit 1; }
rm -f site/calimoto/calimoto-*.zip
git archive --format=zip -o "site/calimoto/$file" HEAD custom_components/calimoto
echo "site/calimoto/$file"
