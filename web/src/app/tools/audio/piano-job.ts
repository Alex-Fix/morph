import { NotesStage } from './notes-job';
import { BeatCurves } from './piano-grid';
import { PedalPress, PianoNote } from './piano-notes';

/** What the page hands to the piano worker: one or two channels at 44.1 kHz (moved, not copied) and addresses on this site. Never a file name. */
export interface PianoJob { channels: Float32Array<ArrayBuffer>[]; ortMjs: string; ortWasm: string; ortWasmBytes: number; cacheName: string; threads: number }
export interface PianoResult { notes: PianoNote[]; pedals: PedalPress[]; curves: BeatCurves }
export type PianoStage = NotesStage;

/** Most threads that are used. More make other programs slow and gain less and less. */
const MAX_THREADS = 4;
/** Half of the processor's threads. More than one needs memory that threads share, which browsers only give to a page that is isolated from other sites. */
export const threadCount = (isolated: boolean, cores: number): number => (isolated ? Math.max(1, Math.min(MAX_THREADS, Math.ceil(cores / 2))) : 1);
