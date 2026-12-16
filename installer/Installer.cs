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
[assembly: AssemblyDescription("Dynamic Time 1.0.1 para Premiere Pro")]
[assembly: AssemblyProduct("Dynamic Time")]
[assembly: AssemblyCompany("Dynamic Time")]
[assembly: AssemblyCopyright("Copyright 2026 Dynamic Time")]
[assembly: AssemblyVersion("1.0.1.0")]
[assembly: AssemblyFileVersion("1.0.1.0")]
[assembly: AssemblyInformationalVersion("1.0.1")]

internal static class Installer
{
    internal const string Title = "Instalar Dynamic Time 1.0.1";
    private const string PluginId = "com.dynamic.time";
    internal const string PluginVersion = "1.0.1";
    private const string PreviousVersion = "1.0.0";
    private const string PluginDirectory = PluginId + "_" + PluginVersion;
    private const string PreviousDirectory = PluginId + "_" + PreviousVersion;

    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Length != 0)
        {
            if (args.Length != 2 || args[0] != "--test-root") return 2;
            try
            {
                string testRoot = Path.GetFullPath(args[1]);
                RequirePlainDirectory(testRoot);
                if (!File.Exists(Path.Combine(testRoot, ".dynamic-time-test-root")))
                    throw new InvalidOperationException("Pasta de teste sem marcador.");
                Console.WriteLine(InstallWithLock(testRoot, true));
                return 0;
            }
            catch (Exception error)
            {
                Console.Error.WriteLine(error.Message);
                return 1;
            }
        }

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var wizard = new Wizard(() => InstallWithLock(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), false)))
            Application.Run(wizard);
        return 0;
    }

    private static string InstallWithLock(string appData, bool isolated)
    {
        if (String.IsNullOrEmpty(appData))
            throw new InvalidOperationException("A pasta AppData do usuário não está disponível.");
        if (!isolated) EnsurePremiereClosed();
        string agent = isolated ? Path.Combine(appData, "FakeAdobeAgent.exe") : FindAdobeAgent();
        using (var mutex = new Mutex(false, @"Local\DynamicTimeResponsiveInstaller"))
        {
            bool ownsMutex;
            try { ownsMutex = mutex.WaitOne(0); }
            catch (AbandonedMutexException) { ownsMutex = true; }
            if (!ownsMutex)
                throw new InvalidOperationException("Já existe outra instalação do Dynamic Time em andamento.");
            try { return Install(appData, agent, isolated); }
            finally { mutex.ReleaseMutex(); }
        }
    }

    private static string Install(string appData, string agent, bool isolated)
    {
        string uxp = Path.Combine(appData, "Adobe", "UXP");
        string external = Path.Combine(uxp, "Plugins", "External");
        string target = Path.Combine(external, PluginDirectory);
        string previous = Path.Combine(external, PreviousDirectory);
        foreach (string directory in new[] { appData, Path.Combine(appData, "Adobe"), uxp,
                                              Path.Combine(uxp, "Plugins"), external })
            if (Directory.Exists(directory)) RequirePlainDirectory(directory);

        if (Directory.Exists(external)) CheckForDuplicate(external, true);
        bool hasTarget = Directory.Exists(target);
        bool hasPrevious = Directory.Exists(previous);
        if (hasTarget && hasPrevious)
            throw new InvalidOperationException("Há duas versões ativas do Dynamic Time. Nenhuma pasta foi alterada.");
        if (hasTarget)
        {
            RequirePlainDirectory(target);
            ValidateInstalledIdentity(target, PluginVersion);
        }
        if (hasPrevious)
        {
            RequirePlainDirectory(previous);
            ValidateInstalledIdentity(previous, PreviousVersion);
        }
        if (!hasTarget && !File.Exists(agent))
            throw new InvalidOperationException("Instale ou abra o Adobe Creative Cloud para registrar o painel e tente novamente.");

        byte[] package = ReadPayload();
        string backups = Path.Combine(uxp, "DynamicTimeBackups");
        Directory.CreateDirectory(backups);
        RequirePlainDirectory(backups);
        string transaction = Path.Combine(backups, "update-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(transaction);
        string stage = Path.Combine(transaction, "stage");
        string ccx = Path.Combine(transaction, "DynamicTime.ccx");

        try
        {
            Directory.CreateDirectory(stage);
            ExtractPayload(package, stage);
            if (!isolated) EnsurePremiereClosed();

            if (hasTarget)
            {
                if (FilesMatch(stage, target))
                    return "O Dynamic Time 1.0.1 já está instalado.";
                ReplaceFiles(target, stage, Path.Combine(transaction, PluginDirectory));
                return "Os arquivos do Dynamic Time 1.0.1 foram reparados. O histórico foi preservado.";
            }

            string savedPrevious = Path.Combine(transaction, PreviousDirectory);
            if (hasPrevious) CopyPluginDirectory(previous, savedPrevious);
            File.WriteAllBytes(ccx, package);

            try
            {
                RunAdobeAgent(agent, ccx, target, stage);
                RequirePlainDirectory(target);
                ValidateInstalledIdentity(target, PluginVersion);
                if (hasPrevious && Directory.Exists(previous))
                {
                    RequirePlainDirectory(previous);
                    ValidateInstalledIdentity(previous, PreviousVersion);
                    Directory.Move(previous, Path.Combine(transaction, "copia-anterior-retirada"));
                }
                CheckForDuplicate(external, false);
            }
            catch (Exception error)
            {
                try
                {
                    if (Directory.Exists(target))
                    {
                        RequirePlainDirectory(target);
                        Directory.Move(target, Path.Combine(transaction, "instalacao-incompleta"));
                    }
                    if (hasPrevious)
                    {
                        if (Directory.Exists(previous))
                        {
                            RequirePlainDirectory(previous);
                            Directory.Move(previous, Path.Combine(transaction, "estado-apos-agente"));
                        }
                        Directory.Move(savedPrevious, previous);
                    }
                }
                catch (Exception recoveryError)
                {
                    throw new InvalidOperationException(
                        "Falha ao recuperar os arquivos automaticamente. Pasta de recuperação:\n" +
                        transaction + "\n\n" + recoveryError.Message, error);
                }
                string recovery = hasPrevious ? "\nOs arquivos da versão 1.0.0 foram restaurados." : "";
                throw new InvalidOperationException(error.Message + recovery, error);
            }

            return hasPrevious
                ? "Dynamic Time atualizado para 1.0.1. O histórico foi preservado.\nCópia anterior: " + savedPrevious
                : "Dynamic Time 1.0.1 instalado.";
        }
        finally { TryCleanup(ccx, stage, transaction); }
    }

    private static void ReplaceFiles(string target, string stage, string backup)
    {
        Directory.Move(target, backup);
        try { Directory.Move(stage, target); }
        catch
        {
            try { Directory.Move(backup, target); }
            catch (Exception error)
            {
                throw new InvalidOperationException("A cópia anterior pode ser recuperada em:\n" + backup, error);
            }
            throw;
        }
    }

    private static void CopyPluginDirectory(string source, string destination)
    {
        RequirePlainDirectory(source);
        Directory.CreateDirectory(destination);
        foreach (string file in Directory.EnumerateFiles(source))
        {
            if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0)
                throw new InvalidOperationException("A instalação anterior contém um arquivo redirecionado.");
            File.Copy(file, Path.Combine(destination, Path.GetFileName(file)));
        }
        foreach (string directory in Directory.EnumerateDirectories(source))
            CopyPluginDirectory(directory, Path.Combine(destination, Path.GetFileName(directory)));
    }

    private static void RunAdobeAgent(string agent, string ccx, string target, string stage)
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
            throw new InvalidOperationException(
                "O agente da Adobe não confirmou os arquivos instalados. Verifique o Creative Cloud.");
    }

    private static void CheckForDuplicate(string external, bool allowPrevious)
    {
        bool hasOther = Directory.EnumerateDirectories(external)
            .Select(Path.GetFileName)
            .Any(name => name.StartsWith(PluginId + "_", StringComparison.OrdinalIgnoreCase)
                      && !name.Equals(PluginDirectory, StringComparison.OrdinalIgnoreCase)
                      && !(allowPrevious && name.Equals(PreviousDirectory, StringComparison.OrdinalIgnoreCase)));
        if (hasOther)
            throw new InvalidOperationException(
                "Foi encontrada outra versão do Dynamic Time na pasta de plugins ativos. Nenhuma cópia foi alterada.");
    }

    private static void ValidateInstalledIdentity(string path, string expectedVersion)
    {
        string json = File.ReadAllText(Path.Combine(path, "manifest.json"));
        var manifest = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
        object id, version;
        if (!manifest.TryGetValue("id", out id) || !Equals(id, PluginId) ||
            !manifest.TryGetValue("version", out version) || !Equals(version, expectedVersion))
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
                    "O Premiere Pro está aberto. Pause a contagem, feche o Premiere e clique em Tentar novamente.");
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
