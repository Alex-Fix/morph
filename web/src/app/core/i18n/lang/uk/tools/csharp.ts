type Dict = Readonly<Record<string, string>>;

/** C# sandbox page texts: English text -> translation. Shared sandbox texts (Run, Stop, time limits, files, status) are in python.ts. */
export const dict: Dict = {
  'C# sandbox': 'Пісочниця C#',
  'Your code runs in this browser tab, on this device, with .NET 11 and its C# compiler (Roslyn) as WebAssembly. It has no network access and cannot reach your files unless you add them here. This is the browser\'s own sandbox, not a hardened jail: code can use the processor until the time limit or Stop ends it. Nothing you write is saved or uploaded.': 'Ваш код виконується в цій вкладці браузера, на цьому пристрої, за допомогою .NET 11 і його компілятора C# (Roslyn) у вигляді WebAssembly. Він не має доступу до мережі й не бачить ваших файлів, доки ви не додасте їх тут. Це власна пісочниця браузера, а не посилена в’язниця: код може навантажувати процесор, доки його не зупинить ліміт часу або «Зупинити». Нічого з написаного вами не зберігається й не надсилається.',
  'Write a whole program with a Main method, or only statements; then the value of the last line is shown too. Not available: the network, NuGet packages, threads, unsafe code, and country-specific number and date formats.': 'Напишіть цілу програму з методом Main або лише інструкції; тоді показується й значення останнього рядка. Недоступні: мережа, пакети NuGet, потоки, код unsafe та національні формати чисел і дат.',
  'The first run loads .NET and the C# compiler: a download of about {size}, which takes about {stored} on this device. On a phone, Wi-Fi is the better choice. It is kept for offline use afterwards.': 'Під час першого запуску завантажуються .NET і компілятор C#: близько {size}, на цьому пристрої вони займуть близько {stored}. На телефоні краще скористатися Wi-Fi. Після цього все зберігається для роботи офлайн.',
  'C# code': 'Код C#',
  'Each line answers one call of Console.ReadLine(). After the last line, Console.ReadLine() returns null.': 'Кожен рядок відповідає на один виклик Console.ReadLine(). Після останнього рядка Console.ReadLine() повертає null.',
  'Loading .NET and the C# compiler': 'Завантаження .NET і компілятора C#',
  'Loading C#… {n}%': 'Завантаження C#… {n}%',
  'Starting C#…': 'Запуск C#…',
  'Compiling…': 'Компіляція…',
  'The code did not compile.': 'Код не скомпілювався.',
  'The code used more memory than the sandbox allows (512 MB).': 'Код використав більше пам’яті, ніж дозволяє пісочниця (512 МБ).',
  'C# runs with .NET and Roslyn (both MIT). The files come from this site.': 'C# працює на .NET і Roslyn (обидва за ліцензією MIT). Файли надходять із цього сайту.',
  'This browser cannot run the C# sandbox: .NET needs WebAssembly with SIMD, which is missing or switched off here. Try a current version of Chrome, Edge, Firefox or Safari.': 'Цей браузер не може запустити пісочницю C#: для .NET потрібен WebAssembly із SIMD, якого тут немає або який вимкнено. Спробуйте актуальну версію Chrome, Edge, Firefox або Safari.',
  'The C# engine could not be loaded.': 'Не вдалося завантажити рушій C#.',
  'The C# engine stopped. The next run starts a fresh one.': 'Рушій C# зупинився. Наступний запуск використає новий.',
  'A whole program with Main': 'Ціла програма з Main',
  'LINQ queries': 'Запити LINQ',
  'Records and pattern matching': 'Записи (record) і зіставлення зі зразком',
  'async and await': 'async і await',
  'Exceptions': 'Винятки',
  'Reading Console.ReadLine()': 'Читання Console.ReadLine()',
  'Write or paste C# code, or pick an example. The first run loads .NET and the C# compiler once (about 8 MB).': 'Напишіть або вставте код C# чи виберіть приклад. Під час першого запуску один раз завантажуються .NET і компілятор C# (близько 8 МБ).',
  'Press Run (Ctrl+Enter). In the editor, Tab indents; press Esc, then Tab to move on. Use the Input box for Console.ReadLine(), and Stop if the code runs too long.': 'Натисніть «Запустити» (Ctrl+Enter). У редакторі Tab додає відступ; натисніть Esc, а потім Tab, щоб перейти далі. Поле введення живить Console.ReadLine(); якщо код працює надто довго, натисніть «Зупинити».',
};
