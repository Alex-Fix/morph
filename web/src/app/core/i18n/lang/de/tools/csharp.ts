type Dict = Readonly<Record<string, string>>;

/** C# sandbox page texts: English text -> translation. Shared sandbox texts (Run, Stop, time limits, files, status) are in python.ts. */
export const dict: Dict = {
  'C# sandbox': 'C#-Sandbox',
  'Your code runs in this browser tab, on this device, with .NET 11 and its C# compiler (Roslyn) as WebAssembly. It has no network access and cannot reach your files unless you add them here. This is the browser\'s own sandbox, not a hardened jail: code can use the processor until the time limit or Stop ends it. Nothing you write is saved or uploaded.': 'Ihr Code läuft in diesem Browser-Tab auf diesem Gerät, mit .NET 11 und seinem C#-Compiler (Roslyn) als WebAssembly. Er hat keinen Netzwerkzugriff und kommt nicht an Ihre Dateien, es sei denn, Sie fügen sie hier hinzu. Das ist die Sandbox des Browsers, kein gehärtetes Gefängnis: Code kann den Prozessor auslasten, bis das Zeitlimit oder „Stopp“ ihn beendet. Nichts, was Sie schreiben, wird gespeichert oder hochgeladen.',
  'Write a whole program with a Main method, or only statements; then the value of the last line is shown too. Not available: the network, NuGet packages, threads, unsafe code, and country-specific number and date formats.': 'Schreiben Sie ein ganzes Programm mit einer Main-Methode oder nur Anweisungen; dann wird auch der Wert der letzten Zeile angezeigt. Nicht verfügbar: Netzwerk, NuGet-Pakete, Threads, unsicherer Code (unsafe) und länderspezifische Zahlen- und Datumsformate.',
  'The first run loads .NET and the C# compiler: a download of about {size}, which takes about {stored} on this device. On a phone, Wi-Fi is the better choice. It is kept for offline use afterwards.': 'Beim ersten Ausführen werden .NET und der C#-Compiler geladen: ein Download von etwa {size}, der auf diesem Gerät etwa {stored} belegt. Auf einem Handy nutzen Sie besser WLAN. Danach bleibt alles für die Offline-Nutzung gespeichert.',
  'C# code': 'C#-Code',
  'Each line answers one call of Console.ReadLine(). After the last line, Console.ReadLine() returns null.': 'Jede Zeile beantwortet einen Aufruf von Console.ReadLine(). Nach der letzten Zeile gibt Console.ReadLine() null zurück.',
  'Loading .NET and the C# compiler': '.NET und der C#-Compiler werden geladen',
  'Loading C#… {n}%': 'C# wird geladen … {n} %',
  'Starting C#…': 'C# wird gestartet …',
  'Compiling…': 'Wird kompiliert …',
  'The code did not compile.': 'Der Code ließ sich nicht kompilieren.',
  'The code used more memory than the sandbox allows (512 MB).': 'Der Code hat mehr Speicher verwendet, als die Sandbox erlaubt (512 MB).',
  'C# runs with .NET and Roslyn (both MIT). The files come from this site.': 'C# läuft mit .NET und Roslyn (beide MIT). Die Dateien kommen von dieser Website.',
  'This browser cannot run the C# sandbox: .NET needs WebAssembly with SIMD, which is missing or switched off here. Try a current version of Chrome, Edge, Firefox or Safari.': 'Dieser Browser kann die C#-Sandbox nicht ausführen: .NET braucht WebAssembly mit SIMD, das hier fehlt oder abgeschaltet ist. Versuchen Sie es mit einer aktuellen Version von Chrome, Edge, Firefox oder Safari.',
  'The C# engine could not be loaded.': 'Die C#-Engine konnte nicht geladen werden.',
  'The C# engine stopped. The next run starts a fresh one.': 'Die C#-Engine wurde angehalten. Der nächste Lauf startet eine neue.',
  'A whole program with Main': 'Ein ganzes Programm mit Main',
  'LINQ queries': 'LINQ-Abfragen',
  'Records and pattern matching': 'Records und Musterabgleich',
  'async and await': 'async und await',
  'Exceptions': 'Ausnahmen (Exceptions)',
  'Reading Console.ReadLine()': 'Console.ReadLine() lesen',
  'Write or paste C# code, or pick an example. The first run loads .NET and the C# compiler once (about 8 MB).': 'Schreiben oder fügen Sie C#-Code ein oder wählen Sie ein Beispiel. Beim ersten Ausführen werden .NET und der C#-Compiler einmal geladen (etwa 8 MB).',
  'Press Run (Ctrl+Enter). In the editor, Tab indents; press Esc, then Tab to move on. Use the Input box for Console.ReadLine(), and Stop if the code runs too long.': 'Drücken Sie auf Ausführen (Strg+Eingabe). Im Editor rückt Tab ein; drücken Sie Esc und dann Tab, um weiterzugehen. Das Eingabefeld füttert Console.ReadLine(); mit Stopp beenden Sie Code, der zu lange läuft.',
};
