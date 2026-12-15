type Dict = Readonly<Record<string, string>>;

/** data page texts: English text -> translation. */
export const dict: Dict = {
  'Convert from': 'Convertir depuis',
  'Swap formats': 'Inverser les formats',
  'Detect numbers, true/false and empty values': 'Détecter les nombres, true/false et les valeurs vides',
  'First row has the column names': 'La première ligne contient les noms de colonnes',
  'Delimiter': 'Séparateur',
  'Read and write XML attributes': 'Lire et écrire les attributs XML',
  'Root element': 'Élément racine',
  'Detect format': 'Détecter le format',
  '{format} input': 'Entrée {format}',
  'Converted on this device. Nothing is uploaded. Comments and formatting are not kept, and TOML cannot hold empty values.': 'Converti sur cet appareil. Rien n’est envoyé. Les commentaires et la mise en forme ne sont pas conservés, et TOML ne peut pas contenir de valeurs vides.',
  'Not valid {format}: {detail}': '{format} non valide : {detail}',
  'Could not write {format}: {detail}': 'Impossible d’écrire en {format} : {detail}',
  'Could not convert: {detail}': 'Impossible de convertir : {detail}',
  'That is too large to convert here (over 500 KB of text).': 'C’est trop volumineux pour être converti ici (plus de 500 Ko de texte).',
  'CSV needs a list of objects, like [{"a":1},{"a":2}], or a list of lists.': 'Le CSV nécessite une liste d’objets, comme [{"a":1},{"a":2}], ou une liste de listes.',
  'TOML needs an object at the top level, like {"name": "value"}. A list or a single value cannot be written as TOML.': 'TOML nécessite un objet au niveau supérieur, comme {"name": "value"}. Une liste ou une valeur seule ne peut pas être écrite en TOML.',
  'The root element name must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Le nom de l’élément racine doit commencer par une lettre et ne contenir que des lettres, chiffres, points, tirets et tirets bas.',
  'XML element and attribute names must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Les noms d’éléments et d’attributs XML doivent commencer par une lettre et n’utiliser que des lettres, chiffres, points, tirets et tirets bas.',
  'TOML cannot hold an empty value inside a list.': 'TOML ne peut pas contenir de valeur vide dans une liste.',
};
