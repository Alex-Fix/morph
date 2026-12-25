#!/usr/bin/env bash
# Downloads the speech-to-text models (Whisper, ONNX, 8-bit) and the background-removal model (U-2-Netp, ONNX) from Hugging Face, the model that
# finds notes (SwiftF0, ONNX) from GitHub, and the piano models (Transkun V2 and Beat This!, converted to ONNX by deploy/export-piano-models.py) and the
# piano sound (Salamander Grand Piano, made by deploy/make-piano-samples.py) from releases of this repository, to OUR server's folder, once, at deploy time.
# The browser never talks to either: nginx serves these files from /models/ (the host that serves the site must expose the folder at /models/).
#
#   deploy/fetch-models.sh [target-dir] [name]     default target: ~/morph-live/models; with a name ("swiftf0") only folders that start with it
#
# Every file is checked against deploy/models.sha256 (sha256sum format, paths relative to the target). Files that are
# already present and correct are skipped, so running it again is safe. A wrong or partial file never reaches the target:
# downloads go to a temporary folder next to it (removed on exit, so nothing half-written can be served) and are moved in
# only after the checksum matches.
#
# The folder names carry the first 7 characters of the pinned commit (whisper-tiny-5332fcc, u2netp-7112208, swiftf0-9495fd3). nginx caches
# /models/ as immutable, so changing a revision means a new folder name here, in models.sha256 and in
# web/src/app/core/speech/speech-models.ts, web/src/app/tools/bgremove/bg-model.ts, web/src/app/tools/audio/notes-model.ts, piano-model.ts or piano-samples.ts (specs check that models.sha256 and those files agree).
#
# The folders of the piano models and the piano sound are the tags of their releases (piano-models-1, piano-samples-1): never replace a file of such a
# release, make piano-models-2 or piano-samples-2.
#
# Every model folder also gets a NOTICE.txt with the licence (deploy/notices/<folder>.txt, written by "npm run licences" in web/).
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
target="${1:-$HOME/morph-live/models}"
only="${2:-}"
list="$here/models.sha256"

# Folder name under /models/  ->  repository (on Hugging Face, or on GitHub with "github:" in front) and the exact commit that the checksums were taken from.
# "release:" is a GitHub release, and the tag is both the revision and the folder.
declare -A repo=( [whisper-tiny-5332fcc]=Xenova/whisper-tiny [whisper-base-64da572]=Xenova/whisper-base [u2netp-7112208]=BritishWerewolf/U-2-Netp [swiftf0-9495fd3]=github:lars76/swift-f0 [piano-models-1]=release:Alex-Fix/morph [piano-samples-1]=release:Alex-Fix/morph )
declare -A rev=(  [whisper-tiny-5332fcc]=5332fcc35e32a33b86612b9a57a89be7906102b1 [whisper-base-64da572]=64da57285918e20ea79ea5c88eed7197933abaa8 [u2netp-7112208]=7112208dbac3a3642496c8d54e2f0f9bb3dc1dc8 [swiftf0-9495fd3]=9495fd31a532c28aa799fb24b93df77dd8bd7d31 [piano-models-1]=piano-models-1 [piano-samples-1]=piano-samples-1 )

[[ -f "$list" ]] || { echo "Missing $list" >&2; exit 1; }
command -v curl >/dev/null || { echo "curl is required" >&2; exit 1; }
command -v sha256sum >/dev/null || { echo "sha256sum is required" >&2; exit 1; }

target="${target%/}"
mkdir -p "$target"
tmp="$(mktemp -d "$target.fetch.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT

for name in "${!repo[@]}"; do
  [[ "$name" == "$only"* ]] || continue
  [[ -f "$here/notices/$name.txt" ]] || { echo "Missing $here/notices/$name.txt" >&2; exit 1; }
  mkdir -p "$target/$name"
  cp "$here/notices/$name.txt" "$target/$name/NOTICE.txt"
done

total=0
# "|| [[ -n ${sum:-} ]]" also handles a last line without a newline.
while read -r sum rel || [[ -n "${sum:-}" ]]; do
  [[ -z "${sum:-}" || "$sum" == \#* ]] && continue
  rel="${rel#\*}"
  [[ "$sum" =~ ^[0-9a-f]{64}$ ]] || { echo "Not a sha256 value in models.sha256: $sum" >&2; exit 1; }
  [[ "$rel" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._/-]+$ && "$rel" != *..* ]] || { echo "Unexpected path in models.sha256: $rel" >&2; exit 1; }
  name="${rel%%/*}"
  path="${rel#*/}"
  [[ -n "${repo[$name]:-}" ]] || { echo "Unknown folder in models.sha256: $name" >&2; exit 1; }
  [[ "$name" == *-"${rev[$name]:0:7}" || ( "${repo[$name]}" == release:* && "$name" == "${rev[$name]}" ) ]] || { echo "Folder $name does not end with its revision" >&2; exit 1; }
  [[ "$name" == "$only"* ]] || continue
  dest="$target/$rel"
  if [[ -f "$dest" ]] && [[ "$(sha256sum "$dest" | cut -d' ' -f1)" == "$sum" ]]; then
    echo "ok       $rel"
  else
    echo "fetching $rel"
    part="$tmp/file"
    case "${repo[$name]}" in
      release:*) url="https://github.com/${repo[$name]#release:}/releases/download/${rev[$name]}/$path" ;;
      github:*) url="https://raw.githubusercontent.com/${repo[$name]#github:}/${rev[$name]}/$path" ;;
      *) url="https://huggingface.co/${repo[$name]}/resolve/${rev[$name]}/$path" ;;
    esac
    curl -fsSL --proto '=https' --proto-redir '=https' --retry 3 --retry-delay 2 -o "$part" "$url"
    got="$(sha256sum "$part" | cut -d' ' -f1)"
    if [[ "$got" != "$sum" ]]; then
      echo "Checksum mismatch for $rel (expected $sum, got $got). Nothing was kept." >&2
      exit 1
    fi
    mkdir -p "$(dirname "$dest")"
    mv "$part" "$dest"
  fi
  total=$((total + $(stat -c %s "$dest")))
done < "$list"

((total > 0)) || { echo "No model folder starts with \"$only\"" >&2; exit 1; }

echo
for d in "$target"/whisper-*/ "$target"/u2netp-*/ "$target"/swiftf0-*/ "$target"/piano-*/; do
  [[ -d "$d" ]] && printf '%8s  %s\n' "$(du -sh "$d" | cut -f1)" "$d"
done
echo "All files verified ($((total / 1048576)) MB in total) in $target"
