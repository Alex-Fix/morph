using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Reflection.Metadata;
using System.Reflection.Metadata.Ecma335;
using System.Runtime.InteropServices.JavaScript;
using System.Runtime.Loader;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

return; // nothing to do at start: the worker calls Runner

/// Hands every write to the worker at once, so nothing is lost when the program hangs or the runtime ends. The worker
/// collects bursts before it tells the page.
sealed partial class PageWriter(bool error) : TextWriter
{
    /// One more than the page shows, so the worker sees that something was cut.
    static int room = 1_000_001;

    [JSImport("write", "morph")]
    private static partial void Send(bool error, string text);

    public override Encoding Encoding => Encoding.UTF8;
    public override void Write(char value) => Write(value.ToString());
    public override void Write(char[] buffer, int index, int count) => Write(new string(buffer, index, count));
    public override void Write(ReadOnlySpan<char> buffer) => Write(new string(buffer));
    public override void Write(string? value)
    {
        if (string.IsNullOrEmpty(value) || room == 0) return;
        if (value.Length > room) value = value[..room];
        room -= value.Length;
        Send(error, value);
    }
    public override void WriteLine() => Write("\n");
    public override void WriteLine(string? value) => Write(value + "\n");
}

public static partial class Runner
{
    const int MaxValue = 10_000, MaxError = 20_000;

    /// A file for the program, in /data. The worker has checked the name and the size.
    [JSExport]
    public static void PutFile(string name, byte[] data) => File.WriteAllBytes("/data/" + name, data);

    /// The files the program left in /out, as JSON: [[name, size]]. Links are left out: one to a device never ends.
    [JSExport]
    public static string ListOut() => !Directory.Exists("/out") ? "[]" : JsonSerializer.Serialize(
        new DirectoryInfo("/out").EnumerateFiles().Where(f => f.LinkTarget == null).OrderBy(f => f.Name, StringComparer.Ordinal).Take(1000).Select(f => new object[] { f.Name, f.Length }).ToArray());

    [JSExport]
    public static byte[] TakeOut(string name) => File.ReadAllBytes("/out/" + name);

    [JSExport]
    public static void Prepare(string stdin)
    {
        Directory.CreateDirectory("/data");
        Directory.CreateDirectory("/out");
        Console.SetOut(new PageWriter(false));
        Console.SetError(new PageWriter(true));
        Console.SetIn(new StringReader(stdin));
    }

    /// Runs the compiled program. Returns JSON: { ms, error, value, exitCode }.
    [JSExport]
    public static async Task<string> Run(byte[] dll, byte[] pdb, bool script)
    {
        var sw = Stopwatch.StartNew();
        string? error = null, text = null;
        int? exitCode = null;
        try
        {
            var asm = new AssemblyLoadContext("user", isCollectible: false).LoadFromStream(new MemoryStream(dll), new MemoryStream(pdb));
            if (script)
            {
                var type = asm.GetType("Script") ?? asm.GetType("Submission#0") ?? throw new InvalidOperationException("no submission type");
                var factory = type.GetMethod("<Factory>", BindingFlags.Public | BindingFlags.Static) ?? throw new InvalidOperationException("no factory");
                var value = await (Task<object>)factory.Invoke(null, new object?[] { new object?[2] })!;
                if (value != null) text = Clip(Format(value), MaxValue);
            }
            else
            {
                var entry = asm.EntryPoint ?? throw new InvalidOperationException("no entry point");
                // .NET 11 async Main: the synthesized <Main> blocks in AsyncHelpers.HandleAsyncEntryPoint (a QCall
                // missing on wasm). Call the user's own Main (or top-level code) and await it instead.
                const BindingFlags Any = BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;
                if (entry.Name == "<Main>")
                    entry = entry.DeclaringType!.GetMethod("Main", Any) ?? entry.DeclaringType.GetMethod("<Main>$", Any) ?? entry;
                var ret = entry.Invoke(null, entry.GetParameters().Length == 1 ? new object?[] { Array.Empty<string>() } : null);
                if (ret is Task t) { await t; ret = t is Task<int> n ? n.Result : null; }
                if (ret is int code) exitCode = code;
            }
            if (exitCode is null or 0 && Environment.ExitCode != 0) exitCode = Environment.ExitCode;
        }
        catch (TargetInvocationException e) when (e.InnerException != null) { error = Describe(e.InnerException, pdb); }
        catch (Exception e) { error = Describe(e, pdb); }
        return JsonSerializer.Serialize(new Dictionary<string, object?> { ["ms"] = sw.Elapsed.TotalMilliseconds, ["error"] = error, ["value"] = text, ["exitCode"] = exitCode });
    }

    /// The exception and the user's own frames. Mono's interpreter prints no line numbers, so each frame's IL offset is
    /// mapped to a line with the portable PDB.
    static string Describe(Exception ex, byte[] pdb)
    {
        var sb = new StringBuilder();
        try
        {
            using var provider = MetadataReaderProvider.FromPortablePdbStream(new MemoryStream(pdb));
            var reader = provider.GetMetadataReader();
            int depth = 0;
            for (Exception? e = ex; e != null && depth++ < 10; e = e.InnerException)
            {
                sb.Append(depth == 1 ? "" : "caused by ").Append(e.GetType().FullName).Append(": ").Append(Clip(e.Message, MaxError / 4)).Append('\n');
                foreach (var f in new StackTrace(e, false).GetFrames().Where(IsUser).Take(50))
                    sb.Append("   at ").Append(Name(f.GetMethod()!)).Append(Position(reader, f.GetMethod()!, f.GetILOffset())).Append('\n');
            }
        }
        catch (Exception e) { sb.Append(ex.GetType().FullName).Append(" (").Append(e.GetType().Name).Append(")\n"); }
        return Clip(sb.ToString().TrimEnd(), MaxError);
    }

    static bool IsUser(StackFrame f) => f.GetMethod()?.Module.Assembly.GetName().Name is "UserScript" or "UserProgram";

    static string Position(MetadataReader reader, MethodBase m, int il)
    {
        SequencePoint? best = null;
        foreach (var sp in reader.GetMethodDebugInformation(MetadataTokens.MethodDebugInformationHandle(m.MetadataToken & 0xFFFFFF)).GetSequencePoints())
            if (!sp.IsHidden && sp.Offset <= il) best = sp;
        return best is { } b ? $" (line {b.StartLine}, col {b.StartColumn})" : "";
    }

    /// The name as written in the code: `<<Main>$>g__Add|0_0` is Add, `<Load>d__3.MoveNext` is Load.
    static string Name(MethodBase m)
    {
        string name = m.Name;
        Type? type = m.DeclaringType;
        if (name == "MoveNext" && type != null && Regex.Match(type.Name, @"^<(.+)>d(__\d+)?") is { Success: true } async) { name = async.Groups[1].Value; type = type.DeclaringType; }
        if (Regex.Match(name, @"g__(\w+)\|") is { Success: true } local) name = local.Groups[1].Value;
        else if (name.Contains(">b__")) name = "lambda";
        else if (name is "<Initialize>" or "<Main>$" or "<Factory>") return "top-level code";
        return type == null || type.Name.Contains('<') || type.Name.StartsWith("Submission#") || type.Name == "Script" ? name : $"{type.Name}.{name}";
    }

    static string Format(object v) => v switch
    {
        string s => "\"" + s + "\"",
        System.Collections.IEnumerable e => "[" + string.Join(", ", Take(e)) + "]",
        _ => v.ToString() ?? "",
    };
    static IEnumerable<string> Take(System.Collections.IEnumerable e)
    {
        int i = 0;
        foreach (var x in e)
        {
            if (i++ >= 100) { yield return "…"; yield break; }
            yield return x?.ToString() ?? "null";
        }
    }
    static string Clip(string s, int max) => s.Length > max ? s[..max] + "…" : s;
}
