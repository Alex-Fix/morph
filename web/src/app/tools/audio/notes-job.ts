import { DetectedNote } from './notes-segment';

/** What the page hands to the notes worker: 16 kHz mono sound (moved, not copied) and addresses on this site. Never a file name. */
export interface NotesJob { samples: Float32Array<ArrayBuffer>; ortMjs: string; ortWasm: string; ortWasmBytes: number; cacheName: string }
export interface NotesResult { notes: DetectedNote[] }

export type NotesStage = 'loading' | 'running';
/** `loading` counts bytes of the runtime and the model, whether they come from this browser or from the site. */
export type NotesEvent = { type: 'stage'; stage: NotesStage } | { type: 'bytes'; done: number; total: number };
export const isNotesEvent = (e: unknown): e is NotesEvent => typeof e === 'object' && e !== null && 'type' in e && ['stage', 'bytes'].includes(String((e as { type: unknown }).type));
