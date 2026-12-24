import {
  Color,
  PDFDropdown,
  PDFFont,
  PDFHexString,
  PDFOperator,
  PDFOperatorNames,
  PDFOptionList,
  PDFTextField,
  PDFWidgetAnnotation,
  TextAlignment,
  adjustDimsForRotation,
  cmyk,
  componentsToColor,
  drawOptionList,
  drawTextField,
  grayscale,
  reduceRotation,
  rgb,
  rotateInPlace,
  setFillingColor,
  setFontAndSize,
  setTextRise,
} from 'pdf-lib';
import { Measure, wrap } from '../../shared/pdf/layout';
import { hasMarks, showMarked } from '../../shared/pdf/marks';
import { measurer } from '../../shared/pdf/pdf-fonts';
import { drawnText } from './form-chars';

/**
 * Draws the text of form fields. It looks like pdf-lib's own drawing, with these differences: lines are broken in one pass (pdf-lib
 * measures the whole rest of the text again for every word), accents sit on their letters, a password can be drawn as stars, and an automatic font size stays automatic in the file.
 */

export type TextualField = PDFTextField | PDFDropdown | PDFOptionList;
export const isTextual = (f: unknown): f is TextualField => f instanceof PDFTextField || f instanceof PDFDropdown || f instanceof PDFOptionList;

/** A font with the widths of its letters, kept for all fields. */
export interface Pen { font: PDFFont; measure: Measure }
export const penOf = (font: PDFFont): Pen => ({ font, measure: measurer(() => font) });

/** Height of Helvetica's letters, and with the part below the line, for each point of font size. Used for both fonts, so that all fields of a form look alike. */
const ASCENT = 0.718;
const HEIGHT = 0.925;
const LINE = HEIGHT * 1.2;
/** A size in the file below this cannot be read, and would put a whole book on one line. */
const MIN_GIVEN_SIZE = 1;
const MIN_SIZE = 4;
const MAX_SIZE = 500;

/** What to draw for the file's value of a field; for a list all its options. A password is stars, unless `inClear`. */
export function fieldText(field: TextualField, inClear: boolean): string {
  if (field instanceof PDFTextField) {
    const text = drawnText(field.getText() ?? '');
    if (field.isPassword() && !inClear) return '*'.repeat([...text].length);
    return field.isMultiline() ? text : text.replaceAll('\n', ' ');
  }
  if (field instanceof PDFDropdown) return drawnText(shownOption(field, field.getSelected()[0] ?? '')).replaceAll('\n', ' ');
  return listOptions(field).map((o) => o.text).join('\n');
}

/** The value of a field may be the code of an option, and not the text people see. */
function shownOption(field: PDFDropdown, value: string): string {
  const option = field.acroField.getOptions().find((o) => o.value.decodeText() === value);
  return option ? (option.display ?? option.value).decodeText() : value;
}

function listOptions(field: PDFOptionList): { text: string; selected: boolean }[] {
  const chosen = new Set(field.getSelected());
  const options = field.acroField.getOptions().map(({ value, display }) => {
    const code = value.decodeText();
    const shown = (display ?? value).decodeText();
    return { text: drawnText(shown).replaceAll('\n', ' '), selected: chosen.has(code) || chosen.has(shown) };
  });
  return field.isSorted() ? options.sort((a, b) => (a.text < b.text ? -1 : a.text > b.text ? 1 : 0)) : options;
}

/** The largest whole font size for which `fits` says yes, or the smallest one. */
function largest(fits: (size: number) => boolean): number {
  let low = MIN_SIZE;
  let high = MAX_SIZE;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fits(mid)) low = mid;
    else high = mid - 1;
  }
  return low;
}

interface Area { x: number; y: number; width: number; height: number }
interface Line { text: string; encoded: PDFHexString; x: number; y: number; height: number }

/** `index` says which line of the source a line belongs to. */
function breakLines(source: readonly string[], size: number, width: number, measure: Measure): { text: string; index: number }[] {
  const room = width > 0 ? width : Infinity;
  return source.flatMap((text, index) => wrap([{ text, font: 'regular' }], size, room, measure).map((segs) => ({ text: segs.map((s) => s.text).join(''), index })));
}

/** Draws a field for all the places it has, in the font of `pen`, which must have all the letters of `fieldText`. */
export function drawField(field: TextualField, pen: Pen, inClear: boolean): void {
  const text = fieldText(field, inClear);
  (field as { updateAppearances(font: PDFFont, provider: (f: unknown, widget: PDFWidgetAnnotation) => PDFOperator[]): void })
    .updateAppearances(pen.font, (_, widget) => operators(field, widget, text, pen));
}

function operators(field: TextualField, widget: PDFWidgetAnnotation, text: string, pen: Pen): PDFOperator[] {
  const own = widget.getDefaultAppearance() ?? '';
  const shared = field.acroField.getDefaultAppearance() ?? '';
  const ownColor = colorOf(own);
  const ownSize = sizeOf(own);
  const color = ownColor ?? colorOf(shared) ?? rgb(0, 0, 0);
  const given = ownSize ?? sizeOf(shared) ?? 0;
  const wanted = given && Math.max(given, MIN_GIVEN_SIZE); // 0 is automatic

  const rectangle = widget.getRectangle();
  const look = widget.getAppearanceCharacteristics();
  const borderWidth = widget.getBorderStyle()?.getWidth() ?? 0;
  const rotation = reduceRotation(look?.getRotation());
  const { width, height } = adjustDimsForRotation(rectangle, rotation);
  const comb = field instanceof PDFTextField && field.isCombed();
  const padding = comb ? 0 : 1;
  const inset = borderWidth + padding;
  const area: Area = { x: inset, y: inset, width: width - inset * 2, height: height - inset * 2 };

  const { font, measure } = pen;
  const align = field instanceof PDFTextField ? field.getAlignment() : TextAlignment.Left;
  const lines: Line[] = [];
  const add = (line: string, x: number, y: number, lineHeight: number) => lines.push({ text: line, encoded: font.encodeText(line), x, y, height: lineHeight });
  const startOf = (line: string, size: number) => {
    if (align === TextAlignment.Left) return area.x;
    const spare = area.width - measure(line, 'regular', size);
    return area.x + (align === TextAlignment.Center ? spare / 2 : spare);
  };
  const middle = (size: number) => area.y + (area.height - ASCENT * size) / 2;

  let size = wanted;
  const selected: number[] = [];
  if (comb) {
    const cells = text.match(/\P{M}\p{M}*|\p{M}+/gu) ?? [];
    const cell = area.width / (field.getMaxLength() || 1);
    size ||= largest((s) => ASCENT * s <= area.height && cells.every((c) => measure(c, 'regular', s) <= cell * 0.75));
    cells.forEach((c, i) => add(c, area.x + cell * (i + 0.5) - measure(c, 'regular', size) / 2, middle(size), ASCENT * size));
  } else if (field instanceof PDFOptionList || (field instanceof PDFTextField && field.isMultiline())) {
    const options = field instanceof PDFOptionList ? listOptions(field) : null;
    const source = options ? options.map((o) => o.text) : text.split('\n');
    if (!size) {
      let widest = 0;
      for (const line of source) for (const word of line.split(' ')) widest = Math.max(widest, measure(word, 'regular', 1));
      size = largest((s) => source.length * LINE * s <= area.height && widest * s <= area.width && breakLines(source, s, area.width, measure).length * LINE * s <= area.height);
    }
    breakLines(source, size, area.width, measure).forEach((l, i) => {
      add(l.text, startOf(l.text, size), area.y + area.height - (i + 1) * LINE * size, HEIGHT * size);
      if (options?.[l.index].selected) selected.push(i);
    });
  } else {
    size ||= largest((s) => LINE * s <= area.height && measure(text, 'regular', s) < area.width);
    add(text, startOf(text, size), middle(size), ASCENT * size);
  }

  const da = [setFillingColor(color).toString(), setFontAndSize(font.name, wanted).toString()].join('\n');
  if (ownColor || ownSize !== undefined) widget.setDefaultAppearance(da);
  else field.acroField.setDefaultAppearance(da);

  const options = {
    x: borderWidth / 2, y: borderWidth / 2, width: width - borderWidth, height: height - borderWidth,
    borderWidth, borderColor: componentsToColor(look?.getBorderColor()), color: componentsToColor(look?.getBackgroundColor()),
    textColor: color, font: font.name, fontSize: size, textLines: lines, padding,
  };
  const drawn = field instanceof PDFOptionList
    ? drawOptionList({ ...options, lineHeight: LINE * size, selectedColor: rgb(153 / 255, 193 / 255, 218 / 255), selectedLines: selected })
    : drawTextField(options);
  return [...rotateInPlace({ ...rectangle, rotation }), ...placeMarks(drawn, lines, size, font)];
}

/** pdf-lib leaves accents that are characters of their own next to their letter; lines with such accents are shown by `showMarked` instead. */
function placeMarks(drawn: PDFOperator[], lines: readonly Line[], size: number, font: PDFFont): PDFOperator[] {
  const marked = new Map<unknown, string>(lines.filter((l) => hasMarks(l.text)).map((l) => [l.encoded, l.text]));
  if (marked.size === 0) return drawn;
  return drawn.flatMap((op) => {
    const text = marked.get((op as unknown as { args?: unknown[] }).args?.[0]);
    return text === undefined ? [op] : showMarked(font, text, size, { PDFHexString, PDFOperator, PDFOperatorNames, setTextRise });
  });
}

/** The font size in a /DA (`/Helv 12 Tf`), or undefined without one. */
function sizeOf(da: string): number | undefined {
  const parts = da.split(/[\0\s]+/);
  const size = Number(parts[parts.lastIndexOf('Tf') - 1] || NaN);
  return size >= 0 && size < Infinity ? size : undefined;
}

const COLOR_PARTS = new Map([['g', 1], ['rg', 3], ['k', 4]]);

/** The colour in a /DA (`0 g`, `1 0 0 rg`, `0 0 0 1 k`), or undefined without one. */
function colorOf(da: string): Color | undefined {
  const parts = da.split(/[\0\s]+/);
  for (let i = parts.length - 1; i > 0; i--) {
    const count = COLOR_PARTS.get(parts[i]) ?? 0;
    if (count === 0 || i < count) continue;
    const n = parts.slice(i - count, i).map(Number);
    if (n.some((x) => !(x >= 0 && x <= 1))) continue;
    return count === 1 ? grayscale(n[0]) : count === 3 ? rgb(n[0], n[1], n[2]) : cmyk(n[0], n[1], n[2], n[3]);
  }
  return undefined;
}
