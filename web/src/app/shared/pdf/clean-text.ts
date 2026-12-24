/** Signs that the PDF fonts lack but that can be written with others: the hyphen that does not break and the check boxes. */
export const spellOut = (text: string) => text.replace(/\u2011/g, '-').replace(/☐/g, '[ ]').replace(/[☑☒]/g, '[x]');

/** Hebrew and Arabic letters. The layout puts words from left to right only. */
export const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

/** Characters with nothing to see: controls, joiners, direction marks, the soft hyphen. Liberation has many of them, but the PDF would show a space. */
const INVISIBLE = /[\u0000-\u001f\u007f]|\p{Default_Ignorable_Code_Point}/u;

/** Clears characters the PDF's fonts cannot draw, counting what was replaced. `keepSpaces` keeps spaces that must not break as such. */
export function cleanText(text: string, canDraw: (cp: number) => boolean, keepSpaces = false): { text: string; replaced: number; examples: string[] } {
  let replaced = 0;
  const examples: string[] = [];
  let out = '';
  for (const ch of text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, '    ')) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0xa0 || cp === 0x202f || cp === 0x2007) out += keepSpaces ? '\u00a0' : ' ';
    else if (ch === '\n') out += ch;
    else if (INVISIBLE.test(ch)) continue;
    else if (canDraw(cp)) out += ch;
    else {
      out += '?';
      replaced++;
      if (examples.length < 5 && !examples.includes(ch)) examples.push(ch);
    }
  }
  return { text: out, replaced, examples };
}
