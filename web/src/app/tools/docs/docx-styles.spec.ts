import { describe, expect, it } from 'vitest';
import { level, wrapXml } from './docx-fixture';
import { DocxLists, DocxStyles, formatNumber } from './docx-styles';

const num = (id: number, abstract: number, extra = '') => `<w:num w:numId="${id}"><w:abstractNumId w:val="${abstract}"/>${extra}</w:num>`;
const abs = (id: number, levels: string) => `<w:abstractNum w:abstractNumId="${id}">${levels}</w:abstractNum>`;
const lists = (numbering: string, styles = '') => new DocxLists(wrapXml('numbering', numbering), new DocxStyles(wrapXml('styles', styles)));
/** Numbers of paragraphs given as "list:level". */
const run = (l: DocxLists, ...labels: string[]) => labels.map((x) => l.next(x, null)?.text);

describe('list numbers', () => {
  it('counts a contract: levels, sub-levels that start again, and letters', () => {
    const l = lists(abs(1, level(0, 'decimal', '%1.') + level(1, 'decimal', '%1.%2') + level(2, 'lowerLetter', '%3)')) + num(5, 1));
    expect(run(l, '5:0', '5:1', '5:1', '5:2', '5:2', '5:1', '5:2', '5:0', '5:1')).toEqual(['1.', '1.1', '1.2', 'a)', 'b)', '1.3', 'a)', '2.', '2.1']);
  });
  it('goes on counting in a second list with the same definition, unless that one starts again', () => {
    const l = lists(abs(1, level(0, 'decimal', '%1.')) + num(1, 1) + num(2, 1) + num(3, 1, '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>'));
    expect(run(l, '1:0', '1:0', '2:0', '3:0', '3:0', '1:0')).toEqual(['1.', '2.', '3.', '1.', '2.', '3.']);
  });
  it('uses levels a list replaces, the start number, and legal numbering', () => {
    const l = lists(abs(1, level(0, 'upperRoman', 'Article %1') + level(1, 'decimal', '%1.%2', '<w:isLgl/>')) + num(1, 1)
      + abs(2, '<w:lvl w:ilvl="0"><w:start w:val="4"/><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="(%1)"/></w:lvl>') + num(2, 2)
      + num(3, 2, `<w:lvlOverride w:ilvl="0">${level(0, 'decimalZero', '%1')}</w:lvlOverride>`));
    expect(run(l, '1:0', '1:0', '1:1', '2:0', '2:0')).toEqual(['Article I', 'Article II', '2.1', '(iv)', '(v)']);
    expect(run(l, '3:0')).toEqual(['06']);
  });
  it('starts a lower level again only after the level the document names', () => {
    const l = lists(abs(1, level(0, 'decimal', '%1') + level(1, 'decimal', '%1.%2', '<w:lvlRestart w:val="0"/>')) + num(1, 1));
    expect(run(l, '1:0', '1:1', '1:0', '1:1')).toEqual(['1', '1.1', '2', '2.2']);
  });
  it('shows the start number of a level that was skipped', () => {
    expect(run(lists(abs(1, level(0, 'decimal', '%1.') + level(1, 'decimal', '%1.%2')) + num(1, 1)), '1:1')).toEqual(['1.1']);
  });
  it('replaces the characters of symbol fonts by bullets every font has', () => {
    const symbol = '<w:rPr><w:rFonts w:ascii="Symbol"/></w:rPr>';
    const l = lists(abs(1, level(0, 'bullet', '&#xF0B7;', symbol) + level(1, 'bullet', 'o') + level(2, 'bullet', '–') + level(3, 'bullet', 'X')) + num(1, 1));
    expect(run(l, '1:0', '1:1', '1:2', '1:3')).toEqual(['•', '◦', '–', '•']);
  });
  it('takes a number from the style of a paragraph, also from the style it is based on, and lets a paragraph switch it off', () => {
    const styles = '<w:style w:type="paragraph" w:styleId="Clause"><w:name w:val="Clause"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>'
      + '<w:style w:type="paragraph" w:styleId="Sub"><w:name w:val="Sub"/><w:basedOn w:val="Clause"/></w:style>';
    const l = lists(abs(1, level(0, 'decimal', '%1.', '<w:pStyle w:val="Clause"/>') + level(1, 'decimal', '%1.%2', '<w:pStyle w:val="Sub"/>')) + num(1, 1), styles);
    expect([l.next(undefined, 'Clause'), l.next(undefined, 'Sub'), l.next('0:0', 'Clause'), l.next(undefined, 'Other'), l.next(undefined, 'Clause')].map((m) => m && [m.text, m.level]))
      .toEqual([['1.', 0], ['1.1', 1], null, null, ['2.', 0]]);
  });
  it('follows a list style to the list that defines it', () => {
    const styles = '<w:style w:type="numbering" w:styleId="Legal"><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>';
    const l = lists(abs(1, level(0, 'upperLetter', '%1.')) + abs(2, '<w:numStyleLink w:val="Legal"/>') + num(1, 1) + num(2, 2), styles);
    expect(run(l, '2:0', '2:0')).toEqual(['A.', 'B.']);
  });
  it('remembers that it did not know a number format', () => {
    const l = lists(abs(1, level(0, 'cardinalText', '%1.')) + num(1, 1));
    expect(l.approximate).toBe(false);
    expect(run(l, '1:0')).toEqual(['1.']);
    expect(l.approximate).toBe(true);
  });
  it('survives broken and circular definitions', () => {
    const styles = '<w:style w:styleId="A"><w:basedOn w:val="B"/></w:style><w:style w:styleId="B"><w:basedOn w:val="A"/></w:style>';
    const l = lists('<w:num w:numId="1"><w:abstractNumId w:val="9"/></w:num><w:num w:numId="x&quot;/>"/><w:num/>', styles);
    expect(l.next('1:0', null)).toBeNull();
    expect(l.next('7:0', 'A')).toBeNull();
    expect(l.labelledXml()).not.toContain('x"');
    expect(new DocxLists(null, new DocxStyles(null)).empty).toBe(true);
  });
  it.each([[1, 'a'], [26, 'z'], [27, 'aa'], [28, 'bb']])('writes %i as the letter %s', (n, s) => expect(formatNumber(n, 'lowerLetter')).toBe(s));
  it.each([[4, 'iv'], [1994, 'mcmxciv'], [0, '0']])('writes %i as the Roman number %s', (n, s) => expect(formatNumber(n, 'lowerRoman')).toBe(s));
  it('writes Cyrillic letters without й', () => expect([9, 10].map((n) => formatNumber(n, 'russianLower'))).toEqual(['и', 'к']));
});

describe('styles', () => {
  const style = (id: string, name: string, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${extra}</w:style>`;
  const s = new DocxStyles(wrapXml('styles', style('H', 'heading 2') + style('Mine', 'Kapitel', '<w:basedOn w:val="H"/>') + style('T', 'Title', '<w:pPr><w:jc w:val="center"/></w:pPr>')
    + style('B', 'Loud', '<w:rPr><w:b/><w:i w:val="0"/><w:u w:val="single"/></w:rPr>') + style('Q', 'Quiet', '<w:basedOn w:val="B"/><w:rPr><w:b w:val="false"/><w:u w:val="none"/></w:rPr>')));
  it('finds headings by the built-in names, also when a style is based on one', () => {
    expect([s.look('H').heading, s.look('Mine').heading, s.look('T').heading, s.look('B').heading, s.look(null).heading]).toEqual([2, 2, 1, null, null]);
    expect(new DocxStyles(null).look('Heading1').heading).toBe(1);
  });
  it('reads alignment, bold and the like, and what a style switches off again', () => {
    expect(s.look('T').align).toBe('center');
    expect(s.look('B').marks).toEqual({ bold: true, italic: false, underline: true });
    expect(s.look('Q').marks).toEqual({ bold: false, italic: false, underline: false });
  });
});

describe('large and hostile lists', () => {
  it('caps the text of a level and what it grows to', () => {
    const l = lists(abs(1, `<w:lvl w:ilvl="0"><w:start w:val="700"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="${'%1'.repeat(5000)}"/></w:lvl>`) + num(1, 1));
    expect(l.next('1:0', null)!.text.length).toBeLessThanOrEqual(255);
  });
  it('reads a definition once, however many lists use it', () => {
    const many = Array.from({ length: 5000 }, (_, i) => num(i + 1, 1)).join('');
    const start = performance.now();
    const l = lists(abs(1, level(0, 'decimal', '%1.').repeat(5000)) + many);
    expect(performance.now() - start).toBeLessThan(5000); // it was 25 million levels
    expect(l.next('5000:0', null)!.text).toBe('1.');
  });
  it('shows no number that the list hides', () => {
    expect(lists(abs(1, level(0, 'decimal', '%1.', '<w:rPr><w:vanish/></w:rPr>')) + num(1, 1)).next('1:0', null)!.text).toBe('');
  });
});
