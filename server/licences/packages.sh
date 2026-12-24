#!/bin/sh
# Writes the list of system packages and .NET packages in the API image, with their licences, source addresses and licence texts.
#   packages.sh <root of the base image> <folder of the restored NuGet packages> <common-licenses folder of Ubuntu> <server/licences> <output root>
# The base image has the copyright file of every package, but not the common licence texts these files point to; they are added.
# Stops for a package that is not in ubuntu.txt or nuget.txt, for a changed copyright file or licence, and for a missing text.
# Runs in the build stage: the image has no shell. Tests: scripts/image-licences.test.mjs.
set -eu
base=$1 nuget=$2 common=$3 licences=$4 out=$5/usr/share/licenses/morph common_out=$5/usr/share/common-licenses
bad=0
problem() { echo "Licence list of the API image: $1" >&2; bad=1; }

# The line of a package in a table, with the spaces around the bars removed.
row() { awk -v name="$2" '!/^#/ { gsub(/ *[|] */, "|"); sub(/ +$/, ""); if (substr($0, 1, index($0, "|") - 1) == name) { print; exit } }' "$1"; }
field() { printf '%s' "$1" | cut -d'|' -f"$2"; }
# Copies a common licence text; a name such as GPL is a link to the newest version, so the text itself is copied.
common_text() {
  if [ -s "$common/$1" ]; then install -m 644 "$common/$1" "$common_out/$1"; else problem "the common licence text $1 (for $2) is missing"; fi
}

mkdir -p "$out/texts" "$common_out"
# Where the source of the GPL, LGPL and MPL parts is. SOURCE_IMAGE is set by the image workflow for a release.
if [ -n "${SOURCE_IMAGE:-}" ]; then
  cat > "$out/SOURCE.txt" <<EOF
The source code of the system packages under the GPL, LGPL or MPL in this image is in the container image
    $SOURCE_IMAGE
at the same registry as this image. To copy it into the folder morph-sources:
    docker create --platform linux/amd64 --name morph-sources $SOURCE_IMAGE && docker cp morph-sources:/sources ./morph-sources && docker rm morph-sources
EOF
else
  cat > "$out/SOURCE.txt" <<EOF
This image was not built by a Morph release, so no source image belongs to it.
PACKAGES.txt, next to this file, says where the source of each package is published.
EOF
fi
list=$out/PACKAGES.txt
cat > "$list" <<'EOF'
Packages in the Morph API image
===============================

Each package keeps its own licence. The common licence texts are in /usr/share/common-licenses/.
SOURCE.txt, next to this file, says where to get the source of the GPL, LGPL and MPL parts.

System packages (Ubuntu)
------------------------

EOF

count=0
packages=$(mktemp)
awk '/^Package: / { p = $2; s = $2; v = ""; sv = "" } /^Source: / { s = $2; sv = $3; gsub(/[()]/, "", sv) } /^Version: / { v = $2 }
  !NF && p { print p, v, s, (sv ? sv : v); p = "" } END { if (p) print p, v, s, (sv ? sv : v) }' "$base/var/lib/dpkg/status" > "$packages"
while read -r name version source source_version; do
  count=$((count + 1))
  line=$(row "$licences/ubuntu.txt" "$name")
  copyright=/usr/share/doc/$name/copyright
  if [ -z "$line" ]; then problem "$name $version is not in server/licences/ubuntu.txt"; continue; fi
  if [ ! -s "$base$copyright" ]; then problem "$name $version has no copyright file"; continue; fi
  sha=$(sha256sum < "$base$copyright" | cut -d' ' -f1)
  [ "$sha" = "$(field "$line" 3)" ] || problem "the copyright file of $name $version changed (sha256 now $sha): read it, then update server/licences/ubuntu.txt"
  # Every common text the copyright file points to (a full stop after the name ends the sentence).
  refs=$(grep -o '/usr/share/common-licenses/[A-Za-z0-9.+-]*[A-Za-z0-9+]' "$base$copyright" | sed 's#.*/##' | sort -u) || true
  for text in $refs; do common_text "$text" "$name"; done
  cat >> "$list" <<EOF
$name $version
    Licence: $(field "$line" 2)
    Texts:   $copyright
    Source:  https://launchpad.net/ubuntu/+source/$source/$source_version

EOF
done < "$packages"
rm "$packages"
[ "$count" -gt 0 ] || problem "no packages found in the dpkg status file"

cat >> "$list" <<'EOF'
Inside the program (NuGet packages)
-----------------------------------

EOF
count=0
for dir in "$nuget"/*/*/; do
  [ -d "$dir" ] || continue
  dir=${dir%/}
  version=${dir##*/}
  id=${dir%/*}; id=${id##*/}
  spec=$dir/$id.nuspec
  [ -f "$spec" ] || continue
  count=$((count + 1))
  name=$(printf '%s' "$id" | sed -E 's/linux-[a-z0-9]+/linux-*/')
  line=$(row "$licences/nuget.txt" "$name")
  if [ -z "$line" ]; then problem "$id $version is not in server/licences/nuget.txt"; continue; fi
  licence=$(sed -n 's/.*<license type="expression">\([^<]*\)<.*/\1/p' "$spec" | head -n 1)
  [ "$licence" = "$(field "$line" 2)" ] || problem "$id $version has the licence \"$licence\", nuget.txt says \"$(field "$line" 2)\""
  case $(field "$line" 3) in
    build) continue ;;
    binary) ;;
    *) problem "$id: the third column of nuget.txt must be binary or build"; continue ;;
  esac
  names=
  for text in $(field "$line" 4); do
    case $text in
      common:*) common_text "${text#common:}" "$id"; names="$names /usr/share/common-licenses/${text#common:}"; continue ;;
      package:*) from=$dir/${text#package:}; to=texts/$id-${text#package:} ;;
      *) from=$licences/$text; to=$text ;;
    esac
    if [ -s "$from" ]; then install -m 644 "$from" "$out/$to"; names="$names $to"; else problem "$text (for $id $version) is missing"; fi
  done
  [ -n "$names" ] || problem "$id $version has no licence text"
  repository=$(sed -n 's/.*<repository .*url="\([^"]*\)".*/\1/p' "$spec" | head -n 1)
  commit=$(sed -n 's/.*<repository .*commit="\([^"]*\)".*/\1/p' "$spec" | head -n 1)
  copyright=$(sed -n 's/.*<copyright>\([^<]*\)<.*/\1/p' "$spec" | head -n 1)
  cat >> "$list" <<EOF
$id $version
    Licence: $licence${copyright:+ ($copyright)}
    Texts:  $names
    Source:  $repository${commit:+, commit $commit}

EOF
done
[ "$count" -gt 0 ] || problem "no NuGet packages found in $nuget"

if [ "$bad" -ne 0 ]; then exit 1; fi
echo "Licence list of the API image: $(grep -c '^    Licence:' "$list") entries."
