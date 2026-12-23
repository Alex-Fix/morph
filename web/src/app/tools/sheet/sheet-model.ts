/** Shared types, limits and messages of the spreadsheet tool. Pure: no Angular, no DOM. */

/** A cell value. `null` is an empty cell. Dates are ISO strings, errors are their text (`#DIV/0!`). */
export type Cell = string | number | boolean | null;

export interface SheetMeta {
  index: number;
  name: string;
  hidden: boolean;
}

/** Why a sheet was cut short. */
export type Truncation = 'rows' | 'cols' | 'cells';

export interface SheetData {
  rows: Cell[][];
  /** Number of columns that hold a value (the longest row). */
  width: number;
  truncated: Truncation | null;
}

export interface Limits {
  /** Largest file that is opened. */
  maxInput: number;
  maxEntries: number;
  /** Largest single unpacked part (one XML file). */
  maxPart: number;
  /** All unpacked bytes read from one file. */
  maxTotal: number;
  /** Ratio (unpacked / packed) allowed once more than `ratioFloor` bytes were produced. */
  maxRatio: number;
  ratioFloor: number;
  maxRows: number;
  maxCols: number;
  /** Cells held in memory for one sheet (every allocated position counts, empty or not). */
  maxCells: number;
  /** Nesting depth of the XML. */
  maxDepth: number;
  /** Largest CSV text turned into a workbook. */
  maxCsvChars: number;
}

const MiB = 1024 * 1024;
export const DEFAULT_LIMITS: Limits = {
  maxInput: 100 * MiB,
  maxEntries: 5000,
  maxPart: 96 * MiB,
  maxTotal: 192 * MiB,
  maxRatio: 250,
  ratioFloor: 32 * MiB,
  maxRows: 100_000,
  maxCols: 1000,
  maxCells: 5_000_000,
  maxDepth: 64,
  maxCsvChars: 64 * MiB,
};

/** User-facing messages. The English text is the i18n key. */
export const ERR = {
  notSheet: 'This file is not an .xlsx, .xlsm or .ods spreadsheet. For a CSV file, use the "CSV to .xlsx" tab.',
  oldXls: 'Old .xls files, binary .xlsb files and password-protected workbooks are not supported. Save the file as .xlsx or .ods first.',
  tooBig: 'This file is larger than 100 MB, which is the most this page opens.',
  tooMany: 'This file has too many parts to be a normal spreadsheet. It was not opened.',
  bomb: 'The file unpacks to far more than it should (an extreme compression ratio or too much data). It was stopped as a precaution.',
  zip64: 'This file uses ZIP64 (very large archives), which is not supported.',
  encrypted: 'This file is encrypted or password-protected, which is not supported.',
  method: 'This file uses a compression method that is not supported.',
  corrupt: 'The file is damaged or cut short.',
  badCrc: 'A part of the file does not match its checksum, so the file is damaged.',
  overlap: 'The parts of this file overlap, which a normal spreadsheet never does. It was not opened.',
  xml: 'The spreadsheet contains XML that is damaged or not allowed (for example a document type declaration). It was not opened.',
  encoding: 'This spreadsheet uses a text encoding that is not supported (only UTF-8 and UTF-16 are).',
  noSheet: 'This spreadsheet has no sheet to read.',
  noStreams: 'This browser cannot unpack files (compression support is missing).',
  csvEmpty: 'There is no data to put in the spreadsheet.',
  csvTooBig: 'This CSV is too large (limit 64 MB, 100,000 rows and 1,000 columns).',
  cellTooLong: 'A cell has more than 32,767 characters, which a spreadsheet cannot hold.',
} as const;

export class SheetError extends Error {
  constructor(message: string, readonly kind = 'sheet_error') {
    super(message);
    this.name = 'SheetError';
  }
}
