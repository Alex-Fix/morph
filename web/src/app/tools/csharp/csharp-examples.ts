export interface Example { id: string; title: string; code: string; stdin?: string }

/** Short programs for the examples menu. The titles are English texts the page translates; the code stays as it is. The gate (web/csharp/gate) runs each of them. */
export const EXAMPLES: readonly Example[] = [
  {
    id: 'hello',
    title: 'Hello, world',
    code: `var name = "Morph";
Console.WriteLine($"Hello, {name}!");
Console.WriteLine("C# runs here, in your browser tab.");
`,
  },
  {
    id: 'main',
    title: 'A whole program with Main',
    code: `using System;

namespace Shop;

class Program
{
    static int Main()
    {
        decimal price = 19.99m;
        int count = 3;
        Console.WriteLine($"{count} x {price} = {count * price}");
        return 0;
    }
}
`,
  },
  {
    id: 'fibonacci',
    title: 'Fibonacci numbers',
    code: `IEnumerable<long> Fibonacci()
{
    long a = 0, b = 1;
    while (true)
    {
        yield return a;
        (a, b) = (b, a + b);
    }
}

Console.WriteLine(string.Join(", ", Fibonacci().Take(15)));
Fibonacci().First(n => n > 1_000_000)
`,
  },
  {
    id: 'linq',
    title: 'LINQ queries',
    code: `var words = "the quick brown fox jumps over the lazy dog the end".Split(' ');

var counts = words
    .GroupBy(w => w)
    .Where(g => g.Count() > 1)
    .Select(g => $"{g.Key}: {g.Count()}");
Console.WriteLine(string.Join("; ", counts));

var longest = from w in words.Distinct()
              where w.Length > 4
              orderby w
              select w.ToUpper();
longest
`,
  },
  {
    id: 'records',
    title: 'Records and pattern matching',
    code: `abstract record Shape;
record Circle(double Radius) : Shape;
record Rectangle(double Width, double Height) : Shape;

double Area(Shape shape) => shape switch
{
    Circle { Radius: var r } => Math.PI * r * r,
    Rectangle(var w, var h) => w * h,
    _ => throw new ArgumentException("unknown shape"),
};

foreach (var shape in new Shape[] { new Circle(1.5), new Rectangle(2, 3) })
    Console.WriteLine($"{shape} has an area of {Area(shape):F2}");
`,
  },
  {
    id: 'class',
    title: 'A simple class',
    code: `class Account
{
    public string Owner { get; }
    public decimal Balance { get; private set; }

    public Account(string owner) => Owner = owner;

    public void Deposit(decimal amount)
    {
        if (amount <= 0) throw new ArgumentOutOfRangeException(nameof(amount));
        Balance += amount;
    }
}

var account = new Account("Ada");
account.Deposit(120.50m);
account.Deposit(29.50m);
Console.WriteLine($"{account.Owner} has {account.Balance}");
`,
  },
  {
    id: 'async',
    title: 'async and await',
    code: `async Task<int> Work(string name, int ms)
{
    Console.WriteLine($"{name} starts");
    await Task.Delay(ms);
    Console.WriteLine($"{name} is done");
    return ms;
}

var times = await Task.WhenAll(Work("A", 300), Work("B", 100), Work("C", 200));
times.Sum()
`,
  },
  {
    id: 'exceptions',
    title: 'Exceptions',
    code: `int Parse(string text)
{
    try
    {
        return int.Parse(text);
    }
    catch (FormatException e)
    {
        Console.Error.WriteLine(e.Message);
        return -1;
    }
}

Console.WriteLine(Parse("42"));
Console.WriteLine(Parse("forty-two"));
int zero = 0;
Console.WriteLine(1 / zero);  // not caught: the error names this line
`,
  },
  {
    id: 'json',
    title: 'JSON',
    code: `using System.Text.Json;

record Person(string Name, string[] Languages, int Born);

var text = JsonSerializer.Serialize(new Person("Ada", ["C#", "math"], 1815), new JsonSerializerOptions { WriteIndented = true });
Console.WriteLine(text);
var back = JsonSerializer.Deserialize<Person>(text);
back.Languages[0]
`,
  },
  {
    id: 'regex',
    title: 'Regular expressions',
    code: `using System.Text.RegularExpressions;

var text = "Order 17 shipped on 2026-12-21, order 42 on 2027-01-05.";
foreach (Match m in Regex.Matches(text, @"(?<year>\\d{4})-(?<month>\\d{2})-\\d{2}"))
    Console.WriteLine($"{m.Value}: month {m.Groups["month"]}");
Regex.Replace(text, @"order (\\d+)", "#$1", RegexOptions.IgnoreCase)
`,
  },
  {
    id: 'datetime',
    title: 'Dates and times',
    code: `var today = DateOnly.FromDateTime(DateTime.UtcNow);
Console.WriteLine($"today: {today:yyyy-MM-dd}, a {today.DayOfWeek}");
Console.WriteLine($"in 100 days: {today.AddDays(100):yyyy-MM-dd}");
var moment = new DateTime(2030, 1, 1, 12, 0, 0, DateTimeKind.Utc);
Console.WriteLine($"days until 2030: {(moment - DateTime.UtcNow).Days}");
`,
  },
  {
    id: 'input',
    title: 'Reading Console.ReadLine()',
    stdin: 'Ada\n36\n',
    code: `// The lines of the "Input (stdin)" box are what Console.ReadLine() returns.
Console.Write("Name? ");
var name = Console.ReadLine();
Console.WriteLine(name);
Console.Write("Age? ");
var age = int.Parse(Console.ReadLine() ?? "0");
Console.WriteLine(age);
Console.WriteLine($"{name} will be {age + 1} next year.");
`,
  },
  {
    id: 'files',
    title: 'Files in /data and /out',
    code: `// Files you add with "Add files" are in /data. Files you write to /out can be downloaded.
foreach (var path in Directory.GetFiles("/data"))
    Console.WriteLine($"{path}: {new FileInfo(path).Length} bytes");
File.WriteAllText("/out/report.txt", "Hello from C#\\n");
Console.WriteLine("wrote /out/report.txt");
`,
  },
];
