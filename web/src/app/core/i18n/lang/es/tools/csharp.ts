type Dict = Readonly<Record<string, string>>;

/** C# sandbox page texts: English text -> translation. Shared sandbox texts (Run, Stop, time limits, files, status) are in python.ts. */
export const dict: Dict = {
  'C# sandbox': 'Sandbox de C#',
  'Your code runs in this browser tab, on this device, with .NET 11 and its C# compiler (Roslyn) as WebAssembly. It has no network access and cannot reach your files unless you add them here. This is the browser\'s own sandbox, not a hardened jail: code can use the processor until the time limit or Stop ends it. Nothing you write is saved or uploaded.': 'Tu código se ejecuta en esta pestaña del navegador, en este dispositivo, con .NET 11 y su compilador de C# (Roslyn) como WebAssembly. No tiene acceso a la red y no puede llegar a tus archivos salvo que los añadas aquí. Es el sandbox del propio navegador, no una cárcel reforzada: el código puede usar el procesador hasta que el límite de tiempo o Detener lo termine. Nada de lo que escribes se guarda ni se sube.',
  'Write a whole program with a Main method, or only statements; then the value of the last line is shown too. Not available: the network, NuGet packages, threads, unsafe code, and country-specific number and date formats.': 'Escribe un programa completo con un método Main o solo instrucciones; en ese caso también se muestra el valor de la última línea. No disponible: la red, los paquetes NuGet, los hilos, el código unsafe y los formatos de número y fecha de cada país.',
  'The first run loads .NET and the C# compiler: a download of about {size}, which takes about {stored} on this device. On a phone, Wi-Fi is the better choice. It is kept for offline use afterwards.': 'La primera ejecución carga .NET y el compilador de C#: una descarga de unos {size}, que ocupa unos {stored} en este dispositivo. En un teléfono es mejor usar Wi-Fi. Después se guarda para usarlo sin conexión.',
  'C# code': 'Código C#',
  'Each line answers one call of Console.ReadLine(). After the last line, Console.ReadLine() returns null.': 'Cada línea responde a una llamada a Console.ReadLine(). Después de la última línea, Console.ReadLine() devuelve null.',
  'Loading .NET and the C# compiler': 'Cargando .NET y el compilador de C#',
  'Loading C#… {n}%': 'Cargando C#… {n} %',
  'Starting C#…': 'Iniciando C#…',
  'Compiling…': 'Compilando…',
  'The code did not compile.': 'El código no se compiló.',
  'The code used more memory than the sandbox allows (512 MB).': 'El código usó más memoria de la que permite el sandbox (512 MB).',
  'C# runs with .NET and Roslyn (both MIT). The files come from this site.': 'C# funciona con .NET y Roslyn (ambos MIT). Los archivos vienen de este sitio.',
  'This browser cannot run the C# sandbox: .NET needs WebAssembly with SIMD, which is missing or switched off here. Try a current version of Chrome, Edge, Firefox or Safari.': 'Este navegador no puede ejecutar el sandbox de C#: .NET necesita WebAssembly con SIMD, que aquí falta o está desactivado. Prueba una versión actual de Chrome, Edge, Firefox o Safari.',
  'The C# engine could not be loaded.': 'No se pudo cargar el motor de C#.',
  'The C# engine stopped. The next run starts a fresh one.': 'El motor de C# se detuvo. La próxima ejecución usará uno nuevo.',
  'A whole program with Main': 'Un programa completo con Main',
  'LINQ queries': 'Consultas LINQ',
  'Records and pattern matching': 'Records y coincidencia de patrones',
  'async and await': 'async y await',
  'Exceptions': 'Excepciones',
  'Reading Console.ReadLine()': 'Leer Console.ReadLine()',
  'Write or paste C# code, or pick an example. The first run loads .NET and the C# compiler once (about 8 MB).': 'Escribe o pega código C#, o elige un ejemplo. La primera ejecución carga .NET y el compilador de C# una vez (unos 8 MB).',
  'Press Run (Ctrl+Enter). In the editor, Tab indents; press Esc, then Tab to move on. Use the Input box for Console.ReadLine(), and Stop if the code runs too long.': 'Pulsa Ejecutar (Ctrl+Intro). En el editor, Tab sangra; pulsa Esc y luego Tab para seguir. El cuadro de entrada alimenta Console.ReadLine(); usa Detener si el código tarda demasiado.',
};
