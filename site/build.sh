#!/bin/sh
# Packs the committed integration into the download the page links to.
set -eu
cd "$(dirname "$0")/.."
version=$(git show HEAD:custom_components/calimoto/manifest.json | sed -n 's/.*"version": "\(.*\)".*/\1/p')
file="calimoto-$version.zip"
git show HEAD:site/calimoto/index.html | grep -Fq "/releases/download/$version/$file" || {
  echo "The committed page doesn't link to $file" >&2
  exit 1
}
archive="$PWD/site/calimoto/$file"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
git archive --format=tar -o "$stage/source.tar" HEAD custom_components/calimoto LICENSE
tar -xf "$stage/source.tar" -C "$stage"
mv "$stage/LICENSE" "$stage/custom_components/calimoto/LICENSE"
(cd "$stage" && zip -qr release.zip custom_components)
mv "$stage/release.zip" "$archive"
echo "site/calimoto/$file"
