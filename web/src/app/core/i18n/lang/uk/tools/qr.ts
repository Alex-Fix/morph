type Dict = Readonly<Record<string, string>>;

/** qr page texts: English text -> translation. */
export const dict: Dict = {
  'Error correction': 'Корекція помилок',
  'Low (7%)': 'Низька (7%)',
  'Medium (15%)': 'Середня (15%)',
  'Quartile (25%)': 'Квартильна (25%)',
  'High (30%)': 'Висока (30%)',
  'Content': 'Вміст',
  'Text or link': 'Текст або посилання',
  'Save SVG': 'Зберегти SVG',
  'Save PNG': 'Зберегти PNG',
  'QR code for the text you entered': 'QR-код для введеного тексту',
  'Type or paste text or a link to make a QR code.': 'Введіть або вставте текст чи посилання, щоб створити QR-код.',
  'Made on this device. The text is never uploaded. Higher error correction still scans when the code is dirty or damaged, but needs a bigger code.': 'Створюється на цьому пристрої. Текст ніколи не завантажується. Вища корекція помилок дозволяє зчитати брудний або пошкоджений код, але потребує більшого коду.',
  'Enter some text or a link.': 'Введіть текст або посилання.',
  'This is too long for a QR code.': 'Це надто довге для QR-коду.',
  'This is too long for a QR code at this error correction level. Try a lower level.': 'Це надто довге для QR-коду на цьому рівні корекції помилок. Спробуйте нижчий рівень.',
  'Could not make a QR code.': 'Не вдалося створити QR-код.',
  'QR code made for: {text}': 'QR-код створено для: {text}',
  'This address contains a user name or password.': 'Ця адреса містить ім\'я користувача або пароль.',
};
