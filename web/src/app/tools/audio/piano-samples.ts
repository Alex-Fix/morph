import { ModelFile } from './notes-model';

/**
 * The piano sound: a part of the Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0), made by deploy/make-piano-samples.py. Like the models it is
 * NOT part of the build: deploy/fetch-models.sh puts it on our own server from a release of this repository, and nginx serves it under /models/.
 */
export const SAMPLES_FOLDER = 'piano-samples-1';
export const SAMPLES_FILE: ModelFile = { url: `/models/${SAMPLES_FOLDER}/piano.bin`, bytes: 7286092, sha256: 'eda6e8993a2ea3e415d3c0df30cf2f6eac0ffa7bf97832fcb993b60f398da021' };

export interface SamplePack {
  /** The key strength of each loudness layer, softest first. */
  layers: number[];
  /** Every recorded note, lowest first, with an MP3 file for each layer. */
  notes: { midi: number; files: Uint8Array<ArrayBuffer>[] }[];
}

/** Reads piano.bin: the length of the index (4 bytes), the index as JSON, then MP3 files. The checksum was checked before. */
export function readPack(bytes: Uint8Array<ArrayBuffer>): SamplePack {
  const from = 4 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
  const index = JSON.parse(new TextDecoder().decode(bytes.subarray(4, from))) as { layers: number[]; samples: [midi: number, layer: number, at: number, length: number][] };
  const notes = new Map<number, Uint8Array<ArrayBuffer>[]>();
  for (const [midi, layer, at, length] of index.samples) {
    if (!notes.has(midi)) notes.set(midi, []);
    notes.get(midi)![layer] = bytes.subarray(from + at, from + at + length);
  }
  return { layers: index.layers, notes: [...notes].map(([midi, files]) => ({ midi, files })).sort((a, b) => a.midi - b.midi) };
}

/** Louder by this many decibels for each step of key strength: how much the layers differ, and how much is added so that soft is really soft. */
const LAYER_DB = 0.13;
const EXTRA_DB = 0.12;
const MIDDLE = 80;

export interface Choice { /** Places in the pack. */ note: number; layer: number; /** Playback speed that makes it the wanted note. */ speed: number; gain: number }

/** The nearest recorded note (at most a semitone away between A0 and C8) and layer. */
export function choose(pack: Pick<SamplePack, 'layers'> & { notes: readonly { midi: number }[] }, midi: number, velocity: number): Choice {
  const nearest = (values: readonly number[], v: number) => values.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(values[best] - v) ? i : best), 0);
  const note = nearest(pack.notes.map((n) => n.midi), midi);
  const layer = nearest(pack.layers, velocity);
  const db = LAYER_DB * (velocity - pack.layers[layer]) + EXTRA_DB * (velocity - MIDDLE);
  return { note, layer, speed: 2 ** ((midi - pack.notes[note].midi) / 12), gain: 10 ** (db / 20) };
}
