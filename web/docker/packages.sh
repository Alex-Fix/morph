#!/bin/sh
# Writes the list of system packages of the web image, with their licences, source addresses and licence texts.
#   packages.sh <apk database of the base image> <apk database after apk upgrade> <web/docker/licences> <output folder>
# The base image's versions are listed too: their files stay in a lower layer, so the image carries both.
# Stops for a package that is not in packages.txt, has another licence there, or names a text that is not in texts/.
# Runs in the image itself (BusyBox sh and awk). Tests: scripts/image-licences.test.mjs.
set -eu
before=$1 after=$2 licences=$3 out=$4

mkdir -p "$out"
cp -R "$licences/texts" "$out/texts"
# Where the source of the GPL, LGPL and MPL system packages is (not of the engines of the web app). SOURCE_IMAGE is set by the image workflow for a release.
if [ -n "${SOURCE_IMAGE:-}" ]; then
  cat > "$out/SOURCE.txt" <<EOF
The source code of the system packages under the GPL, LGPL or MPL in this image is in the container image
    $SOURCE_IMAGE
at the same registry as this image. To copy it into the folder morph-sources:
    docker create --platform linux/amd64 --name morph-sources $SOURCE_IMAGE && docker cp morph-sources:/sources ./morph-sources && docker rm morph-sources
It does not have the source of the engines of the web app, such as FFmpeg (@ffmpeg/core) and Pyodide. For those see
/usr/share/nginx/html/licences/ffmpeg-source.txt and the NOTICE.txt files next to the engines.
EOF
else
  cat > "$out/SOURCE.txt" <<EOF
This image was not built by a Morph release, so no source image belongs to it.
PACKAGES.txt, next to this file, says where the source of each system package is published.
For the engines of the web app, such as FFmpeg (@ffmpeg/core) and Pyodide, see
/usr/share/nginx/html/licences/ffmpeg-source.txt and the NOTICE.txt files next to the engines.
EOF
fi
awk -v texts="$out/texts/" '
function problem(text) { print "Licence list of the web image: " text > "/dev/stderr"; bad = 1 }
function add(where, list, n, i, file, line) {
  if (!p["P"]) return
  count[where]++
  if (!(p["P"] in licence)) problem(p["P"] " " p["V"] " (licence: " p["L"] ") is not in web/docker/licences/packages.txt")
  else if (licence[p["P"]] != p["L"]) problem(p["P"] " " p["V"] " has the licence \"" p["L"] "\", packages.txt says \"" licence[p["P"]] "\"")
  else {
    n = split(files[p["P"]], list, " ")
    if (!n) problem(p["P"] " has no licence text in packages.txt")
    for (i = 1; i <= n; i++) {
      file = texts list[i]
      if ((getline line < file) <= 0) problem("texts/" list[i] " (for " p["P"] ") is missing or empty")
      close(file)
    }
  }
  if (where == "before") { key[++olds] = p["P"] " " p["V"] } else now[p["P"] " " p["V"]] = 1
  if (p["c"]) source = "package \"" p["o"] "\" of Alpine Linux, recipe in https://github.com/alpinelinux/aports/tree/" p["c"]
  else if (p["P"] == "nginx") {
    split(p["V"], v, "-r") # 1.2.3-r4 is release 1.2.3-4 of the nginx.org packaging
    source = "https://nginx.org/download/nginx-" v[1] ".tar.gz, package recipes in https://github.com/nginx/pkg-oss/tree/" v[1] "-" v[2]
  } else problem(p["P"] " " p["V"] " names no source commit and web/docker/packages.sh knows no source address for it")
  entry[where, p["P"] " " p["V"]] = p["P"] " " p["V"] "\n    Licence: " p["L"] "\n    Texts:   " files[p["P"]] "\n    Project: " p["U"] "\n" \
    "    Source:  " source "\n"
  if (where == "after") order[++news] = p["P"] " " p["V"]
  split("", p)
}
FNR == 1 && file++ > 1 { add("before") }
file == 1 {
  if (/^#/ || !NF) next
  if (split($0, f, / *[|] */) != 3) { problem("cannot read this line of packages.txt: " $0); next }
  sub(/ +$/, "", f[3])
  licence[f[1]] = f[2]; files[f[1]] = f[3]
  next
}
!NF { add(file == 2 ? "before" : "after"); next }
/^[PVLUoc]:/ { p[substr($0, 1, 1)] = substr($0, 3) }
END {
  add("after")
  if (!count["before"] || !count["after"]) problem("no packages found in the apk database")
  if (bad) exit 1
  print "System packages of the Morph web image"
  print "======================================"
  print ""
  print "Each package keeps its own licence. The texts are in the folder texts/ next to this file."
  print "SOURCE.txt, next to this file, says where to get the source of the GPL, LGPL and MPL system packages."
  print "mit-general.txt is the general wording: Alpine Linux gives the licence MIT for that package or a part of it, without a text of its own."
  print "The licences of the web app itself and its engines are in /usr/share/nginx/html/licences/ and in the NOTICE.txt files next to the engines."
  print ""
  print "Installed"
  print "---------"
  print ""
  for (i = 1; i <= news; i++) print entry["after", order[i]]
  print "Replaced by a newer version while the image was built (the files are still in a lower layer)"
  print "-------------------------------------------------------------------------------------------"
  print ""
  for (i = 1; i <= olds; i++) if (!(key[i] in now)) { print entry["before", key[i]]; replaced++ }
  if (!replaced) print "None.\n"
  print "Not from a package"
  print "------------------"
  print ""
  print "The start scripts /docker-entrypoint.sh and /docker-entrypoint.d/ of the base image"
  print "    Licence: Apache-2.0, based on work under BSD-2-Clause"
  print "    Texts:   docker-nginx-unprivileged-LICENSE.txt docker-nginx-LICENSE.txt"
  print "    Source:  https://github.com/nginx/docker-nginx-unprivileged and https://github.com/nginx/docker-nginx"
}' "$licences/packages.txt" "$before" "$after" > "$out/PACKAGES.txt"
echo "Licence list of the web image: $(grep -c '^    Licence:' "$out/PACKAGES.txt") entries."
