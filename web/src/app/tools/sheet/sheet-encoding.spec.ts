import { describe, expect, it } from 'vitest';
import { isKnownBinary } from './sheet-encoding';

describe('isKnownBinary', () => {
  it('knows ZIP, PDF, PNG and JPEG files by their first bytes', () => {
    for (const bytes of [[0x50, 0x4b, 3, 4], [0x25, 0x50, 0x44, 0x46, 0x2d], [0x89, 0x50, 0x4e, 0x47], [0xff, 0xd8, 0xff, 0xe0]]) expect(isKnownBinary(new Uint8Array(bytes))).toBe(true);
  });
  it('lets text through, also UTF-16 and text that starts like a ZIP file', () => {
    for (const bytes of [[], [0x50, 0x4b], [0x50, 0x4b, 0x2c, 0x31], [0x61, 0, 0x2c, 0], [0xff, 0xfe, 0x61, 0]]) expect(isKnownBinary(new Uint8Array(bytes))).toBe(false);
  });
});
