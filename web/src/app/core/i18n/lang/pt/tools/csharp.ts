type Dict = Readonly<Record<string, string>>;

/** C# sandbox page texts: English text -> translation. Shared sandbox texts (Run, Stop, time limits, files, status) are in python.ts. */
export const dict: Dict = {
  'C# sandbox': 'Sandbox de C#',
  'Your code runs in this browser tab, on this device, with .NET 11 and its C# compiler (Roslyn) as WebAssembly. It has no network access and cannot reach your files unless you add them here. This is the browser\'s own sandbox, not a hardened jail: code can use the processor until the time limit or Stop ends it. Nothing you write is saved or uploaded.': 'Seu código roda nesta aba do navegador, neste dispositivo, com o .NET 11 e o seu compilador de C# (Roslyn) como WebAssembly. Ele não tem acesso à rede e não alcança seus arquivos, a menos que você os adicione aqui. É a sandbox do próprio navegador, não uma prisão reforçada: o código pode usar o processador até o limite de tempo ou Parar encerrá-lo. Nada do que você escreve é salvo ou enviado.',
  'Write a whole program with a Main method, or only statements; then the value of the last line is shown too. Not available: the network, NuGet packages, threads, unsafe code, and country-specific number and date formats.': 'Escreva um programa completo com um método Main ou só instruções; nesse caso o valor da última linha também aparece. Não disponível: a rede, pacotes NuGet, threads, código unsafe e formatos de número e data de cada país.',
  'The first run loads .NET and the C# compiler: a download of about {size}, which takes about {stored} on this device. On a phone, Wi-Fi is the better choice. It is kept for offline use afterwards.': 'A primeira execução carrega o .NET e o compilador de C#: um download de cerca de {size}, que ocupa cerca de {stored} neste dispositivo. No celular, prefira o Wi-Fi. Depois tudo fica guardado para uso offline.',
  'C# code': 'Código C#',
  'Each line answers one call of Console.ReadLine(). After the last line, Console.ReadLine() returns null.': 'Cada linha responde a uma chamada de Console.ReadLine(). Depois da última linha, Console.ReadLine() retorna null.',
  'Loading .NET and the C# compiler': 'Carregando o .NET e o compilador de C#',
  'Loading C#… {n}%': 'Carregando o C#… {n}%',
  'Starting C#…': 'Iniciando o C#…',
  'Compiling…': 'Compilando…',
  'The code did not compile.': 'O código não compilou.',
  'The code used more memory than the sandbox allows (512 MB).': 'O código usou mais memória do que o sandbox permite (512 MB).',
  'C# runs with .NET and Roslyn (both MIT). The files come from this site.': 'C# roda com .NET e Roslyn (ambos MIT). Os arquivos vêm deste site.',
  'This browser cannot run the C# sandbox: .NET needs WebAssembly with SIMD, which is missing or switched off here. Try a current version of Chrome, Edge, Firefox or Safari.': 'Este navegador não consegue executar a sandbox de C#: o .NET precisa de WebAssembly com SIMD, que falta ou está desativado aqui. Tente uma versão atual do Chrome, Edge, Firefox ou Safari.',
  'The C# engine could not be loaded.': 'Não foi possível carregar o motor de C#.',
  'The C# engine stopped. The next run starts a fresh one.': 'O motor de C# parou. A próxima execução usa um novo.',
  'A whole program with Main': 'Um programa completo com Main',
  'LINQ queries': 'Consultas LINQ',
  'Records and pattern matching': 'Records e correspondência de padrões',
  'async and await': 'async e await',
  'Exceptions': 'Exceções',
  'Reading Console.ReadLine()': 'Lendo Console.ReadLine()',
  'Write or paste C# code, or pick an example. The first run loads .NET and the C# compiler once (about 8 MB).': 'Escreva ou cole código C#, ou escolha um exemplo. A primeira execução carrega o .NET e o compilador de C# uma vez (cerca de 8 MB).',
  'Press Run (Ctrl+Enter). In the editor, Tab indents; press Esc, then Tab to move on. Use the Input box for Console.ReadLine(), and Stop if the code runs too long.': 'Clique em Executar (Ctrl+Enter). No editor, Tab indenta; pressione Esc e depois Tab para continuar. A caixa de entrada alimenta o Console.ReadLine(); use Parar se o código demorar demais.',
};
