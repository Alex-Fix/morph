# Spreadsheet tool

Date: 2026-12-21 · Status: implemented (issue #172)

## What it does

`/sheet` (group Convert) has two modes.

- **Open a spreadsheet**: `.xlsx`, `.xlsm` (data only) and `.ods`. Pick a sheet (hidden sheets are marked "hidden"), see the first 100 rows and 30 columns as a table, then save the sheet as **CSV** (separator, quotes, line endings, optional UTF-8 byte order mark for Excel, optional formula-injection protection) or **JSON** (list of objects from the header row, or list of lists). The result can be copied (up to 2M characters) and downloaded.
- **CSV to .xlsx**: paste CSV or choose a file, get one sheet. Plain decimal numbers (no leading zeros, no plus sign, no exponent, at most 15 digits) are stored as numbers, everything else as text; the first row can be bold.

No new dependency. Everything runs in a Web Worker behind `ToolRunner` (cancel terminates the worker). Old `.xls`, `.xlsb` and encrypted/password-protected workbooks (an OLE2 container, or `xl/workbook.bin`) are refused with a clear message; macros (`vbaProject.bin`) are never read, run or evaluated.

Files in `src/app/tools/sheet/`: `sheet-zip.ts` (safe ZIP reader), `xml-scan.ts` (XML scanner), `ooxml.ts` (workbook, rels, shared strings, styles, sheet), `ods.ts` (content.xml), `sheet-dates.ts`, `sheet-read.ts` (sniffing and `openWorkbook`), `sheet-export.ts` (CSV, JSON, preview), `sheet-csv.ts` (CSV reader), `xlsx-write.ts`, `sheet-job.ts` + `sheet.worker.ts` + `sheet-runner.ts`, `sheet-names.ts`, the page, and specs (`sheet-fixtures.ts` builds synthetic xlsx/ods files with the zip writer).

## Decisions

**XML: our own scanner, not DOMParser.** `DOMParser` does not exist in workers and the heavy work must stay off the main thread (a 90 MB sheet XML would freeze the page). A streaming tokenizer (`xml-scan.ts`) works in the worker, keeps no tree (flat memory, we only keep the cells), and has nothing to resolve. A document containing `<!DOCTYPE` or `<!ENTITY` anywhere (also inside comments, to be conservative) is refused outright, so there is no entity expansion ("billion laughs") and no external entity (XXE). Only the five predefined entities and numeric references are decoded; any other entity, a bare `&`, wrong nesting, nesting deeper than 64 or cut-off input is an error. Handlers can end the scan early (the ODS reader stops after the chosen sheet).

**ZIP reader: a small separate one.** The archive tool's `zip-read.ts`/`inflate.ts` are tied to the archive tool's limits and messages (`ArchiveError`, `ERR`), and tools must not import from each other. Moving them to `core/files/` would mean generalising the error and limit types and re-checking every archive test; that was judged riskier than a ~150 line reader that does the same checks for this tool (the ZIP writer and `crc32` are still the shared ones in `core/files/zip.ts`). A later clean-up can merge the two. What it does: central directory only (no scanning for local headers), ZIP64/multi-part/encrypted/unknown method refused, duplicate entry names (case-insensitive) refused, sum of packed sizes above the file size means overlapping entries and is refused, local header and CRC-32 checked, and the inflater counts the bytes really produced and stops at the entry's own declared size (allocated once).

## Limits (`DEFAULT_LIMITS`, injectable for tests)

| Limit | Value |
| --- | --- |
| File | 100 MB |
| Entries | 5000 |
| One unpacked part (an XML file) | 96 MB |
| All unpacked bytes of one job | 192 MB |
| Ratio | more than 250x once 32 MB were produced is refused |
| Rows / columns per sheet | 100,000 / 1,000 |
| Cells held per sheet | 5,000,000 (every allocated position counts, empty or not) |
| CSV in | 64 MB text, same row, column and cell limits |

Over the row/column/cell limits a sheet is **cut and flagged**, with a visible message that an export is not complete (not silently, and not an error, so the first part can still be looked at). ODS repeats: `number-rows-repeated` and `number-columns-repeated` on empty rows and cells only move the position (a file claiming 1,000,000 repeated empty rows allocates nothing); a repeated row with content shares one array and counts against the cell limit once per repeat; a repeated cell with content is capped at the column limit. Content that starts after row 100,000 is dropped and flagged. xlsx cells far away (`XFD99999`) do not allocate the gap: rows are sparse until finished and the position counts.

## Reading details

- **xlsx**: sheets come from `workbook.xml` plus `workbook.xml.rels` (relative and absolute targets, only the `worksheet` type; chart sheets are skipped); `state="hidden"` and `veryHidden` mark hidden. Cell types: shared strings (rich-text runs joined, phonetic `rPh` hints dropped, `_xHHHH_` escapes decoded), inline strings, `str` formula strings, booleans, errors (kept as their text, `#DIV/0!`), numbers. Formulas are never evaluated: the cached `<v>` is the value. Merged cells: only the top-left cell has a value, the rest are empty. References (`r="C3"`) place cells; without them cells follow each other.
- **Dates (xlsx)** are found through `styles.xml` (`cellXfs` to `numFmtId`): built-in ids 14-22, 27-36, 45-47, 50-58, and custom codes (quoted text, escapes and colours are ignored; `d`, `y`, `m` without time, `h`, `s`, `AM/PM`; `[h]` is elapsed time). Output is ISO text: `YYYY-MM-DD`, `HH:MM:SS` (elapsed hours may pass 24), or `YYYY-MM-DDTHH:MM:SS` (milliseconds only when not zero). 1900 system: day 1 is 1900-01-01 and day 60 is shown as the non-existent 1900-02-29 (the Lotus bug Excel kept), days 1-59 are shifted by one; day 0 is `1900-01-00` as Excel shows it. 1904 system (`date1904`): day 0 is 1904-01-01. Values below 0 or beyond year 9999 stay plain numbers. Cells typed `d` (ISO) are passed through.
- **ods**: `office:value-type` float, percentage, currency (the underlying number, so 25% is 0.25, the same as xlsx), string (`office:string-value` or the paragraphs joined with a line feed; `text:s`, `text:tab`, `text:line-break` handled, comments skipped), date (`office:date-value` as it is), time (`PT36H05M07S` becomes `36:05:07`), boolean. `table:covered-table-cell` (merged continuation) is empty. Hidden sheets are found through the table style (`table:display="false"`). `mimetype` must be the spreadsheet type (a `.odt` is refused); `META-INF/manifest.xml` with `encryption-data` is refused.
- Values are typed `string | number | boolean | null` (null is an empty cell). CSV writes booleans as `TRUE`/`FALSE`; JSON keeps numbers, booleans and `null`.

## CSV and JSON out

- CSV: separator comma, semicolon, tab or pipe; quotes only where needed (separator, quote, line break, or a space or tab at either end) or around every cell; LF or CRLF (every row ends with one); the BOM is added to the file only (not to the copied text). Short rows are padded to the sheet width. A one-column row with an empty cell is written as `""` so it does not become a blank line.
- **CSV injection**: a checkbox "Protect against spreadsheet formula injection", **off by default** (it changes the data). When on, text cells starting with `=`, `+`, `-`, `@`, a tab or a carriage return get a single quote in front (the OWASP guidance). Numbers and booleans are never changed, so `-5` as a number stays `-5`, while the text `-5` becomes `'-5`. In the other direction text never becomes a formula: CSV text is written as string cells, so `=1+1` stays text in the .xlsx.
- JSON is written by hand so the key order is the column order (a JS object would move keys such as `"2"` to the front). The first row gives the keys: empty becomes `column_N`, repeated names get `_2`, `_3`. "One row per line" is the pretty mode; the other mode is a single line.

## CSV to .xlsx

`xlsx-write.ts` writes `[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml` (+ rels), a minimal `xl/styles.xml` (normal and bold) and `xl/worksheets/sheet1.xml` with inline strings, through `buildZip` from `core/files/zip.ts` (stored, no compression). Characters XML cannot hold are written Excel's way (`_x0001_`, and a literal `_x0041_` as `_x005F_x0041_`); the reader decodes them, so the round trip is exact (tested). A cell over 32,767 characters is refused. The sheet name is cleaned (31 characters, none of `[]:*?/\`). The CSV delimiter is detected from the first line or chosen.

## Privacy

File names, paths and content never leave the device and are never logged. Stats through `StatsService` carry only tool `sheet`, converter (`open`, `view`, `to-csv`, `to-json`, `csv-to-xlsx`), the input extension (`none` for pasted text), size and status. Download names are made from the file name on the device only, cleaned (no path, no reserved characters).

## Not done

`.xls`, `.xlsb`, `.fods`, encrypted files, number formats (values are exported raw, not as displayed text: 0.5 formatted as 50% exports as 0.5), formulas as formulas, several sheets in one export, styles and column widths in the written .xlsx, dates written as real dates (CSV dates stay text), streaming of very large files.

## Review fixes

- Dates: `serialToIso` returns null (the number is kept) for serials beyond year 9999 in both the 1900 and 1904 systems, so no `NaN` text. `[mm]`, `[m]`, `[h]`, `[ss]` formats are elapsed time, not dates.
- Numbers as text: floats are rounded to 15 significant digits before `String` (0.1+0.2 exports as 0.3). Very large and very small values keep the exponent form (`1e+21`, `1e-7`). The page says that values export raw (50% becomes 0.5, no cell formatting).
- Numbers in files are read with a strict decimal/scientific pattern, never `Number()`: `0x1A`, `0b11`, `0o7`, blank and `Infinity` stay text.
- XML: `xmlns` attributes are dropped; the first attribute with a local name wins, and a later duplicate stays reachable by its qualified name. ODS reads `office:*` first, so `calcext:value-type` cannot override it. `decodeXml` accepts a declared encoding of UTF-8 or UTF-16 only; anything else is an "unsupported encoding" error.
- ODS: text inside `draw:frame`, `draw:text-box` and nested tables is not part of the cell text.
- Sheet picker: the active sheet changes only after its view loads; on cancel or failure the previous sheet (and the select) is restored, so Convert exports what is on screen.
- CSV import: a BOM or strict UTF-8 decides; otherwise the file is read as Windows-1252 with a notice. An Encoding choice (UTF-8, Windows-1252/1251/1250/1254, UTF-16 LE/BE) re-decodes the file, and U+FFFD in the text shows a warning.
- .xlsx writer: sheet names are escaped only for `& < > "` (no `_xHHHH_` escapes); the reserved name `History` becomes `Sheet1`.

## UI review fixes (issue #208)

- The open sheet stays on screen until a new file has loaded, so a wrong file, one that is too large, or Cancel loses nothing. The "not a spreadsheet" error points to the "CSV to .xlsx" tab.
- An empty sheet shows no "Save as" part. "Make .xlsx" says what is missing while it is disabled.
- On phones the name of a result has its own line above the buttons; the preview table is as wide as its content.
