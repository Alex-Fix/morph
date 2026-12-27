import { describe, expect, it } from 'vitest';
import { queryWords } from './match';
import { highlight } from './highlight';

/** The label with the marked letters in brackets. */
const show = (label: string, query: string) => highlight(label, queryWords(query, new Set(['a']))).map((p) => (p.bold ? `[${p.text}]` : p.text)).join('');

describe('highlight', () => {
  it.each([
    ['Merge PDFs', 'pdf', 'Merge [PDF]s'],
    ['Make a PDF smaller', 'small pdf', 'Make a [PDF] [small]er'],
    ['Compare two pictures', 'pictures', 'Compare two [pictures]'],
    ['Crop a picture', 'pictures', 'Crop a [picture]'],
    ['Convert images', 'pdfs', 'Convert images'],
    ['Straße messen', 'strass', '[Straß]e messen'],
    ['Straße messen', 'stras', '[Straß]e messen'],
    ['Połącz pliki PDF', 'polacz', '[Połącz] pliki PDF'],
    ['Vidéo et e\u0301te\u0301', 'ete', 'Vidéo et [e\u0301te\u0301]'],
    ["Copier le texte d'une image", 'image', "Copier le texte d'une [image]"],
    ["Об'єднати PDF", 'обєднати', "[Об'єднати] PDF"],
    ["Об'єднати PDF", 'об', "[Об]'єднати PDF"],
    ['Перетворити на PDF', 'пдф', 'Перетворити на [PDF]'],
    ['İki resmi karşılaştır', 'iki karsil', '[İki] resmi [karşıl]aştır'],
    ['Bildkonverter', 'konverter', 'Bild[konverter]'],
    ['Write down the notes', 'mp3', 'Write down the notes'],
    ['<img src=x>', 'img', '<[img] src=x>'],
    ['', 'x', ''],
  ])('%s, "%s"', (label, query, expected) => expect(show(label, query)).toBe(expected));

  it('never changes the text of a label', () => {
    for (const l of ['Groß ß ŁÓDŹ', '𝒳 emoji 🙂 ok', 'C# code', 'a\u0301\u0302b']) for (const q of ['s', 'lodz', 'x', 'c#', 'emoji', 'ab'])
      expect(highlight(l, queryWords(q, new Set())).map((p) => p.text).join(''), `${l} ${q}`).toBe(l);
  });
});
