export const SEARCH_WORDS: "searchWords";
type Texts = Record<string, string>;
export function pickTexts(dicts: Record<string, Texts>, keys: readonly string[]): Record<string, Texts>;
export function toMessage(texts: Texts): string;
export function searchWords(): Promise<Record<string, string>>;
