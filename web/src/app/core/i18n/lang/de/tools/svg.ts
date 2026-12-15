type Dict = Readonly<Record<string, string>>;

/** svg page texts: English text -> translation. */
export const dict: Dict = {
  'Decimal places': 'Nachkommastellen',
  'What to remove': 'Was entfernt werden soll',
  'Comments and editor data': 'Kommentare und Editor-Daten',
  'Untick this if other pages link to parts of the file, like logo.svg#icon': 'Abwählen, wenn andere Seiten auf Teile der Datei verweisen, etwa logo.svg#icon',
  'Unused ids': 'Unbenutzte IDs',
  'Scripts and event handlers': 'Skripte und Ereignis-Handler',
  'Title and description (screen readers use them)': 'Titel und Beschreibung (Screenreader nutzen sie)',
  'SVG code': 'SVG-Code',
  'Optimized': 'Optimiert',
  'Save SVG': 'SVG speichern',
  'Optimized SVG code': 'Optimierter SVG-Code',
  '{n}% smaller. Done on this device; nothing is uploaded.': '{n}% kleiner. Auf diesem Gerät erledigt; nichts wird hochgeladen.',
  'Before': 'Vorher',
  'After': 'Nachher',
  'The SVG before optimizing': 'Das SVG vor der Optimierung',
  'The SVG after optimizing': 'Das SVG nach der Optimierung',
  'Compare the two pictures before you use the result: rounding more decimals makes files smaller but can shift fine details.': 'Vergleichen Sie beide Bilder, bevor Sie das Ergebnis verwenden: Weniger Nachkommastellen machen Dateien kleiner, können aber feine Details verschieben.',
  'Paste or choose an SVG to optimize it.': 'SVG einfügen oder auswählen, um es zu optimieren.',
  'This SVG is too large for this page (limit 2 MB).': 'Dieses SVG ist für diese Seite zu groß (Limit 2 MB).',
  'SVG files that define their own entities are not supported.': 'SVG-Dateien, die eigene Entitäten definieren, werden nicht unterstützt.',
  'This is not a valid SVG. Check that it starts with <svg> and every tag is closed.': 'Das ist kein gültiges SVG. Prüfen, ob es mit <svg> beginnt und alle Tags geschlossen sind.',
  'Could not optimize this SVG.': 'Dieses SVG konnte nicht optimiert werden.',
  'This file could not be read.': 'Diese Datei konnte nicht gelesen werden.',
};
