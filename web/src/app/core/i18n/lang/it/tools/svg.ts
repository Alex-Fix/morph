type Dict = Readonly<Record<string, string>>;

/** svg page texts: English text -> translation. */
export const dict: Dict = {
  'Decimal places': 'Cifre decimali',
  'What to remove': 'Cosa rimuovere',
  'Comments and editor data': 'Commenti e dati dell’editor',
  'Untick this if other pages link to parts of the file, like logo.svg#icon': 'Deseleziona se altre pagine puntano a parti del file, come logo.svg#icon',
  'Unused ids': 'ID non usati',
  'Scripts and event handlers': 'Script e gestori di eventi',
  'Title and description (screen readers use them)': 'Titolo e descrizione (li usano gli screen reader)',
  'SVG code': 'Codice SVG',
  'Optimized': 'Ottimizzato',
  'Save SVG': 'Salva SVG',
  'Optimized SVG code': 'Codice SVG ottimizzato',
  '{n}% smaller. Done on this device; nothing is uploaded.': '{n}% più piccolo. Eseguito su questo dispositivo; non viene caricato nulla.',
  'Before': 'Prima',
  'After': 'Dopo',
  'The SVG before optimizing': 'L’SVG prima dell’ottimizzazione',
  'The SVG after optimizing': 'L’SVG dopo l’ottimizzazione',
  'Compare the two pictures before you use the result: rounding more decimals makes files smaller but can shift fine details.': 'Confronta le due immagini prima di usare il risultato: arrotondare a meno decimali riduce i file, ma può spostare i dettagli fini.',
  'Paste or choose an SVG to optimize it.': 'Incolla o scegli un SVG per ottimizzarlo.',
  'This SVG is too large for this page (limit 2 MB).': 'Questo SVG è troppo grande per questa pagina (limite di 2 MB).',
  'SVG files that define their own entities are not supported.': 'I file SVG che definiscono entità proprie non sono supportati.',
  'This is not a valid SVG. Check that it starts with <svg> and every tag is closed.': 'Questo non è un SVG valido. Controlla che inizi con <svg> e che ogni tag sia chiuso.',
  'Could not optimize this SVG.': 'Impossibile ottimizzare questo SVG.',
  'This file could not be read.': 'Impossibile leggere questo file.',
};
