# Trim a video

Date: 2026-12-23 · Status: approved (all recommended decisions) · Issue #235

## What it is

A "Trim" tab in the Video converter (`/video`). The person picks a start and an end, and saves that part with its sound. The file stays on the device.

## UI

- Tabs: **Convert** (as today, default) and **Trim**. `/video?do=trim` opens Trim.
- After a file is chosen: the video player, then a timeline with two handles, "Start" and "End" time fields, and the buttons "Start here" and "End here", which use the player's current position.
- The timeline reuses `WaveformTrim` from the Audio converter (mouse, touch and keyboard). If the sound can't be drawn, it shows a flat line. Its "Waveform" label becomes an input so it can say "Timeline".
- One checkbox, **Exact cut (slower)**, off by default. Draft hint: "Without this, the video may start a little before the time you chose. Use the exact cut to remove something private."
- States: no file, loading the engine, trimming with progress and Cancel, result with preview, length, size and Download, error, offline without the engine.
- If the browser can't play the file (some MKV and AVI), the time fields still work and a hint says there is no preview.
- No mockup needed: every part exists in the Audio or Video converter.

## How it works

| | Quick cut (default) | Exact cut |
|---|---|---|
| Method | Copies the picture and sound data | Encodes the picture and sound again |
| Quality | Unchanged | Slightly lower |
| Speed | Mostly limited by reading the file | Slow: single-thread ffmpeg |
| Start | At the key frame at or before the chosen time | At the chosen time |
| Output | Same type (MP4, M4V, MOV, WebM, MKV) | MP4; WebM stays WebM (VP8/Vorbis) |

- New `video-trim.ts` holds the pure argument builder and time checks. Only numbers and fixed words reach ffmpeg. The time parsing and checks from `audio-format.ts` are shared, not copied.
- The input is mounted with ffmpeg's `WORKERFS` instead of being copied into memory. The installed core and wrapper both contain it. The output is still held in memory, so it is limited to 600 MB.
- Only the first video track and the sound tracks are kept. Subtitle and data tracks are dropped.
- Metadata of the file is removed (`-map_metadata -1`), because phone videos can hold a location. Rotation must survive. **Limit:** a quick cut copies the video stream unchanged, so data a camera or editor put inside the stream itself may remain. Use the exact cut to get rid of it: it encodes a new stream.
- **Privacy trap:** a quick cut can leave frames from before the chosen start in the file, hidden by an MP4 edit list. Some players skip them, but the data is still there. The quick cut uses `-avoid_negative_ts make_zero`, which makes those frames visible (see the spike findings). The page shows the real length of the result.
- If a quick cut fails, the page offers the exact cut.
- GIF input can't be trimmed in this version.

## Options considered

| Option | Extra download | Quality | Licence | For | Against |
|---|---|---|---|---|---|
| **A. ffmpeg, quick and exact (recommended)** | None. The engine is 32 MB and is shared with Convert and Audio | Quick: unchanged. Exact: slightly lower | Core GPL-2.0-or-later, wrapper MIT, both already used | Many formats, known code, works offline once saved | First use loads 32 MB; exact is slow on long videos |
| B. Mediabunny 1.66.8 with the browser's own codecs (WebCodecs) | About 200 KB gzipped for the full bundle | Similar; can use the video hardware | MPL-2.0: usable in a proprietary app, changes to its files must be published | Small and probably much faster for exact cuts | New dependency; codec support differs per browser; needs ffmpeg as a fallback, so two code paths |
| C. ffmpeg, quick cut only | None | Unchanged | As A | Smallest build | Can't start at an exact time; unsafe for removing something private |

**Recommendation: A.** It adds no dependency and covers both needs. B is a sensible follow-up if exact cuts prove too slow.

## Privacy and safety

- No upload, new request, storage, permission or CSP change.
- Stats use the existing fields, with converter ids `trim-copy` and `trim-exact`. Times, length and file name are never sent.
- The file is untrusted input. It is parsed in the worker, as today.

## Search, languages and docs

- `tabs.ts`: add `video: { convert, trim }`. A test requires a real job for every tab, so add `video-convert` as well as `video-trim`. "convert video" must still open the tool itself.
- `jobs.ts`: `video-trim` replaces `gap-trim-video`. Update its `search:` and `:must` words in 8 languages, `jobs.spec.ts` and `test-phrases.ts`.
- Update the tool description, help steps, SEO text, README, the search note and the extension's `tools.json` aliases (add "trim").
- The privacy page needs no change.

## Testing plan

- **Unit:** arguments for each type and both modes; start 0; end at the file's end; end before start; start after the end; very short selection; odd file names.
- **Real files in Chrome:** MP4 (H.264/AAC), phone MOV with rotation and location, WebM, MKV, HEVC, no sound, sparse key frames. Check length, sound sync, rotation and that the location is gone.
- **Leftover frames:** inspect a quick cut for data before the visible start.
- **Large file:** 1 GB input with a short selection. Record memory and time.
- **Flow:** cancel, second run, offline with and without the engine, Convert unchanged, `?do=trim`, all search phrases.
- **UI:** 1280, 390 and 320 px, five themes, German and Ukrainian, keyboard only.

## Decisions for the owner

1. Put Trim as a second tab in the Video converter, using the ffmpeg engine we already have? (yes/no, recommended: **yes**)
2. Make the quick cut the default, although the result may start a little early? (yes/no, recommended: **yes**; no = exact cut by default)
3. Include the slower "Exact cut" checkbox in the first version? (yes/no, recommended: **yes**)
4. Always remove hidden details such as the location from the trimmed video? (yes/no, recommended: **yes**)
5. Open a separate Backlog ticket to check the GPL terms of ffmpeg and the existing PDF fonts? (yes/no, recommended: **yes**)

## Not built

Cutting out the middle, joining clips, cropping, thumbnails on the timeline, GIF trimming, Mediabunny.

## Spike findings (2026-12-23)

Measured with the installed core (ffmpeg 5.1.4 build, `0.12.10-0.12.15`) in desktop Chrome, ffmpeg's worker started from a worker as in Morph. Test clips have a key frame every 5 s and a brightness that tells the time of each frame. None of the findings contradicts a decision.

| Question | Result |
|---|---|
| `WORKERFS` in a nested worker | Works. A 10 s quick cut out of a 1 GB MP4 took under 1 s, a 1 s exact cut about 9 s. The input is not copied into memory. |
| Largest result | The result is held in memory about three times while it is finished. 500 MB and 740 MB worked on a 7 GB machine, 1 GB crashed the tab. ffmpeg stops at 600 MB (`-fs`), and the page says the part is too large. |
| Hidden frames | Confirmed. A plain `-c copy` cut of 7.4 to 12 s in an MP4 showed 4.7 s but held 7.1 s: everything from the key frame at 5 s, behind an edit list. With `-avoid_negative_ts make_zero` nothing is hidden: all 177 frames play, sound and picture stay in step. WebM and MKV never hide frames. |
| `-use_editlist 0` | Not used: it also removes the correction between sound and picture (about 0.1 s). |
| A source that already hides frames | A quick cut brings them into view, it does not carry them along unseen. An exact cut leaves them out. |
| End of a quick cut | Can be a few frames late (0.08 s in the test), because frames are stored out of order. The hint says so. |
| Rotation | Survives `-map_metadata -1` in a quick cut (it is not metadata but a display matrix). An exact cut turns the picture itself. |
| Location | Both kinds (`location` and Apple's `com.apple.quicktime.location.ISO6709`), the phone model, the date and track names are gone from the file. |
| Exact cut speed | 5 s of video: 1080p H.264 50 s, 720p HEVC 13 s, 720p VP9 to MP4 14 s, 720p to WebM 6 s. So about 10 times the length for 1080p and 3 times for 720p. `superfast` saves a third of the time but makes the file half as large again; `veryfast` stays. |
| AV1 | A quick cut works. The core can't decode AV1, so there is no exact cut, and the page says so. |
| Unknown second sound track (`apac` on new iPhones) | A quick cut copies it. An exact cut fails, so it is tried again with only the first sound track. |

## Implementation notes

- Files in `tools/video/`: `video-trim.ts` (pure rules and arguments), `video-trim-run.ts` (one cut with ffmpeg), `video-trim.worker.ts`, `video-trim-panel.*` (the tab), `ffmpeg-load.ts` (shared with Convert; moved to `shared/ffmpeg/` in #250). The timeline, sound decoding and time parsing moved from the Audio converter to `shared/media/`.
- Moving a handle shows the frame at that time in the player. "Start here" rounds up to a tenth of a second and "End here" rounds down, so a frame outside the part never slips in.
- "Trim video" is off until a start or an end is chosen.
- AVI and other kinds the quick cut can't write are always cut exactly and saved as MP4.
- If a quick cut is at least 0.3 s longer than the chosen part, the page says by how much, that the extra part can be seen, and offers the exact cut. If the file doesn't store its length (a browser recording), the page says without a number that the result may start early. An exact cut never shows this.
- Switching to Convert and back keeps the times and the result. Choosing another video clears them.
- The browser may know the sound but not the picture (HEVC in Chrome on Linux). That counts as no preview, for the input and for the result.
- ffmpeg's wrapper waits for ever if its own worker can't be fetched. `loadFfmpeg` asks for those files first, so Convert and Trim now show an error offline. Since #250 the Audio converter uses the same code (`shared/ffmpeg/`).
- The offline notice in this tool and in the Audio converter (`ffmpegMissing`) looks at ffmpeg's files only, not at every large engine. The Audio converter shows it on Convert only, with or without a file, because Transcribe does not use ffmpeg.
- `video-convert` needs a format in the search (`mov to mp4`), so "convert video" still opens the tool itself.

## Not verified

- Real phone files, and speed and memory use on phones.
- Safari and Firefox.

## Build split for #235

1. `web-developer`, spike first: `WORKERFS`, hidden frames, rotation, exact-cut speed. Report before building the UI. If `WORKERFS` fails, fall back to `writeFile` with a size limit.
2. `web-developer`: argument builder and worker with tests, then the tab and timeline, then `?do=` and search jobs.
3. `extension-developer`: the alias in `tools.json`, then `npm run check`.
4. `i18n-docs`: 8 languages, help, SEO, README, search note; saves this note.
5. In parallel: `code-reviewer`, `tester`, `security-reviewer` (file handling, leftover frames), `ui-reviewer`.
