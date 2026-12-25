using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("JejakGit Setup")]
[assembly: AssemblyDescription("JejakGit Desktop Git Client Installer")]
[assembly: AssemblyProduct("JejakGit")]
[assembly: AssemblyCompany("JejakGit")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace JejakGitInstaller {
  internal sealed class InstallOptions {
    public string InstallDir { get; set; }
    public bool CreateDesktopShortcut { get; set; }
    public bool CreateStartMenuShortcut { get; set; }
    public bool AddContextMenu { get; set; }
    public bool LaunchAfterInstall { get; set; }
    public bool Silent { get; set; }
    public bool UninstallMode { get; set; }
  }

  internal static class ShortcutHelper {
    public static void CreateShortcut(string shortcutPath, string targetPath, string workingDir, string iconPath, string description) {
      var dir = Path.GetDirectoryName(shortcutPath);
      if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) {
        Directory.CreateDirectory(dir);
      }
      Type shellType = Type.GetTypeFromProgID("WScript.Shell");
      if (shellType == null) throw new InvalidOperationException("WScript.Shell COM object is unavailable.");
      object shell = Activator.CreateInstance(shellType);
      try {
        object shortcut = shellType.InvokeMember(
          "CreateShortcut",
          BindingFlags.InvokeMethod,
          null,
          shell,
          new object[] { shortcutPath }
        );
        Type scType = shortcut.GetType();
        scType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { targetPath });
        scType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { workingDir });
        scType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { iconPath + ",0" });
        scType.InvokeMember("Description", BindingFlags.SetProperty, null, shortcut, new object[] { description });
        scType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
        if (Marshal.IsComObject(shortcut)) Marshal.ReleaseComObject(shortcut);
      } finally {
        if (Marshal.IsComObject(shell)) Marshal.ReleaseComObject(shell);
      }
    }
  }

  internal static class InstallerCore {
    private const string UninstallRegKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\JejakGit";
    private const string DirCtxRegKey = @"Software\Classes\Directory\shell\JejakGit";
    private const string BgCtxRegKey = @"Software\Classes\Directory\Background\shell\JejakGit";

    public static string DefaultInstallDir() {
      string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
      return Path.Combine(localAppData, "Programs", "JejakGit");
    }

    public static string DesktopShortcutPath() {
      return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "JejakGit.lnk");
    }

    public static string StartMenuShortcutPath() {
      return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "JejakGit.lnk");
    }

    public static void RunInstall(InstallOptions opts, Action<int, string> reportProgress) {
      if (string.IsNullOrWhiteSpace(opts.InstallDir)) {
        throw new ArgumentException("Installation folder cannot be empty.");
      }

      string targetDir = Path.GetFullPath(opts.InstallDir.Trim());
      string exePath = Path.Combine(targetDir, "JejakGit.exe");
      string uninstallExePath = Path.Combine(targetDir, "UninstallJejakGit.exe");

      reportProgress(8, "Preparing target directory...");
      StopRunningJejakGit(targetDir);
      Directory.CreateDirectory(targetDir);

      Assembly asm = Assembly.GetExecutingAssembly();
      using (Stream zipStream = asm.GetManifestResourceStream("JejakGitPayload.zip")) {
        if (zipStream == null) {
          throw new InvalidOperationException("Embedded payload archive 'JejakGitPayload.zip' is missing.");
        }

        using (var archive = new ZipArchive(zipStream, ZipArchiveMode.Read)) {
          int total = Math.Max(1, archive.Entries.Count);
          int count = 0;

          foreach (ZipArchiveEntry entry in archive.Entries) {
            count++;
            string normalizedRel = entry.FullName.Replace('/', Path.DirectorySeparatorChar);
            string destPath = Path.GetFullPath(Path.Combine(targetDir, normalizedRel));

            if (!destPath.StartsWith(targetDir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(destPath, targetDir, StringComparison.OrdinalIgnoreCase)) {
              continue;
            }

            if (string.IsNullOrEmpty(entry.Name)) {
              Directory.CreateDirectory(destPath);
            } else {
              string parent = Path.GetDirectoryName(destPath);
              if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);
              entry.ExtractToFile(destPath, true);
            }

            if (count % 12 == 0 || count == total) {
              int pct = 10 + (int)Math.Round((count / (double)total) * 72.0);
              reportProgress(pct, "Extracting files (" + count + "/" + total + ")...");
            }
          }
        }
      }

      reportProgress(85, "Writing uninstaller...");
      string selfPath = Process.GetCurrentProcess().MainModule.FileName;
      if (!string.Equals(Path.GetFullPath(selfPath), Path.GetFullPath(uninstallExePath), StringComparison.OrdinalIgnoreCase)) {
        File.Copy(selfPath, uninstallExePath, true);
      }

      reportProgress(90, "Creating shortcuts...");
      if (opts.CreateDesktopShortcut) {
        ShortcutHelper.CreateShortcut(
          DesktopShortcutPath(),
          exePath,
          targetDir,
          exePath,
          "JejakGit — Git GUI Client"
        );
      }
      if (opts.CreateStartMenuShortcut) {
        ShortcutHelper.CreateShortcut(
          StartMenuShortcutPath(),
          exePath,
          targetDir,
          exePath,
          "JejakGit — Git GUI Client"
        );
      }

      if (opts.AddContextMenu) {
        reportProgress(94, "Registering Explorer context menu...");
        using (RegistryKey k1 = Registry.CurrentUser.CreateSubKey(DirCtxRegKey)) {
          k1.SetValue("", "Open in JejakGit");
          k1.SetValue("Icon", exePath);
          using (RegistryKey cmd = k1.CreateSubKey("command")) {
            cmd.SetValue("", "\"" + exePath + "\" \"%1\"");
          }
        }
        using (RegistryKey k2 = Registry.CurrentUser.CreateSubKey(BgCtxRegKey)) {
          k2.SetValue("", "Open in JejakGit");
          k2.SetValue("Icon", exePath);
          using (RegistryKey cmd = k2.CreateSubKey("command")) {
            cmd.SetValue("", "\"" + exePath + "\" \"%V\"");
          }
        }
      }

      reportProgress(97, "Registering Windows Apps & Features entry...");
      long totalBytes = GetDirectorySize(targetDir);
      int sizeKb = (int)Math.Max(1024, totalBytes / 1024);

      using (RegistryKey key = Registry.CurrentUser.CreateSubKey(UninstallRegKey)) {
        key.SetValue("DisplayName", "JejakGit");
        key.SetValue("DisplayVersion", "1.0.0");
        key.SetValue("Publisher", "JejakGit");
        key.SetValue("InstallLocation", targetDir);
        key.SetValue("DisplayIcon", exePath);
        key.SetValue("UninstallString", "\"" + uninstallExePath + "\" /uninstall");
        key.SetValue("QuietUninstallString", "\"" + uninstallExePath + "\" /uninstall /silent");
        key.SetValue("NoModify", 1, RegistryValueKind.DWord);
        key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        key.SetValue("EstimatedSize", sizeKb, RegistryValueKind.DWord);
      }

      reportProgress(100, "JejakGit installed successfully!");
    }

    public static void RunUninstall(string explicitDir, Action<int, string> reportProgress) {
      string installDir = explicitDir;
      if (string.IsNullOrWhiteSpace(installDir)) {
        using (RegistryKey key = Registry.CurrentUser.OpenSubKey(UninstallRegKey)) {
          installDir = key != null ? Convert.ToString(key.GetValue("InstallLocation")) : "";
        }
      }
      if (string.IsNullOrWhiteSpace(installDir)) {
        string selfDir = Path.GetDirectoryName(Process.GetCurrentProcess().MainModule.FileName);
        if (!string.IsNullOrEmpty(selfDir) && File.Exists(Path.Combine(selfDir, "JejakGit.exe"))) {
          installDir = selfDir;
        } else {
          installDir = DefaultInstallDir();
        }
      }

      installDir = Path.GetFullPath(installDir);
      reportProgress(15, "Stopping JejakGit if running...");
      StopRunningJejakGit(installDir);

      reportProgress(35, "Removing shortcuts and registry entries...");
      TryDeleteFile(DesktopShortcutPath());
      TryDeleteFile(StartMenuShortcutPath());
      TryDeleteSubKeyTree(Registry.CurrentUser, DirCtxRegKey);
      TryDeleteSubKeyTree(Registry.CurrentUser, BgCtxRegKey);
      TryDeleteSubKeyTree(Registry.CurrentUser, UninstallRegKey);

      reportProgress(65, "Removing application files...");
      string selfPath = Path.GetFullPath(Process.GetCurrentProcess().MainModule.FileName);
      bool selfInsideInstallDir = selfPath.StartsWith(installDir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);

      if (Directory.Exists(installDir)) {
        foreach (string dir in Directory.GetDirectories(installDir)) {
          try { Directory.Delete(dir, true); } catch { }
        }
        foreach (string file in Directory.GetFiles(installDir)) {
          if (selfInsideInstallDir && string.Equals(Path.GetFullPath(file), selfPath, StringComparison.OrdinalIgnoreCase)) {
            continue;
          }
          TryDeleteFile(file);
        }

        if (selfInsideInstallDir) {
          ScheduleSelfCleanup(installDir);
        } else {
          try { Directory.Delete(installDir, true); } catch { }
        }
      }

      reportProgress(100, "JejakGit has been uninstalled.");
    }

    private static void ScheduleSelfCleanup(string installDir) {
      try {
        var psi = new ProcessStartInfo {
          FileName = "cmd.exe",
          Arguments = "/c timeout /t 2 /nobreak >nul & rmdir /s /q \"" + installDir + "\"",
          CreateNoWindow = true,
          UseShellExecute = false,
          WindowStyle = ProcessWindowStyle.Hidden
        };
        Process.Start(psi);
      } catch {
        // ignore self cleanup failure
      }
    }

    private static void StopRunningJejakGit(string installDir) {
      try {
        foreach (Process proc in Process.GetProcessesByName("JejakGit")) {
          try {
            string pPath = proc.MainModule != null ? proc.MainModule.FileName : "";
            if (!string.IsNullOrEmpty(pPath) &&
                pPath.StartsWith(installDir, StringComparison.OrdinalIgnoreCase)) {
              proc.Kill();
              proc.WaitForExit(3000);
            }
          } catch {
            // ignore inaccessible process
          }
        }
      } catch {
        // ignore
      }
    }

    private static long GetDirectorySize(string folder) {
      long total = 0;
      try {
        foreach (string f in Directory.GetFiles(folder, "*", SearchOption.AllDirectories)) {
          total += new FileInfo(f).Length;
        }
      } catch {
        // ignore
      }
      return total;
    }

    private static void TryDeleteFile(string path) {
      try {
        if (File.Exists(path)) File.Delete(path);
      } catch {
        // ignore
      }
    }

    private static void TryDeleteSubKeyTree(RegistryKey root, string subKey) {
      try {
        root.DeleteSubKeyTree(subKey, false);
      } catch {
        // ignore
      }
    }
  }

  internal sealed class SetupForm : Form {
    private readonly InstallOptions _options;
    private TextBox _pathBox;
    private Button _browseBtn;
    private CheckBox _desktopChk;
    private CheckBox _startMenuChk;
    private CheckBox _ctxMenuChk;
    private CheckBox _launchChk;
    private ProgressBar _progressBar;
    private Label _statusLabel;
    private Button _primaryBtn;
    private Button _cancelBtn;
    private bool _finished;
    private bool _busy;

    private static readonly Color BgRoot = Color.FromArgb(20, 22, 26);
    private static readonly Color BgCard = Color.FromArgb(28, 32, 41);
    private static readonly Color BgInput = Color.FromArgb(22, 25, 33);
    private static readonly Color BorderSubtle = Color.FromArgb(50, 56, 70);
    private static readonly Color TextPrimary = Color.FromArgb(241, 245, 249);
    private static readonly Color TextMuted = Color.FromArgb(148, 163, 184);
    private static readonly Color AccentPurple = Color.FromArgb(139, 92, 246);
    private static readonly Color AccentEmerald = Color.FromArgb(22, 163, 74);

    public SetupForm(InstallOptions options) {
      _options = options;
      BuildUi();
    }

    private void BuildUi() {
      Text = _options.UninstallMode ? "JejakGit Uninstall" : "JejakGit Setup";
      ClientSize = new Size(540, 420);
      FormBorderStyle = FormBorderStyle.FixedSingle;
      MaximizeBox = false;
      StartPosition = FormStartPosition.CenterScreen;
      BackColor = BgRoot;
      ForeColor = TextPrimary;
      Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

      try {
        Icon = Icon.ExtractAssociatedIcon(Process.GetCurrentProcess().MainModule.FileName);
      } catch {
        // ignore icon fallback
      }

      var topAccent = new Panel {
        Dock = DockStyle.Top,
        Height = 3,
        BackColor = AccentPurple
      };
      Controls.Add(topAccent);

      var header = new Panel {
        Location = new Point(0, 3),
        Size = new Size(540, 82),
        BackColor = BgCard
      };
      Controls.Add(header);

      var logoBox = new PictureBox {
        Location = new Point(24, 18),
        Size = new Size(46, 46),
        SizeMode = PictureBoxSizeMode.Zoom,
        BackColor = Color.Transparent
      };
      try {
        using (Stream logoStream = Assembly.GetExecutingAssembly().GetManifestResourceStream("JejakGitLogo.png")) {
          if (logoStream != null) {
            logoBox.Image = Image.FromStream(logoStream);
          }
        }
      } catch {
        // ignore
      }
      header.Controls.Add(logoBox);

      var titleLbl = new Label {
        Location = new Point(82, 18),
        AutoSize = true,
        Text = _options.UninstallMode ? "Uninstall JejakGit" : "Install JejakGit",
        Font = new Font("Segoe UI", 14f, FontStyle.Bold),
        ForeColor = TextPrimary
      };
      header.Controls.Add(titleLbl);

      var subLbl = new Label {
        Location = new Point(84, 46),
        AutoSize = true,
        Text = _options.UninstallMode
          ? "Remove JejakGit application files and shortcuts"
          : "Clean-room Desktop Git Client • v1.0.0 (Windows x64)",
        Font = new Font("Segoe UI", 9f, FontStyle.Regular),
        ForeColor = TextMuted
      };
      header.Controls.Add(subLbl);

      var headerLine = new Panel {
        Location = new Point(0, 85),
        Size = new Size(540, 1),
        BackColor = BorderSubtle
      };
      Controls.Add(headerLine);

      int y = 104;
      if (!_options.UninstallMode) {
        var dirLabel = new Label {
          Location = new Point(24, y),
          AutoSize = true,
          Text = "Destination Folder",
          Font = new Font("Segoe UI", 9f, FontStyle.Bold),
          ForeColor = TextPrimary
        };
        Controls.Add(dirLabel);
        y += 24;

        _pathBox = new TextBox {
          Location = new Point(24, y),
          Size = new Size(400, 26),
          Text = _options.InstallDir,
          BackColor = BgInput,
          ForeColor = TextPrimary,
          BorderStyle = BorderStyle.FixedSingle,
          Font = new Font("Consolas", 9f)
        };
        Controls.Add(_pathBox);

        _browseBtn = new Button {
          Location = new Point(432, y - 1),
          Size = new Size(84, 26),
          Text = "Browse...",
          FlatStyle = FlatStyle.Flat,
          BackColor = BgCard,
          ForeColor = TextPrimary,
          Cursor = Cursors.Hand
        };
        _browseBtn.FlatAppearance.BorderColor = BorderSubtle;
        _browseBtn.Click += OnBrowseClick;
        Controls.Add(_browseBtn);
        y += 42;

        _desktopChk = CreateCheck("Create Desktop shortcut", 24, y, _options.CreateDesktopShortcut);
        Controls.Add(_desktopChk);
        y += 28;

        _startMenuChk = CreateCheck("Create Start Menu shortcut", 24, y, _options.CreateStartMenuShortcut);
        Controls.Add(_startMenuChk);
        y += 28;

        _ctxMenuChk = CreateCheck("Add \"Open in JejakGit\" to folder right-click menu", 24, y, _options.AddContextMenu);
        Controls.Add(_ctxMenuChk);
        y += 28;

        _launchChk = CreateCheck("Launch JejakGit after installation", 24, y, _options.LaunchAfterInstall);
        Controls.Add(_launchChk);
        y += 38;
      } else {
        var uninstallInfo = new Label {
          Location = new Point(24, y + 6),
          Size = new Size(490, 90),
          Text = "This will uninstall JejakGit from:\n" + _options.InstallDir + "\n\nYour Git repositories and settings will not be deleted.",
          ForeColor = TextMuted,
          Font = new Font("Segoe UI", 9.5f)
        };
        Controls.Add(uninstallInfo);
        y += 140;
      }

      _statusLabel = new Label {
        Location = new Point(24, 304),
        Size = new Size(492, 20),
        Text = _options.UninstallMode ? "Ready to uninstall JejakGit." : "Ready to install JejakGit.",
        ForeColor = TextMuted,
        Font = new Font("Segoe UI", 8.5f)
      };
      Controls.Add(_statusLabel);

      _progressBar = new ProgressBar {
        Location = new Point(24, 328),
        Size = new Size(492, 14),
        Minimum = 0,
        Maximum = 100,
        Value = 0,
        Style = ProgressBarStyle.Continuous
      };
      Controls.Add(_progressBar);

      var footerLine = new Panel {
        Location = new Point(0, 356),
        Size = new Size(540, 1),
        BackColor = BorderSubtle
      };
      Controls.Add(footerLine);

      _cancelBtn = new Button {
        Location = new Point(324, 372),
        Size = new Size(90, 32),
        Text = "Cancel",
        FlatStyle = FlatStyle.Flat,
        BackColor = BgCard,
        ForeColor = TextMuted,
        Cursor = Cursors.Hand
      };
      _cancelBtn.FlatAppearance.BorderColor = BorderSubtle;
      _cancelBtn.Click += (s, e) => Close();
      Controls.Add(_cancelBtn);

      _primaryBtn = new Button {
        Location = new Point(422, 372),
        Size = new Size(94, 32),
        Text = _options.UninstallMode ? "Uninstall" : "Install",
        FlatStyle = FlatStyle.Flat,
        BackColor = AccentPurple,
        ForeColor = Color.White,
        Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
        Cursor = Cursors.Hand
      };
      _primaryBtn.FlatAppearance.BorderSize = 0;
      _primaryBtn.Click += OnPrimaryClick;
      Controls.Add(_primaryBtn);
    }

    private static CheckBox CreateCheck(string text, int x, int y, bool isChecked) {
      return new CheckBox {
        Location = new Point(x, y),
        AutoSize = true,
        Text = text,
        Checked = isChecked,
        ForeColor = TextPrimary,
        BackColor = BgRoot
      };
    }

    private void OnBrowseClick(object sender, EventArgs e) {
      using (var dlg = new FolderBrowserDialog()) {
        dlg.Description = "Choose JejakGit installation folder";
        dlg.SelectedPath = _pathBox.Text;
        if (dlg.ShowDialog(this) == DialogResult.OK && !string.IsNullOrWhiteSpace(dlg.SelectedPath)) {
          string p = dlg.SelectedPath;
          if (!p.EndsWith("JejakGit", StringComparison.OrdinalIgnoreCase)) {
            p = Path.Combine(p, "JejakGit");
          }
          _pathBox.Text = p;
        }
      }
    }

    private async void OnPrimaryClick(object sender, EventArgs e) {
      if (_finished) {
        if (!_options.UninstallMode && _launchChk != null && _launchChk.Checked) {
          string exe = Path.Combine(_options.InstallDir, "JejakGit.exe");
          if (File.Exists(exe)) {
            Process.Start(new ProcessStartInfo { FileName = exe, WorkingDirectory = _options.InstallDir, UseShellExecute = true });
          }
        }
        Close();
        return;
      }
      if (_busy) return;
      _busy = true;

      if (!_options.UninstallMode) {
        _options.InstallDir = _pathBox.Text.Trim();
        _options.CreateDesktopShortcut = _desktopChk.Checked;
        _options.CreateStartMenuShortcut = _startMenuChk.Checked;
        _options.AddContextMenu = _ctxMenuChk.Checked;
        _options.LaunchAfterInstall = _launchChk.Checked;
        _pathBox.Enabled = false;
        _browseBtn.Enabled = false;
        _desktopChk.Enabled = false;
        _startMenuChk.Enabled = false;
        _ctxMenuChk.Enabled = false;
        _launchChk.Enabled = false;
      }

      _primaryBtn.Enabled = false;
      _cancelBtn.Enabled = false;

      try {
        await Task.Run(() => {
          Action<int, string> progress = (pct, msg) => {
            if (IsHandleCreated && !IsDisposed) {
              BeginInvoke((Action)(() => {
                _progressBar.Value = Math.Max(0, Math.Min(100, pct));
                _statusLabel.Text = msg;
              }));
            }
          };
          if (_options.UninstallMode) {
            InstallerCore.RunUninstall(_options.InstallDir, progress);
          } else {
            InstallerCore.RunInstall(_options, progress);
          }
        });

        _finished = true;
        _primaryBtn.BackColor = AccentEmerald;
        _primaryBtn.Text = "Finish";
        _primaryBtn.Enabled = true;
        _cancelBtn.Visible = false;
      } catch (Exception ex) {
        _statusLabel.ForeColor = Color.FromArgb(252, 165, 165);
        _statusLabel.Text = "Error: " + ex.Message;
        MessageBox.Show(this, ex.Message, "JejakGit Setup Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
        _primaryBtn.Enabled = true;
        _cancelBtn.Enabled = true;
      } finally {
        _busy = false;
      }
    }
  }

  internal static class Program {
    [STAThread]
    private static int Main(string[] args) {
      var opts = new InstallOptions {
        InstallDir = InstallerCore.DefaultInstallDir(),
        CreateDesktopShortcut = true,
        CreateStartMenuShortcut = true,
        AddContextMenu = false,
        LaunchAfterInstall = true,
        Silent = false,
        UninstallMode = false
      };

      string exeName = Path.GetFileName(Process.GetCurrentProcess().MainModule.FileName);
      if (exeName.IndexOf("Uninstall", StringComparison.OrdinalIgnoreCase) >= 0) {
        opts.UninstallMode = true;
      }

      foreach (string raw in args) {
        string arg = raw.Trim();
        if (arg.Equals("/uninstall", StringComparison.OrdinalIgnoreCase) ||
            arg.Equals("--uninstall", StringComparison.OrdinalIgnoreCase)) {
          opts.UninstallMode = true;
        } else if (arg.Equals("/silent", StringComparison.OrdinalIgnoreCase) ||
                   arg.Equals("/S", StringComparison.OrdinalIgnoreCase)) {
          opts.Silent = true;
        } else if (arg.StartsWith("/dir=", StringComparison.OrdinalIgnoreCase)) {
          opts.InstallDir = arg.Substring(5).Trim('"');
        } else if (arg.Equals("/no-desktop", StringComparison.OrdinalIgnoreCase)) {
          opts.CreateDesktopShortcut = false;
        } else if (arg.Equals("/no-startmenu", StringComparison.OrdinalIgnoreCase)) {
          opts.CreateStartMenuShortcut = false;
        } else if (arg.Equals("/context-menu", StringComparison.OrdinalIgnoreCase)) {
          opts.AddContextMenu = true;
        } else if (arg.Equals("/no-launch", StringComparison.OrdinalIgnoreCase)) {
          opts.LaunchAfterInstall = false;
        }
      }

      if (opts.Silent) {
        try {
          if (opts.UninstallMode) {
            InstallerCore.RunUninstall(opts.InstallDir, (pct, msg) => Console.WriteLine("[" + pct + "%] " + msg));
          } else {
            InstallerCore.RunInstall(opts, (pct, msg) => Console.WriteLine("[" + pct + "%] " + msg));
            if (opts.LaunchAfterInstall) {
              string exe = Path.Combine(opts.InstallDir, "JejakGit.exe");
              if (File.Exists(exe)) {
                Process.Start(new ProcessStartInfo { FileName = exe, WorkingDirectory = opts.InstallDir, UseShellExecute = true });
              }
            }
          }
          return 0;
        } catch (Exception ex) {
          Console.Error.WriteLine(ex.Message);
          return 1;
        }
      }

      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      Application.Run(new SetupForm(opts));
      return 0;
    }
  }
}
