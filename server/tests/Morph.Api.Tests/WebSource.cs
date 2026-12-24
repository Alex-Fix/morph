using System.Text.RegularExpressions;

namespace Morph.Api.Tests;

/// <summary>Reads the fixed lists of words in the web app's source, to compare them with the copies on the server.</summary>
internal static partial class WebSource
{
    /// <summary>
    /// The items of each upper-case <c>const NAME = ['a', 'b']</c> (or <c>new Set([...])</c>) in the file, by name.
    /// A spread of another list is an item with its dots ("...NAME").
    /// </summary>
    public static Dictionary<string, string[]> Lists(string path)
    {
        var source = LineCommentRx().Replace(File.ReadAllText(Path.Combine(RepositoryRoot(path), path)), "");
        return ListRx().Matches(source).ToDictionary(
            m => m.Groups["name"].Value,
            m => ItemRx().Matches(m.Groups["items"].Value).Select(i => i.Value.Trim('\'')).ToArray());
    }

    /// <summary>
    /// Fails unless the file has exactly the expected lists, KNOWN is made of all the others (a new spread would be
    /// missed otherwise), and all their words together are the ones that the server knows.
    /// </summary>
    public static void AssertSameWords(string path, IReadOnlySet<string> server, params string[] parts)
    {
        var lists = Lists(path);
        Assert.Equal(parts.Append("KNOWN").Order(StringComparer.Ordinal), lists.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(parts.Select(p => $"...{p}").Order(StringComparer.Ordinal), lists["KNOWN"].Where(IsSpread).Order(StringComparer.Ordinal));

        var web = lists.Values.SelectMany(items => items).Where(i => !IsSpread(i)).ToHashSet();
        Assert.True(web.SetEquals(server),
            $"{path} and the list on the server differ. Only in the web app: [{string.Join(", ", web.Except(server))}]. " +
            $"Only on the server: [{string.Join(", ", server.Except(web))}].");
    }

    private static bool IsSpread(string item) => item.StartsWith("...", StringComparison.Ordinal);

    private static string RepositoryRoot(string path)
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
            if (File.Exists(Path.Combine(dir.FullName, path))) return dir.FullName;
        throw new FileNotFoundException($"{path} was not found above {AppContext.BaseDirectory}");
    }

    [GeneratedRegex(@"^\s*//.*$", RegexOptions.Multiline)] private static partial Regex LineCommentRx();
    [GeneratedRegex(@"\bconst (?<name>[A-Z_]+)\b[^=;]*=\s*(?:new Set\()?\[(?<items>[^\]]*)\]")] private static partial Regex ListRx();
    [GeneratedRegex(@"'[^']+'|\.\.\.\w+")] private static partial Regex ItemRx();
}
