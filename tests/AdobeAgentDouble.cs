using System;
using System.IO;
using System.IO.Compression;

// Runs only from a marker-protected temporary profile created by installer_test.py.
static class AdobeAgentDouble
{
    static int Main(string[] args)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        if (!File.Exists(Path.Combine(root, ".dynamic-time-test-root")) ||
            args.Length != 2 || args[0] != "/install") return 91;

        string uxp = Path.Combine(root, "Adobe", "UXP");
        string package = Path.GetFullPath(args[1]);
        string backupRoot = Path.Combine(uxp, "DynamicTimeBackups") + Path.DirectorySeparatorChar;
        if (!package.StartsWith(backupRoot, StringComparison.OrdinalIgnoreCase)) return 92;
        string external = Path.Combine(uxp, "Plugins", "External");
        string target = Path.Combine(external, "com.dynamic.time_1.0.5");
        string previous = Path.Combine(external, "com.dynamic.time_1.0.4");
        File.AppendAllText(Path.Combine(root, ".agent-calls"), "/install\n");

        if (File.Exists(Path.Combine(root, ".fail-with-partial")))
        {
            Directory.CreateDirectory(target);
            File.WriteAllText(Path.Combine(target, "manifest.json"), "partial synthetic write");
            if (Directory.Exists(previous))
                Directory.Move(previous, Path.Combine(root, "agent-removed-previous"));
            return 51;
        }

        Directory.CreateDirectory(target);
        ZipFile.ExtractToDirectory(package, target);
        string registry = Path.Combine(uxp, "PluginsInfo", "v1");
        Directory.CreateDirectory(registry);
        File.WriteAllText(Path.Combine(registry, "premierepro.json"),
            "{\"plugins\":[{\"pluginId\":\"com.dynamic.time\",\"versionString\":\"1.0.5\"}]}");
        return 0;
    }
}
