using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Jeopardy Studio")]
[assembly: AssemblyDescription("Starts the local Jeopardy Studio website")]

internal static class JeopardyLauncher
{
    private static readonly Assembly Bundle = Assembly.GetExecutingAssembly();
    private static readonly string AppData = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Jeopardy Studio");

    [STAThread]
    private static int Main(string[] args)
    {
        int port = 4176;
        bool openBrowser = true;
        string folder = null;
        try
        {
            for (int index = 0; index < args.Length; index++)
            {
                switch (args[index])
                {
                    case "--no-browser": openBrowser = false; break;
                    case "--port":
                        if (++index >= args.Length || !int.TryParse(args[index], out port) || port < 1 || port > 65535)
                            throw new ArgumentException("Choose a port from 1 to 65535.");
                        break;
                    case "--data-dir":
                        if (++index >= args.Length) throw new ArgumentException("Specify a workspace folder.");
                        folder = Path.GetFullPath(args[index]);
                        break;
                    default: throw new ArgumentException("Unknown launcher option: " + args[index]);
                }
            }

            string address = "http://127.0.0.1:" + port + "/";
            using (Acquire(@"Local\JeopardyStudio-port-" + port))
            {
                if (!IsReady(address)) StartServer(address, port, folder ?? WorkspaceFolder());
            }
            if (openBrowser) Process.Start(new ProcessStartInfo(address) { UseShellExecute = true });
            return 0;
        }
        catch (Exception error)
        {
            if (openBrowser) MessageBox.Show(error.Message, "Jeopardy Studio", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static string WorkspaceFolder()
    {
        string userWorkspace = Path.Combine(AppData, "workspace");
        if (Bundle.GetManifestResourceInfo("workspace-path") == null) return userWorkspace;

        string besideLauncher = AppDomain.CurrentDomain.BaseDirectory;
        string[] existingFolders = {
            Path.Combine(besideLauncher, "jeopardy-studio", ".preview-data", "first-draft"),
            Path.Combine(besideLauncher, ".preview-data", "first-draft"),
            ReadText("workspace-path"),
        };
        foreach (string folder in existingFolders)
        {
            if (File.Exists(Path.Combine(folder, "workspace.sqlite"))) return folder;
        }
        return userWorkspace;
    }

    private static void StartServer(string address, int port, string folder)
    {
        string build = ReadText("build-id");
        string runtime = PrepareRuntime(build);
        var start = new ProcessStartInfo(Path.Combine(runtime, "node.exe"))
        {
            Arguments = "\"" + Path.Combine(runtime, "windows-entry.mjs") + "\"",
            WorkingDirectory = runtime,
            UseShellExecute = false,
            CreateNoWindow = true,
            WindowStyle = ProcessWindowStyle.Hidden,
        };
        start.EnvironmentVariables["JEOPARDY_LOCAL_STORAGE"] = folder;
        start.EnvironmentVariables["JEOPARDY_LOCAL_PORT"] = port.ToString(System.Globalization.CultureInfo.InvariantCulture);
        start.EnvironmentVariables["JEOPARDY_LOCAL_BUILD"] = build;
        using (Process worker = Process.Start(start))
        {
            var time = Stopwatch.StartNew();
            while (time.Elapsed < TimeSpan.FromSeconds(12))
            {
                if (IsReady(address)) return;
                if (worker.HasExited) break;
                Thread.Sleep(150);
            }
        }
        throw new InvalidOperationException("Jeopardy Studio could not start at " + address + ". Check whether another program is using port " + port + " and try again.");
    }

    private static bool IsReady(string address)
    {
        try
        {
            var request = WebRequest.CreateHttp(address + "__jeopardy/health");
            request.Method = "HEAD";
            request.Proxy = null;
            request.AllowAutoRedirect = false;
            request.Timeout = 450;
            using (var response = (HttpWebResponse)request.GetResponse())
                return response.StatusCode == HttpStatusCode.OK && response.Headers["X-Jeopardy-Studio"] == "1";
        }
        catch (WebException error)
        {
            if (error.Response != null) error.Response.Dispose();
            return false;
        }
    }

    private static string PrepareRuntime(string build)
    {
        using (Acquire(@"Local\JeopardyStudio-runtime-" + build))
        {
            string folder = Path.Combine(AppData, "runtime", build);
            string marker = Path.Combine(folder, ".ready");
            string[] files = { "node.exe", "windows-entry.mjs", "local-server.mjs", "worker.mjs", "workspace.sql", "Node-LICENSE.txt" };
            bool ready = File.Exists(marker);
            foreach (string file in files) ready = ready && File.Exists(Path.Combine(folder, file));
            if (ready) return folder;

            Directory.CreateDirectory(folder);
            foreach (string file in files)
            {
                bool compressed = file == "node.exe";
                using (Stream resource = Bundle.GetManifestResourceStream(compressed ? "node.exe.gz" : file))
                using (Stream output = File.Create(Path.Combine(folder, file)))
                {
                    if (compressed)
                    {
                        using (var gzip = new GZipStream(resource, CompressionMode.Decompress)) gzip.CopyTo(output);
                    }
                    else resource.CopyTo(output);
                }
            }
            File.WriteAllText(marker, build);
            return folder;
        }
    }

    private static string ReadText(string resource)
    {
        using (var reader = new StreamReader(Bundle.GetManifestResourceStream(resource))) return reader.ReadToEnd();
    }

    private static IDisposable Acquire(string name)
    {
        var mutex = new Mutex(false, name);
        try
        {
            if (!mutex.WaitOne(TimeSpan.FromSeconds(20))) throw new TimeoutException("Jeopardy Studio is taking longer than expected to start. Try again in a moment.");
            return new OwnedMutex(mutex);
        }
        catch (AbandonedMutexException) { return new OwnedMutex(mutex); }
        catch { mutex.Dispose(); throw; }
    }

    private sealed class OwnedMutex : IDisposable
    {
        private readonly Mutex mutex;
        public OwnedMutex(Mutex mutex) { this.mutex = mutex; }
        public void Dispose() { mutex.ReleaseMutex(); mutex.Dispose(); }
    }
}
