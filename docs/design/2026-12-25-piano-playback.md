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

## Implementation

Since [the sheet music view](2026-12-26-sheet-music-view.md) (#290) the Play / Stop button is a player with pause, a slider and repeated bars.

Built 2026-12-25, slices 1 to 4. #286 was finished first, so recorded loudness and pedal apply from the start. Overview in the README ("Piano sound").

**Samples.** `piano.bin`, 7,286,092 bytes: the 30 recorded notes (A0 to C8, every third semitone) in layers 4, 8, 12 and 15 of 16, as stereo MP3 at 32 kHz with a variable bit rate (about 80 kbit/s), 2 to 10 seconds each with a fade. One file with an index instead of 120, so there is one checksum, one download with progress and one entry in the cache. `deploy/make-piano-samples.py` makes it from a pinned commit; two runs gave the same bytes. It is meant for a release `piano-samples-1` of this repository, like the models.

**Differences from the plan**

| Plan | Built | Why |
|---|---|---|
| Bar lines assume one steady tempo | For a piano, the bars of the sheet music at the beats that were heard (`PianoScore.bars`); a steady tempo only for a melody | #286 has real bar times. A free performance no longer drifts |
| Tempo sets the playback speed and the bar lines | Piano: only the speed. Melody: only the bars, as before, and a separate "Playback speed" (50 to 150%) | The tempo of a melody is a guess and often half or double. Correcting it must not make the notes play twice as fast |
| Time signature is one of five | A piano also has "As in the recording", the default. Another choice writes the sheet music again with the same beats in bars of that length | The heard bars can change their length within a piece |
| Bars of a melody all last the same | Except where notes are too short for the grid of sixteenths: the sheet music gives them more room, and the bar then starts when its first note is played | The buttons and the sheet music come from the same placed notes, so bar 5 is the same bar in both |
| "First bar starts at" | "Beats before the first whole bar" (eighth notes in 6/8 and 12/8). For a piano only after a time signature was chosen | Needs no times to be typed; the heard bars already have their upbeat |
| Key by name | By signature, with both names ("E♭ / Cm (3♭)") | Which of the two it is changes nothing on the staff, and is often guessed wrong |
| A setting is used at the next play | It is heard at once, from the same place | Comparing two settings by ear |

The tempo of a piano does not change its files: MIDI keeps the recorded time. Loudness and pedal change only what is heard here. The MIDI file says the chosen time signature and key; with "As in the recording" it says the time signature that most bars have, because its bar lines do not follow the recording anyway.

**Sound.** The pedal holds a note until it comes up or the same key is played again. With "Down in every bar", a note that ends within 0.15 s after a bar line ends at the line, or tied notes would carry each harmony through the next bar. Strings from F6 up have no damper and ring on. Between the layers the loudness follows the key strength, about 0.25 dB for each step; the recordings alone differ by half of that. A limiter (no knee) keeps full chords from distorting; ten keys at full strength were measured below full scale. With the browser's data saver on, the sound is downloaded only when the person asks.

**Page.** The settings are in two groups below Play: "Sound" (only what is heard) and "Sheet music and bars" (how the files and the staff are written), then the downloads. The tempo is in the group it changes: "Sound" for a piano, the bars for a melody. In 6/8 and 12/8 the upbeat is counted in eighths. The row of bars follows the music, but stays where the person scrolled it until they choose a bar, start again, or rest for 3 seconds with the playing bar in view. Without the piano sound (data saver, or a cancelled download) the page says that a plain tone is heard and how to get the piano.

**Checked** in Chrome 159 with the production build, isolated, on made-up recordings (a melody and a piano waltz with an upbeat): the change from tone to piano while playing, starting from a bar, changing every setting while playing, playing offline after the first use and without the sound, the real piano models, and 1,400 bars at 60 frames a second.

**Not checked:** Safari and Firefox, phones, and how it sounds to a musician: only the level of the sound was measured.
