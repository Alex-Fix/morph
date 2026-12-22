type Dict = Readonly<Record<string, string>>;

/** qr page texts: English text -> translation. */
export const dict: Dict = {
  'Error correction': 'Fehlerkorrektur',
  'Low (7%)': 'Niedrig (7 %)',
  'Medium (15%)': 'Mittel (15 %)',
  'Quartile (25%)': 'Quartil (25 %)',
  'High (30%)': 'Hoch (30 %)',
  'Content': 'Inhalt',
  'Text or link': 'Text oder Link',
  'Save SVG': 'SVG speichern',
  'Save PNG': 'PNG speichern',
  'QR code for the text you entered': 'QR-Code für den eingegebenen Text',
  'Type or paste text or a link to make a QR code.': 'Text oder Link eingeben oder einfügen, um einen QR-Code zu erstellen.',
  'Made on this device. The text is never uploaded. Higher error correction still scans when the code is dirty or damaged, but needs a bigger code.': 'Wird auf diesem Gerät erstellt. Der Text wird nie hochgeladen. Eine höhere Fehlerkorrektur lässt sich auch bei Schmutz oder Beschädigung noch scannen, braucht aber einen größeren Code.',
  'Enter some text or a link.': 'Text oder Link eingeben.',
  'This is too long for a QR code.': 'Das ist zu lang für einen QR-Code.',
  'This is too long for a QR code at this error correction level. Try a lower level.': 'Das ist für einen QR-Code mit dieser Fehlerkorrektur zu lang. Eine niedrigere Stufe wählen.',
  'Could not make a QR code.': 'QR-Code konnte nicht erstellt werden.',
  'QR code made for: {text}': 'QR-Code erstellt für: {text}',
  'This address contains a user name or password.': 'Diese Adresse enthält einen Benutzernamen oder ein Passwort.',
};
