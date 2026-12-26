#!/usr/bin/env python3
"""Makes the piano sound of the Notes mode (Audio tool) from the Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0).

Run by hand, never by a build. The result is a file of the release "piano-samples-1" of this repository, which deploy/fetch-models.sh takes from
there and checks. Never replace a file of that release: make piano-samples-2.

    python3 -m pip install --target <tools> numpy==2.5.5 soundfile==0.14.0     (soundfile brings libsndfile with a FLAC decoder and LAME)
    PYTHONPATH=<tools> python3 deploy/make-piano-samples.py <output folder> [folder that keeps the downloaded recordings]

What it changes, which the licence asks us to say (web/scripts/licences-data.mjs has the same list):
  - 4 of the 16 loudness layers, and no key, pedal or string noises;
  - every recording starts 4 ms before its attack, is cut after 2 to 10 seconds with a fade, and is a 32 kHz MP3 instead of 48 kHz FLAC.

piano.bin: the length of the index (4 bytes, little endian), the index as JSON, then the MP3 files one after the other.
    { "layers": [key strength of each layer], "samples": [[MIDI note, layer, offset after the index, length], ...] }
"""
import hashlib
import io
import json
import struct
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
import soundfile as sf

SOURCE = 'https://raw.githubusercontent.com/sfzinstruments/SalamanderGrandPiano/3382bf9496bba2486f5ab0de55a264d1dfc38404'
# Layer in the recordings -> the middle of the key strengths it was mapped to there (Data/notes.txt).
LAYERS = {4: 40, 8: 60, 12: 92, 15: 116}
TIMEOUT = 60  # seconds without an answer
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
NOTES = range(21, 109, 3)  # A0 to C8
RATE = 32000
QUALITY = 0.3  # of the variable bit rate: 0 is the best, 1 the smallest
BEFORE = 0.004
LENGTHS = ([21, 60, 84, 108], [10.0, 7.0, 4.0, 2.0])  # seconds that are kept, by MIDI note


def fetch(path: str) -> bytes:
    with urllib.request.urlopen(f'{SOURCE}/{path}', timeout=TIMEOUT) as r:
        return r.read()


def save(path: Path, data: bytes) -> None:
    """Never leaves half a file under the real name."""
    part = path.with_name(path.name + '.part')
    part.write_bytes(data)
    part.replace(path)


def recording(note: int, layer: int, keep: Path | None) -> bytes:
    name = f'{NAMES[note % 12]}{note // 12 - 1}v{layer}.flac'
    kept = keep / name if keep else None
    if kept and kept.exists():
        return kept.read_bytes()
    data = fetch(f'Samples/{urllib.parse.quote(name)}')
    if kept:
        save(kept, data)
    return data


def convert(data: bytes, note: int) -> bytes:
    x, rate = sf.read(io.BytesIO(data), dtype='float64', always_2d=True)
    loud = np.abs(x).max(axis=1)
    start = max(0, int(np.argmax(loud > loud.max() * 0.02)) - int(BEFORE * rate))
    x = x[start:start + int(np.interp(note, *LENGTHS) * rate)]
    size = len(x) * RATE // rate
    spectrum = np.fft.rfft(x, axis=0)[:size // 2 + 1]
    x = np.fft.irfft(spectrum, n=size, axis=0) * (size / len(x))
    rise = int(0.002 * RATE)
    x[:rise] *= np.linspace(0, 1, rise)[:, None]
    fall = len(x) // 4
    x[-fall:] *= (np.cos(np.linspace(0, np.pi, fall)) * 0.5 + 0.5)[:, None]
    out = io.BytesIO()
    sf.write(out, np.clip(x, -1, 1).astype('float32'), RATE, format='MP3', subtype='MPEG_LAYER_III', bitrate_mode='VARIABLE', compression_level=QUALITY)
    return out.getvalue()


def main() -> None:
    target = Path(sys.argv[1])
    keep = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    for folder in (target, keep):
        if folder:
            folder.mkdir(parents=True, exist_ok=True)
    samples, parts, at = [], [], 0
    for note in NOTES:
        for i, layer in enumerate(LAYERS):
            mp3 = convert(recording(note, layer, keep), note)
            samples.append([note, i, at, len(mp3)])
            parts.append(mp3)
            at += len(mp3)
        print(note, f'{at / 1e6:.2f} MB', flush=True)
    index = json.dumps({'layers': list(LAYERS.values()), 'samples': samples}, separators=(',', ':')).encode()
    data = struct.pack('<I', len(index)) + index + b''.join(parts)
    save(target / 'piano.bin', data)
    save(target / 'LICENSE-salamander.txt', fetch('LICENSE'))
    print('piano.bin', len(data), hashlib.sha256(data).hexdigest())


if __name__ == '__main__':
    main()
