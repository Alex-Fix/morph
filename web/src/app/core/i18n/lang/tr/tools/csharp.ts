type Dict = Readonly<Record<string, string>>;

/** C# sandbox page texts: English text -> translation. Shared sandbox texts (Run, Stop, time limits, files, status) are in python.ts. */
export const dict: Dict = {
  'C# sandbox': 'C# korumalı alanı',
  'Your code runs in this browser tab, on this device, with .NET 11 and its C# compiler (Roslyn) as WebAssembly. It has no network access and cannot reach your files unless you add them here. This is the browser\'s own sandbox, not a hardened jail: code can use the processor until the time limit or Stop ends it. Nothing you write is saved or uploaded.': 'Kodunuz bu tarayıcı sekmesinde, bu cihazda, .NET 11 ve onun WebAssembly olarak çalışan C# derleyicisi (Roslyn) ile çalışır. Ağ erişimi yoktur ve siz burada eklemedikçe dosyalarınıza ulaşamaz. Bu, tarayıcının kendi korumalı alanıdır; sağlamlaştırılmış bir hapishane değildir: kod, süre sınırı veya Durdur onu bitirene kadar işlemciyi kullanabilir. Yazdığınız hiçbir şey kaydedilmez veya yüklenmez.',
  'Write a whole program with a Main method, or only statements; then the value of the last line is shown too. Not available: the network, NuGet packages, threads, unsafe code, and country-specific number and date formats.': 'Main yöntemi olan tam bir program ya da yalnızca deyimler yazın; ikinci durumda son satırın değeri de gösterilir. Kullanılamayanlar: ağ, NuGet paketleri, iş parçacıkları, unsafe kod ve ülkeye özgü sayı ve tarih biçimleri.',
  'The first run loads .NET and the C# compiler: a download of about {size}, which takes about {stored} on this device. On a phone, Wi-Fi is the better choice. It is kept for offline use afterwards.': 'İlk çalıştırma .NET’i ve C# derleyicisini yükler: yaklaşık {size} indirilir ve bu cihazda yaklaşık {stored} yer kaplar. Telefonda Wi-Fi kullanmak daha iyidir. Sonrasında çevrimdışı kullanım için saklanır.',
  'C# code': 'C# kodu',
  'Each line answers one call of Console.ReadLine(). After the last line, Console.ReadLine() returns null.': 'Her satır bir Console.ReadLine() çağrısını yanıtlar. Son satırdan sonra Console.ReadLine() null döndürür.',
  'Loading .NET and the C# compiler': '.NET ve C# derleyicisi yükleniyor',
  'Loading C#… {n}%': 'C# yükleniyor… %{n}',
  'Starting C#…': 'C# başlatılıyor…',
  'Compiling…': 'Derleniyor…',
  'The code did not compile.': 'Kod derlenemedi.',
  'The code used more memory than the sandbox allows (512 MB).': 'Kod, korumalı alanın izin verdiğinden fazla bellek kullandı (512 MB).',
  'C# runs with .NET and Roslyn (both MIT). The files come from this site.': 'C#, .NET ve Roslyn ile çalışır (ikisi de MIT). Dosyalar bu siteden gelir.',
  'This browser cannot run the C# sandbox: .NET needs WebAssembly with SIMD, which is missing or switched off here. Try a current version of Chrome, Edge, Firefox or Safari.': 'Bu tarayıcı C# korumalı alanını çalıştıramıyor: .NET, SIMD destekli WebAssembly gerektirir; bu özellik burada yok veya kapalı. Chrome, Edge, Firefox veya Safari’nin güncel bir sürümünü deneyin.',
  'The C# engine could not be loaded.': 'C# motoru yüklenemedi.',
  'The C# engine stopped. The next run starts a fresh one.': 'C# motoru durdu. Sonraki çalıştırma yenisini başlatır.',
  'A whole program with Main': 'Main içeren tam bir program',
  'LINQ queries': 'LINQ sorguları',
  'Records and pattern matching': 'Kayıtlar (record) ve desen eşleştirme',
  'async and await': 'async ve await',
  'Exceptions': 'Özel durumlar (exception)',
  'Reading Console.ReadLine()': 'Console.ReadLine() okuma',
  'Write or paste C# code, or pick an example. The first run loads .NET and the C# compiler once (about 8 MB).': 'C# kodu yazın veya yapıştırın ya da bir örnek seçin. İlk çalıştırma .NET’i ve C# derleyicisini bir kez yükler (yaklaşık 8 MB).',
  'Press Run (Ctrl+Enter). In the editor, Tab indents; press Esc, then Tab to move on. Use the Input box for Console.ReadLine(), and Stop if the code runs too long.': 'Çalıştır’a basın (Ctrl+Enter). Düzenleyicide Tab girinti ekler; devam etmek için Esc’ye, ardından Tab’a basın. Girdi kutusu Console.ReadLine() işlevini besler; kod çok uzun sürerse Durdur’u kullanın.',
};
