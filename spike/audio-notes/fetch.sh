#!/usr/bin/env bash
# Downloads the two models and Spotify's note-creation code into vendor/ (gitignored), from PyPI and npm.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); v=$here/vendor; mkdir -p "$v/swift" "$v/bp" "$v/bpjs" "$v/dl"
P=https://files.pythonhosted.org/packages
curl -sSfL -o "$v/dl/swift.whl" $P/07/21/ac6c76119a776e4281da61e22828f992bb2e34b74edfcd3987dca97a6180/swift_f0-0.3.0-py3-none-any.whl
curl -sSfL -o "$v/dl/bp.whl" $P/99/0e/3a36d22562daeb0ae3c78ac78da3f8dba96543c5576ed57d4acb8ddbab5b/basic_pitch-0.4.0-py2.py3-none-any.whl
curl -sSfL -o "$v/dl/bp.tgz" https://registry.npmjs.org/@spotify/basic-pitch/-/basic-pitch-1.0.1.tgz
python3 -I -c 'import sys,zipfile
for w,m,o in ((sys.argv[1],"swift_f0/model.onnx",sys.argv[3]),(sys.argv[2],"basic_pitch/saved_models/icassp_2022/nmp.onnx",sys.argv[4])):
    open(o,"wb").write(zipfile.ZipFile(w).read(m))' "$v/dl/swift.whl" "$v/dl/bp.whl" "$v/swift/model.onnx" "$v/bp/nmp.onnx"
tar xzf "$v/dl/bp.tgz" -C "$v/bpjs"
cd "$v" && sha256sum -c <<SUMS
6385e8c2ebc3872e82c9ff5946228de44cd3be77a750ea53698b7dbfe94b0a22  swift/model.onnx
2c3c1d144bfa61ad236e92e169c13535c880469a12a047d4e73451f2c059a0ec  bp/nmp.onnx
SUMS
