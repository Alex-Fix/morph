import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileHandoff } from '../../core/files/file-handoff';
import { StatsService } from '../../core/stats/stats.service';
import { AUDIO_RUNNER } from './audio-runner';
import { AudioPage } from './audio-page';

describe('AudioPage result', () => {
  afterEach(() => vi.restoreAllMocks());

  it('moves the focus to the converted audio and describes it', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    const run = vi.fn(async () => ({ blob: new Blob(['abc']) }));
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AUDIO_RUNNER, useValue: { run } }, { provide: StatsService, useValue: { record: async () => undefined } }] });
    TestBed.overrideProvider(FileHandoff, { useValue: { take: () => [new File(['x'], 'a.wav', { type: 'audio/wav' })] } });
    const f = TestBed.createComponent(AudioPage);
    const el = f.nativeElement as HTMLElement;
    document.body.append(el);
    await f.whenStable();
    [...el.querySelectorAll<HTMLButtonElement>('button.primary')].find((b) => b.textContent === 'Convert')!.click();
    await vi.waitFor(async () => { await f.whenStable(); expect(document.activeElement).toBe(el.querySelector('[data-result-area]')); });
    const area = document.activeElement!;
    expect(area.querySelector('a[download]')).not.toBeNull();
    expect(el.querySelector(`#${area.getAttribute('aria-describedby')}`)!.textContent).toContain('3 B');
    el.remove();
  });
});
