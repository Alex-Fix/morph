# Audio tool: piano playback by bar

Date: 2026-12-25 · Status: approved (2026-12-25) · Issue #287

Play the notes of the Notes tab on a sampled piano, split into bars, starting from any bar. Builds on [music notes from audio](2026-12-25-audio-to-notes.md); takes velocity and pedal from the piano transcription proposed in #286.

## What the person sees

- A row of bar buttons under the piano roll. Choosing one starts playback there; the bar being played is highlighted. Buttons are 44 px, keyboard reachable, and named "Play from bar 5".
- **Play / Stop**, **Tempo** (30 to 300, as now, with half and double), **Time signature** (2/4, 3/4, 4/4, 6/8, 12/8), **Key** (guessed, changeable), **Dynamics** (as recorded, or one of p, mp, mf, f), **Pedal** (as recorded, every bar, off).
- "First bar starts at" moves the bar lines when the recording starts with an upbeat.

## What each setting changes

| Setting | Effect |
|---|---|
| Tempo | Playback speed, and where bar lines fall |
| Time signature | Length of a bar |
| Key | Key signature and note spelling on the staff and in MusicXML; it does not transpose |
| Dynamics | Loudness and which sample layer plays |
| Pedal | Whether released keys keep sounding until the pedal lifts |

Velocity and pedal are known only for piano transcriptions (#286). For melody results the default is mf with no pedal.

## How

- `notes-bars.ts`: pure functions from notes, tempo, time signature and first-bar offset to bars; key guess (port of the spike's `findKey`).
- `notes-piano.ts`: replaces the oscillator in `notes-player.ts`, keeping its look-ahead scheduling. One `AudioBufferSourceNode` per note, pitch-shifted by at most one semitone from the nearest sample, with a release envelope. Starting at a bar includes notes still held by the pedal.
- Samples: **Salamander Grand Piano V3** by Alexander Holm, **CC BY 3.0** (checked in the LICENSE of `sfzinstruments/SalamanderGrandPiano` and on archive.org). A subset: every third semitone, about four loudness layers, cut short and re-encoded. Estimated 6 to 9 MB, not measured.
- Served from our own origin, fetched at deploy with pinned checksums, downloaded on first Play with progress and cancel, then cached for offline use. Until then, or if it fails, the present synthesised tone plays.
- Attribution on the licences page, with the changes we made (CC BY requires it).

## Privacy, permissions, compatibility

Nothing leaves the device. No new origin, permission, dependency or stats event. Ogg Vorbis does not decode in every Safari, so the samples are encoded as MP3 or AAC.

## Limits

- Bar lines assume one steady tempo. A free (rubato) performance drifts against them; #286's beat tracking can supply real bar times later.
- No half pedal, pedal noise or string resonance.

## Test plan

Unit tests for bar splitting, upbeats, key guess, dynamics and pedal scheduling on a fake audio context; a check of the sample files against their checksums; Playwright: start from a bar, change tempo while stopped, offline after first use.

## Build slices

1. Bars, settings and bar buttons on the current tone.
2. Sample preparation script, loading and caching.
3. Piano engine with dynamics and pedal.
4. Docs, translations, licences page.

It can ship before #286; recorded dynamics and pedal start to apply when #286 lands.

## Decisions

1. Bar buttons under the piano roll in the Notes tab? (recommended: yes)
2. A download of up to 10 MB on first Play? (yes)
3. Credit Salamander Grand Piano (CC BY 3.0) on the licences page? (yes)
4. Ship before #286, with mf and no pedal for melody results? (yes)
5. Also open a MIDI file to play it? (no; a separate ticket if wanted)
