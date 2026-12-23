using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices.JavaScript;
using System.Text;
using System.Text.Json;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.Emit;

Console.WriteLine("compiler host ready");

public static partial class Compiler
{
    static readonly List<MetadataReference> Refs = new();
    static byte[] _lastDll = Array.Empty<byte>();
    static byte[] _lastPdb = Array.Empty<byte>();

    static readonly string[] ScriptUsings = { "System", "System.Collections.Generic", "System.Linq", "System.Text", "System.Threading.Tasks", "System.IO" };

    /// References from the metadata of assemblies already loaded in this runtime (no reference pack download).
    [JSExport]
    public static unsafe string AddRuntimeReferences(string namesCsv)
    {
        var failed = new List<string>();
        foreach (var name in namesCsv.Split(','))
        {
            try
            {
                var asm = name == "System.Private.CoreLib" ? typeof(object).Assembly : System.Reflection.Assembly.Load(name);
                if (System.Reflection.Metadata.AssemblyExtensions.TryGetRawMetadata(asm, out byte* blob, out int len))
                {
                    var mod = ModuleMetadata.CreateFromMetadata((IntPtr)blob, len);
                    Refs.Add(AssemblyMetadata.Create(mod).GetReference(filePath: name + ".dll"));
                }
                else failed.Add(name + ":noraw");
            }
            catch (Exception e) { failed.Add(name + ":" + e.GetType().Name); }
        }
        return string.Join(",", failed);
    }

    /// Lets the browser thread pool dispatch once, so Roslyn's Task.Run + .Result (PDB checksum) can run inline later.
    [JSExport]
    public static async System.Threading.Tasks.Task<string> PrimeThreadPool()
    {
        await System.Threading.Tasks.Task.Run(() => { });
        await System.Threading.Tasks.Task.Yield();
        return "ok";
    }

    [JSExport]
    public static int ReferenceCount() => Refs.Count;

    /// Returns JSON: { ok, mode, ms, diagnostics: [{line,col,id,severity,message}], dllSize, pdbSize }
    [JSExport]
    public static string Compile(string source, bool forceScript)
    {
        var sw = Stopwatch.StartNew();
        bool program = !forceScript && (source.Contains("namespace ") || System.Text.RegularExpressions.Regex.IsMatch(source, @"static\s+(async\s+)?[\w<>]+\s+Main\s*\("));
        var parse = new CSharpParseOptions(LanguageVersion.Latest, DocumentationMode.None, program ? SourceCodeKind.Regular : SourceCodeKind.Script);
        var tree = CSharpSyntaxTree.ParseText(source, parse, path: "Main.cs", encoding: Encoding.UTF8);
        CSharpCompilation comp;
        if (program)
        {
            var opts = new CSharpCompilationOptions(OutputKind.ConsoleApplication, optimizationLevel: OptimizationLevel.Debug,
                allowUnsafe: false, metadataReferenceResolver: null, sourceReferenceResolver: null, nullableContextOptions: NullableContextOptions.Annotations, concurrentBuild: false, deterministic: true);
            comp = CSharpCompilation.Create("UserProgram", new[] { tree }, Refs, opts);
        }
        else
        {
            var opts = new CSharpCompilationOptions(OutputKind.DynamicallyLinkedLibrary, optimizationLevel: OptimizationLevel.Debug,
                allowUnsafe: false, metadataReferenceResolver: null, sourceReferenceResolver: null, nullableContextOptions: NullableContextOptions.Annotations, concurrentBuild: false, usings: ScriptUsings);
            comp = CSharpCompilation.CreateScriptCompilation("UserScript", tree, Refs, opts, previousScriptCompilation: null, returnType: null, globalsType: null);
        }
        using var pe = new MemoryStream();
        using var pdb = new MemoryStream();
        var emitOpts = new EmitOptions(debugInformationFormat: DebugInformationFormat.PortablePdb);
        EmitResult result = comp.Emit(pe, pdb, options: emitOpts);
        var diags = result.Diagnostics
            .Where(d => d.Severity >= DiagnosticSeverity.Warning)
            .Take(100)
            .Select(d =>
            {
                var span = d.Location.GetLineSpan();
                return new Dictionary<string, object>
                {
                    ["line"] = span.StartLinePosition.Line + 1,
                    ["col"] = span.StartLinePosition.Character + 1,
                    ["id"] = d.Id,
                    ["severity"] = d.Severity.ToString(),
                    ["message"] = d.GetMessage(),
                };
            }).ToList();
        if (result.Success) { _lastDll = pe.ToArray(); _lastPdb = pdb.ToArray(); }
        else { _lastDll = Array.Empty<byte>(); _lastPdb = Array.Empty<byte>(); }
        return JsonSerializer.Serialize(new Dictionary<string, object>
        {
            ["ok"] = result.Success,
            ["mode"] = program ? "program" : "script",
            ["ms"] = sw.Elapsed.TotalMilliseconds,
            ["langVersion"] = ((CSharpParseOptions)tree.Options).LanguageVersion.ToString(),
            ["diagnostics"] = diags,
            ["dllSize"] = _lastDll.Length,
            ["pdbSize"] = _lastPdb.Length,
        }, CtxJson.Default.DictionaryStringObject);
    }

    [JSExport]
    public static byte[] TakeDll() => _lastDll;
    [JSExport]
    public static byte[] TakePdb() => _lastPdb;

    [JSExport]
    public static string MaxLanguageVersion() => LanguageVersionFacts.MapSpecifiedToEffectiveVersion(LanguageVersion.Latest).ToDisplayString();
}

[System.Text.Json.Serialization.JsonSerializable(typeof(Dictionary<string, object>))]
[System.Text.Json.Serialization.JsonSerializable(typeof(List<Dictionary<string, object>>))]
[System.Text.Json.Serialization.JsonSerializable(typeof(int))]
[System.Text.Json.Serialization.JsonSerializable(typeof(double))]
[System.Text.Json.Serialization.JsonSerializable(typeof(bool))]
[System.Text.Json.Serialization.JsonSerializable(typeof(string))]
internal partial class CtxJson : System.Text.Json.Serialization.JsonSerializerContext { }
