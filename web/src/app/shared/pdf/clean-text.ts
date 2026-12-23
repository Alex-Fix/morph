/** Clears characters the PDF's fonts cannot draw, counting what was replaced. `keepSpaces` keeps spaces that must not break as such. */
export function cleanText(text: string, canDraw: (cp: number) => boolean, keepSpaces = false): { text: string; replaced: number; examples: string[] } {
  let replaced = 0;
  const examples: string[] = [];
  let out = '';
  for (const ch of text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, '    ')) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0xa0 || cp === 0x202f || cp === 0x2007) out += keepSpaces ? '\u00a0' : ' ';
    else if (ch === '\n' || (cp >= 0x20 && cp !== 0x7f && cp !== 0xad && canDraw(cp))) out += ch;
    else if (cp === 0xad || cp === 0x200b || cp === 0x200d || cp === 0xfe0f || (cp >= 0x200e && cp <= 0x200f) || cp < 0x20 || cp === 0x7f) continue;
    else {
      out += '?';
      replaced++;
      if (examples.length < 5 && !examples.includes(ch)) examples.push(ch);
    }
  }
  return { text: out, replaced, examples };
}
