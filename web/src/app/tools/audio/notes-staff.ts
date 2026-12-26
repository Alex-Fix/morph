import { InjectionToken } from '@angular/core';
import type { OpenSheetMusicDisplay as Osmd, VexFlowGraphicalNote } from 'opensheetmusicdisplay';
import { BarBox, Drawn, DrawnNote, WHOLE } from './notes-sheet-index';

export interface Staff {
  load(xml: string): Promise<void>;
  /** Draws what was loaded, as wide as the host. */
  render(zoom?: number): void;
  clear(): void;
  /** Where the bars and notes of the last drawing are. */
  drawn(): Drawn;
}
/** Makes a drawing area for sheet music in `host`: one that is as wide as the host and as long as the music, or black on A4 pages. */
export type StaffFactory = (host: HTMLElement, paper?: 'A4') => Promise<Staff>;

/** Pixels of one unit of the library, at 100%. The five lines of a staff are four units high. */
const UNIT = 10;
const STAFF_HEIGHT = 4;
/** Units around the staff lines that belong to a bar: the notes on short lines of their own. */
const BAR_MARGIN = 1.5;
/** The library counts half tones from C0, MIDI from the octave below. */
const MIDI_C0 = 12;

/** The bars and notes in the objects that the library drew. A test with the real library guards what is used of them. */
export function readDrawing(osmd: Osmd, zoom: number): Drawn {
  const px = UNIT * zoom;
  const lines = new Map<unknown, number>();
  const notes: DrawnNote[] = [];
  const bars = osmd.GraphicSheet.MeasureList.map((staves): BarBox | undefined => {
    const shown = staves.filter((m) => m?.PositionAndShape && m.ParentMusicSystem);
    if (!shown.length) return undefined;
    for (const m of shown) for (const entry of m.staffEntries) for (const voice of entry.graphicalVoiceEntries) for (const n of voice.notes) {
      const source = n.sourceNote;
      if (!source || source.isRest() || !source.Pitch) continue;
      notes.push({
        voice: voice.parentVoiceEntry.ParentVoice.VoiceId, at: Math.round(source.getAbsoluteTimestamp().RealValue * WHOLE), midi: source.halfTone + MIDI_C0,
        heads: () => (n as VexFlowGraphicalNote).getNoteheadSVGs(),
      });
    }
    const system = shown[0].ParentMusicSystem;
    if (!lines.has(system)) lines.set(system, lines.size);
    const boxes = shown.map((m) => ({ x: m.PositionAndShape.AbsolutePosition.x, y: m.PositionAndShape.AbsolutePosition.y, width: m.PositionAndShape.Size.width }));
    const top = Math.min(...boxes.map((b) => b.y)) - BAR_MARGIN;
    const bottom = Math.max(...boxes.map((b) => b.y)) + STAFF_HEIGHT + BAR_MARGIN;
    return { x: boxes[0].x * px, y: top * px, width: boxes[0].width * px, height: (bottom - top) * px, line: lines.get(system)! };
  });
  return { bars, notes };
}

/** OpenSheetMusicDisplay, in a chunk of its own: it is loaded the first time someone asks for the sheet music. It draws in the text color of the page. */
export const STAFF = new InjectionToken<StaffFactory>('STAFF', {
  factory: () => async (host, paper) => {
    // A CommonJS file: the production build has only a default export (naming the class here drops it), the tests may have both.
    const mod = await import('opensheetmusicdisplay');
    const { OpenSheetMusicDisplay } = (mod as unknown as { default?: typeof mod }).default ?? mod;
    const color = paper ? '#000000' : 'currentColor';
    const osmd = new OpenSheetMusicDisplay(host, {
      // The tight spacing saves paper; on the page the usual one is easier to read.
      backend: 'svg', autoResize: false, drawTitle: false, drawPartNames: false, autoBeam: true, drawingParameters: paper ? 'compacttight' : 'default',
      ...(paper ? { pageFormat: 'A4_P' } : {}),
      defaultColorMusic: color, defaultColorLabel: color, defaultColorTitle: color,
    });
    const rules = osmd.EngravingRules;
    if (paper) {
      rules.PageTopMargin = rules.PageTopMarginNarrow = 10; // the compact drawing uses the second
      rules.PageBottomMargin = 8;
      rules.PageLeftMargin = rules.PageRightMargin = 6;
    } else {
      // Silent bars drawn as one long rest would be missing in the list of bars.
      rules.RenderMultipleRestMeasures = false;
      rules.PageLeftMargin = 1.8; // the brace is left of the staves
      rules.PageRightMargin = 1;
      rules.PageTopMargin = rules.PageBottomMargin = 2;
    }
    let drawnAt = 1;
    return {
      load: async (xml) => { await osmd.load(xml); },
      render: (zoom = 1) => { osmd.Zoom = drawnAt = zoom; osmd.render(); },
      clear: () => osmd.clear(),
      drawn: () => readDrawing(osmd, drawnAt),
    };
  },
});
