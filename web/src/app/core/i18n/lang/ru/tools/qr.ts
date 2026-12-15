type Dict = Readonly<Record<string, string>>;

/** qr page texts: English text -> translation. */
export const dict: Dict = {
  'Error correction': 'Коррекция ошибок',
  'Low (7%)': 'Низкая (7%)',
  'Medium (15%)': 'Средняя (15%)',
  'Quartile (25%)': 'Квартильная (25%)',
  'High (30%)': 'Высокая (30%)',
  'Content': 'Содержимое',
  'Text or link': 'Текст или ссылка',
  'Save SVG': 'Сохранить SVG',
  'Save PNG': 'Сохранить PNG',
  'QR code for the text you entered': 'QR-код для введённого текста',
  'Type or paste text or a link to make a QR code.': 'Введите или вставьте текст или ссылку, чтобы создать QR-код.',
  'Made on this device. The text is never uploaded. Higher error correction still scans when the code is dirty or damaged, but needs a bigger code.': 'Создаётся на этом устройстве. Текст никогда не загружается. Более высокая коррекция ошибок позволяет считать загрязнённый или повреждённый код, но требует кода большего размера.',
  'Enter some text or a link.': 'Введите текст или ссылку.',
  'This is too long for a QR code.': 'Это слишком длинно для QR-кода.',
  'This is too long for a QR code at this error correction level. Try a lower level.': 'Это слишком длинно для QR-кода при таком уровне коррекции ошибок. Попробуйте уровень ниже.',
  'Could not make a QR code.': 'Не удалось создать QR-код.',
};
