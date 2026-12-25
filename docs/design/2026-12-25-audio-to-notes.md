# Audio tool: music notes from audio

Date: 2026-12-25 · Status: proposed · Issue #239

Spike code: `spike/audio-notes/` (not part of the app). Not legal advice.

## What it is

A third tab in the Audio tool, next to Convert and Transcribe: "Notes". It takes the chosen recording or audio file (and the part picked on the waveform) and writes down the notes, on the device. Results are approximate, and the page says so.

## Recommendation

1. **Melody first:** one voice or one instrument, with **SwiftF0** (135 KB model).
2. **Chords second:** a "Several notes at once" choice with **Basic Pitch** (230 KB model), marked experimental.
3. Both run in **onnxruntime-web, which Morph already ships**. No new runtime, no TensorFlow.js, no CSP change.
4. **Outputs:** a note list, a simple piano-roll picture and a MIDI download first. MusicXML and an on-screen staff after that.

## Models compared

Licences were read from the packages and repositories on 2026-12-25.

| Candidate | Licence | Size | Maintained | Verdict |
|---|---|---|---|---|
| SwiftF0 0.3.0 (`lars76/swift-f0`), one note at a time | MIT (code and model file) | 135 KB | pushed 2026-12-19 | **Use for melody** |
| Basic Pitch (`spotify/basic-pitch`, ICASSP 2022), chords | Apache-2.0 (code and model file), NOTICE file | 230 KB | model from 2022; repo pushed 2025-11; JS port last 2023-05 | **Use for chords** |
| YIN, written by us | our own | about 30 lines, no model | ours | Fallback if no model is wanted |
| MPM (`pitchy` 4.1.0) | npm says MIT, GitHub says 0BSD | 33 KB unpacked | pushed 2026-12 | Fallback; no better than YIN here |
| pYIN | no permissive JS version found | | | Would have to be written |
| CREPE (`marl/crepe`) | MIT | weights 1.3 to 58 MB (bz2 h5) | 2024-08 | Not measured: needs conversion, and SwiftF0 is much smaller |
| PESTO | LGPL-3.0 | | 2025-10 | Not tried |
| `pitchfinder` | GPL-3.0 | | | Rejected (licence) |
| `essentia.js` | AGPL-3.0 | | 2022 | Rejected (licence) |
| Piano models: Transkun; Kong et al. | Transkun MIT; Kong weights CC BY 4.0 on Zenodo | 56 MB; 172 MB | | Piano only, too large, not measured |
| YourMT3 | GPL-3.0 | | | Rejected (licence) |
| Magenta.js (Onsets and Frames) | Apache-2.0 | needs TensorFlow.js | npm last 2022 | Not tried |

`@spotify/basic-pitch` on npm depends on TensorFlow.js. We do not need it: the same model exists as ONNX (checked identical to the file in Spotify's repository), and only its note-building code (`toMidi.js`, Apache-2.0) is needed.

### Training data (decision 3)

The authors publish both model files under permissive licences, but some training data has non-commercial or research-only terms.

- Basic Pitch's training code has loaders for MAESTRO, GuitarSet, MedleyDB-Pitch, iKala and Slakh. MAESTRO and MedleyDB are CC BY-NC-SA, iKala is research only.
- SwiftF0's training corpus is published as CC BY-NC-SA 4.0, research use; it includes a set made from MedleyDB.

Whether data terms carry over to weights is unsettled. The background remover has a similar note about its training data.

## Measurements

VM with 6 CPU cores, one thread, WebAssembly. **All test audio is synthetic** (built by `src/synth.js`), which flatters every detector. Real recordings will score lower. The numbers compare candidates; they are not a promise.

### Accuracy

Note F1, in percent: same semitone and start within 50 ms / within 100 ms / within 50 ms and the end also right. Three 20 s clips per row. "YIN" uses the same note-building step as SwiftF0, so only the detector differs.

| Test | YIN | SwiftF0 | Basic Pitch |
|---|---|---|---|
| Sine | 99/99/96 | 79/81/79 | 100/100/98 |
| Saw with vibrato | 91/91/73 | 91/91/71 | 90/90/41 |
| Piano-like | 90/90/69 | 91/91/55 | 93/93/56 |
| Clarinet-like | 91/91/74 | 92/92/77 | 88/88/55 |
| Voice-like | 57/93/30 | 81/91/40 | 60/68/9 |
| Weak fundamental | 91/91/74 | 91/91/66 | 59/59/46 |
| Piano, no gaps | 66/75/52 | 75/83/57 | 91/91/61 |
| Voice, no gaps | 6/80/3 | 34/83/22 | 46/72/10 |
| Bass E1 to C3 | 74/75/61 | 78/78/65 | 91/94/39 |
| High C5 to C7 | 94/94/81 | 91/91/73 | 84/84/49 |
| Piano 35 cents sharp | 90/90/68 | 91/91/56 | 94/94/66 |
| Piano, noise 20 / 10 / 0 dB | 93 / 98 / 0 | 91 / 91 / 91 | 100 / 100 / 100 |
| Voice, noise 10 dB | 10/67/3 | 80/91/32 | 51/67/10 |
| Voice with reverb | 13/35/7 | 14/71/1 | 35/60/8 |
| **Mean, one note at a time (16 tests)** | **66/79/51** | **79/87/55** | **80/85/49** |
| Piano chords of 2 / 3 / 4 (50 ms) | 0 / 0 / 0 | 60 / 27 / 6 | 100 / 98 / 97 |
| Saw chords of 3 | 0 | 26 | 60 |
| Piano chords of 3, noise 10 dB | 0 | 3 | 93 |

- SwiftF0 is clearly better on voice and noisy voice, the likely "hum a tune" case. Basic Pitch is better on piano without gaps and on bass.
- Only Basic Pitch handles chords.
- Note ends are much less reliable than note starts.
- Repeated notes of the same pitch without a gap are often merged.
- Reverb hurts all of them.
- The simple "split when the pitch changes" method scored about the same on average as the dynamic programming step for YIN (64 and 66), but much lower on notes with the end right (43 and 51). We use SwiftF0's method (MIT, ported to about 40 lines).

### Speed (headless Chrome 159, in a Web Worker, under Morph's CSP)

| | Per minute of audio |
|---|---|
| SwiftF0 and note building | 1.5 s |
| MPM (`pitchy`) | 1.2 s |
| YIN, plain loop | 7.8 s |
| Basic Pitch with Spotify's note code, 1 min of chords | 4.2 s |
| Basic Pitch with Spotify's note code, 5 min of chords | 9.4 s (47 s in total; 34 s is note building) |
| Basic Pitch with our faster last step, 5 min | 2.6 s (13 s in total) |

Spotify's JS rescans the whole result once per note, so its time grows with the square of the length. `src/notes-fast.js` replaces that step; `src/fastcheck.mjs` shows identical notes on 4 clips. The build must use it.

Model load: SwiftF0 0.46 s (includes starting the runtime), Basic Pitch 0.06 s. Phones and memory use were not measured.

### Tempo (needed for a staff)

A simple guess from note starts, 100 random melodies:

| Start timing error | Right | Half or double | Wrong |
|---|---|---|---|
| none | 82 % | 13 % | 5 % |
| 20 ms | 59 % | 40 % | 1 % |
| 40 ms | 52 % | 41 % | 7 % |

So a staff cannot rely on a guess. The person must be able to set the tempo. Bar lines also start at the first note, and the time signature is assumed 4/4.

## Output and rendering

MIDI and MusicXML are small enough to write ourselves (`src/export.js`, under 100 lines together, no dependency). The spike's MusicXML opens in OpenSheetMusicDisplay and Verovio. It needs explicit `<accidental>` elements, or Verovio shows no sharps.

Staff libraries, bundled and minified; gzip / brotli:

| Library | Licence | Size | Under Morph's CSP | Note |
|---|---|---|---|---|
| abcjs 6.7.3 | MIT | 154 / 131 KB | works | Smallest. Reads ABC, so we would write a second format |
| OpenSheetMusicDisplay 3.0.0 | BSD-3-Clause | 402 / 324 KB | works | Draws the same MusicXML we export |
| VexFlow 5.12.0, default build | MIT, fonts OFL | 788 / 751 KB | **broken**: `font-src` blocks its `data:` fonts, note heads disappear | Do not use |
| VexFlow 5.12.0 `core` with our own font files | MIT, fonts OFL | 191 / 156 KB, plus 270 KB fonts | works | We would do all layout and line breaking |
| Verovio 6.5.0 | LGPL-3.0 | 3.7 / 2.9 MB | works | Best engraving, large |

Recommendation: **OpenSheetMusicDisplay**, loaded only when the staff is shown. What the person sees is exactly the file they download. It uses JSZip, which we already ship.

## UX

The tab sits in the existing segmented control: Convert, Transcribe, Notes. File picking, waveform and start and end fields are shared.

**Before starting**
- Choice (chords slice): "One voice or instrument" (default) or "Several notes at once (experimental)".
- Hint: "Notes are a best guess. Clear recordings with one instrument work best. Check the result before you use it."
- Button "Find notes". Under it: the download size when the engine is not yet saved.

**States**

| State | Shown |
|---|---|
| Downloading engine and model (first use) | Progress with size, Cancel |
| Reading the sound | Status line, Cancel |
| Finding notes | Progress bar with percent (per model window), Cancel |
| Result | Summary ("42 notes, C4 to A5"), piano roll, note list, downloads |
| No notes found | "No clear notes found. Try a recording with less noise." |
| Too long | Refused above 10 minutes, with a hint to select a part |
| Offline without the engine | Same message pattern as Convert, with a link to Offline use |
| Cannot read the file, out of memory, engine failed | Clear text and "Try again" |

**Result**
- Piano roll: own SVG or canvas, theme variables, scrolls sideways. It has a text label; the note list is the accessible form.
- Note list: start, length, note name (C#4). The first 200 rows; the files have all.
- "Play notes" with a simple synthesised tone, so the person can check by ear.
- Downloads: MIDI; later MusicXML, with a tempo field (guessed, editable) and a "double / half" shortcut.
- Note names use letters (C, C#, D) in all languages at first (decision 7).

**Mobile:** one column, 44 px targets, the piano roll and staff scroll inside their own box, list rows become two lines. Cancel stays in view. The tab labels must be checked at 320 px in German.

## How it works

- Files in `web/src/app/tools/audio/`: `notes-panel.*`, `notes.worker.ts`, `notes-runner.ts`, `notes-engine.ts`, `notes-segment.ts`, `notes-poly.ts`, `notes-midi.ts`, `notes-musicxml.ts`.
- Decoding reuses `decodeForSpeech`, generalised with a target rate: 16 kHz for SwiftF0, 22,050 Hz for Basic Pitch.
- The worker imports `onnxruntime-web/wasm` from `/ort/<version>/`, one thread, as the background remover does.
- Long input is processed in windows. SwiftF0: 1875 frames with 11 before and 10 after. Basic Pitch: 2 s windows with 30 frames of overlap.
- The limit starts at 10 minutes and can be raised after phone tests.

## Privacy

- Audio, notes and file names never leave the device. No new origin, permission or CSP source.
- Stats: tool `audio`, converter `<ext>-to-notes` or `<ext>-to-notes-poly`, input extension, output extension (`txt` for the list, `mid`, `musicxml`), size, status, listed error kind. Never note content or count.
- `mid` and `musicxml` must be added to `web/src/app/core/stats/known-ext.ts` and `server/.../KnownExtensions.cs` (a server test compares them). Until the API is updated they are stored as `other`.
- Privacy page: say that audio is analysed on the device.

## Size and offline

| Part | Raw | Brotli | When |
|---|---|---|---|
| onnxruntime wasm (already shipped) | 14.3 MB | 2.4 MB | First use; shared with Transcribe and Remove background |
| SwiftF0 model | 135 KB | 81 KB | First melody run |
| Basic Pitch model | 230 KB | 107 KB | First chords run |
| OpenSheetMusicDisplay | 1.5 MB | 324 KB | When the staff is shown (lazy chunk) |

Brotli sizes are what I compressed here, not what our server sends.

- Models in `/models/swiftf0-<commit>/` and `/models/basic-pitch-<commit>/`, with `NOTICE.txt`, checksums in `deploy/models.sha256`.
- Pinned sources: `lars76/swift-f0` `9495fd31`, `spotify/basic-pitch` `fa5997af`. SHA-256: SwiftF0 `6385e8c2ebc3872e82c9ff5946228de44cd3be77a750ea53698b7dbfe94b0a22`, Basic Pitch `2c3c1d144bfa61ad236e92e169c13535c880469a12a047d4e73451f2c059a0ec`.
- `deploy/fetch-models.sh` only downloads from Hugging Face today. It needs a GitHub source at a pinned commit (or the two files are committed, decision 6).
- Saved in the Cache API like the other models, so it works offline after first use; "Remove all offline data" deletes it.
- The dev site needs the new models fetched into `web/public/models` after the merge.

## Licences work

- `web/src/licences/`: entries for SwiftF0 (MIT), Basic Pitch (Apache-2.0 text and Spotify's NOTICE), the ported code (both), and OpenSheetMusicDisplay with what is inside it (VexFlow, its fonts, others; open its bundle as the licences README asks).
- `deploy/notices/` for the two model folders.

## Test plan

- Unit: note building on hand-made pitch tracks; faster Basic Pitch step equals Spotify's on fixed matrices; MIDI bytes; MusicXML (accidentals, ties, rests, bar lengths, bass clef); tempo; limits.
- Engine: run both real models in Node on short synthesised clips with a minimum F1, if the models are present; otherwise a tiny hand-made ONNX model as in the background remover.
- Manifest: models agree with `models.sha256` and the fetch script.
- Component: every state, cancel, mode switch while busy, stats fields carry no content.
- Browser: production build with the real CSP, no violations; offline after first use; staff renders.
- Manual: **real recordings** (hum, singing, guitar, piano, noisy room) and one Android phone for time and memory. Do this before the chords slice.
- i18n parity, help and SEO specs.

## Build split

| Slice | Content | Who | Effort |
|---|---|---|---|
| 1. Melody | Models self-hosting, worker, SwiftF0, note list, piano roll, playback, MIDI, stats extensions, texts in 9 languages, help, SEO, licences, privacy, README | web-developer, api-developer (one line), i18n-docs | L |
| 2. Sheet music | MusicXML, tempo field, OpenSheetMusicDisplay | web-developer, i18n-docs | M |
| 3. Chords | Basic Pitch, faster note step, mode choice | web-developer, i18n-docs | M |

Each slice is its own PR with code, security, UI review and tests.

## Not verified

- Accuracy on any real recording. All numbers come from synthetic audio.
- Speed and memory on phones; memory anywhere.
- Firefox and Safari (only Chrome; WebKit must not run on this VM).
- That OpenSheetMusicDisplay handles long scores quickly, and what libraries are inside its bundle.
- The MusicXML against the official schema, or in MuseScore.
- The MIDI file in a music program.
- Dataset licences were taken from general knowledge of those datasets, except SwiftF0's corpus, which its README states. Which sets the released Basic Pitch weights used was read from the training code, not the paper.
- CREPE, piano models and Magenta were not run.

## Decisions for the owner

1. Add a "Notes" tab to the Audio tool (not a new tool)? (yes/no, recommended: **yes**)
2. Start with one voice or instrument only (slice 1), with SwiftF0? (yes/no, recommended: **yes**)
3. Accept models whose authors give MIT or Apache-2.0, although some training data is non-commercial? (yes/no, recommended: **yes** while Morph is free; "no" leaves only YIN, with weaker voice results and no chords)
4. Add chords later with Basic Pitch, marked experimental? (yes/no, recommended: **yes**)
5. Add sheet music as slice 2: MusicXML download and a staff drawn by OpenSheetMusicDisplay, a new dependency? (yes/no, recommended: **yes**)
6. Fetch the two models at deploy time like the other models, not commit them to the repo? (yes/no, recommended: **yes**)
7. Letter note names (C, C#, D) in every language for the first version? (yes/no, recommended: **yes**)
8. Keep recording from the microphone out of this ticket (files only)? (yes/no, recommended: **yes**, open a Backlog ticket)
9. Delete `spike/audio-notes/` before merging, keeping only this note? (yes/no, recommended: **yes**)

## Running the spike

In `spike/audio-notes/`: `./fetch.sh`, `npm install --ignore-scripts`, then `node src/bench.mjs` (accuracy, about 8 minutes), `node src/fastcheck.mjs` and `node src/browser.mjs` (speed, renderers, sizes; needs Google Chrome). Models, `node_modules` and results are gitignored.
