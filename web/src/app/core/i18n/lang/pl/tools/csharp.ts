type Dict = Readonly<Record<string, string>>;

/** C# sandbox page texts: English text -> translation. Shared sandbox texts (Run, Stop, time limits, files, status) are in python.ts. */
export const dict: Dict = {
  'C# sandbox': 'Piaskownica C#',
  'Your code runs in this browser tab, on this device, with .NET 11 and its C# compiler (Roslyn) as WebAssembly. It has no network access and cannot reach your files unless you add them here. This is the browser\'s own sandbox, not a hardened jail: code can use the processor until the time limit or Stop ends it. Nothing you write is saved or uploaded.': 'Twój kod działa w tej karcie przeglądarki, na tym urządzeniu, w .NET 11 z kompilatorem C# (Roslyn) jako WebAssembly. Nie ma dostępu do sieci i nie sięgnie do Twoich plików, chyba że dodasz je tutaj. To piaskownica samej przeglądarki, a nie wzmocnione więzienie: kod może obciążać procesor, dopóki nie przerwie go limit czasu albo Zatrzymaj. Nic, co wpiszesz, nie jest zapisywane ani wysyłane.',
  'Write a whole program with a Main method, or only statements; then the value of the last line is shown too. Not available: the network, NuGet packages, threads, unsafe code, and country-specific number and date formats.': 'Napisz cały program z metodą Main albo same instrukcje; wtedy pokazana jest też wartość ostatniego wiersza. Niedostępne: sieć, pakiety NuGet, wątki, kod unsafe oraz krajowe formaty liczb i dat.',
  'The first run loads .NET and the C# compiler: a download of about {size}, which takes about {stored} on this device. On a phone, Wi-Fi is the better choice. It is kept for offline use afterwards.': 'Pierwsze uruchomienie wczytuje .NET i kompilator C#: pobiera około {size}, a na tym urządzeniu zajmuje około {stored}. Na telefonie lepiej użyć Wi-Fi. Potem wszystko jest zapamiętane do pracy offline.',
  'C# code': 'Kod C#',
  'Each line answers one call of Console.ReadLine(). After the last line, Console.ReadLine() returns null.': 'Każdy wiersz odpowiada na jedno wywołanie Console.ReadLine(). Po ostatnim wierszu Console.ReadLine() zwraca null.',
  'Loading .NET and the C# compiler': 'Wczytywanie .NET i kompilatora C#',
  'Loading C#… {n}%': 'Wczytywanie C#… {n}%',
  'Starting C#…': 'Uruchamianie C#…',
  'Compiling…': 'Kompilowanie…',
  'The code did not compile.': 'Kod się nie skompilował.',
  'The code used more memory than the sandbox allows (512 MB).': 'Kod użył więcej pamięci, niż pozwala piaskownica (512 MB).',
  'C# runs with .NET and Roslyn (both MIT). The files come from this site.': 'C# działa dzięki .NET i Roslyn (oba na licencji MIT). Pliki pochodzą z tej witryny.',
  'This browser cannot run the C# sandbox: .NET needs WebAssembly with SIMD, which is missing or switched off here. Try a current version of Chrome, Edge, Firefox or Safari.': 'Ta przeglądarka nie uruchomi piaskownicy C#: .NET potrzebuje WebAssembly z SIMD, którego tu brakuje albo jest wyłączone. Spróbuj aktualnej wersji Chrome, Edge, Firefoksa lub Safari.',
  'The C# engine could not be loaded.': 'Nie udało się wczytać silnika C#.',
  'The C# engine stopped. The next run starts a fresh one.': 'Silnik C# się zatrzymał. Następne uruchomienie użyje nowego.',
  'A whole program with Main': 'Cały program z Main',
  'LINQ queries': 'Zapytania LINQ',
  'Records and pattern matching': 'Rekordy i dopasowanie wzorców',
  'async and await': 'async i await',
  'Exceptions': 'Wyjątki',
  'Reading Console.ReadLine()': 'Czytanie Console.ReadLine()',
  'Write or paste C# code, or pick an example. The first run loads .NET and the C# compiler once (about 8 MB).': 'Napisz lub wklej kod C# albo wybierz przykład. Pierwsze uruchomienie jednorazowo wczytuje .NET i kompilator C# (około 8 MB).',
  'Press Run (Ctrl+Enter). In the editor, Tab indents; press Esc, then Tab to move on. Use the Input box for Console.ReadLine(), and Stop if the code runs too long.': 'Naciśnij Uruchamiaj (Ctrl+Enter). W edytorze Tab wstawia wcięcie; naciśnij Esc, a potem Tab, aby przejść dalej. Pole wejścia zasila Console.ReadLine(); użyj Zatrzymaj, gdy kod działa za długo.',
};
