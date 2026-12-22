type Dict = Readonly<Record<string, string>>;

/** qr page texts: English text -> translation. */
export const dict: Dict = {
  'Error correction': 'Correção de erros',
  'Low (7%)': 'Baixa (7%)',
  'Medium (15%)': 'Média (15%)',
  'Quartile (25%)': 'Quartil (25%)',
  'High (30%)': 'Alta (30%)',
  'Content': 'Conteúdo',
  'Text or link': 'Texto ou link',
  'Save SVG': 'Salvar SVG',
  'Save PNG': 'Salvar PNG',
  'QR code for the text you entered': 'QR code do texto que você digitou',
  'Type or paste text or a link to make a QR code.': 'Digite ou cole um texto ou link para criar um QR code.',
  'Made on this device. The text is never uploaded. Higher error correction still scans when the code is dirty or damaged, but needs a bigger code.': 'Criado neste dispositivo. O texto nunca é enviado. Uma correção de erros maior ainda é lida quando o código está sujo ou danificado, mas exige um código maior.',
  'Enter some text or a link.': 'Digite um texto ou link.',
  'This is too long for a QR code.': 'Isso é longo demais para um QR code.',
  'This is too long for a QR code at this error correction level. Try a lower level.': 'Isso é longo demais para um QR code com este nível de correção de erros. Tente um nível mais baixo.',
  'Could not make a QR code.': 'Não foi possível criar o QR code.',
  'QR code made for: {text}': 'Código QR criado para: {text}',
  'This address contains a user name or password.': 'Este endereço contém um nome de usuário ou uma senha.',
};
