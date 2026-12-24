import { describe, expect, it } from 'vitest';
import { firstFile } from './first-file';

describe('firstFile', () => {
  const file = (name: string) => ({ name, type: '' });
  const pdf = (f: { name: string }) => f.name.endsWith('.pdf');

  it('takes the first file that fits, else the first of all', () => {
    expect(firstFile([file('a.txt'), file('b.pdf'), file('c.pdf')], pdf)?.name).toBe('b.pdf');
    expect(firstFile([file('a.txt'), file('b.txt')], pdf)?.name).toBe('a.txt');
    expect(firstFile([], pdf)).toBeUndefined();
  });
});
