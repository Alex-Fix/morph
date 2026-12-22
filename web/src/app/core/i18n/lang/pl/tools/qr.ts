type Dict = Readonly<Record<string, string>>;

/** qr page texts: English text -> translation. */
export const dict: Dict = {
  'Error correction': 'Korekcja błędów',
  'Low (7%)': 'Niska (7%)',
  'Medium (15%)': 'Średnia (15%)',
  'Quartile (25%)': 'Kwartylowa (25%)',
  'High (30%)': 'Wysoka (30%)',
  'Content': 'Treść',
  'Text or link': 'Tekst lub link',
  'Save SVG': 'Zapisz SVG',
  'Save PNG': 'Zapisz PNG',
  'QR code for the text you entered': 'Kod QR dla wpisanego tekstu',
  'Type or paste text or a link to make a QR code.': 'Wpisz lub wklej tekst albo link, aby utworzyć kod QR.',
  'Made on this device. The text is never uploaded. Higher error correction still scans when the code is dirty or damaged, but needs a bigger code.': 'Tworzone na tym urządzeniu. Tekst nigdy nie jest wysyłany. Wyższa korekcja błędów pozwala odczytać zabrudzony lub uszkodzony kod, ale wymaga większego kodu.',
  'Enter some text or a link.': 'Wpisz tekst lub link.',
  'This is too long for a QR code.': 'To jest za długie na kod QR.',
  'This is too long for a QR code at this error correction level. Try a lower level.': 'To jest za długie na kod QR przy tym poziomie korekcji błędów. Spróbuj niższego poziomu.',
  'Could not make a QR code.': 'Nie udało się utworzyć kodu QR.',
  'QR code made for: {text}': 'Kod QR utworzony dla: {text}',
  'This address contains a user name or password.': 'Ten adres zawiera nazwę użytkownika lub hasło.',
};
