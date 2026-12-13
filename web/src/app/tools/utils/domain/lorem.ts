const WORDS = ('lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum').split(' ');

export type Unit = 'paragraphs' | 'sentences' | 'words';
export const MAX_COUNT = 200;
type Random = (maxExclusive: number) => number;

const pick = (r: Random) => WORDS[r(WORDS.length)];

function sentence(r: Random): string {
  const n = 6 + r(10);
  const w = Array.from({ length: n }, () => pick(r));
  if (n > 8) w[3 + r(3)] += ',';
  const s = w.join(' ');
  return s[0].toUpperCase() + s.slice(1) + '.';
}

export function lorem(unit: Unit, count: number, startWithLorem: boolean, r: Random): string {
  const n = Math.min(MAX_COUNT, Math.max(1, Math.floor(count) || 1));
  const lead = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.';
  if (unit === 'words') {
    const w = Array.from({ length: n }, () => pick(r));
    if (startWithLorem) w.splice(0, Math.min(2, n), ...['lorem', 'ipsum'].slice(0, Math.min(2, n)));
    return w.join(' ');
  }
  const sentences = (k: number) => Array.from({ length: k }, () => sentence(r));
  if (unit === 'sentences') {
    const s = sentences(n);
    if (startWithLorem) s[0] = lead;
    return s.join(' ');
  }
  const paras = Array.from({ length: n }, () => sentences(3 + r(4)).join(' '));
  if (startWithLorem) paras[0] = lead + ' ' + paras[0].split('. ').slice(1).join('. ');
  return paras.join('\n\n');
}
