// Ordinary programs that must work inside the sealed worker. `expect` is a part of the output or of the mapped stack.
export const CASES = {
  hello: { src: 'Console.WriteLine("Hello, " + "world!");', expect: 'Hello, world!' },
  linqValue: { src: 'Enumerable.Range(1, 5).Select(x => x * x).Sum()', expect: '55' },
  stdin: { src: 'Console.WriteLine("got " + Console.ReadLine());', stdin: 'abc\n', expect: 'got abc' },
  json: { src: 'using System.Text.Json;\nrecord P(string Name, int Age);\nConsole.WriteLine(JsonSerializer.Serialize(new P("Ann", 3)));', expect: '{"Name":"Ann","Age":3}' },
  regex: { src: 'using System.Text.RegularExpressions;\nConsole.WriteLine(Regex.Replace("a1b22", @"\\d+", m => $"[{m.Value.Length}]", RegexOptions.Compiled));', expect: 'a[1]b[2]' },
  files: { src: 'File.WriteAllText("/tmp/a.txt", "hi"); Console.WriteLine(File.ReadAllText("/tmp/a.txt"));', expect: 'hi' },
  scriptAwait: { src: 'Console.WriteLine("a"); await Task.Delay(100); Console.WriteLine("b");', expect: 'a\nb' },
  timer: { src: 'int n = 0;\nusing (new System.Threading.Timer(_ => n++, null, 0, 20)) await Task.Delay(200);\nConsole.WriteLine(n > 3 ? "ticks" : "none " + n);', expect: 'ticks' },
  random: { src: 'Console.WriteLine(Guid.NewGuid() != Guid.NewGuid() ? "random ok" : "same");', expect: 'random ok' },
  usingVar: { src: 'using var s = new StringReader("disposed later");\nConsole.WriteLine(s.ReadToEnd());', expect: 'disposed later' },
  usingVarAwait: { src: 'using var s = new StringReader("after await");\nawait Task.Delay(1);\nConsole.WriteLine(s.ReadToEnd());', expect: 'after await' },
  extensionMethod: { src: 'Console.WriteLine("abc".Twice());\nstatic class E { public static string Twice(this string s) => s + s; }', expect: 'abcabc' },
  extensionBlock: { src: 'Console.WriteLine("abc".Size);\nstatic class E { extension(string s) { public int Size => s.Length; } }', expect: '3' },
  stackalloc: { src: 'Span<int> s = stackalloc int[3];\ns.Fill(7);\nConsole.WriteLine(s[0] + s[2]);', expect: '14' },
  spanLocal: { src: 'ReadOnlySpan<char> s = "hello".AsSpan(1, 3);\nConsole.WriteLine(s.ToString());', expect: 'ell' },
  refLocal: { src: 'int[] a = { 1, 2 };\nref int x = ref a[1];\nx = 9;\nConsole.WriteLine(a[1]);', expect: '9' },
  args: { src: 'Console.WriteLine($"{args.Length} args");', expect: '0 args' },
  topLevelReturn: { src: 'using var s = new StringReader("x");\nConsole.WriteLine("r");\nreturn 6;', expect: 'r', exitCode: 6 },
  rawStdout: { src: 'Console.Write("1");\nusing (var o = Console.OpenStandardOutput()) o.Write(Encoding.UTF8.GetBytes("é raw\\nend"));\nConsole.Write("|2");', expect: '1é raw\nend|2' },
  noUsings: { src: 'class P { static void Main() { Console.WriteLine(new List<int> { 1 }.Count + " item"); } }', expect: '1 item' },
  topLevelNamespace: { src: 'await Task.Delay(1); A.B.Hi();\nnamespace A { public static class B { public static void Hi() => throw new Exception("hi"); } }', expect: ['Exception: hi', 'at B.Hi (line 2,', 'at top-level code (line 1,'] },
  hotLoop: { src: 'long s = 0; for (int i = 0; i < 50_000_000; i++) s += i % 7; Console.WriteLine("sum " + s);', expect: 'sum 149999997' },
  asyncMainTask: { src: 'using System;\nusing System.Threading.Tasks;\nclass P { static async Task Main() { Console.WriteLine("a"); await Task.Delay(100); Console.WriteLine("b"); } }', expect: 'a\nb' },
  asyncMainInt: { src: 'using System;\nusing System.Threading.Tasks;\nclass P { static async Task<int> Main(string[] args) { await Task.Yield(); Console.WriteLine("n" + args.Length); return 5; } }', expect: 'n0', exitCode: 5 },
  asyncMainNamespace: { src: 'using System;\nusing System.Threading.Tasks;\nnamespace A;\ninternal class P { private static async Task Main() { await Task.Delay(1); Console.WriteLine("ns"); } }', expect: 'ns' },
  lineScript: { src: 'void A(int n)\n{\n    if (n == 0) throw new InvalidOperationException("boom");\n    A(n - 1);\n}\nConsole.WriteLine("before");\nA(1);', expect: ['line 3,', 'line 4,', 'line 7,'] },
  lineProgram: { src: 'using System;\nclass P\n{\n    static void A()\n    {\n        throw new InvalidOperationException("boom");\n    }\n    static void Main()\n    {\n        A();\n    }\n}', expect: ['line 6,', 'line 10,'] },
  lineAsyncScript: { src: 'async Task A()\n{\n    await Task.Delay(1);\n    throw new InvalidOperationException("boom");\n}\nawait Task.Delay(1);\nawait A();', expect: ['line 4,', 'line 7,'] },
  lineAsyncMain: { src: 'using System;\nusing System.Threading.Tasks;\nclass P\n{\n    static async Task A()\n    {\n        await Task.Delay(1);\n        throw new InvalidOperationException("boom");\n    }\n    static async Task Main()\n    {\n        await A();\n    }\n}', expect: ['line 8,', 'line 12,'] },
  lineLambda: { src: 'var xs = new[] { 1, 0 };\nvar ys = xs.Select(x =>\n    10 / x).ToList();', expect: ['line 3,', 'line 2,'] },
  lineInner: { src: 'try\n{\n    int.Parse("x");\n}\ncatch (Exception e)\n{\n    throw new Exception("outer", e);\n}', expect: ['line 7,', 'line 3,'] },
};

/** Runs that end the runtime: what was written before must still arrive, and the reason too, before and after an await. */
export const ENDINGS = {
  exit: { src: 'Console.WriteLine("a"); Environment.Exit(3);', output: 'a\n', exitCode: 3 },
  exitAfterAwait: { src: 'Console.WriteLine("a"); await Task.Delay(20); Environment.Exit(4);', output: 'a\n', exitCode: 4 },
  exitWithFile: { src: 'File.WriteAllText("/out/a.txt", "kept"); Console.WriteLine("a"); Environment.Exit(0);', output: 'a\n', exitCode: 0, files: ['a.txt=kept'] },
  exitWhileFull: { src: 'var l = new List<byte[]>(); for (int i = 0; i < 42; i++) { var b = new byte[10_000_000]; Array.Fill(b, (byte)1); l.Add(b); }\nConsole.WriteLine("a"); Environment.Exit(5);', output: 'a\n', exitCode: 5, fullMb: 400 },
  crashWhileFull: { src: 'var l = new List<byte[]>(); for (int i = 0; i < 42; i++) { var b = new byte[10_000_000]; Array.Fill(b, (byte)1); l.Add(b); }\nasync void F() { await Task.Delay(5); throw new Exception("v"); }\nF(); Console.WriteLine("a"); await Task.Delay(1000);', output: 'a\n', error: 'System.Exception: v', fullMb: 400 },
  failFast: { src: 'Console.WriteLine("a"); Environment.FailFast("bye");', output: 'a\n', error: 'bye' },
  asyncVoid: { src: 'async void F() { await Task.Delay(5); throw new Exception("v"); }\nF(); Console.WriteLine("a"); await Task.Delay(1000);', output: 'a\n', error: 'System.Exception: v' },
  recursion: { src: 'int F(int n) => F(n + 1) + 1;\nConsole.WriteLine("a"); F(0);', output: 'a\n', error: 'StackOverflowException' },
  recursionAfterAwait: { src: 'int F(int n) => F(n + 1) + 1;\nConsole.WriteLine("a"); await Task.Delay(1); F(0);', output: 'a\n', error: 'StackOverflowException' },
  memory: { src: 'Console.WriteLine("a"); var l = new List<object>(); while (true) l.Add(new long[8]);', output: 'a\n', memory: true },
  memoryAfterAwait: { src: 'Console.WriteLine("a"); await Task.Delay(1); var l = new List<object>(); while (true) l.Add(new long[8]);', output: 'a\n', memory: true },
};

/** Memory: what a run can take, and how it ends: an OutOfMemoryException or, more often, the end of the runtime. */
export const MEMORY = {
  uses300: 'var l = new List<byte[]>(); for (int i = 0; i < 30; i++) { var b = new byte[10_000_000]; Array.Fill(b, (byte)1); l.Add(b); } Console.WriteLine($"holds {l.Count * 10} MB");',
  managedBlocks: 'var l = new List<byte[]>();\ntry { while (true) { var b = new byte[10_000_000]; Array.Fill(b, (byte)1); l.Add(b); } }\ncatch (OutOfMemoryException) { var n = l.Count * 10; l.Clear(); Console.WriteLine($"OOM after {n} MB"); }',
  smallObjects: 'var l = new List<object>();\ntry { while (true) l.Add(new long[8]); }\ncatch (OutOfMemoryException) { var n = l.Count; l = null; Console.WriteLine($"OOM after {n} objects"); }',
  oneHuge: 'try { var b = new byte[600_000_000]; Console.WriteLine("allocated " + b.Length); } catch (OutOfMemoryException) { Console.WriteLine("OOM at once"); }',
};

/** Code that does not compile: the errors to show, "line id", in this order. */
export const ERRORS = {
  scriptValue: { src: 'int x = 1;\ny', errors: ['2 CS0103'] },
  scriptCall: { src: 'int x = 1;\nx.Foo()', errors: ['2 CS1061'] },
  onlyTheTypo: { src: 'using var s = new StringReader("x");\nfoo();', errors: ['2 CS0103'] },
  extensionTypo: { src: 'foo();\n"a".Twice();\nstatic class E { public static string Twice(this string s) => s + s; }', errors: ['1 CS0103'] },
  byLine: { src: 'class P\n{\n    static void Main() { a(); }\n    B b;\n    static void C() { d(); }\n}', sorted: true },
};
