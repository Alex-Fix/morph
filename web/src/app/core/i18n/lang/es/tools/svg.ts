type Dict = Readonly<Record<string, string>>;

/** svg page texts: English text -> translation. */
export const dict: Dict = {
  'Decimal places': 'Decimales',
  'What to remove': 'Qué quitar',
  'Comments and editor data': 'Comentarios y datos del editor',
  'Untick this if other pages link to parts of the file, like logo.svg#icon': 'Desmarca esto si otras páginas enlazan partes del archivo, como logo.svg#icon',
  'Unused ids': 'Ids sin usar',
  'Scripts and event handlers': 'Scripts y controladores de eventos',
  'Title and description (screen readers use them)': 'Título y descripción (los lectores de pantalla los usan)',
  'SVG code': 'Código SVG',
  'Optimized': 'Optimizado',
  'Save SVG': 'Guardar SVG',
  'Optimized SVG code': 'Código SVG optimizado',
  '{n}% smaller. Done on this device; nothing is uploaded.': '{n}% más pequeño. Hecho en este dispositivo; no se sube nada.',
  'Before': 'Antes',
  'After': 'Después',
  'The SVG before optimizing': 'El SVG antes de optimizar',
  'The SVG after optimizing': 'El SVG después de optimizar',
  'Compare the two pictures before you use the result: rounding more decimals makes files smaller but can shift fine details.': 'Compara las dos imágenes antes de usar el resultado: redondear a menos decimales reduce los archivos, pero puede desplazar detalles finos.',
  'Paste or choose an SVG to optimize it.': 'Pega o elige un SVG para optimizarlo.',
  'This SVG is too large for this page (limit 2 MB).': 'Este SVG es demasiado grande para esta página (límite de 2 MB).',
  'SVG files that define their own entities are not supported.': 'No se admiten archivos SVG que definan sus propias entidades.',
  'This is not a valid SVG. Check that it starts with <svg> and every tag is closed.': 'Esto no es un SVG válido. Comprueba que empieza por <svg> y que todas las etiquetas están cerradas.',
  'Could not optimize this SVG.': 'No se pudo optimizar este SVG.',
  'This file could not be read.': 'No se pudo leer este archivo.',
};
