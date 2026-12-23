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
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Emit;

return; // nothing to do at start: the worker calls Compiler

public static partial class Compiler
{
    static readonly List<MetadataReference> Refs = new();
    static byte[] _lastDll = Array.Empty<byte>();
    static byte[] _lastPdb = Array.Empty<byte>();

    /// Open in every snippet, as in a new .NET project.
    static readonly string[] Usings = { "System", "System.Collections.Generic", "System.Linq", "System.Text", "System.Threading.Tasks", "System.IO" };
    static readonly SyntaxTree GlobalUsings = CSharpSyntaxTree.ParseText(string.Concat(Usings.Select(u => $"global using {u};")), new CSharpParseOptions(LanguageVersion.Latest));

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

    /// A whole program has a namespace, or a Main and no statements outside of types. Anything else runs as a script,
    /// where the last line may be a value.
    static bool IsProgram(SyntaxTree tree)
    {
        var members = tree.GetCompilationUnitRoot().Members;
        if (members.Any(m => m is BaseNamespaceDeclarationSyntax)) return true;
        return !members.Any(m => m is GlobalStatementSyntax or BaseMethodDeclarationSyntax or BaseFieldDeclarationSyntax)
            && members.OfType<TypeDeclarationSyntax>().SelectMany(t => t.Members).OfType<MethodDeclarationSyntax>()
                .Any(m => m.Identifier.ValueText == "Main" && m.Modifiers.Any(SyntaxKind.StaticKeyword));
    }

    static CSharpCompilation Create(string source, bool program)
    {
        var parse = new CSharpParseOptions(LanguageVersion.Latest, DocumentationMode.None, program ? SourceCodeKind.Regular : SourceCodeKind.Script);
        var tree = CSharpSyntaxTree.ParseText(source, parse, path: "Main.cs", encoding: Encoding.UTF8);
        var opts = new CSharpCompilationOptions(program ? OutputKind.ConsoleApplication : OutputKind.DynamicallyLinkedLibrary, optimizationLevel: OptimizationLevel.Debug,
            allowUnsafe: false, metadataReferenceResolver: null, sourceReferenceResolver: null, nullableContextOptions: NullableContextOptions.Annotations, concurrentBuild: false, deterministic: program, usings: program ? null : Usings);
        return program
            ? CSharpCompilation.Create("UserProgram", new[] { tree, GlobalUsings }, Refs, opts)
            : CSharpCompilation.CreateScriptCompilation("UserScript", tree, Refs, opts, previousScriptCompilation: null, returnType: null, globalsType: null);
    }

    /// The errors, by place; keeps the program for TakeDll and TakePdb when there are none.
    static List<Diagnostic> Emit(CSharpCompilation comp)
    {
        using var pe = new MemoryStream();
        using var pdb = new MemoryStream();
        var result = comp.Emit(pe, pdb, options: new EmitOptions(debugInformationFormat: DebugInformationFormat.PortablePdb));
        _lastDll = result.Success ? pe.ToArray() : Array.Empty<byte>();
        _lastPdb = result.Success ? pdb.ToArray() : Array.Empty<byte>();
        return result.Diagnostics.Where(d => d.Severity == DiagnosticSeverity.Error).OrderBy(d => d.Location.SourceSpan.Start).ToList();
    }

    /// Statements that compile neither as a script nor as a program: true when they were meant as a script, so its errors
    /// are the ones to show. That is when they use what only a script has: a value on the last line, or types before statements.
    static bool MeantAsScript(SyntaxTree regular, List<Diagnostic> errors)
    {
        if (errors.All(d => d.Id == "CS8803")) return false; // only the order is wrong, and that message says so
        return errors.Any(d => d.Id is "CS8803" or "CS0106" or "CS0116")
            || regular.GetRoot().GetLastToken().Kind() is not (SyntaxKind.SemicolonToken or SyntaxKind.CloseBraceToken);
    }

    /// Returns JSON: { ok, mode, ms, diagnostics: [{line,col,id,message}] }. Only errors, by line, at most 100.
    [JSExport]
    public static string Compile(string source)
    {
        var sw = Stopwatch.StartNew();
        bool program = IsProgram(CSharpSyntaxTree.ParseText(source, new CSharpParseOptions(LanguageVersion.Latest)));
        var errors = Emit(Create(source, program));
        // A script does not know everything that the statements of a program may use: `using var`, `args`, extension
        // methods, spans, ref locals. So what fails as a script gets a second chance as a program.
        if (!program && errors.Count > 0)
        {
            var second = Create(source, true);
            var others = Emit(second);
            if (others.Count == 0 || !MeantAsScript(second.SyntaxTrees[0], others)) (program, errors) = (true, others);
        }
        var diags = errors
            .Take(100)
            .Select(d =>
            {
                var span = d.Location.GetLineSpan();
                return new Dictionary<string, object>
                {
                    ["line"] = span.StartLinePosition.Line + 1,
                    ["col"] = span.StartLinePosition.Character + 1,
                    ["id"] = d.Id,
                    ["message"] = d.GetMessage(),
                };
            }).ToList();
        return JsonSerializer.Serialize(new Dictionary<string, object>
        {
            ["ok"] = errors.Count == 0,
            ["mode"] = program ? "program" : "script",
            ["ms"] = sw.Elapsed.TotalMilliseconds,
            ["diagnostics"] = diags,
        }, CtxJson.Default.DictionaryStringObject);
    }

    [JSExport]
    public static byte[] TakeDll() => _lastDll;
    [JSExport]
    public static byte[] TakePdb() => _lastPdb;
}

[System.Text.Json.Serialization.JsonSerializable(typeof(Dictionary<string, object>))]
[System.Text.Json.Serialization.JsonSerializable(typeof(List<Dictionary<string, object>>))]
[System.Text.Json.Serialization.JsonSerializable(typeof(int))]
[System.Text.Json.Serialization.JsonSerializable(typeof(double))]
[System.Text.Json.Serialization.JsonSerializable(typeof(bool))]
[System.Text.Json.Serialization.JsonSerializable(typeof(string))]
internal partial class CtxJson : System.Text.Json.Serialization.JsonSerializerContext { }
