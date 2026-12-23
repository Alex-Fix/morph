#!/usr/bin/env bash
# Starts a web image and checks that it serves every licence notice as text.
#   web/docker/check-notices.sh <image> [extra docker run options]
set -euo pipefail
image=$1; shift
id=$(docker run -d -p 127.0.0.1::8080 "$@" "$image")
trap 'docker rm -f "$id" >/dev/null' EXIT
base="http://$(docker port "$id" 8080/tcp | head -n 1)"
if ! curl -fsS -o /dev/null --retry 15 --retry-delay 1 --retry-all-errors "$base/healthz"; then docker logs "$id"; exit 1; fi

# Path on the site of every notice in the image. /models and /ocr-lang are next to the web root, not in it.
paths=$(docker exec "$id" find /usr/share/nginx/html /usr/share/nginx/models /usr/share/nginx/ocr-lang -name NOTICE.txt | sed -e 's#^/usr/share/nginx/html/#/#' -e 's#^/usr/share/nginx/#/#' | sort)
for folder in ffmpeg ort ocr models ocr-lang; do
  grep -q "^/$folder/" <<<"$paths" || { echo "No NOTICE.txt under /$folder/ in the image"; exit 1; }
done
bad=0
for path in /licences/third-party.txt /licences/csharp.txt /licences/ffmpeg-source.txt $paths; do
  got=$(curl -sS -o /dev/null -w '%{http_code} %{content_type} %{size_download}' "$base$path")
  echo "$path: $got"
  [[ $got =~ ^200\ text/plain.*\ [1-9][0-9]*$ ]] || { echo "  expected 200 as text/plain"; bad=1; }
done
exit "$bad"
