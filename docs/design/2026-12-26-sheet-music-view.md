# Audio tool: sheet music view that follows playback

Date: 2026-12-26 · Status: approved 2026-12-26, built · Issue #290

Builds on [piano transcription](2026-12-25-piano-transcription.md) (#286) and [piano playback by bar](2026-12-25-piano-playback.md) (#287). It replaces their "Show sheet music" button and the limit of 64 drawn bars.

## What it is

The result in the Notes tab gets a switch with two views of the same notes:

- **Bars**: the piano roll and the bar buttons, as now.
- **Sheet**: notation on the page. While it plays, the current bar is shaded, the sounding notes are coloured and the sheet scrolls along. A click on a bar plays from it.

Both views share one player and one position. Both work for "Piano (accurate)" and "One voice". The MIDI, MusicXML, PDF and text files do not change.

## UI

```
[ Bars | Sheet ]                       [- 100% +]  [full screen]
+--------------------------------------------------------------+
|  sheet (or piano roll), scrolls in its own box               |
+--------------------------------------------------------------+
|  1:05 / 6:40      |<   ( Play / Pause )   >|    Bar 12 / 137 |
|  ---------o-------------------------------------------------- |
+--------------------------------------------------------------+
```

- The player replaces today's "Play notes / Stop" button in both views. Zoom is shown only for the sheet.
- The settings, the downloads and the draft notice stay below, as now.
- Times are those of the piano roll and the table: places in the recording. They do not change with the tempo.
- Phone: time and bar number go above the buttons. Targets are 44 px. The sheet starts at 70%, also in a window less than 500 px high.
- The player stays at the bottom of the window while the notes are on the screen, and the sheet is never higher than the room above it. In a window under 320 px high (large zoom) it is not pinned.
- No mockup needed. The PR shows screenshots.

| State | Shown |
|---|---|
| Drawing | "Drawing the sheet music…". Play already works |
| Stopped | Play starts at the first note |
| Playing | Shaded bar, coloured notes, the sheet follows |
| Paused | The place stays marked. Play goes on from there |
| Person scrolls while it plays | Following stops. It resumes by the rule of the bar row: after 3 s without scrolling, with the playing bar in view. While the playing bar is out of view, a button "Show the playing bar" goes back to it |
| Setting changed | The sheet is drawn again at the same place. Until then nothing is marked, because the bars can be others |
| More than 300 bars | The first 300, and a button "Show all bars" |
| Drawing failed | Today's error text. Bars view and files still work |

### Better than the reference

| Improvement | First version |
|---|---|
| Follow the music, but let the person scroll away | Yes |
| Click a bar to play from it | Yes |
| Lines wrap to the width, so it is readable on a phone | Yes |
| Follows the five themes, so it is light on dark at night | Yes |
| Zoom that wraps the lines again | Yes |
| Full screen | Yes, with the existing `app-fullscreen` |
| Full use by keyboard | Yes |
| Speed | Already there, under "Sound" |
| Repeat a range of bars | Yes, see [below](#repeating-bars) |
| Line split into song sections | No. We do not know the sections |

## How it works

**The PDF and the page already share a renderer.** The MusicXML is drawn by OSMD as SVG. For the PDF it is drawn on A4 pages and the shapes are copied into pdf-lib. So the page reuses the drawing, not the PDF. It keeps lines that wrap to the width, because an A4 page is too small on a phone.

**From note to drawing.** After drawing, an index is built from OSMD's public objects:

| Ours | OSMD |
|---|---|
| Bar `i` | `GraphicSheet.MeasureList[i]`: position and size of the bar |
| Piano note: staff, `Chord.at`, pitch | Staff, timestamp × 96, `halfTone + 12` |
| Melody note: `Placed.at`, pitch | Timestamp × 16, `halfTone + 12` |
| Its note heads | `getNoteheadSVGs()` |

- Notes tied over a bar line have several drawn parts. All of them are coloured.
- OSMD merges silent bars into one long rest, which leaves holes in its bar list. `RenderMultipleRestMeasures` must be off on the page.

**From time to note.** The recording's own times are used, never the printed tempo:

- The bar comes from `heardBar(timeBars())`, as in the bar row. A free tempo needs nothing extra.
- A note is coloured from its start in the recording until the key is released (at least 0.15 s). Sound held only by the pedal is not coloured, or whole bars would stay lit.
- The person's tempo or speed changes only `rate`. The position stays in seconds of the recording, so the mapping holds.
- For a melody, a new tempo moves the bars. The sheet and the index are made again, as the bars are today.

**Drawing the marks.** The current bar is one `rect` behind the notes. Sounding note heads get a CSS class with a theme colour, so a theme change needs no new drawing. Only changed notes are touched in each frame.

**Player.** `NotesPlayback` gets `pause()`, `seek()` and a remembered place. `NotesPlayer` already starts anywhere, with notes that are still held. When the recording itself starts to play, the notes pause instead of stopping.

**Code**, in `web/src/app/tools/audio/`:

- `notes-staff.ts`: spacing, zoom, access to the bars and notes
- new `notes-sheet-index.ts`: pure mapping
- new `notes-sheet.ts`: the sheet component
- new `notes-transport.ts`: the player
- `notes-playback.ts` and `notes-panel.*`: the changes above
- The "follow unless the person scrolls" rule moves out of `notes-bar-row.ts`, so that both use it

## How good is our engraving?

Checked by drawing the owner's song (137 bars) with the current code.

| Point | Finding | Action |
|---|---|---|
| Clefs, key, time signature, brace, beams in 12/8, chords, ties | Correct and close to the reference | None |
| Spacing | `compacttight` puts lines and notes too close | Use OSMD's `default` spacing on the page, which was clearly easier to read. The PDF keeps its own |
| Phone width | Readable at 340 px and 70%, mostly one bar per line | None |
| Busy passages | Many ties, dotted notes and crowded voices | Comes from `piano-score.ts`. Separate ticket |
| Dynamics, slurs, pauses, tempo words | Missing: they are not in the data | Not built |

## Measurements

Headless Chrome 159 on the VM, one run each. The slowed CPU is a stand-in for a phone, not a phone.

| Case | Load | Draw | Layout |
|---|---|---|---|
| Song, 137 bars, 900 px | 0.2 s | 0.2 to 0.45 s | 0.04 s |
| Song, 340 px, CPU slowed 4 times | 1.0 s | 2.3 s | 0.3 s |
| 685 bars (the song five times), 900 px | 0.7 s | 1.6 s | 0.2 s |
| 685 bars, 340 px, CPU slowed 4 times | 2.7 s | 7.4 s | 1.2 s |

- Mapping: all 1,778 piano notes were found, and all 903 notes of a made-up melody in 4/4 and in 6/8 with an upbeat.
- Building the piano index took 3 ms. Colouring 200 notes took 2.7 ms.
- The bar boxes started exactly where the drawn bars did.
- OSMD can also draw in steps. For the song that took about 1.7 s in total, with a longest block of 0.27 s. Drawing at once is simpler and faster for normal lengths, so steps are a fallback if real phones freeze.
- The beat model's full curves were not saved, so I rebuilt them from its list of beats. Bars can differ a little from the app. This does not affect the mapping or the times.

## Options considered

| | A. Extend OSMD (recommended) | B. Own renderer | C. Verovio |
|---|---|---|---|
| How | Index over the drawing we already have | Our own layout, with a music font | Draws our MusicXML as SVG |
| For | Mapping proven, same look as the PDF, least code | Full control, small download | Best engraving |
| Against | Bound to OSMD's objects. The version is pinned, and a test guards the mapping | Beams, ties, voices and line breaks are a project of their own | 2.9 MB with brotli, LGPL-3.0, a second renderer unless the PDF moves too |
| New download | None, only our code | A music font | 2.9 MB |
| Licence, CSP | No change | Font licence to check | New licence duties. Works under our CSP |
| Review risk | Low to medium | High | Medium |

Showing the PDF pages with marks on top was also rejected: it needs the same index and is unreadable on a phone.

**Why A:** the weak spots are in our score code. B and C would draw the same clutter.

## Accessibility

- Keyboard: Play/Pause, previous bar, next bar, and a slider that moves by bar and says "Bar 12 of 137, 1:05".
- The drawing stays hidden from screen readers, as now. The table has the same notes. Bar changes are not announced while it plays.
- The current bar has shading and an outline, so colour is not the only sign. High-contrast mode uses system colours.
- With "reduce motion", the sheet jumps instead of gliding.
- No page-wide shortcuts: keys work only inside the player.

## Privacy and safety

- Everything stays on the device. No new stats event, storage, permission, origin, CSP entry or dependency.
- The chosen view is kept only while the page is open.
- No message, API or file format changes, so there is nothing to version.
- The reference picture shows copyrighted sheet music. It must not enter the repository, the tests or the PR. Tests use made-up tunes.

## Languages and docs to update

- About 15 new texts in 8 translations, and the old button texts removed.
- README (tool table, sheet music, piano sound), the help steps for Audio, and a line in the two older notes that points here.
- Privacy page, store text, licences page and extension: no change.

## Testing plan

- **Unit:** index for piano and melody, ties, two voices, silent bars, an upbeat, a chosen time signature, notes at a given time, pause and seek at another speed.
- **With the real OSMD:** every written note is found. This fails if an update changes its objects.
- **Component:** switching views while playing keeps the place, a changed setting draws again, following stops on scroll, kind switch and new file, a failed drawing.
- **Browser, production build:** all five themes, 320, 768 and 1280 px, German texts, keyboard only, full screen, zoom, offline after first use, no CSP errors, 10 minutes of music without dropped frames.
- **By hand:** the owner's song, and one real phone.
- One heavy job at a time on this VM. No WebKit.

## Build split

One PR, in this order:

| Step | Who | Content |
|---|---|---|
| 1 | web-developer | Pause, seek and the shared player |
| 2 | web-developer | Index, sheet component, marks, following, click |
| 3 | web-developer | Switch, zoom, full screen, removal of the old button and limit |
| 4 | i18n-docs | Texts, README, help, notes |
| 5 | code-reviewer, tester, ui-reviewer, in parallel | Fix what they find |

`security-reviewer` is not needed: no messaging, storage, permission, dependency or file handling changes.

**Effort:** medium. About 1 to 1.5 hours of agent work with reviews and fixes, plus about 15 minutes for repeating bars. This is an estimate from the amount of code and the test runs. CI and the owner's checks are extra.

## Decisions (owner, 2026-12-26)

1. The sheet uses the existing renderer and follows the chosen theme.
2. **Bars** opens first, for both kinds. This overrides any other default in this note.
3. Repeating a range of bars is part of this ticket. It needs its own controls and a player that loops without a gap.

## Repeating bars

A practice loop, in the player of both views.

```
[ Repeat bars ]   First bar [12 v]   Last bar [15 v]
```

- **Repeat bars** is a toggle. The two lists are there only while it is on. It starts with four bars from the marked one, or with the range from before when the place is in it.
- When the first and last bar would cross, the other one moves along. When the place is no longer in the range, it goes to the first bar.
- Previous and next bar go round within the range. Any other bar that is chosen outside it (sheet, bar button, slider) switches repeating off, and the page says so: someone who chooses a bar wants to hear that bar.
- With no bar marked, the first bar of the range gets marked. The first pass from bar 1 starts with the first note; the later ones have the rests before an upbeat.
- Up to the end of a pass the last bar stays marked, also when the bar after it has an early note.
- The repeated bars have a thick line below them, in the sheet, the piano roll and the row of bars.
- **No gap:** a pass lasts from bar line to bar line, and all passes are planned from one start time, so the beat goes on. A note that was played a little early keeps its distance to the bar line, also over the end. What sounds over the end is cut there. What is held into the first bar is heard on each pass, as when the playing starts there.
- **Phone, 320 px:** the lists are side by side, next to the toggle, which then shows only its sign. **Low window** (under 560 px): the lists have no visible names (screen readers have them), and the controls are in one or two rows. **Keyboard:** plain buttons and lists; typing a number chooses a bar.

## Implementation

Built 2026-12-26, all of it with the repeated bars.

| Plan | Built | Why |
|---|---|---|
| The view is called "Sheet" | "Sheet music" | "Sheet" is already the spreadsheet in the translations |
| The current bar is one `rect` in the drawing | A box behind the drawing | It stays when the lines are drawn again, and needs nothing from the library |
| Notes are found by staff, place and pitch | By voice, place and pitch | Two voices of one hand can hold the same key |
| The bar box has a fixed margin around the staves | It reaches from the top to the bottom of everything in the line | High and low notes were cut off, and the line under repeated bars crossed them |
| Sounding notes are coloured | Coloured and larger | In the dark and paper themes the color alone was hard to see |
| The sheet scrolls when the bar leaves the view | Also when the next line is out of view, if two lines fit | People read ahead |
| The slider seeks | It seeks when it is let go | The sound would start again at every bar on the way |

The sheet is made when it is first looked at and then kept, so changing the view is instant. While the other view is open it draws nothing. "Show all bars" draws the rest of a piece with more than 300.

**Checked** in Chrome 159 with the production build and made-up tunes: a piano (40 and 245 bars, with silent bars) and a melody, five themes, high contrast, 320, 640 and 1280 px, German and Polish, full screen, zoom, keyboard, offline after the first use, no CSP errors. In a loop of two bars, all 52 notes that were compared came back after exactly one period (within 2 ms). 245 bars took about 2 s to the finished sheet, and 6 s with the CPU slowed 4 times; playing kept 60 frames a second in both.

## Not built

- Editing notes, fingering, printing from the page (the PDF does that), song sections, a metronome.
- Cleaner voices and ties in busy passages: a separate ticket for `piano-score.ts`, which would also improve the PDF and MusicXML.

## Not verified

- Real phones, Safari and Firefox.
- Memory use of long sheets.
- Delay with Bluetooth headphones: the marks can run ahead of the sound, as the moving line does today.
- How the sheet reads to a musician.
- A whole piece of 10 minutes from start to end: 15 seconds of it were timed.
