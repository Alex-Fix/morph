# Subtitles tool

Date: 2026-12-21 · Status: implemented (issue #171)

## What it does

`/subtitles` (Convert group) opens or takes pasted SRT, WebVTT or ASS/SSA text, detects the format, lets the person fix the timing, and writes SRT, WebVTT or ASS. Everything runs on the device; the work is light (5 MB cap, 50,000 cues), so it runs in the page with signals and `computed`, no worker.

## Files (`src/app/tools/subtitles/`)

- `subtitle-types.ts`: `Cue` (whole milliseconds), timestamp parse/format, `stripTags`, limits (`MAX_INPUT` 5 MB, `MAX_CUES`).
- `subtitle-parse.ts`: `detectFormat`, `parseSubtitles` (ASS override blocks become plain text with `<i> <b> <u> <s>`).
- `subtitle-write.ts`: `writeSubtitles`, `outputName` (keeps `Movie.en` and swaps the extension).
- `subtitle-timing.ts`: `adjustCues` (stretch, then shift with clamp at 0:00, then tag stripping, empty-cue removal), `fpsFactor`, `syncFactor`, `checkCues` (empty, overlap).
- `subtitle-encoding.ts`: `decodeSubtitleBytes`: BOM, UTF-16 without BOM, valid UTF-8, otherwise a windows-1252 guess marked `guessed`; the page offers `FALLBACK_ENCODINGS` to override.
- `subtitle-page-logic.ts`: pure page helpers (`parseNumber`, `statsInputExt`, `firstTime`, `lossNotice`, `leftArea`, element ids).
- `subtitles-page.*`: the page. Tests: `subtitles.spec.ts`.

## Page behaviour

- Input: file picker, drop (anywhere on the page), pasted file, or pasted text. Files over 5 MB are refused before reading.
- Encoding picker (Automatic plus code pages) with a "guessed" note and a count of unreadable characters.
- Timing: shift (seconds or ms, signed), stretch by frame rate preset (23.976, 24, 25, 29.97, 30), custom factor (0.1 to 10) or two-point sync (first and last cue start; the current times can be filled in), strip tags, drop empty cues. Bad field values give a notice and are not applied.
- Warnings: parser notices plus clamped negatives, overlaps, empty cues.
- Preview table (first 200 cues; the file has all) with per-cue text edit. Text is only interpolated, never `innerHTML`. Edits are applied before the timing options and are lost when another file is loaded.
- Number fields: at most 12 characters, plain decimals only, finite and at most 10,000,000; anything else gives the "not a number" notice and is not applied. `adjustCues` also refuses a non-finite or over-100-hour shift, so output never contains NaN or Infinity.
- Shift clamp: cues that start before 0:00 are set to 0:00 (counted, also when only the end was clamped); cues that end before 0:00 are removed and counted.
- Same format in and out: when a VTT has cue settings, STYLE/REGION or tags other than i b u s v c, or an ASS has styles other than our default, positioning, layers, margins or effects, a notice says some formatting is not kept. VTT output keeps `<v Name>` and `<c.class>` tags; for other text `&` and `<` are written as `&amp;` and `&lt;` (existing entities are left alone).
- ASS drawings (`{\p1}` to `{\p0}`) are dropped; a cue that was only a drawing is skipped.
- A forced encoding still skips a BOM that is present. An empty file shows an error; a whitespace-only file says there is nothing to convert.
- Output is UTF-8 with LF line endings, or CRLF with the "Windows line endings" checkbox. ASS output uses one plain default style; styling from the original ASS file is not kept.
- Once a file is open or readable subtitles were pasted, the drop zone shrinks to one line (file name, "Choose another file") and, for a file, the paste box is hidden, so the result is close. Typed text does not do this, since the text box would jump under the caret. It is the same element, so the file picker keeps its focus. Start over brings both back and focuses the file picker.
- One error at a time: a refused file (empty, too large) shows only its own message. Good subtitles that are already open stay; an earlier unreadable file is dropped.
- Up to 720 px wide the preview shows each subtitle as a card (number and times, text, Edit); explicit table roles keep it a table for screen readers. A hint explains tags such as `<i>` when the preview shows any.
- Counts of one have their own texts (`counted` in `subtitle-types.ts`), so nothing says "1 subtitles".
- The cue editor moves focus into the text box when Edit opens and back to the Edit button after Done, Undo or Escape (Escape works like Done: the text is already applied); changing the encoding clears edits.

## Privacy

File names and text never leave the device. Stats via `StatsService` carry only tool `subtitles`, converter like `srt-vtt`, the input extension (only srt, vtt, ass, ssa or txt, otherwise the detected format), output format, size and status. Copy and Download are separate actions and each is recorded once per loaded file and output format (pressing Copy twice adds nothing).

## Known limits

- A text line made only of digits at the end of an SRT cue is read as the number of the next cue and dropped (documented behaviour; SRT has no way to tell them apart).
- Other formats than the same one lose styling and positioning when converted; the notice only appears for same-format output.

## Not done

Frame-based formats (MicroDVD, SUB), ASS styles and positioning, karaoke, OCR of image subtitles, translation.
