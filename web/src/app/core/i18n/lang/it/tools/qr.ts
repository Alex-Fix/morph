type Dict = Readonly<Record<string, string>>;

/** qr page texts: English text -> translation. */
export const dict: Dict = {
  'Error correction': 'Correzione errori',
  'Low (7%)': 'Bassa (7%)',
  'Medium (15%)': 'Media (15%)',
  'Quartile (25%)': 'Quartile (25%)',
  'High (30%)': 'Alta (30%)',
  'Content': 'Contenuto',
  'Text or link': 'Testo o link',
  'Save SVG': 'Salva SVG',
  'Save PNG': 'Salva PNG',
  'QR code for the text you entered': 'Codice QR del testo che hai inserito',
  'Type or paste text or a link to make a QR code.': 'Scrivi o incolla un testo o un link per creare un codice QR.',
  'Made on this device. The text is never uploaded. Higher error correction still scans when the code is dirty or damaged, but needs a bigger code.': 'Creato su questo dispositivo. Il testo non viene mai caricato. Una correzione errori più alta si legge anche se il codice è sporco o danneggiato, ma richiede un codice più grande.',
  'Enter some text or a link.': 'Inserisci un testo o un link.',
  'This is too long for a QR code.': 'È troppo lungo per un codice QR.',
  'This is too long for a QR code at this error correction level. Try a lower level.': 'È troppo lungo per un codice QR con questo livello di correzione errori. Prova un livello più basso.',
  'Could not make a QR code.': 'Impossibile creare il codice QR.',
  'QR code made for: {text}': 'Codice QR creato per: {text}',
  'This address contains a user name or password.': 'Questo indirizzo contiene un nome utente o una password.',
};
