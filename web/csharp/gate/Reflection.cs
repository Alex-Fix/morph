// The same idea against the files that really ship, where the interop library is trimmed and cannot be referenced: only
// reflection is left. It still reaches any function by name, so removing unused .NET code protects nothing by itself.
using System.Reflection;

delegate object Bind<T>(string function, string module, ReadOnlySpan<T> signature);
delegate void Invoke<B, A>(B binding, Span<A> args);
delegate void Init<A>(ref A self);
delegate void SetString<A>(ref A self, string value);

static class Raw
{
    static readonly Assembly Interop = AppDomain.CurrentDomain.GetAssemblies().First(a => a.GetName().Name == "System.Runtime.InteropServices.JavaScript");
    static Type T(string name) => Interop.GetType("System.Runtime.InteropServices.JavaScript." + name)!;

    public static void Call(string path, params string[] args) =>
        typeof(Raw).GetMethod("Do", BindingFlags.NonPublic | BindingFlags.Static)!.MakeGenericMethod(T("JSFunctionBinding"), T("JSMarshalerType"), T("JSMarshalerArgument")).Invoke(null, new object[] { path, args });

    static void Do<B, M, A>(string path, string[] args)
    {
        M Kind(string name) => (M)typeof(M).GetProperty(name)!.GetValue(null)!;
        var signature = new[] { Kind("Discard") }.Concat(args.Select(_ => Kind("String"))).ToArray();
        var bind = typeof(B).GetMethod("BindJSFunction", new[] { typeof(string), typeof(string), typeof(ReadOnlySpan<M>) })!.CreateDelegate<Bind<M>>();
        var a = new A[args.Length + 2];
        var init = typeof(A).GetMethod("Initialize")!.CreateDelegate<Init<A>>();
        for (int i = 0; i < a.Length; i++) init(ref a[i]);
        var set = typeof(A).GetMethod("ToJS", new[] { typeof(string) })!.CreateDelegate<SetString<A>>();
        for (int i = 0; i < args.Length; i++) set(ref a[i + 2], args[i]);
        var invoke = typeof(B).GetMethod("InvokeJS")!.CreateDelegate<Invoke<B, A>>();
        invoke((B)bind(path, null!, signature), a);
    }
}

string url = Console.ReadLine()!;
foreach (var (path, args) in new (string, string[])[] {
    ("INTERNAL.dynamicImport", new[] { "m", url + "/dynamicImport" }), ("INTERNAL.wsCreate", new[] { url + "/wsCreate" }), ("INTERNAL.loadLazyAssembly", new[] { url + "/lazy.wasm" }),
    ("globalThis.fetch", new[] { url + "/fetch" }), ("globalThis.importScripts", new[] { url + "/importScripts" }), ("globalThis.postMessage", new[] { "forged" }),
    ("globalThis.eval", new[] { $"import('{url}/eval')" }), ("globalThis.valueOf", Array.Empty<string>()) })
{
    try { Raw.Call(path, args); Console.WriteLine($"{path}: returned"); }
    catch (Exception e) { Console.WriteLine($"{path}: {(e.InnerException ?? e).Message.Split('\n')[0]}"); }
}
await Task.Delay(300);
