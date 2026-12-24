#!/usr/bin/env bash
# Checks the licence list inside a built image (web or API): every package has an entry, every text and every common licence is there.
#   scripts/check-image-licences.sh <image> [the source image that SOURCE.txt and the label have to name]
# Reads the files out of the image, so it also works for the API image, which has no shell.
set -euo pipefail
image=$1 sources=${2:-}
dir=$(mktemp -d)
id=$(docker create "$image")
trap 'docker rm "$id" >/dev/null; rm -rf "$dir"' EXIT
fail() { echo "$image: $1"; exit 1; }

mkdir -p "$dir/usr/share"
docker cp -q "$id:/usr/share/licenses" "$dir/usr/share/licenses" || fail "no /usr/share/licenses"
own=/usr/share/licenses/morph
list=$dir$own/PACKAGES.txt
[ -s "$list" ] || fail "no $own/PACKAGES.txt"
[ -s "$dir$own/SOURCE.txt" ] || fail "no $own/SOURCE.txt"
if [ -n "$sources" ]; then
  grep -qxF -- "    $sources" "$dir$own/SOURCE.txt" || fail "SOURCE.txt does not name $sources"
  label=$(docker inspect --format '{{index .Config.Labels "io.github.alex-fix.morph.sources"}}' "$id")
  [ "$label" = "$sources" ] || fail "the sources label is '$label', not $sources"
fi

if docker cp -q "$id:/lib/apk/db/installed" "$dir/packages" 2>/dev/null; then
  packages=$(awk '/^P:/ { p = substr($0, 3) } /^V:/ { print p, substr($0, 3) }' "$dir/packages" | sort -u)
elif docker cp -q "$id:/var/lib/dpkg/status" "$dir/packages" 2>/dev/null; then
  packages=$(awk '/^Package: / { p = $2 } /^Version: / { print p, $2 }' "$dir/packages" | sort -u)
  docker cp -q "$id:/usr/share/doc" "$dir/usr/share/doc"
  docker cp -q "$id:/usr/share/common-licenses" "$dir/usr/share/common-licenses" || fail "no /usr/share/common-licenses"
  while read -r text; do
    [ -s "$dir$text" ] || fail "a copyright file points to $text, which is not in the image"
  done < <(grep -rhoE '/usr/share/common-licenses/[A-Za-z0-9.+-]*[A-Za-z0-9+]' "$dir/usr/share/doc" | sort -u)
else
  fail "no package database"
fi
[ -n "$packages" ] || fail "the package database is empty"
while read -r package; do
  grep -qxF -- "$package" "$list" || fail "$package is not in PACKAGES.txt"
done <<<"$packages"

texts=0
while read -r text; do
  case $text in /*) path=$text ;; texts/*) path=$own/$text ;; *) path=$own/texts/$text ;; esac
  [ -s "$dir$path" ] || fail "$path is missing or empty"
  texts=$((texts + 1))
done < <(sed -n 's/^    Texts: *//p' "$list" | tr -s ' ' '\n' | sort -u)
[ "$texts" -gt 0 ] || fail "PACKAGES.txt names no licence texts"
grep -q '^    Licence: *$' "$list" && fail "a package has no licence"
echo "$image: $(wc -l <<<"$packages") installed packages listed, $texts licence texts present."
