type Dict = Readonly<Record<string, string>>;

/** C# sandbox page texts: English text -> translation. Shared sandbox texts (Run, Stop, time limits, files, status) are in python.ts. */
export const dict: Dict = {
  'C# sandbox': 'Sandbox C#',
  'Your code runs in this browser tab, on this device, with .NET 11 and its C# compiler (Roslyn) as WebAssembly. It has no network access and cannot reach your files unless you add them here. This is the browser\'s own sandbox, not a hardened jail: code can use the processor until the time limit or Stop ends it. Nothing you write is saved or uploaded.': 'Il tuo codice viene eseguito in questa scheda del browser, su questo dispositivo, con .NET 11 e il suo compilatore C# (Roslyn) come WebAssembly. Non ha accesso alla rete e non può raggiungere i tuoi file, a meno che tu non li aggiunga qui. È la sandbox del browser, non una prigione blindata: il codice può usare il processore finché il limite di tempo o Interrompi non lo termina. Nulla di ciò che scrivi viene salvato o caricato.',
  'Write a whole program with a Main method, or only statements; then the value of the last line is shown too. Not available: the network, NuGet packages, threads, unsafe code, and country-specific number and date formats.': 'Scrivi un programma intero con un metodo Main oppure solo istruzioni; in tal caso viene mostrato anche il valore dell’ultima riga. Non disponibili: la rete, i pacchetti NuGet, i thread, il codice unsafe e i formati di numeri e date dei singoli paesi.',
  'The first run loads .NET and the C# compiler: a download of about {size}, which takes about {stored} on this device. On a phone, Wi-Fi is the better choice. It is kept for offline use afterwards.': 'La prima esecuzione carica .NET e il compilatore C#: un download di circa {size}, che occupa circa {stored} su questo dispositivo. Sul telefono è meglio usare il Wi-Fi. Poi tutto viene conservato per l’uso offline.',
  'C# code': 'Codice C#',
  'Each line answers one call of Console.ReadLine(). After the last line, Console.ReadLine() returns null.': 'Ogni riga risponde a una chiamata di Console.ReadLine(). Dopo l’ultima riga, Console.ReadLine() restituisce null.',
  'Loading .NET and the C# compiler': 'Caricamento di .NET e del compilatore C#',
  'Loading C#… {n}%': 'Caricamento di C#… {n}%',
  'Starting C#…': 'Avvio di C#…',
  'Compiling…': 'Compilazione…',
  'The code did not compile.': 'Il codice non è stato compilato.',
  'The code used more memory than the sandbox allows (512 MB).': 'Il codice ha usato più memoria di quella consentita dalla sandbox (512 MB).',
  'C# runs with .NET and Roslyn (both MIT). The files come from this site.': 'C# funziona con .NET e Roslyn (entrambi MIT). I file arrivano da questo sito.',
  'This browser cannot run the C# sandbox: .NET needs WebAssembly with SIMD, which is missing or switched off here. Try a current version of Chrome, Edge, Firefox or Safari.': 'Questo browser non può eseguire la sandbox C#: .NET richiede WebAssembly con SIMD, che qui manca o è disattivato. Prova una versione aggiornata di Chrome, Edge, Firefox o Safari.',
  'The C# engine could not be loaded.': 'Impossibile caricare il motore C#.',
  'The C# engine stopped. The next run starts a fresh one.': 'Il motore C# si è fermato. La prossima esecuzione ne avvia uno nuovo.',
  'A whole program with Main': 'Un programma intero con Main',
  'LINQ queries': 'Query LINQ',
  'Records and pattern matching': 'Record e corrispondenza di modelli',
  'async and await': 'async e await',
  'Exceptions': 'Eccezioni',
  'Reading Console.ReadLine()': 'Leggere Console.ReadLine()',
  'Write or paste C# code, or pick an example. The first run loads .NET and the C# compiler once (about 8 MB).': 'Scrivi o incolla codice C#, oppure scegli un esempio. La prima esecuzione carica una volta .NET e il compilatore C# (circa 8 MB).',
  'Press Run (Ctrl+Enter). In the editor, Tab indents; press Esc, then Tab to move on. Use the Input box for Console.ReadLine(), and Stop if the code runs too long.': 'Premi Esegui (Ctrl+Invio). Nell’editor, Tab rientra; premi Esc e poi Tab per andare avanti. Il campo di input alimenta Console.ReadLine(); usa Interrompi se il codice dura troppo.',
};
