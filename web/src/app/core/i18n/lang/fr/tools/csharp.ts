type Dict = Readonly<Record<string, string>>;

/** C# sandbox page texts: English text -> translation. Shared sandbox texts (Run, Stop, time limits, files, status) are in python.ts. */
export const dict: Dict = {
  'C# sandbox': 'Bac à sable C#',
  'Your code runs in this browser tab, on this device, with .NET 11 and its C# compiler (Roslyn) as WebAssembly. It has no network access and cannot reach your files unless you add them here. This is the browser\'s own sandbox, not a hardened jail: code can use the processor until the time limit or Stop ends it. Nothing you write is saved or uploaded.': 'Votre code s\'exécute dans cet onglet du navigateur, sur cet appareil, avec .NET 11 et son compilateur C# (Roslyn) en WebAssembly. Il n\'a aucun accès au réseau et ne peut pas atteindre vos fichiers, sauf si vous les ajoutez ici. C\'est le bac à sable du navigateur, pas une prison renforcée : le code peut utiliser le processeur jusqu\'à ce que la limite de temps ou Arrêter y mette fin. Rien de ce que vous écrivez n\'est enregistré ni envoyé.',
  'Write a whole program with a Main method, or only statements; then the value of the last line is shown too. Not available: the network, NuGet packages, threads, unsafe code, and country-specific number and date formats.': 'Écrivez un programme complet avec une méthode Main, ou seulement des instructions ; la valeur de la dernière ligne est alors affichée aussi. Non disponibles : le réseau, les paquets NuGet, les threads, le code unsafe et les formats de nombre et de date propres à un pays.',
  'The first run loads .NET and the C# compiler: a download of about {size}, which takes about {stored} on this device. On a phone, Wi-Fi is the better choice. It is kept for offline use afterwards.': 'La première exécution charge .NET et le compilateur C# : un téléchargement d’environ {size}, qui occupe environ {stored} sur cet appareil. Sur un téléphone, préférez le Wi-Fi. Le tout est ensuite conservé pour une utilisation hors ligne.',
  'C# code': 'Code C#',
  'Each line answers one call of Console.ReadLine(). After the last line, Console.ReadLine() returns null.': 'Chaque ligne répond à un appel de Console.ReadLine(). Après la dernière ligne, Console.ReadLine() renvoie null.',
  'Loading .NET and the C# compiler': 'Chargement de .NET et du compilateur C#',
  'Loading C#… {n}%': 'Chargement de C#… {n} %',
  'Starting C#…': 'Démarrage de C#…',
  'Compiling…': 'Compilation…',
  'The code did not compile.': 'Le code n’a pas pu être compilé.',
  'The code used more memory than the sandbox allows (512 MB).': 'Le code a utilisé plus de mémoire que le bac à sable ne le permet (512 Mo).',
  'C# runs with .NET and Roslyn (both MIT). The files come from this site.': 'C# fonctionne avec .NET et Roslyn (tous deux MIT). Les fichiers viennent de ce site.',
  'This browser cannot run the C# sandbox: .NET needs WebAssembly with SIMD, which is missing or switched off here. Try a current version of Chrome, Edge, Firefox or Safari.': 'Ce navigateur ne peut pas exécuter le bac à sable C# : .NET a besoin de WebAssembly avec SIMD, absent ou désactivé ici. Essayez une version récente de Chrome, Edge, Firefox ou Safari.',
  'The C# engine could not be loaded.': 'Le moteur C# n’a pas pu être chargé.',
  'The C# engine stopped. The next run starts a fresh one.': 'Le moteur C# s’est arrêté. La prochaine exécution en démarre un nouveau.',
  'A whole program with Main': 'Un programme complet avec Main',
  'LINQ queries': 'Requêtes LINQ',
  'Records and pattern matching': 'Records et filtrage par motif',
  'async and await': 'async et await',
  'Exceptions': 'Les exceptions',
  'Reading Console.ReadLine()': 'Lire Console.ReadLine()',
  'Write or paste C# code, or pick an example. The first run loads .NET and the C# compiler once (about 8 MB).': 'Écrivez ou collez du code C#, ou choisissez un exemple. La première exécution charge une fois .NET et le compilateur C# (environ 8 Mo).',
  'Press Run (Ctrl+Enter). In the editor, Tab indents; press Esc, then Tab to move on. Use the Input box for Console.ReadLine(), and Stop if the code runs too long.': 'Appuyez sur Exécuter (Ctrl+Entrée). Dans l’éditeur, Tab indente ; appuyez sur Échap, puis sur Tab pour continuer. La zone d’entrée alimente Console.ReadLine() ; utilisez Arrêter si le code dure trop longtemps.',
};
