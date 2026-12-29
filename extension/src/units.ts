// "10 km in miles" typed in the address bar or the popup: the website's unit code (web/src/app/core/units, imported as
// it is) with its words in the browser's language, put there by the build (search-words.mjs). Pure and synchronous.
import {
  answerText,
  conversionText,
  parseConversion,
  unitWords,
  type UnitWords,
} from "../../web/src/app/core/units/conversion.ts";

/** The tool name sent to Morph (protocol.md): its unit converter, filled in. */
export const UNITS_TOOL = "units";
/** The converter in the tool list. */
export const UNITS_PAGE = "utils";

export interface UnitAnswer {
  /** "10 km = 6.213711922 mi", or the converter's message when there is no result. */
  text: string;
  /** For the one-time hand-over: fixed unit names and the number ("length 10 km mi"), nothing that was typed. */
  handover: string;
}

/** The message of the build: the language that numbers are read in ("1.000 km") and the website's texts. */
function wordsFrom(message: string): { lang: string; texts: Map<string, string> } {
  try {
    const { lang, texts } = JSON.parse(message) as { lang: string; texts: Record<string, string> };
    return { lang, texts: new Map(Object.entries(texts)) };
  } catch {
    return { lang: "en", texts: new Map() };
  }
}

/** `t` is chrome.i18n. The words are read with the first digit: most searches have none. */
export function createUnitAnswers(t: (key: string) => string): (query: string) => UnitAnswer | undefined {
  let made: { lang: string; words: UnitWords; translate: (text: string) => string } | undefined;
  const make = () => {
    const { lang, texts } = wordsFrom(t("unitWords"));
    const translate = (text: string) => texts.get(text) ?? text;
    return { lang, words: unitWords(translate), translate };
  };
  return (query) => {
    if (!/\d/.test(query)) return undefined;
    const { lang, words, translate } = (made ??= make());
    const conversion = parseConversion(query, words, lang);
    return conversion ? { text: answerText(conversion, translate), handover: conversionText(conversion) } : undefined;
  };
}
