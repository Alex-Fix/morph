type Dict = Readonly<Record<string, string>>;

/** yaml page texts: English text -> translation. */
export const dict: Dict = {
  'Direction': 'Direction',
  'YAML to JSON': 'YAML vers JSON',
  'JSON to YAML': 'JSON vers YAML',
  'YAML input': 'Entrée YAML',
  'JSON input': 'Entrée JSON',
  '{n} YAML documents were found, so the result is an array.': '{n} documents YAML trouvés : le résultat est donc un tableau.',
  'Converted on this device. Anchors and aliases are expanded, and comments are dropped.': 'Converti sur cet appareil. Les ancres et alias sont développés, les commentaires supprimés.',
  'That is too large to convert here (over 200 KB of text).': 'C’est trop volumineux pour être converti ici (plus de 200 Ko de texte).',
  'Too many aliases: this looks like an alias bomb, so it was not expanded.': 'Trop d’alias : cela ressemble à une bombe d’alias, il n’a donc pas été développé.',
  'Could not convert that.': 'Impossible de convertir cela.',
};
