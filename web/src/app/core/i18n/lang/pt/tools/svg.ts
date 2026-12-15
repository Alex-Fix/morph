type Dict = Readonly<Record<string, string>>;

/** svg page texts: English text -> translation. */
export const dict: Dict = {
  'Decimal places': 'Casas decimais',
  'What to remove': 'O que remover',
  'Comments and editor data': 'Comentários e dados do editor',
  'Untick this if other pages link to parts of the file, like logo.svg#icon': 'Desmarque se outras páginas apontam para partes do arquivo, como logo.svg#icon',
  'Unused ids': 'IDs não usados',
  'Scripts and event handlers': 'Scripts e manipuladores de eventos',
  'Title and description (screen readers use them)': 'Título e descrição (leitores de tela usam)',
  'SVG code': 'Código SVG',
  'Optimized': 'Otimizado',
  'Save SVG': 'Salvar SVG',
  'Optimized SVG code': 'Código SVG otimizado',
  '{n}% smaller. Done on this device; nothing is uploaded.': '{n}% menor. Feito neste dispositivo; nada é enviado.',
  'Before': 'Antes',
  'After': 'Depois',
  'The SVG before optimizing': 'O SVG antes da otimização',
  'The SVG after optimizing': 'O SVG depois da otimização',
  'Compare the two pictures before you use the result: rounding more decimals makes files smaller but can shift fine details.': 'Compare as duas imagens antes de usar o resultado: arredondar para menos casas reduz os arquivos, mas pode deslocar detalhes finos.',
  'Paste or choose an SVG to optimize it.': 'Cole ou escolha um SVG para otimizá-lo.',
  'This SVG is too large for this page (limit 2 MB).': 'Este SVG é grande demais para esta página (limite de 2 MB).',
  'SVG files that define their own entities are not supported.': 'Arquivos SVG que definem suas próprias entidades não são compatíveis.',
  'This is not a valid SVG. Check that it starts with <svg> and every tag is closed.': 'Este não é um SVG válido. Verifique se ele começa com <svg> e se todas as tags estão fechadas.',
  'Could not optimize this SVG.': 'Não foi possível otimizar este SVG.',
  'This file could not be read.': 'Não foi possível ler este arquivo.',
};
