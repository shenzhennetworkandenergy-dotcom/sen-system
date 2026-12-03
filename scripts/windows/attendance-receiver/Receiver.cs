using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.ServiceProcess;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed class ReceiverSettings
{
    internal static readonly string Root = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "SEN Attendance Receiver");
    internal static readonly string ConfigPath = Path.Combine(Root, "settings.json");
    internal static readonly Uri Sen = new Uri("https://www.sen.com.bd");
    internal static readonly string[] Zones = { "Asia/Dhaka", "Asia/Riyadh", "Asia/Shanghai" };
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

    public string ReceiverIp { get; set; }
    public string TerminalIp { get; set; }
    public int Port { get; set; }
    public string TimeZone { get; set; }
    public string Proxy { get; set; }
    public string ProtectedKey { get; set; }
    public string ServerOrigin { get; set; }

    internal bool UsesCurrentServer()
    {
        return String.Equals(ServerOrigin, Sen.GetLeftPart(UriPartial.Authority), StringComparison.Ordinal);
    }

    internal static string[] LocalAddresses()
    {
        return NetworkInterface.GetAllNetworkInterfaces()
            .Where(adapter => adapter.OperationalStatus == OperationalStatus.Up)
            .SelectMany(adapter => adapter.GetIPProperties().UnicastAddresses)
            .Select(address => address.Address.ToString())
            .Where(IsLocalIpv4).Distinct().ToArray();
    }

    internal static bool IsLocalIpv4(string text)
    {
        IPAddress address;
        return IPAddress.TryParse(text, out address)
            && address.AddressFamily == AddressFamily.InterNetwork
            && address.ToString() == text
            && address.GetAddressBytes()[0] > 0
            && address.GetAddressBytes()[0] < 224
            && !IPAddress.IsLoopback(address);
    }

    internal static bool ValidKey(string key)
    {
        return Regex.IsMatch(key ?? "", @"\Asen_hr_[a-f0-9]{48}\z");
    }

    internal void Validate()
    {
        if (!IsLocalIpv4(ReceiverIp) || !IsLocalIpv4(TerminalIp) || ReceiverIp == TerminalIp)
            throw new ArgumentException("Choose the PC's local IPv4 address and enter the terminal's different IPv4 address.");
        if (Port < 1024 || Port > 65535)
            throw new ArgumentException("The port must be between 1024 and 65535.");
        if (!Zones.Contains(TimeZone))
            throw new ArgumentException("Choose the time zone used by the terminal's clock.");
        Uri proxy;
        if (!String.IsNullOrEmpty(Proxy) && (!Uri.TryCreate(Proxy, UriKind.Absolute, out proxy)
            || (proxy.Scheme != "http" && proxy.Scheme != "https") || proxy.UserInfo.Length != 0
            || proxy.AbsolutePath != "/" || proxy.Query.Length != 0 || proxy.Fragment.Length != 0))
            throw new ArgumentException("Enter a proxy URL such as http://127.0.0.1:7890, without a username or password.");
    }

    internal static string Protect(string key)
    {
        return Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(key), null, DataProtectionScope.LocalMachine));
    }

    internal string GetKey()
    {
        return Encoding.UTF8.GetString(ProtectedData.Unprotect(
            Convert.FromBase64String(ProtectedKey), null, DataProtectionScope.LocalMachine));
    }

    internal string QueuePath()
    {
        using (SHA256 hash = SHA256.Create())
        {
            string id = BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(ServerOrigin + "\n" + GetKey() + "\n" + TimeZone)))
                .Replace("-", "").ToLowerInvariant();
            return Path.Combine(Root, "profiles", id, "pending");
        }
    }

    internal static void SecureRoot()
    {
        var access = new DirectorySecurity();
        access.SetAccessRuleProtection(true, false);
        var administrators = new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null);
        var system = new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null);
        access.SetOwner(administrators);
        foreach (WellKnownSidType type in new[]{ WellKnownSidType.BuiltinAdministratorsSid, WellKnownSidType.LocalSystemSid, WellKnownSidType.LocalServiceSid })
        {
            access.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(type, null),
                FileSystemRights.FullControl, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
                PropagationFlags.None, AccessControlType.Allow));
        }
        if (Directory.Exists(Root))
        {
            var owner = Directory.GetAccessControl(Root, AccessControlSections.Owner).GetOwner(typeof(SecurityIdentifier));
            if ((File.GetAttributes(Root) & FileAttributes.ReparsePoint) != 0 ||
                (!administrators.Equals(owner) && !system.Equals(owner)))
                throw new IOException("The receiver data folder is not owned by Windows administrators.");
        }
        Directory.CreateDirectory(Root, access);
        Directory.SetAccessControl(Root, access);
    }

    internal static ReceiverSettings Load()
    {
        return File.Exists(ConfigPath) ? Json.Deserialize<ReceiverSettings>(File.ReadAllText(ConfigPath)) : null;
    }

    internal void Save()
    {
        string draft = Path.Combine(Root, Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            using (var stream = new FileStream(draft, FileMode.CreateNew, FileAccess.Write))
            {
                byte[] bytes = Encoding.UTF8.GetBytes(Json.Serialize(this));
                stream.Write(bytes, 0, bytes.Length);
                stream.Flush(true);
            }
            if (File.Exists(ConfigPath))
                File.Replace(draft, ConfigPath, null);
            else
                File.Move(draft, ConfigPath);
        }
        finally
        {
            if (File.Exists(draft)) File.Delete(draft);
        }
    }
}

internal sealed class AttendanceService : ServiceBase
{
    internal const string Id = "SENAttendanceReceiver";
    internal const string FirewallRule = "SEN Attendance Receiver";
    internal static readonly string InstallDirectory = AppDomain.CurrentDomain.BaseDirectory;
    private readonly object sync = new object();
    private static readonly object logSync = new object();
    private System.Threading.Timer timer;
    private ReceiverSettings settings;
    private Process receiver;
    private Process sender;

    internal AttendanceService()
    {
        ServiceName = Id;
        CanShutdown = true;
        AutoLog = false;
    }

    protected override void OnStart(string[] args)
    {
        settings = ReceiverSettings.Load();
        if (settings == null) return;
        if (!settings.UsesCurrentServer())
        {
            Log("service", "Open SEN Attendance Receiver and save a device key from www.sen.com.bd.");
            return;
        }
        settings.Validate();
        Directory.CreateDirectory(settings.QueuePath());
        timer = new System.Threading.Timer(KeepRunning, null, 0, 5000);
    }

    private void KeepRunning(object unused)
    {
        lock (sync)
        {
            if (timer == null) return;
            try
            {
                if (receiver == null || receiver.HasExited)
                {
                    if (receiver != null) receiver.Dispose();
                    receiver = StartWorker("receiver", new [] {
                        settings.ReceiverIp, settings.TerminalIp, settings.QueuePath(), settings.Port.ToString()
                    });
                }
                if (sender == null || sender.HasExited)
                {
                    if (sender != null) sender.Dispose();
                    sender = StartWorker("send", new [] {
                        settings.QueuePath(), "--watch", settings.TimeZone, ReceiverSettings.Sen.GetLeftPart(UriPartial.Authority)
                    });
                }
            }
            catch (Exception error)
            {
                Log("service", "Gateway needs a restart: " + error.GetType().Name);
            }
        }
    }

    private Process StartWorker(string role, string[] args)
    {
        var start = new ProcessStartInfo(Path.Combine(InstallDirectory, "runtime", "node.exe"));
        var arguments = new[] {"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", Path.Combine(InstallDirectory, "scripts", "facepro2-adms-" + role + ".mjs")}.Concat(args);
        start.Arguments = Program.Arguments(arguments);
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardOutput = true;
        start.RedirectStandardError = true;
        start.WorkingDirectory = InstallDirectory;
        foreach (string name in new[] { "NODE_OPTIONS", "NODE_PATH", "NODE_EXTRA_CA_CERTS", "NODE_TLS_REJECT_UNAUTHORIZED" })
            start.EnvironmentVariables.Remove(name);
        if (role == "send")
        {
            foreach (string name in new[] { "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY" })
                start.EnvironmentVariables.Remove(name);
            start.EnvironmentVariables["SEN_ATTENDANCE_DEVICE_KEY"] = settings.GetKey();
            start.EnvironmentVariables["NODE_USE_ENV_PROXY"] = "1";
            if (!String.IsNullOrEmpty(settings.Proxy))
                start.EnvironmentVariables["HTTPS_PROXY"] = settings.Proxy;
        }
        var worker = new Process { StartInfo = start };
        worker.OutputDataReceived += (source, received) => Log(role, received.Data);
        worker.ErrorDataReceived += (source, received) => Log(role, received.Data);
        worker.Start();
        worker.BeginOutputReadLine();
        worker.BeginErrorReadLine();
        return worker;
    }

    internal static void Log(string role, string line)
    {
        if (String.IsNullOrEmpty(line)) return;
        lock (logSync)
        {
            string path = Path.Combine(ReceiverSettings.Root, role + ".log");
            try
            {
                if (File.Exists(path) && new FileInfo(path).Length > 2 * 1024 * 1024)
                {
                    File.Delete(path + ".previous");
                    File.Move(path, path + ".previous");
                }
                File.AppendAllText(path, line + Environment.NewLine);
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    protected override void OnStop()
    {
        lock (sync)
        {
            if (timer != null) timer.Dispose();
            timer = null;
            StopWorker(receiver);
            StopWorker(sender);
            receiver = null;
            sender = null;
        }
    }

    protected override void OnShutdown() { OnStop(); }

    private static void StopWorker(Process worker)
    {
        if (worker == null) return;
        try
        {
            if (!worker.HasExited)
            {
                worker.Kill();
                worker.WaitForExit(3000);
            }
        }
        catch (InvalidOperationException) { }
        finally { worker.Dispose(); }
    }
}

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Contains("--service"))
        {
            ServiceBase.Run(new AttendanceService());
            return 0;
        }
        if (args.Contains("--remove-firewall"))
        {
            RunWindows("netsh.exe", "advfirewall", "firewall", "delete", "rule", "name=" + AttendanceService.FirewallRule);
            return 0;
        }
        if (args.Contains("--self-test"))
        {
            string sample = "sen_hr_" + new string('a', 48);
            var settings = new ReceiverSettings { ReceiverIp = "192.168.1.10", TerminalIp = "192.168.1.201",
                Port = 8081, TimeZone = "Asia/Riyadh", ProtectedKey = ReceiverSettings.Protect(sample) };
            settings.Validate();
            if (settings.UsesCurrentServer()) return 1;
            settings.ServerOrigin = "https://www.sen.com.bd";
            return settings.UsesCurrentServer() && settings.GetKey() == sample
                && ReceiverSettings.ValidKey(sample) ? 0 : 1;
        }
        if (!new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator))
        {
            try { Process.Start(new ProcessStartInfo(Application.ExecutablePath) { UseShellExecute = true, Verb = "runas" }); }
            catch (Win32Exception error)
            {
                if (error.NativeErrorCode != 1223) throw;
            }
            return 0;
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new SettingsForm());
        return 0;
    }

    internal static string Arguments(System.Collections.Generic.IEnumerable<string> args)
    {
        return String.Join(" ", args.Select(value => "\"" + Regex.Replace(value, @"(\\*)""|(\\+)$",
            match => match.Groups[1].Success
                ? match.Groups[1].Value + match.Groups[1].Value + "\\\""
                : match.Value + match.Value) + "\""));
    }

    internal static int RunWindows(string executable, params string[] args)
    {
        var start = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, executable), Arguments(args));
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        using (Process process = Process.Start(start))
        {
            if (!process.WaitForExit(12000)) throw new IOException(executable + " did not finish.");
            return process.ExitCode;
        }
    }

    internal static bool ServiceExists()
    {
        return ServiceController.GetServices().Any(service =>
        {
            using (service) return service.ServiceName.Equals(AttendanceService.Id, StringComparison.OrdinalIgnoreCase);
        });
    }

    internal static string Status()
    {
        if (!ServiceExists()) return "Setup required";
        using (var service = new ServiceController(AttendanceService.Id)) return service.Status.ToString();
    }

    private static void StopService()
    {
        if (!ServiceExists()) return;
        using (var service = new ServiceController(AttendanceService.Id))
        {
            if (service.Status == ServiceControllerStatus.Stopped) return;
            if (service.Status != ServiceControllerStatus.StopPending) service.Stop();
            service.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(12));
        }
    }

    private static void StartService()
    {
        using (var service = new ServiceController(AttendanceService.Id))
        {
            service.Start();
            service.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(12));
        }
    }

    private static void Firewall(ReceiverSettings settings)
    {
        string[] scope = {"localip=" + settings.ReceiverIp, "remoteip=" + settings.TerminalIp,
            "localport=" + settings.Port, "protocol=TCP", "action=allow", "enable=yes", "profile=any",
            "program=" + Path.Combine(AttendanceService.InstallDirectory, "runtime", "node.exe")};
        if (RunWindows("netsh.exe", new[]{ "advfirewall", "firewall", "set", "rule", "name=" + AttendanceService.FirewallRule, "dir=in", "new" }.Concat(scope).ToArray()) == 0)
            return;
        if (RunWindows("netsh.exe", new[]{ "advfirewall", "firewall", "add", "rule", "name=" + AttendanceService.FirewallRule, "dir=in" }.Concat(scope).ToArray()) != 0)
            throw new IOException("Windows Firewall could not be configured for the terminal.");
    }

    internal static void Apply(ReceiverSettings next)
    {
        next.Validate();
        if (!ReceiverSettings.LocalAddresses().Contains(next.ReceiverIp))
            throw new ArgumentException("The selected receiver IP is not assigned to this PC.");
        ReceiverSettings.SecureRoot();
        var before = ReceiverSettings.Load();
        bool wasRunning = Status() == "Running";
        if (wasRunning) StopService();
        try
        {
            var listener = new TcpListener(IPAddress.Parse(next.ReceiverIp), next.Port);
            try { listener.Start(); }
            catch (SocketException) { throw new IOException("That receiver IP and port are already in use. Choose a free port."); }
            finally { listener.Stop(); }
            if (!ServiceExists())
                throw new IOException("Install SEN Attendance Receiver using the MSI before saving settings.");
            Firewall(next);
            next.Save();
            StartService();
            if (!WaitForListener(next)) throw new IOException("The service started but the receiver is not listening. Check the activity log.");
        }
        catch
        {
            if (before != null)
            {
                StopService();
                before.Save();
                Firewall(before);
                if (wasRunning && Status() == "Stopped") StartService();
            }
            throw;
        }
    }

    private static bool WaitForListener(ReceiverSettings settings)
    {
        var until = DateTime.UtcNow.AddSeconds(12);
        while (DateTime.UtcNow < until)
        {
            if (IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(listener =>
                listener.Port == settings.Port && listener.Address.ToString() == settings.ReceiverIp))
                return true;
            System.Threading.Thread.Sleep(250);
        }
        return false;
    }
}

internal sealed class SettingsForm : Form
{
    private readonly ComboBox receiverAddress = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList };
    private readonly TextBox terminalAddress = new TextBox();
    private readonly NumericUpDown port = new NumericUpDown { Minimum = 1024, Maximum = 65535, Value = 8081 };
    private readonly ComboBox timeZone = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList };
    private readonly TextBox key = new TextBox { UseSystemPasswordChar = true };
    private readonly TextBox proxy = new TextBox();
    private readonly Label serviceState = new Label { AutoSize = true };
    private readonly Label result = new Label { AutoSize = true, MaximumSize = new Size(580, 0) };
    private readonly Label terminalSetup = new Label { AutoSize = true, MaximumSize = new Size(580, 0) };
    private readonly TextBox activity = new TextBox { Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, Height = 100 };
    private readonly Button save = new Button { Text = "Save and start", AutoSize = true };
    private readonly Button test = new Button { Text = "Test SEN connection", AutoSize = true };
    private ReceiverSettings saved;

    internal SettingsForm()
    {
        Text = "SEN Attendance Receiver";
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(710, 570);
        MinimumSize = new Size(650, 540);
        Font = new Font("Segoe UI", 10);
        BackColor = Color.FromArgb(247, 249, 252);
        ForeColor = Color.FromArgb(16, 33, 59);

        var body = new TableLayoutPanel { Dock = DockStyle.Fill, AutoScroll = true, ColumnCount = 2, Padding = new Padding(24) };
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 180));
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        Controls.Add(body);
        AddWide(body, new Label { Text = "SEN Attendance Receiver", AutoSize = true, Font = new Font(Font, FontStyle.Bold) });
        AddWide(body, serviceState);
        AddField(body, "Receiver IP on this PC", receiverAddress);
        AddField(body, "FacePro2 device IP", terminalAddress);
        AddField(body, "Receiver port", port);
        AddField(body, "Terminal time zone", timeZone);
        AddField(body, "SEN device key", key);
        AddField(body, "HTTPS proxy (optional)", proxy);
        AddWide(body, terminalSetup);

        var actions = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true };
        actions.Controls.Add(save);
        actions.Controls.Add(test);
        AddWide(body, actions);
        AddWide(body, result);
        activity.Dock = DockStyle.Top;
        AddWide(body, activity);

        LoadSettings();
        save.Click += async (source, args) => await SaveSettings();
        test.Click += async (source, args) => await TestConnection();
        receiverAddress.SelectedIndexChanged += (source, args) => ShowTerminalSetup();
        port.ValueChanged += (source, args) => ShowTerminalSetup();
        ShowTerminalSetup();
        RefreshStatus();
        var refresh = new Timer { Interval = 2500 };
        refresh.Tick += (source, args) => RefreshStatus();
        refresh.Start();
        FormClosed += (source, args) => refresh.Dispose();
    }

    private static void AddWide(TableLayoutPanel body, Control control)
    {
        control.Margin = new Padding(2, 5, 2, 5);
        int row = body.RowCount++;
        body.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        body.Controls.Add(control, 0, row);
        body.SetColumnSpan(control, 2);
    }

    private static void AddField(TableLayoutPanel body, string label, Control field)
    {
        int row = body.RowCount++;
        body.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        var caption = new Label { Text = label, AutoSize = true, Anchor = AnchorStyles.Left, Margin = new Padding(2, 5, 2, 5) };
        field.Dock = DockStyle.Top;
        field.Margin = new Padding(2, 5, 2, 5);
        field.AccessibleName = label;
        body.Controls.Add(caption, 0, row);
        body.Controls.Add(field, 1, row);
    }

    private void LoadSettings()
    {
        receiverAddress.Items.AddRange(ReceiverSettings.LocalAddresses());
        timeZone.Items.AddRange(ReceiverSettings.Zones);
        if (receiverAddress.Items.Count == 1) receiverAddress.SelectedIndex = 0;
        try
        {
            saved = ReceiverSettings.Load();
            if (saved == null) return;
            receiverAddress.SelectedItem = saved.ReceiverIp;
            terminalAddress.Text = saved.TerminalIp;
            port.Value = saved.Port;
            timeZone.SelectedItem = saved.TimeZone;
            proxy.Text = saved.Proxy;
            if (saved.UsesCurrentServer())
            {
                key.AccessibleDescription = "Leave blank to keep the saved key.";
                result.Text = "A device key is saved. Leave the field blank to keep it.";
            }
            else
            {
                result.Text = "Enter a new device key from www.sen.com.bd to use the saved network settings.";
            }
        }
        catch (Exception error)
        {
            saved = null;
            result.Text = "Could not open saved settings: " + error.Message;
        }
    }

    private void ShowTerminalSetup()
    {
        string address = receiverAddress.Text;
        terminalSetup.Text = address.Length == 0
            ? "Select this PC's LAN address to see what to enter on FacePro2."
            : "On FacePro2, open COMM > Cloud Server Settings. Set ADMS, Server Address "
                + address + ", Server Port " + port.Value + ", Domain Name Off and Proxy Off.";
    }

    private ReceiverSettings ReadForm()
    {
        string entered = key.Text.Trim();
        string plainKey = entered.Length == 0 && saved != null && saved.UsesCurrentServer() ? saved.GetKey() : entered;
        if (!ReceiverSettings.ValidKey(plainKey))
            throw new ArgumentException("Enter the device key generated in HR Settings on www.sen.com.bd.");
        var next = new ReceiverSettings
        {
            ReceiverIp = receiverAddress.Text,
            TerminalIp = terminalAddress.Text.Trim(),
            Port = Decimal.ToInt32(port.Value),
            TimeZone = timeZone.Text,
            Proxy = proxy.Text.Trim(),
            ProtectedKey = ReceiverSettings.Protect(plainKey),
            ServerOrigin = ReceiverSettings.Sen.GetLeftPart(UriPartial.Authority)
        };
        next.Validate();
        return next;
    }

    private void Busy(bool busy)
    {
        save.Enabled = !busy;
        test.Enabled = !busy;
    }

    private async Task SaveSettings()
    {
        Busy(true);
        try
        {
            var next = ReadForm();
            await Task.Run(() => Program.Apply(next));
            saved = next;
            key.Clear();
            result.Text = "Settings saved. Give the terminal one Check-In to verify automatic delivery.";
        }
        catch (Exception error) { result.Text = error.Message; }
        finally { Busy(false); RefreshStatus(); }
    }

    private async Task TestConnection()
    {
        Busy(true);
        try
        {
            var next = ReadForm();
            using (var handler = new HttpClientHandler { AllowAutoRedirect = false, UseProxy = next.Proxy.Length != 0 })
            {
                if (next.Proxy.Length != 0) handler.Proxy = new WebProxy(next.Proxy);
                using (var client = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(12) })
                {
                    client.DefaultRequestHeaders.Add("x-sen-device-key", next.GetKey());
                    var json = new JavaScriptSerializer().Serialize(new {
                        eventUid = "receiver-test-" + Guid.NewGuid().ToString("N"),
                        employeeExternalId = "unmapped-" + Guid.NewGuid().ToString("N"),
                        eventType = "check_in",
                        occurredAt = DateTimeOffset.UtcNow.ToString("o")
                    });
                    using (var content = new StringContent(json, Encoding.UTF8, "application/json"))
                    using (var response = await client.PostAsync(new Uri(ReceiverSettings.Sen, "/api/hr/attendance-events"), content))
                    {
                        var body = await response.Content.ReadAsStringAsync();
                        if ((int)response.StatusCode == 422 && body.Contains("Employee mapping was not found."))
                            result.Text = "Connected to SEN. The device key was accepted.";
                        else if ((int)response.StatusCode == 503 && body.Contains("Device ingestion is disabled."))
                            result.Text = "SEN reached. An HR administrator must enable device event ingestion.";
                        else if (response.StatusCode == HttpStatusCode.Unauthorized)
                            result.Text = "SEN rejected the key. Check that it belongs to an active device.";
                        else
                            result.Text = "SEN returned HTTP " + (int)response.StatusCode + ".";
                    }
                }
            }
        }
        catch (Exception error) { result.Text = "Connection test failed: " + error.Message; }
        finally { Busy(false); }
    }

    private void RefreshStatus()
    {
        try
        {
            serviceState.Text = saved == null ? "Setup required" : "Windows service: " + Program.Status();
            string receiver = RecentLog("receiver");
            string sender = RecentLog("send");
            string lines = String.Join(Environment.NewLine + Environment.NewLine,
                new[] { receiver, sender }.Where(value => value.Length != 0));
            if (activity.Text != lines) activity.Text = lines;
        }
        catch (Exception error) { serviceState.Text = "Status unavailable: " + error.Message; }
    }

    private static string RecentLog(string role)
    {
        var path = Path.Combine(ReceiverSettings.Root, role + ".log");
        if (!File.Exists(path)) return "";
        using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        using (var reader = new StreamReader(stream))
        {
            if (stream.Length > 4096) stream.Seek(-4096, SeekOrigin.End);
            return reader.ReadToEnd().Trim();
        }
    }
}
