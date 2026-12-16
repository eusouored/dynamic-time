using System;
using System.IO;
using System.IO.Compression;

internal static class FakeAdobeAgent
{
    private static int Main(string[] args)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        if (!File.Exists(Path.Combine(root, ".dynamic-time-test-root"))
            || args.Length != 2 || args[0] != "/install") return 90;
        string payload = Path.GetFullPath(args[1]);
        string uxp = Path.Combine(root, "Adobe", "UXP");
        if (!payload.StartsWith(Path.Combine(uxp, "DynamicTimeBackups") + Path.DirectorySeparatorChar,
                               StringComparison.OrdinalIgnoreCase)) return 92;
        string path = Path.Combine(uxp, "Plugins", "External", "com.dynamic.time_1.0.0");
        Directory.CreateDirectory(path);
        if (File.Exists(Path.Combine(root, ".agent-partial")))
        {
            using (var archive = ZipFile.OpenRead(payload))
            {
                ZipArchiveEntry manifest = archive.GetEntry("manifest.json");
                using (Stream input = manifest.Open())
                using (Stream output = File.Create(Path.Combine(path, "manifest.json")))
                    input.CopyTo(output);
            }
            File.WriteAllText(Path.Combine(root, ".adobe-agent-called"), args[0]);
            return 0;
        }
        ZipFile.ExtractToDirectory(payload, path);
        File.WriteAllText(Path.Combine(root, ".adobe-agent-called"), args[0]);
        return 0;
    }
}
