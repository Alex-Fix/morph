export const SEARCH_WORDS: "searchWords";
export const UNIT_WORDS: "unitWords";
type Texts = Record<string, string>;
export function pickTexts(dicts: Record<string, Texts>, keys: readonly string[]): Record<string, Texts>;
export function toMessage(texts: object): string;
export function searchWords(): Promise<Record<string, string>>;
export function unitWords(): Promise<Record<string, string>>;
