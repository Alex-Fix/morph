#!/usr/bin/env bash
# Downloads the speech-to-text models (Whisper, ONNX, 8-bit) from Hugging Face to OUR server's folder, once, at deploy time.
# The browser never talks to Hugging Face: nginx serves these files from /models/ (see deploy/nginx/morph.conf).
#
#   deploy/fetch-models.sh [target-dir]       default target: ~/morph-live/models
#
# Every file is checked against deploy/models.sha256 (sha256sum format, paths relative to the target). Files that are
# already present and correct are skipped, so running it again is safe. A wrong or partial file is deleted and fails the run.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
target="${1:-$HOME/morph-live/models}"
list="$here/models.sha256"

# Folder name under /models/  ->  Hugging Face repository and the exact commit that the checksums were taken from.
declare -A repo=( [whisper-tiny]=Xenova/whisper-tiny [whisper-base]=Xenova/whisper-base )
declare -A rev=(  [whisper-tiny]=5332fcc35e32a33b86612b9a57a89be7906102b1 [whisper-base]=64da57285918e20ea79ea5c88eed7197933abaa8 )

[[ -f "$list" ]] || { echo "Missing $list" >&2; exit 1; }
command -v curl >/dev/null || { echo "curl is required" >&2; exit 1; }
command -v sha256sum >/dev/null || { echo "sha256sum is required" >&2; exit 1; }

mkdir -p "$target"
total=0
while read -r sum rel; do
  [[ -z "${sum:-}" || "$sum" == \#* ]] && continue
  rel="${rel#\*}"
  name="${rel%%/*}"
  path="${rel#*/}"
  [[ -n "${repo[$name]:-}" && "$rel" != *..* ]] || { echo "Unknown entry in models.sha256: $rel" >&2; exit 1; }
  dest="$target/$rel"
  if [[ -f "$dest" ]] && [[ "$(sha256sum "$dest" | cut -d' ' -f1)" == "$sum" ]]; then
    echo "ok       $rel"
  else
    mkdir -p "$(dirname "$dest")"
    echo "fetching $rel"
    curl -fsSL --retry 3 --retry-delay 2 -o "$dest.part" "https://huggingface.co/${repo[$name]}/resolve/${rev[$name]}/$path"
    got="$(sha256sum "$dest.part" | cut -d' ' -f1)"
    if [[ "$got" != "$sum" ]]; then
      rm -f "$dest.part"
      echo "Checksum mismatch for $rel (expected $sum, got $got). Nothing was kept." >&2
      exit 1
    fi
    mv "$dest.part" "$dest"
  fi
  total=$((total + $(stat -c %s "$dest")))
done < "$list"

echo
for d in "$target"/whisper-*/; do
  [[ -d "$d" ]] && printf '%8s  %s\n' "$(du -sh "$d" | cut -f1)" "$d"
done
echo "All files verified ($((total / 1048576)) MB in total) in $target"
