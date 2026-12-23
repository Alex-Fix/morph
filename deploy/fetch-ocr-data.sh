#!/usr/bin/env bash
# Downloads the OCR language data (tessdata_fast, the small LSTM models) from GitHub to OUR server's folder, once, at deploy time.
# The browser never talks to GitHub: the host serves these files from /ocr-lang/ (the folder is not part of the build output).
#
#   deploy/fetch-ocr-data.sh [target-dir]       default target: ~/morph-live/ocr-lang      (dev: web/public/ocr-lang)
#
# Every file is checked against deploy/ocr-data.sha256 (sha256 of the raw .traineddata), then written as <lang>.traineddata.gz,
# the form tesseract.js asks for, into a folder named after the first 7 characters of the pinned commit. The host caches the
# folder as immutable, so a new commit means a new folder name here and in web/src/app/core/ocr/ocr-assets.ts.
# Existing correct files are skipped, and nothing half-written is left in the target.
# The folder also gets a NOTICE.txt with the licence (deploy/notices/, written by "npm run licences" in web/).
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
target="${1:-$HOME/morph-live/ocr-lang}"
list="$here/ocr-data.sha256"
rev=87416418657359cb625c412a48b6e1d6d41c29bd
folder="tessdata-fast-${rev:0:7}"

[[ -f "$list" ]] || { echo "Missing $list" >&2; exit 1; }
for c in curl sha256sum gzip; do command -v "$c" >/dev/null || { echo "$c is required" >&2; exit 1; }; done

target="${target%/}"
mkdir -p "$target/$folder"
tmp="$(mktemp -d "$target/$folder/.fetch.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT

[[ -f "$here/notices/$folder.txt" ]] || { echo "Missing $here/notices/$folder.txt" >&2; exit 1; }
cp "$here/notices/$folder.txt" "$target/$folder/NOTICE.txt"

total=0
while read -r sum file || [[ -n "${sum:-}" ]]; do
  [[ -z "${sum:-}" || "$sum" == \#* ]] && continue
  [[ "$sum" =~ ^[0-9a-f]{64}$ ]] || { echo "Not a sha256 value in ocr-data.sha256: $sum" >&2; exit 1; }
  [[ "$file" =~ ^[a-z_]{3,12}\.traineddata$ ]] || { echo "Unexpected file name in ocr-data.sha256: $file" >&2; exit 1; }
  dest="$target/$folder/$file.gz"
  if [[ -f "$dest" ]] && [[ "$(gzip -dc "$dest" | sha256sum | cut -d' ' -f1)" == "$sum" ]]; then
    echo "ok       $file"
  else
    echo "fetching $file"
    curl -fsSL --proto '=https' --proto-redir '=https' --retry 3 -o "$tmp/$file" "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/$rev/$file"
    [[ "$(sha256sum "$tmp/$file" | cut -d' ' -f1)" == "$sum" ]] || { echo "Checksum mismatch for $file" >&2; exit 1; }
    gzip -9 -n -c "$tmp/$file" > "$tmp/$file.gz"
    mv "$tmp/$file.gz" "$dest"
    rm -f "$tmp/$file"
  fi
  total=$((total + $(stat -c %s "$dest")))
done < "$list"

echo "All files verified ($((total / 1048576)) MB) in $target/$folder"
