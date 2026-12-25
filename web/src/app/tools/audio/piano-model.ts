import { ModelFile } from './notes-model';

/**
 * The models for piano recordings: Transkun V2 (notes and pedal) and the small Beat This! (beats), both MIT, converted to ONNX by
 * deploy/export-piano-models.py. They are NOT part of the build and are never fetched from another site: deploy/fetch-models.sh puts them on our own
 * server from a release of this repository (checked against deploy/models.sha256) and nginx serves them under /models/.
 */
export const PIANO_FOLDER = 'piano-models-1';
const file = (name: string, bytes: number, sha256: string): ModelFile => ({ url: `/models/${PIANO_FOLDER}/${name}`, bytes, sha256 });

export const PIANO_FILES = {
  main: file('transkun.onnx', 55215835, '06277339ba7b94dc1632d616de0449d1655bac74fc9cd98f7107e8c5c6af2ff3'),
  heads: file('transkun-heads.onnx', 3422839, 'fbb853e755385930af1a51f0729277bf91934bb119f6726a4c222644404a616d'),
  mel: file('transkun-mel.f32', 1876884, '449f2a5269cde41f6705cfde7157240ce7c8930f20b50909d57e633395bbf0f4'),
  windows: file('transkun-windows.f32', 98304, 'ad41a0c55c6561f3ed98016ae4c0ed45ffeab3fcc1269206d3cd48e408acc174'),
  beats: file('beats-small0.onnx', 12280997, 'b27585abdbf26f37dc058dd243ed717f9d597cfb1ca64855e99175ba7b21fcf8'),
  beatsMel: file('beats-mel.f32', 262656, '0b32da69cdb255ebd1c97414f3cb5b9751ac23f95bb648f177337416da619560'),
} as const;
export type PianoFile = keyof typeof PIANO_FILES;
export const PIANO_URLS: readonly string[] = Object.values(PIANO_FILES).map((f) => f.url);
export const PIANO_BYTES = Object.values(PIANO_FILES).reduce((n, f) => n + f.bytes, 0);

/** What the largest model needs while it runs (measured in Chrome). */
export const PIANO_MEMORY = 2.5 * 1024 ** 3;
