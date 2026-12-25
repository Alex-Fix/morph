import { InjectionToken } from '@angular/core';

export interface Staff { load(xml: string): Promise<void>; render(): void; clear(): void }
/** Makes a drawing area for sheet music in `host`: one that is as wide as the host and as long as the music, or black on A4 pages. */
export type StaffFactory = (host: HTMLElement, paper?: 'A4') => Promise<Staff>;

/** OpenSheetMusicDisplay, in a chunk of its own: it is loaded the first time someone asks for the sheet music. It draws in the text color of the page. */
export const STAFF = new InjectionToken<StaffFactory>('STAFF', {
  factory: () => async (host, paper) => {
    // A CommonJS file: the production build has only a default export (naming the class here drops it), the tests may have both.
    const mod = await import('opensheetmusicdisplay');
    const { OpenSheetMusicDisplay } = (mod as unknown as { default?: typeof mod }).default ?? mod;
    const color = paper ? '#000000' : 'currentColor';
    const osmd = new OpenSheetMusicDisplay(host, {
      backend: 'svg', autoResize: false, drawTitle: false, drawPartNames: false, autoBeam: true, drawingParameters: 'compacttight',
      ...(paper ? { pageFormat: 'A4_P' } : {}),
      defaultColorMusic: color, defaultColorLabel: color, defaultColorTitle: color,
    });
    if (paper) {
      const rules = osmd.EngravingRules;
      rules.PageTopMargin = rules.PageTopMarginNarrow = 10; // the compact drawing uses the second
      rules.PageBottomMargin = 8;
      rules.PageLeftMargin = rules.PageRightMargin = 6;
    }
    return { load: async (xml) => { await osmd.load(xml); }, render: () => osmd.render(), clear: () => osmd.clear() };
  },
});
