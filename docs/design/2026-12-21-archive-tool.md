# Archives tool

Date: 2026-12-21 · Status: implemented (issue #169)

## What it does

`/archive` opens ZIP, TAR, TAR.GZ/TGZ and plain GZ files, lists the entries (cleaned name, size, type), downloads one file or all files as a ZIP, and creates a ZIP or TAR.GZ from dropped files. Everything runs in a Web Worker on the device (`ToolRunner`, cancel terminates the worker). No new dependency: `DecompressionStream`/`CompressionStream` (`deflate-raw`, `gzip`) plus our own parsers.

Files in `src/app/tools/archive/`: `zip-read.ts` (central directory, entry reader), `tar-read.ts`, `tar-write.ts`, `inflate.ts` (counting stream wrapper), `archive.ts` (open, list, extract, create), `archive-names.ts` (path cleaning), `archive-model.ts` (limits, messages), `archive-job.ts` + `archive.worker.ts` + `archive-runner.ts`, and the page. The ZIP writer and `crc32`/`uniqueNames` moved from `tools/batch/zip.ts` to `core/files/zip.ts` (Batch and PDF import it from there; the writer gained optional pre-deflated entries).

## Threat model and limits

Archives are untrusted. Nothing is written to disk by us; names are only shown and used for downloads. Defaults (`DEFAULT_LIMITS`, all injectable for tests):

| Limit | Value |
| --- | --- |
| Archive file | 256 MB |
| Entries | 1000 |
| One unpacked file | 128 MB (a larger one is listed as blocked, the rest still opens) |
| All unpacked bytes (also an unpacked tar.gz) | 512 MB |
| Ratio | above 256 MB produced, more than 2000x the packed size is refused (deflate itself reaches about 1032x, so sparse files pass; the size limits stop bombs) |

- **Real bytes, not declared ones.** The ZIP header's sizes are checked first for a quick refusal, but every unpack counts the bytes the decompressor actually produces and stops as soon as the output is longer than the entry's own declared size (a header claiming 10 bytes cannot hide 3 GB; the output buffer is allocated once, at the declared size). Size and CRC-32 must match afterwards. The shared budget covers "extract all".
- **Overlapping entries** (many entries pointing at the same data) are refused: the sum of packed sizes cannot exceed the file size.
- **ZIP64, multi-part and password-protected** (traditional or AES, flag bits 0 and 6) entries get a clear message. Unknown compression methods likewise. Encrypted entries, entries with an unknown method and entries whose declared size is over the per-entry limit are listed as blocked with the reason; they do not make the whole archive unopenable. "Extract all" skips them and reports how many were skipped. The entry count and the total unpacked budget still apply to the whole archive.
- **Names.** ZIP names are UTF-8 only when flag bit 11 is set, otherwise CP437. A cleaned path is at most 240 bytes of UTF-8 (each part at most 200; leading folders are dropped when it is still too long), so the exported ZIP never overflows the 65535-byte name field (the ZIP writer also refuses such a name). The root `./` folder has no name and is not listed. Names that are equal after Unicode NFC normalisation and case folding count as duplicates. Backslashes become `/`; drive letters, leading slashes and `.`/`..` parts are dropped; control, bidi, zero-width, tag characters and invisible fillers (U+034F, U+115F, U+1160, U+3164, U+FFA0) are replaced; reserved characters and Windows device names are fixed. The list marks cleaned names. Download names use only the last path part, made safe by `uniqueNames` (one leading dot is kept: `.gitignore` stays `.gitignore`); "extract all" keeps the cleaned folders and makes paths unique case-insensitively.
- **Links and special files** (ZIP Unix symlinks, tar symlinks, hard links, devices) are listed and never unpacked; folders are skipped in the export.
- **Tar details.** An empty tar (two zero blocks) opens as an empty archive; header checksums with signed or unsigned characters are accepted; a regular entry whose name ends with `/` is a folder.
- **Corrupt or cut-off input**: bad EOCD, short data, bad tar checksums, truncated gzip all give "damaged or cut short", never a crash.
- **Memory.** The archive is read into memory in the worker (hence the 256 MB cap). A tar.gz is inflated once into one buffer (up to 512 MB, plus a transient copy while joining chunks), so the practical ceiling is about 1 GB in the worker; a single ZIP entry is capped at 128 MB. Streaming to disk is not possible without File System Access, so these caps are the safety net. The worker keeps the opened archive (the bytes and, for tar.gz, the inflated tar) so single-file downloads do not read or inflate it again. Opening a file always starts afresh, and the page sends `release` when it drops the file or leaves the page; terminating the worker (cancel) also drops it. This means one archive stays in the worker's memory while it is open.

## Privacy

File names, paths and content never leave the device. Stats through `StatsService` carry only tool `archive`, converter (`list`, `extract`, `extract-all`, `create-zip`, `create-tgz`), the archive's extension (`many` for created archives), size and status.

## Not done

Creating folders (dropped files go to the top level), ZIP64, encryption, 7z/RAR, streaming extraction of very large archives.

## UI review fixes (issue #208)

The open archive (and a finished "Extract all") stays on screen until a new file has been listed, so a wrong file or Cancel loses nothing. On phones the name of a result has its own line above the button.
