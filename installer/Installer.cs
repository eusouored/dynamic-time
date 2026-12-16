using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: AssemblyTitle("Instalador do Dynamic Time")]
[assembly: AssemblyDescription("Dynamic Time 1.0.0 responsivo - revisão 2 para Premiere Pro")]
[assembly: AssemblyProduct("Dynamic Time")]
[assembly: AssemblyCompany("Dynamic Time")]
[assembly: AssemblyCopyright("Copyright 2026 Dynamic Time")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.2")]
[assembly: AssemblyInformationalVersion("1.0.0 responsivo - revisão 2")]

internal static class Installer
{
    private const string Title = "Instalar Dynamic Time 1.0.0 responsivo - revisão 2";
    private const string PluginId = "com.dynamic.time";
    private const string PluginVersion = "1.0.0";
    private const string PluginDirectory = "com.dynamic.time_1.0.0";

    [STAThread]
    private static int Main(string[] args)
    {
        bool isolated = args.Length == 2 && args[0] == "--test-root";
        try
        {
            if (!isolated && args.Length != 0)
                throw new InvalidOperationException("Argumentos inválidos.");

            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string agent;
            if (isolated)
            {
                appData = Path.GetFullPath(args[1]);
                RequirePlainDirectory(appData);
                if (!File.Exists(Path.Combine(appData, ".dynamic-time-test-root")))
                    throw new InvalidOperationException("Pasta de teste sem marcador.");
                agent = Path.Combine(appData, "FakeAdobeAgent.exe");
            }
            else
            {
                if (String.IsNullOrEmpty(appData))
                    throw new InvalidOperationException("A pasta AppData do usuário não está disponível.");
                agent = FindAdobeAgent();
                if (MessageBox.Show(
                    "Instalar ou atualizar o painel Dynamic Time no perfil atual?\n\n" +
                    "O histórico fica na pasta de dados do Adobe UXP. Feche o Premiere Pro antes de instalar.",
                    Title, MessageBoxButtons.OKCancel, MessageBoxIcon.Information) != DialogResult.OK)
                    return 0;
                EnsurePremiereClosed();
            }

            using (var mutex = new Mutex(false, @"Local\DynamicTimeResponsiveInstaller"))
            {
                if (!mutex.WaitOne(0))
                    throw new InvalidOperationException("Já existe outra instalação do Dynamic Time em andamento.");
                try
                {
                    string result = Install(appData, agent, isolated);
                    if (!isolated)
                        MessageBox.Show(result, Title, MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return 0;
                }
                finally { mutex.ReleaseMutex(); }
            }
        }
        catch (Exception error)
        {
            if (isolated)
                Console.Error.WriteLine(error.Message);
            else
                MessageBox.Show(error.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static string Install(string appData, string agent, bool isolated)
    {
        string uxp = Path.Combine(appData, "Adobe", "UXP");
        string external = Path.Combine(uxp, "Plugins", "External");
        string target = Path.Combine(external, PluginDirectory);
        if (Directory.Exists(external))
        {
            RequirePlainDirectory(external);
            CheckForDuplicate(external);
        }
        if (Directory.Exists(target))
        {
            RequirePlainDirectory(target);
            ValidateInstalledIdentity(target);
        }

        byte[] package = ReadPayload();
        string backups = Path.Combine(uxp, "DynamicTimeBackups");
        Directory.CreateDirectory(backups);
        RequirePlainDirectory(backups);
        RecoverInterruptedUpdate(backups, external, target);
        string transaction = Path.Combine(backups, "update-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(transaction);
        string stage = Path.Combine(transaction, "stage");
        string old = Path.Combine(transaction, PluginDirectory);
        string ccx = Path.Combine(transaction, "DynamicTime.ccx");
        string pending = Path.Combine(transaction, "update.pending");

        try
        {
            Directory.CreateDirectory(stage);
            ExtractPayload(package, stage);
            if (!isolated) EnsurePremiereClosed();
            if (!Directory.Exists(target))
            {
                if (!File.Exists(agent))
                    throw new InvalidOperationException(
                        "Instale o Adobe Creative Cloud para registrar o painel na primeira instalação.");
                File.WriteAllBytes(ccx, package);
                RunAdobeAgent(agent, ccx, external, target, stage);
                return "Dynamic Time instalado. Abra o Premiere Pro e procure o painel no menu Janela.";
            }

            CheckForDuplicate(external);
            RequirePlainDirectory(target);
            ValidateInstalledIdentity(target);
            if (FilesMatch(stage, target))
                return "O Dynamic Time responsivo já está instalado.";

            ValidateBackupSource(target);
            WriteUpdateMarker(pending);
            Directory.Move(target, old);
            try
            {
                Directory.Move(stage, target);
            }
            catch (Exception installError)
            {
                try { Directory.Move(old, target); }
                catch (Exception restoreError)
                {
                    throw new InvalidOperationException(
                        "A instalação foi interrompida. A cópia anterior continua em:\n" + old, restoreError);
                }
                File.Delete(pending);
                throw new InvalidOperationException(
                    "A atualização não foi concluída. A instalação anterior foi restaurada.", installError);
            }
            File.Delete(pending);
            return "Dynamic Time atualizado. O histórico não foi modificado.\n\n" +
                   "Cópia da instalação anterior:\n" + old;
        }
        finally
        {
            TryCleanup(ccx, stage, transaction);
        }
    }

    private static void RunAdobeAgent(string agent, string ccx, string external, string target, string stage)
    {
        var start = new ProcessStartInfo(agent, "/install \"" + ccx + "\"")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            WorkingDirectory = Path.GetDirectoryName(agent)
        };
        using (Process process = Process.Start(start))
        {
            process.WaitForExit();
            if (process.ExitCode != 0)
                throw new InvalidOperationException("O instalador da Adobe retornou o código " + process.ExitCode + ".");
        }

        for (int i = 0; i < 20 && !FilesMatch(stage, target); i++)
            Thread.Sleep(500);
        if (!FilesMatch(stage, target))
        {
            bool targetExists = Directory.Exists(target);
            throw new InvalidOperationException(targetExists
                ? "O agente da Adobe terminou, mas os arquivos instalados não correspondem ao pacote. A pasta criada ou mantida pela Adobe não foi alterada. Verifique o Creative Cloud antes de tentar novamente."
                : "O agente da Adobe terminou sem criar a pasta do plugin. Nenhum arquivo ativo foi encontrado. Verifique o Creative Cloud antes de tentar novamente.");
        }
        CheckForDuplicate(external);
    }

    private static void CheckForDuplicate(string external)
    {
        bool hasOther = Directory.EnumerateDirectories(external)
            .Select(Path.GetFileName)
            .Any(name => name.StartsWith(PluginId + "_", StringComparison.OrdinalIgnoreCase)
                      && !name.Equals(PluginDirectory, StringComparison.OrdinalIgnoreCase));
        if (hasOther)
            throw new InvalidOperationException(
                "Foi encontrada outra versão do Dynamic Time na pasta de plugins ativos. Nenhuma cópia foi alterada.");
    }

    private static void ValidateInstalledIdentity(string path)
    {
        string json = File.ReadAllText(Path.Combine(path, "manifest.json"));
        var manifest = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
        object id, version;
        if (!manifest.TryGetValue("id", out id) || !Equals(id, PluginId) ||
            !manifest.TryGetValue("version", out version) || !Equals(version, PluginVersion))
            throw new InvalidOperationException("A pasta de destino pertence a outra instalação.");
    }

    private static void RequirePlainDirectory(string directory)
    {
        if ((File.GetAttributes(directory) & FileAttributes.ReparsePoint) != 0)
            throw new InvalidOperationException("A pasta de instalação é um ponto de redirecionamento.");
    }

    private static void EnsurePremiereClosed()
    {
        Process[] processes = Process.GetProcessesByName("Adobe Premiere Pro");
        try
        {
            if (processes.Length > 0)
                throw new InvalidOperationException(
                    "O Premiere Pro está aberto. Pause a contagem, feche o Premiere quando for conveniente e execute novamente.");
        }
        finally
        {
            foreach (Process process in processes) process.Dispose();
        }
    }

    private static string FindAdobeAgent()
    {
        string suffix = Path.Combine("Adobe", "Adobe Desktop Common", "RemoteComponents", "UPI",
                                     "UnifiedPluginInstallerAgent", "UnifiedPluginInstallerAgent.exe");
        foreach (var folder in new[] { Environment.SpecialFolder.CommonProgramFiles,
                                      Environment.SpecialFolder.CommonProgramFilesX86 })
        {
            string common = Environment.GetFolderPath(folder);
            if (String.IsNullOrEmpty(common)) continue;
            string path = Path.Combine(common, suffix);
            if (File.Exists(path)) return path;
        }
        return "";
    }

    private static byte[] ReadPayload()
    {
        using (Stream resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("DynamicTime.ccx"))
        using (var bytes = new MemoryStream())
        using (var sha = SHA256.Create())
        {
            resource.CopyTo(bytes);
            byte[] package = bytes.ToArray();
            string hash = BitConverter.ToString(sha.ComputeHash(package)).Replace("-", "");
            if (!hash.Equals(PayloadInfo.Sha256, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("A integridade do pacote do plugin não pôde ser confirmada.");
            return package;
        }
    }

    private static void ExtractPayload(byte[] package, string stage)
    {
        using (var zip = new ZipArchive(new MemoryStream(package)))
        {
            var files = new HashSet<string>(PayloadInfo.Names, StringComparer.Ordinal);
            foreach (ZipArchiveEntry entry in zip.Entries)
            {
                if (!files.Remove(entry.FullName))
                    throw new InvalidDataException("O pacote contém um arquivo inesperado.");
                string path = Path.Combine(stage, entry.FullName.Replace('/', Path.DirectorySeparatorChar));
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                using (Stream input = entry.Open())
                using (Stream output = new FileStream(path, FileMode.CreateNew))
                    input.CopyTo(output);
            }
            if (files.Count != 0)
                throw new InvalidDataException("Há arquivos ausentes no pacote do plugin.");
        }
    }

    private static void WriteUpdateMarker(string marker)
    {
        using (var stream = new FileStream(marker, FileMode.CreateNew, FileAccess.Write, FileShare.None))
        using (var writer = new StreamWriter(stream))
        {
            writer.WriteLine(PluginId);
            writer.WriteLine(PluginDirectory);
            writer.Flush();
            stream.Flush(true);
        }
    }

    private static void RecoverInterruptedUpdate(string backups, string external, string target)
    {
        if (!Directory.Exists(backups)) return;
        RequirePlainDirectory(backups);
        foreach (string transaction in Directory.EnumerateDirectories(backups, "update-*"))
        {
            RequirePlainDirectory(transaction);
            string marker = Path.Combine(transaction, "update.pending");
            if (!File.Exists(marker)) continue;
            string[] contents = File.ReadAllLines(marker);
            if (contents.Length != 2 || contents[0] != PluginId || contents[1] != PluginDirectory)
                throw new InvalidDataException("O marcador de atualização não pôde ser validado. Nenhum arquivo foi movido.");
            string old = Path.Combine(transaction, PluginDirectory);
            bool hasOld = Directory.Exists(old);
            bool hasTarget = Directory.Exists(target);
            if (hasOld && !hasTarget)
            {
                RequirePlainDirectory(old);
                ValidateBackupSource(old);
                Directory.CreateDirectory(external);
                RequirePlainDirectory(external);
                Directory.Move(old, target);
                File.Delete(marker);
                throw new InvalidOperationException("Uma atualização interrompida foi recuperada. Execute novamente para aplicar a revisão.");
            }
            if (hasOld && hasTarget)
            {
                RequirePlainDirectory(target);
                ValidateInstalledIdentity(target);
                ValidatePayloadShape(target);
                File.Delete(marker);
                continue;
            }
            if (!hasOld && hasTarget)
            {
                RequirePlainDirectory(target);
                ValidateInstalledIdentity(target);
                ValidatePayloadShape(target);
                File.Delete(marker);
                continue;
            }
            throw new InvalidDataException("A atualização anterior está incompleta. A cópia de recuperação não foi encontrada.");
        }
    }

    private static void ValidateBackupSource(string path)
    {
        RequirePlainDirectory(path);
        ValidateInstalledIdentity(path);
        ValidatePayloadShape(path);
    }

    private static void ValidatePayloadShape(string path)
    {
        var expected = new HashSet<string>(PayloadInfo.Names, StringComparer.OrdinalIgnoreCase);
        RequirePlainDirectory(path);
        string assets = Path.Combine(path, "assets");
        string icons = Path.Combine(path, "icons");
        if (Directory.Exists(assets)) RequirePlainDirectory(assets);
        if (Directory.Exists(icons)) RequirePlainDirectory(icons);
        if (!File.Exists(Path.Combine(assets, "hourglass.svg")))
            expected.Remove("assets/hourglass.svg");
        foreach (string file in Directory.EnumerateFiles(path, "*", SearchOption.TopDirectoryOnly))
            RemoveExpectedFile(path, file, expected);
        foreach (string directory in new[] { assets, icons })
        {
            if (!Directory.Exists(directory)) continue;
            foreach (string file in Directory.EnumerateFiles(directory, "*", SearchOption.TopDirectoryOnly))
                RemoveExpectedFile(path, file, expected);
        }
        if (expected.Count != 0)
            throw new InvalidDataException("A cópia de recuperação está incompleta.");
        foreach (string relative in PayloadInfo.Names)
        {
            if (relative == "assets/hourglass.svg" && !File.Exists(Path.Combine(path, relative))) continue;
            string entry = Path.Combine(path, relative);
            if (!File.Exists(entry) || (File.GetAttributes(entry) & FileAttributes.ReparsePoint) != 0)
                throw new InvalidDataException("A cópia de recuperação não contém um payload completo e regular.");
        }
    }

    private static void RemoveExpectedFile(string root, string file, HashSet<string> expected)
    {
        if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0)
            throw new InvalidDataException("A cópia de recuperação contém um ponto de redirecionamento.");
        string relative = file.Substring(root.Length + 1).Replace(Path.DirectorySeparatorChar, '/');
        if (!expected.Remove(relative))
            throw new InvalidDataException("A cópia de recuperação contém arquivos inesperados.");
    }

    private static bool FilesMatch(string expected, string actual)
    {
        foreach (string relative in PayloadInfo.Names)
        {
            string path = Path.Combine(actual, relative);
            if (!File.Exists(path) ||
                !File.ReadAllBytes(path).SequenceEqual(File.ReadAllBytes(Path.Combine(expected, relative))))
                return false;
        }
        return true;
    }

    private static void TryCleanup(string ccx, string stage, string transaction)
    {
        try
        {
            if (File.Exists(ccx)) File.Delete(ccx);
            if (Directory.Exists(stage)) Directory.Delete(stage, true);
            if (!Directory.EnumerateFileSystemEntries(transaction).Any()) Directory.Delete(transaction);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
