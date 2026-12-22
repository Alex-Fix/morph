type Dict = Readonly<Record<string, string>>;

/** qr page texts: English text -> translation. */
export const dict: Dict = {
  'Error correction': 'Correction d’erreurs',
  'Low (7%)': 'Faible (7 %)',
  'Medium (15%)': 'Moyenne (15 %)',
  'Quartile (25%)': 'Quartile (25 %)',
  'High (30%)': 'Élevée (30 %)',
  'Content': 'Contenu',
  'Text or link': 'Texte ou lien',
  'Save SVG': 'Enregistrer en SVG',
  'Save PNG': 'Enregistrer en PNG',
  'QR code for the text you entered': 'Code QR du texte saisi',
  'Type or paste text or a link to make a QR code.': 'Saisissez ou collez un texte ou un lien pour créer un code QR.',
  'Made on this device. The text is never uploaded. Higher error correction still scans when the code is dirty or damaged, but needs a bigger code.': 'Créé sur cet appareil. Le texte n’est jamais envoyé. Une correction d’erreurs plus élevée permet de scanner un code sale ou abîmé, mais demande un code plus grand.',
  'Enter some text or a link.': 'Saisissez un texte ou un lien.',
  'This is too long for a QR code.': 'C’est trop long pour un code QR.',
  'This is too long for a QR code at this error correction level. Try a lower level.': 'C’est trop long pour un code QR avec ce niveau de correction d’erreurs. Essayez un niveau plus bas.',
  'Could not make a QR code.': 'Impossible de créer le code QR.',
  'QR code made for: {text}': 'Code QR créé pour : {text}',
  'This address contains a user name or password.': 'Cette adresse contient un nom d\'utilisateur ou un mot de passe.',
};
