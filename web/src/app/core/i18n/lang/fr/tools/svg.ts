type Dict = Readonly<Record<string, string>>;

/** svg page texts: English text -> translation. */
export const dict: Dict = {
  'Decimal places': 'Décimales',
  'What to remove': 'À supprimer',
  'Comments and editor data': 'Commentaires et données d’éditeur',
  'Untick this if other pages link to parts of the file, like logo.svg#icon': 'Décochez si d’autres pages pointent vers des parties du fichier, comme logo.svg#icon',
  'Unused ids': 'Identifiants inutilisés',
  'Scripts and event handlers': 'Scripts et gestionnaires d’événements',
  'Title and description (screen readers use them)': 'Titre et description (les lecteurs d’écran les utilisent)',
  'SVG code': 'Code SVG',
  'Optimized': 'Optimisé',
  'Save SVG': 'Enregistrer le SVG',
  'Optimized SVG code': 'Code SVG optimisé',
  '{n}% smaller. Done on this device; nothing is uploaded.': '{n}% plus léger. Traité sur cet appareil ; rien n’est envoyé.',
  'Before': 'Avant',
  'After': 'Après',
  'The SVG before optimizing': 'Le SVG avant optimisation',
  'The SVG after optimizing': 'Le SVG après optimisation',
  'Compare the two pictures before you use the result: rounding more decimals makes files smaller but can shift fine details.': 'Comparez les deux images avant d’utiliser le résultat : arrondir à moins de décimales réduit les fichiers, mais peut décaler des détails fins.',
  'Paste or choose an SVG to optimize it.': 'Collez ou choisissez un SVG pour l’optimiser.',
  'This SVG is too large for this page (limit 2 MB).': 'Ce SVG est trop volumineux pour cette page (limite de 2 Mo).',
  'SVG files that define their own entities are not supported.': 'Les fichiers SVG qui définissent leurs propres entités ne sont pas pris en charge.',
  'This is not a valid SVG. Check that it starts with <svg> and every tag is closed.': 'Ce n’est pas un SVG valide. Vérifiez qu’il commence par <svg> et que toutes les balises sont fermées.',
  'Could not optimize this SVG.': 'Impossible d’optimiser ce SVG.',
  'This file could not be read.': 'Impossible de lire ce fichier.',
};
