import { describe, expect, it, vi } from 'vitest';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { recognizeImage } from './ocr-image-run';

describe('recognizeImage', () => {
  it('does not start the engine when already cancelled', async () => {
    const make = vi.fn();
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(recognizeImage(new Blob(['x']), 'eng', ctrl.signal, make as never)).rejects.toBeInstanceOf(ToolAbortedError);
    expect(make).not.toHaveBeenCalled();
  });
});
