# Audio tool: accurate piano transcription and PDF sheet music

Date: 2026-12-25 · Status: approved (2026-12-25) · Issue #286

The spike code is on the local branch `chore/piano-notes-spike`, under `spike/piano-notes/`. No weights, audio or transcriptions are in the repository. Not legal advice. Builds on [music notes from audio](2026-12-25-audio-to-notes.md).

## Recommendation

A "Piano (accurate)" choice in the Notes tab of the Audio tool:

1. **Transkun V2** (the checkpoint in its pip package) for the notes, velocities and pedal, exported to ONNX by us.
2. **Beat This!** for beats and downbeats, then **our own score code** (bars, quantisation, hands, voices, key).
3. **PDF** from the staff that OpenSheetMusicDisplay already draws, written with pdf-lib. Both already ship with Morph.
4. Everything on the device in onnxruntime-web, which also already ships.

The notes are very accurate. **The sheet music is a readable draft, not a published edition**; the page must say so, and offer MIDI and MusicXML so it can be corrected in a score editor.

## Options

Licences were read from the repositories, packages and dataset records on 2026-12-25.

| Candidate | Code | Weights | Size | Verdict |
|---|---|---|---|---|
| Transkun V2 (`Yujia-Yan/Transkun` 2.0.1) | MIT | MIT (in the pip package); trained on MAESTRO | 56 MB checkpoint | **Recommended** |
| ByteDance high-resolution piano (`qiuqiangkong/piano_transcription_inference`) | inference package MIT; the training repository `bytedance/piano_transcription` shows no licence on GitHub | CC BY 4.0 (Zenodo 4034264); trained on MAESTRO | 172 MB | Run and measured; bigger and less accurate |
| hFT-Transformer (`sony/hFT-Transformer`) | MIT | CC BY-NC-SA 4.0 | 21 MB zip | Rejected (non-commercial weights) |
| Aria-AMT (`EleutherAI/aria-amt`) | Apache-2.0 | a mirror tags them Apache-2.0 | 447 MB | Not run: too large for a browser |
| MT3 (`magenta/mt3`) | Apache-2.0 | | | Not run: multi-instrument, JAX, no ready ONNX |
| YourMT3 | GPL-3.0 | | | Rejected (licence) |
| MuScriptor (Kyutai, 2026) | MIT | CC BY-NC 4.0 | | Rejected (licence) |
| Onsets and Frames (Magenta.js) | Apache-2.0 | | needs TensorFlow.js | Not run: second runtime, older results |
| Basic Pitch, the small baseline | Apache-2.0 | Apache-2.0 | 0.23 MB | Already planned for chords |

Community ONNX exports of Transkun and ByteDance exist on Hugging Face. We did not use them: we export from the official weights and check the graphs against PyTorch.

**Training data.** MAESTRO, on which both piano models were trained, is CC BY-NC-SA 4.0. The authors still publish the weights under MIT and CC BY 4.0. Whether data terms carry over to weights is unsettled; this is the same question as decision 3 of the earlier note.

### Notes to score

| Candidate | Licence | Verdict |
|---|---|---|
| Our own code (`js/score.js`) + Beat This! | ours; Beat This! MIT | **Prototyped** |
| PM2S (`cheriell/PM2S`) | code MIT, weights CC BY 4.0, 392 MB | Not run: too large; old |
| MIDI2ScoreTransformer | repository shows no licence; 390 MB | Rejected |
| End-to-end audio-to-score research (Rubato and others, 2026) | no released weights found | Watch |

## Measurements

VM with 6 CPU cores and no GPU. Heavy work was limited to 3 cores.

### Accuracy

Note F1 in percent, mir_eval defaults (start within 50 ms). "Ends" counts a note only if its end is also right, against ends taken as keys released, or as held on by the pedal. Test data: ten real performances from Saarland Music Data (Disklavier piano with MIDI ground truth; CC BY-NC-SA, evaluation only, not redistributed).

| Run | Pieces | Starts | Ends (keys) | Ends (pedal) | Pedal presses |
|---|---|---|---|---|---|
| Transkun, authors' PyTorch code | 10 | 99.0 | 73.2 | 37.9 | 80.4 |
| Transkun, our ONNX graphs and JavaScript decoding | 10 | 99.0 | 73.2 | 38.0 | 80.4 |
| Transkun, ours | the 3 below | 99.3 | 71.0 | 47.2 | 78.7 |
| ByteDance, ours | same 3 | 97.7 | 34.7 | 78.4 | 81.9 |

The two models define note ends differently (Transkun: key release; ByteDance: sound held by the pedal), so compare each in its own column. The ByteDance run stopped after three pieces (Bach BWV849, Bartok Sz.80, Beethoven Op.27 No.1) to spare the VM.

**These flatter the models:** the instrument and room are close to the training data (MAESTRO is also Disklavier). Phone recordings, upright pianos, noise and other instruments are likely worse.

### The owner's recording

Opening 12 bars of a published sheet, typed by hand, 123 notes. Same pitch within 0.35 s of the sheet position. The file, sheet and results are not in the repository.

| Model | Found | Missed | Extra |
|---|---|---|---|
| Transkun | 118 | 5 (all repeated or doubled low notes) | 0 |
| ByteDance | 119 | 4 | 11 |

### Score quality

The same recording, Transkun notes:

| Beat model | Right staff | Right place in the bar | Right written length | All three | Right bar |
|---|---|---|---|---|---|
| Beat This! small (12 MB) | 93% | 75% | 62% | 58% | 84% |
| Beat This! large (85 MB) | 93% | 40% | 35% | 18% | 22% |

Key signature correct (four flats). Visible faults: the first two bars put the melody in the left hand, one stray 5/4 bar, the time signature changes too often over the song, and voices are cluttered. One recording only: it does not show that the small model is better in general.

On 30 engraved scores (ASAP, evaluation only), with an earlier version of the hand and key code: 84.5% of notes on the engraver's staff (a plain split at middle C: 78.7%), worst piece 12.8%; key signature right in 22 of 30.

### Speed, memory and size

Headless Chrome 159, wasm, 60 s of the owner's recording, limited to two cores:

| Threads | Time per audio minute | Peak renderer memory | Model load |
|---|---|---|---|
| 1 (what Morph uses today: no cross-origin isolation) | 176 s | 2.5 GB | 2.1 s |
| 2 | 102 s | 2.5 GB | 2.0 s |

So a 6.7 minute song takes about 20 minutes in the app as it is. Beat tracking adds little (14 s for 400 s of audio with the small model, native runtime).

| Download on first use | Raw | gzip |
|---|---|---|
| Transkun graphs and tables | 60.6 MB | 50.8 MB |
| Beat This! small | 12.5 MB | 9.6 MB |

## Privacy and offline

Audio and results stay on the device. Models come from our own origin, are fetched only when "Piano (accurate)" is first used, and are cached for offline use like the other models. No new origin, no new CSP entry, no new stats beyond the Notes tab's events.

## Build slices

1. Export script and pinned checksums; model files fetched at deploy with NOTICE files.
2. Worker: Transkun notes and pedal, progress with time left, cancel, a length limit and a memory warning. MIDI download.
3. Score code: beats, bars, hands, key, with tests; fix the opening hands and stray bars; MusicXML.
4. PDF download from the drawn staff.
5. Docs: README, privacy page in all languages, translations, licences page.

Issue #287 (playback by bar) builds on the same note and bar data.

## Decisions

1. Add "Piano (accurate)" in the Notes tab with Transkun? (recommended: yes)
2. Accept a download of about 60 MB on first use of that choice only? (yes)
3. Desktop only at first: warn or block where memory is short, since it needs about 2.5 GB? (warn and allow)
4. Ship the sheet music and PDF marked as a draft, with MIDI and MusicXML for correction? (yes)
5. Accept weights published under MIT but trained on non-commercial data (MAESTRO)? (yes while Morph is free)
6. Several threads through cross-origin isolation, about 1.7 times faster: **the owner chose to build it in the same PR** (it touches headers for the whole site).

## Not verified

- WebGPU: the VM has no GPU. It may be much faster; unknown.
- Smaller weights (int8, fp16): not measured.
- Phones, Safari, Firefox, long files in the browser.
- Recordings other than studio pianos and the owner's one file.
- The PDF has had a look at page 1 only; no musician has reviewed it.
- The Basic Pitch baseline was not measured here.

## Implementation

Built in one PR (2026-12-25), slices 1 to 5 and the isolation of decision 6. Code: `web/src/app/tools/audio/piano-*.ts`; overview in the README ("Piano models", "Cross-origin isolation").

**Models.** The ONNX files are the release `piano-models-1` of this repository, taken by `deploy/fetch-models.sh` with pinned SHA-256. `deploy/export-piano-models.py` is the spike's export in one file; it was not run again. It checks the SHA-256 of both weight files before it loads them, as tensors only.

**Score code**, rewritten from the spike:

| | Spike | Now |
|---|---|---|
| Owner's opening: right staff / place / written length / all three (118 notes found) | 93 / 75 / 62 / 58% | 99 / 100 / 69 / 69% |
| Engraver's staff, 23 ASAP scores not used for tuning | 89.8% | 92.8% |
| Key signature, 46 ASAP scores | 36 | 43 |

The place counts a bar written at double length as right, so it is a little milder than the spike's measure. Measured before the review fixes (no note is lost at the end, and no note is shorter than one part of its beat); they were not measured again. The beats come from the model's curves by dynamic programming instead of a threshold, bars keep their length unless many first beats say otherwise, and the hands are chosen for a whole phrase. The stray 5/4 bar and the swapped opening are gone. The time signature of the owner's song still changes: 26 bars of 12/8, one of 6/4 and 15 of 4/4 in the free middle part, then 12/8 to the end with one bar of 6/8. Other pieces can still get single odd bars.

**Isolation.** `Cross-Origin-Embedder-Policy: require-corp` joined the opener policy that was already sent. `credentialless` was not used: everything is from our own origin, and Safari does not have it. Findings from Chrome 159:

- A worker script kept by the browser or the service worker from before has no embedder policy, and an isolated page refuses it. So every worker script got a new address (`core/tool-runner/worker-revision.ts`). Tested by using all tools in one profile on the old build, then on the new one.
- With `SharedArrayBuffer` there, the SQLite library tried to start storage workers that Morph does not serve; they are turned off.
- The extension hands over content with `runtime.sendMessage`, not `window.opener`, and works as before.
- Speech, background removal and melody notes stay on one thread; several threads there would be a change of its own.

**Speed** in Chrome with the CPU limited to two cores (three threads): 60 s of piano in 84 s, offline; the owner’s whole song (6.7 minutes, 6 PDF pages) in 7 minutes, against about 20 before. Without isolation (one thread), 20 s took 100 s, with the first download.

**Results on the page.** The last result of each kind ("One voice", "Piano (accurate)") stays until the next search of that kind or another file. After a change of the times it stays with a note that it is from the earlier part. The PDF has the name of the recording as its title, or none when Liberation Sans lacks a letter of it.

**Differences from the plan.** The MIDI file keeps the recorded time at a fixed 120 beats per minute, so it plays like the recording; the bars are in the MusicXML and PDF only. `PianoScore.bars` has the start of every bar in seconds, which #287 can use.
