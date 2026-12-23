using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices.JavaScript;
using System.Runtime.Loader;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

Console.WriteLine("runner host ready");

/// Interleaves stdout and stderr in order.
sealed class Capture
{
    public readonly List<KeyValuePair<string, string>> Chunks = new();
    readonly StringBuilder _cur = new();
    string _stream = "out";
    public int Total;
    public void Write(string stream, string s)
    {
        if (Total > 1_000_000) return;
        Total += s.Length;
        if (stream != _stream) Flush();
        _stream = stream;
        _cur.Append(s);
    }
    public void Flush()
    {
        if (_cur.Length == 0) return;
        Chunks.Add(new(_stream, _cur.ToString()));
        _cur.Clear();
    }
}

sealed class CaptureWriter(Capture cap, string stream) : TextWriter
{
    public override Encoding Encoding => Encoding.UTF8;
    public override void Write(char value) => cap.Write(stream, value.ToString());
    public override void Write(string? value) { if (value != null) cap.Write(stream, value); }
    public override void Write(char[] buffer, int index, int count) => cap.Write(stream, new string(buffer, index, count));
}

public static partial class Runner
{
    [JSExport]
    public static async Task<string> Run(byte[] dll, byte[] pdb, string stdin, bool script)
    {
        var sw = Stopwatch.StartNew();
        var cap = new Capture();
        Console.SetOut(new CaptureWriter(cap, "out"));
        Console.SetError(new CaptureWriter(cap, "err"));
        Console.SetIn(new StringReader(stdin));
        string? exception = null;
        string? lastValue = null;
        int? exitCode = null;
        string? mapped = null;
        try
        {
            var alc = new AssemblyLoadContext("user", isCollectible: false);
            var asm = pdb.Length > 0 ? alc.LoadFromStream(new MemoryStream(dll), new MemoryStream(pdb)) : alc.LoadFromStream(new MemoryStream(dll));
            if (script)
            {
                var type = asm.GetType("Script") ?? asm.GetType("Submission#0") ?? throw new InvalidOperationException("no submission type");
                var factory = type.GetMethod("<Factory>", BindingFlags.Public | BindingFlags.Static) ?? throw new InvalidOperationException("no factory");
                var states = new object?[2];
                var task = (Task<object>)factory.Invoke(null, new object?[] { states })!;
                var value = await task;
                if (value != null) lastValue = Clip(FormatValue(value));
            }
            else
            {
                var entry = asm.EntryPoint ?? throw new InvalidOperationException("no entry point");
                // .NET 11 async Main: the synthesized <Main> blocks in AsyncHelpers.HandleAsyncEntryPoint (a QCall
                // missing on wasm). Call the user's own Main and await it instead.
                if (entry.Name == "<Main>")
                    entry = entry.DeclaringType!.GetMethod("Main", BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic) ?? entry;
                var args = entry.GetParameters().Length == 1 ? new object?[] { Array.Empty<string>() } : null;
                var ret = entry.Invoke(null, args);
                if (ret is Task t) { await t; if (t.GetType().IsGenericType) ret = t.GetType().GetProperty("Result")!.GetValue(t); }
                if (ret is int code) exitCode = code;
            }
        }
        catch (TargetInvocationException tie) when (tie.InnerException != null) { exception = tie.InnerException.ToString(); mapped = MapLines(tie.InnerException, pdb); }
        catch (Exception e) { exception = e.ToString(); mapped = MapLines(e, pdb); }
        cap.Flush();
        var chunks = new List<Dictionary<string, object>>();
        foreach (var c in cap.Chunks) chunks.Add(new() { ["s"] = c.Key, ["t"] = c.Value });
        var res = new Dictionary<string, object?>
        {
            ["ms"] = sw.Elapsed.TotalMilliseconds,
            ["chunks"] = chunks,
            ["exception"] = exception,
            ["lastValue"] = lastValue,
            ["exitCode"] = exitCode,
            ["mappedStack"] = mapped,
        };
        return JsonSerializer.Serialize(res);
    }

    /// Mono's interpreter prints no line numbers; map each user frame's IL offset to a line with the portable PDB.
    static string? MapLines(Exception ex, byte[] pdb)
    {
        if (pdb.Length == 0) return null;
        try
        {
            using var provider = System.Reflection.Metadata.MetadataReaderProvider.FromPortablePdbStream(new MemoryStream(pdb));
            var reader = provider.GetMetadataReader();
            var sb = new StringBuilder();
            for (Exception? e = ex; e != null; e = e.InnerException)
            {
                sb.Append(sb.Length == 0 ? "" : "caused by ").Append(e.GetType().FullName + ": " + e.Message + "\n");
                foreach (var f in new StackTrace(e, false).GetFrames())
                {
                    var m = f.GetMethod();
                    if (m == null || m.Module.Assembly.GetName().Name is not ("UserScript" or "UserProgram")) continue;
                    int il = f.GetILOffset();
                    string where = $"IL_{il:X4}";
                    try
                    {
                        var h = System.Reflection.Metadata.Ecma335.MetadataTokens.MethodDebugInformationHandle(m.MetadataToken & 0xFFFFFF);
                        System.Reflection.Metadata.SequencePoint? best = null;
                        foreach (var sp in reader.GetMethodDebugInformation(h).GetSequencePoints())
                            if (!sp.IsHidden && sp.Offset <= il) best = sp;
                        if (best is { } b) where = $"line {b.StartLine}, col {b.StartColumn}";
                    }
                    catch (Exception e2) { where += " (" + e2.GetType().Name + ")"; }
                    sb.Append($"   at {m.DeclaringType?.Name}.{m.Name} ({where})\n");
                }
            }
            return sb.ToString();
        }
        catch (Exception e) { return "map failed: " + e.GetType().Name + ": " + e.Message; }
    }

    static string FormatValue(object v) => v switch
    {
        string s => "\"" + s + "\"",
        System.Collections.IEnumerable e and not string => "[" + string.Join(", ", Take(e)) + "]",
        _ => v.ToString() ?? "",
    };
    static IEnumerable<string> Take(System.Collections.IEnumerable e) { int i = 0; foreach (var x in e) { if (i++ >= 100) { yield return "…"; yield break; } yield return x?.ToString() ?? "null"; } }
    static string Clip(string s) => s.Length > 10000 ? s[..10000] + "…" : s;
}
