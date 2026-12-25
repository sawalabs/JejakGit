using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Shapes;
using Microsoft.Win32;

[assembly: AssemblyTitle("JejakGit Uninstall")]
[assembly: AssemblyDescription("JejakGit Desktop Git Client Uninstaller")]
[assembly: AssemblyProduct("JejakGit")]
[assembly: AssemblyCompany("sawalabs")]
[assembly: AssemblyCopyright("Copyright © 2026 sawalabs")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace JejakGitSetup {
  public sealed class UninstallOptions {
    public string InstallDir { get; set; }
    public bool DeleteAppData { get; set; }
    public bool Silent { get; set; }
  }

  public sealed class UninstallWindow : Window {
    private readonly UninstallOptions _opts;
    private Grid _contentHost;
    private Button _minBtn;
    private Button _closeBtn;

    private CheckBox _deleteDataToggle;
    private Border _progressTrack;
    private Border _progressFill;
    private TextBlock _phaseText;
    private TextBlock _statsText;
    private double _currentPct;
    private volatile bool _isUninstalling;

    public UninstallWindow(UninstallOptions opts) {
      _opts = opts;

      Title = "Uninstall JejakGit";
      Width = 780;
      Height = 500;
      WindowStyle = WindowStyle.None;
      AllowsTransparency = true;
      Background = Brushes.Transparent;
      ResizeMode = ResizeMode.NoResize;
      WindowStartupLocation = WindowStartupLocation.CenterScreen;

      try {
        Icon = WpfTheme.LoadEmbeddedIconBestFrame("JejakGitIcon.ico");
      } catch {
        // ignore
      }

      Content = WpfTheme.BuildChromeShell(
        "JejakGit Uninstaller",
        "v0.1.0-alpha.1",
        "JejakGitBg",
        "JejakGitIcon.ico",
        780,
        500,
        out _contentHost,
        out _minBtn,
        out _closeBtn,
        this
      );

      _closeBtn.Click += delegate {
        if (_isUninstalling) return;
        Close();
      };

      ShowConfirmView();
    }

    private void SetView(UIElement view) {
      _contentHost.Children.Clear();
      _contentHost.Children.Add(view);
      WpfTheme.FadeInView(view);
    }

    private void ShowConfirmView() {
      var grid = new Grid();
      grid.Margin = new Thickness(28, 12, 28, 24);
      grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(300) });
      grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(24) });
      grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

      var left = new StackPanel();
      left.VerticalAlignment = VerticalAlignment.Center;

      var iconContainer = new Border();
      iconContainer.Width = 58;
      iconContainer.Height = 58;
      iconContainer.CornerRadius = new CornerRadius(14);
      iconContainer.HorizontalAlignment = HorizontalAlignment.Left;
      iconContainer.Margin = new Thickness(0, 0, 0, 16);
      iconContainer.Effect = new DropShadowEffect {
        Color = (Color)ColorConverter.ConvertFromString("#FB7185"),
        BlurRadius = 22,
        ShadowDepth = 0,
        Opacity = 0.35
      };

      ImageSource heroSrc = WpfTheme.LoadEmbeddedIconBestFrame("JejakGitIcon.ico");
      if (heroSrc != null) {
        var img = new Image();
        img.Source = heroSrc;
        img.Width = 56;
        img.Height = 56;
        RenderOptions.SetBitmapScalingMode(img, BitmapScalingMode.HighQuality);
        iconContainer.Child = img;
      }
      left.Children.Add(iconContainer);

      var title = new TextBlock();
      title.Text = "JejakGit";
      title.FontFamily = new FontFamily("Segoe UI");
      title.FontSize = 27;
      title.FontWeight = FontWeights.Bold;
      title.Foreground = WpfTheme.Hex("#F8FAFC", 255);
      left.Children.Add(title);

      var sub = new TextBlock();
      sub.Text = "Uninstall Wizard";
      sub.FontFamily = new FontFamily("Segoe UI");
      sub.FontSize = 14;
      sub.Foreground = WpfTheme.Hex("#FDA4AF", 255);
      sub.Margin = new Thickness(0, 4, 0, 12);
      left.Children.Add(sub);

      var note = new TextBlock();
      note.Text = "Your Git repositories on disk are never modified. Saved app preferences and tab groups are kept unless you choose otherwise.";
      note.FontFamily = new FontFamily("Segoe UI");
      note.FontSize = 12.2;
      note.TextWrapping = TextWrapping.Wrap;
      note.Foreground = WpfTheme.Hex("#94A3B8", 255);
      left.Children.Add(note);

      Grid.SetColumn(left, 0);
      grid.Children.Add(left);

      var card = new Border();
      card.CornerRadius = new CornerRadius(12);
      card.Background = WpfTheme.Brush(214, 20, 23, 33);
      card.BorderBrush = WpfTheme.Hex("#FB7185", 85);
      card.BorderThickness = new Thickness(1);
      card.Padding = new Thickness(24, 22, 24, 22);
      card.VerticalAlignment = VerticalAlignment.Center;

      var stack = new StackPanel();

      var cardTitle = new TextBlock();
      cardTitle.Text = "Remove JejakGit";
      cardTitle.FontFamily = new FontFamily("Segoe UI");
      cardTitle.FontSize = 18;
      cardTitle.FontWeight = FontWeights.SemiBold;
      cardTitle.Foreground = WpfTheme.Hex("#F8FAFC", 255);
      stack.Children.Add(cardTitle);

      var locLabel = new TextBlock();
      locLabel.Text = "Installed folder to be removed:";
      locLabel.FontFamily = new FontFamily("Segoe UI");
      locLabel.FontSize = 12;
      locLabel.Foreground = WpfTheme.Hex("#94A3B8", 255);
      locLabel.Margin = new Thickness(0, 12, 0, 6);
      stack.Children.Add(locLabel);

      var pathBox = new Border();
      pathBox.CornerRadius = new CornerRadius(8);
      pathBox.Background = WpfTheme.Hex("#10131C", 240);
      pathBox.BorderBrush = WpfTheme.Hex("#32384A", 255);
      pathBox.BorderThickness = new Thickness(1);
      pathBox.Padding = new Thickness(10, 8, 10, 8);
      pathBox.Margin = new Thickness(0, 0, 0, 14);
      var pathTxt = new TextBlock();
      pathTxt.Text = _opts.InstallDir;
      pathTxt.FontFamily = new FontFamily("Consolas");
      pathTxt.FontSize = 11.5;
      pathTxt.Foreground = WpfTheme.Hex("#E2E8F0", 255);
      pathTxt.TextTrimming = TextTrimming.CharacterEllipsis;
      pathBox.Child = pathTxt;
      stack.Children.Add(pathBox);

      _deleteDataToggle = WpfTheme.CreateToggleSwitch(
        "Also remove saved settings & tab history (%APPDATA%\\JejakGit)",
        _opts.DeleteAppData,
        "#FB7185"
      );
      stack.Children.Add(_deleteDataToggle);

      var btnRow = new Grid();
      btnRow.Margin = new Thickness(0, 20, 0, 0);
      btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(110) });
      btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(12) });
      btnRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

      Button cancelBtn = WpfTheme.CreateSecondaryButton("Cancel", 110, 38);
      cancelBtn.Click += delegate { Close(); };
      Grid.SetColumn(cancelBtn, 0);
      btnRow.Children.Add(cancelBtn);

      Button uninstallBtn = WpfTheme.CreatePrimaryGradientButton("Uninstall", "#E11D48", "#FB7185", "#F43F5E", "#FDA4AF", 38);
      uninstallBtn.Click += delegate {
        _opts.DeleteAppData = _deleteDataToggle.IsChecked == true;
        StartUninstallFlow();
      };
      Grid.SetColumn(uninstallBtn, 2);
      btnRow.Children.Add(uninstallBtn);

      stack.Children.Add(btnRow);
      card.Child = stack;
      Grid.SetColumn(card, 2);
      grid.Children.Add(card);

      SetView(grid);
    }

    private void StartUninstallFlow() {
      List<Process> running = WindowsIntegration.FindRunningApp(_opts.InstallDir);
      if (running.Count > 0) {
        ShowRunningPrompt();
        return;
      }
      BeginUninstall();
    }

    private void ShowRunningPrompt() {
      var card = new Border();
      card.Width = 480;
      card.CornerRadius = new CornerRadius(12);
      card.Background = WpfTheme.Brush(222, 20, 23, 33);
      card.BorderBrush = WpfTheme.Hex("#F59E0B", 150);
      card.BorderThickness = new Thickness(1);
      card.Padding = new Thickness(26, 24, 26, 24);
      card.HorizontalAlignment = HorizontalAlignment.Center;
      card.VerticalAlignment = VerticalAlignment.Center;

      var stack = new StackPanel();
      var title = new TextBlock();
      title.Text = "JejakGit is currently running";
      title.FontFamily = new FontFamily("Segoe UI");
      title.FontSize = 18;
      title.FontWeight = FontWeights.SemiBold;
      title.Foreground = WpfTheme.Hex("#F8FAFC", 255);
      stack.Children.Add(title);

      var desc = new TextBlock();
      desc.Text = "Close JejakGit before removing application files from:\n" + _opts.InstallDir;
      desc.FontFamily = new FontFamily("Segoe UI");
      desc.FontSize = 12.5;
      desc.TextWrapping = TextWrapping.Wrap;
      desc.Foreground = WpfTheme.Hex("#CBD5E1", 255);
      desc.Margin = new Thickness(0, 8, 0, 20);
      stack.Children.Add(desc);

      var btnRow = new StackPanel();
      btnRow.Orientation = Orientation.Horizontal;
      btnRow.HorizontalAlignment = HorizontalAlignment.Right;

      Button cancelBtn = WpfTheme.CreateSecondaryButton("Cancel", 96, 36);
      cancelBtn.Margin = new Thickness(0, 0, 10, 0);
      cancelBtn.Click += delegate { ShowConfirmView(); };

      Button closeBtn = WpfTheme.CreatePrimaryGradientButton("Close App & Uninstall", "#E11D48", "#FB7185", "#F43F5E", "#FDA4AF", 36);
      closeBtn.Padding = new Thickness(16, 0, 16, 0);
      closeBtn.Click += delegate {
        closeBtn.IsEnabled = false;
        ThreadPool.QueueUserWorkItem(delegate {
          WindowsIntegration.CloseRunningApp(_opts.InstallDir);
          Dispatcher.BeginInvoke((Action)delegate { BeginUninstall(); });
        });
      };

      btnRow.Children.Add(cancelBtn);
      btnRow.Children.Add(closeBtn);
      stack.Children.Add(btnRow);

      card.Child = stack;
      SetView(card);
    }

    private void BeginUninstall() {
      _isUninstalling = true;
      _currentPct = 0;

      var card = new Border();
      card.Width = 500;
      card.CornerRadius = new CornerRadius(12);
      card.Background = WpfTheme.Brush(216, 20, 23, 33);
      card.BorderBrush = WpfTheme.Hex("#FB7185", 95);
      card.BorderThickness = new Thickness(1);
      card.Padding = new Thickness(28, 24, 28, 24);
      card.HorizontalAlignment = HorizontalAlignment.Center;
      card.VerticalAlignment = VerticalAlignment.Center;

      var stack = new StackPanel();

      _phaseText = new TextBlock();
      _phaseText.Text = "Removing JejakGit...";
      _phaseText.FontFamily = new FontFamily("Segoe UI");
      _phaseText.FontSize = 17;
      _phaseText.FontWeight = FontWeights.SemiBold;
      _phaseText.Foreground = WpfTheme.Hex("#F8FAFC", 255);
      stack.Children.Add(_phaseText);

      _progressTrack = new Border();
      _progressTrack.Height = 10;
      _progressTrack.CornerRadius = new CornerRadius(5);
      _progressTrack.Background = WpfTheme.Hex("#111520", 255);
      _progressTrack.BorderBrush = WpfTheme.Hex("#2E3446", 255);
      _progressTrack.BorderThickness = new Thickness(1);
      _progressTrack.Margin = new Thickness(0, 16, 0, 10);
      _progressTrack.ClipToBounds = true;

      _progressFill = new Border();
      _progressFill.HorizontalAlignment = HorizontalAlignment.Left;
      _progressFill.Width = 0;
      _progressFill.CornerRadius = new CornerRadius(4);
      var grad = new LinearGradientBrush(
        (Color)ColorConverter.ConvertFromString("#E11D48"),
        (Color)ColorConverter.ConvertFromString("#FB7185"),
        0.0
      );
      grad.Freeze();
      _progressFill.Background = grad;
      _progressTrack.Child = _progressFill;
      _progressTrack.SizeChanged += delegate { UpdateProgressWidth(_currentPct); };
      stack.Children.Add(_progressTrack);

      _statsText = new TextBlock();
      _statsText.Text = "Preparing...";
      _statsText.FontFamily = new FontFamily("Consolas");
      _statsText.FontSize = 11.5;
      _statsText.Foreground = WpfTheme.Hex("#94A3B8", 255);
      stack.Children.Add(_statsText);

      card.Child = stack;
      SetView(card);

      ThreadPool.QueueUserWorkItem(delegate {
        try {
          RunUninstallWork(_opts, delegate(double pct, string phase, string stats) {
            Dispatcher.BeginInvoke((Action)delegate {
              _currentPct = pct;
              UpdateProgressWidth(pct);
              if (!string.IsNullOrEmpty(phase)) _phaseText.Text = phase;
              if (!string.IsNullOrEmpty(stats)) _statsText.Text = stats;
            });
          });
          Dispatcher.BeginInvoke((Action)delegate {
            _isUninstalling = false;
            ShowDoneView();
          });
        } catch (Exception ex) {
          Dispatcher.BeginInvoke((Action)delegate {
            _isUninstalling = false;
            _phaseText.Text = "Uninstall error";
            _statsText.Foreground = WpfTheme.Hex("#FCA5A5", 255);
            _statsText.Text = ex.Message;
          });
        }
      });
    }

    private void UpdateProgressWidth(double pct) {
      if (_progressTrack == null || _progressFill == null) return;
      double maxW = Math.Max(0.0, _progressTrack.ActualWidth - 2.0);
      double targetW = maxW * (Math.Max(0.0, Math.Min(100.0, pct)) / 100.0);
      var anim = new DoubleAnimation(targetW, TimeSpan.FromMilliseconds(140));
      anim.EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut };
      _progressFill.BeginAnimation(FrameworkElement.WidthProperty, anim);
    }

    private void ShowDoneView() {
      var card = new Border();
      card.Width = 480;
      card.CornerRadius = new CornerRadius(12);
      card.Background = WpfTheme.Brush(216, 20, 23, 33);
      card.BorderBrush = WpfTheme.Hex("#32384A", 255);
      card.BorderThickness = new Thickness(1);
      card.Padding = new Thickness(28, 26, 28, 24);
      card.HorizontalAlignment = HorizontalAlignment.Center;
      card.VerticalAlignment = VerticalAlignment.Center;

      var stack = new StackPanel();
      var title = new TextBlock();
      title.Text = "JejakGit has been uninstalled";
      title.FontFamily = new FontFamily("Segoe UI");
      title.FontSize = 20;
      title.FontWeight = FontWeights.Bold;
      title.Foreground = WpfTheme.Hex("#F8FAFC", 255);
      stack.Children.Add(title);

      var note = new TextBlock();
      note.Text = _opts.DeleteAppData
        ? "Application files, shortcuts, Explorer entries, and saved user settings were removed."
        : "Application files, shortcuts, and Explorer entries were removed. Your settings in %APPDATA%\\JejakGit were kept.";
      note.FontFamily = new FontFamily("Segoe UI");
      note.FontSize = 12.5;
      note.TextWrapping = TextWrapping.Wrap;
      note.Foreground = WpfTheme.Hex("#94A3B8", 255);
      note.Margin = new Thickness(0, 10, 0, 22);
      stack.Children.Add(note);

      Button closeBtn = WpfTheme.CreatePrimaryGradientButton("Close", "#475569", "#64748B", "#64748B", "#94A3B8", 38);
      closeBtn.Click += delegate { Close(); };
      stack.Children.Add(closeBtn);

      card.Child = stack;
      SetView(card);
    }

    public static void RunUninstallWork(UninstallOptions opts, Action<double, string, string> report) {
      string installDir = System.IO.Path.GetFullPath(opts.InstallDir.Trim());

      report(15.0, "Closing JejakGit if running...", "15%  •  Checking active processes...");
      WindowsIntegration.CloseRunningApp(installDir);

      report(35.0, "Removing shortcuts & Explorer entries...", "35%  •  Cleaning shortcuts and registry...");
      WindowsIntegration.TryDeleteFile(WindowsIntegration.DesktopShortcutPath());
      WindowsIntegration.TryDeleteFile(WindowsIntegration.StartMenuShortcutPath());
      WindowsIntegration.RemoveContextMenu();
      WindowsIntegration.TryDeleteSubKeyTree(Registry.CurrentUser, WindowsIntegration.UninstallRegKey);
      WindowsIntegration.RemoveLegacyEntries();

      if (opts.DeleteAppData) {
        report(50.0, "Removing saved settings...", "50%  •  Deleting %APPDATA%\\JejakGit...");
        string appDataDir = WindowsIntegration.AppDataSettingsDir();
        if (Directory.Exists(appDataDir)) {
          try {
            Directory.Delete(appDataDir, true);
          } catch {
            // ignore
          }
        }
      }

      report(70.0, "Removing application files...", "70%  •  Deleting files from disk...");
      string selfPath = System.IO.Path.GetFullPath(Process.GetCurrentProcess().MainModule.FileName);
      bool selfInsideDir = selfPath.StartsWith(installDir + System.IO.Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);

      if (Directory.Exists(installDir)) {
        string[] subDirs = Directory.GetDirectories(installDir);
        for (int i = 0; i < subDirs.Length; i++) {
          try {
            Directory.Delete(subDirs[i], true);
          } catch {
            // ignore
          }
        }
        string[] files = Directory.GetFiles(installDir);
        for (int i = 0; i < files.Length; i++) {
          string f = System.IO.Path.GetFullPath(files[i]);
          if (selfInsideDir && string.Equals(f, selfPath, StringComparison.OrdinalIgnoreCase)) {
            continue;
          }
          WindowsIntegration.TryDeleteFile(f);
        }

        if (selfInsideDir) {
          ScheduleSelfCleanup(installDir);
        } else {
          try {
            Directory.Delete(installDir, true);
          } catch {
            // ignore
          }
        }
      }

      report(100.0, "Uninstall complete", "100%  •  Finished");
    }

    private static void ScheduleSelfCleanup(string installDir) {
      try {
        Process.Start(new ProcessStartInfo {
          FileName = "cmd.exe",
          Arguments = "/c timeout /t 2 /nobreak >nul & rmdir /s /q \"" + installDir + "\"",
          CreateNoWindow = true,
          UseShellExecute = false,
          WindowStyle = ProcessWindowStyle.Hidden
        });
      } catch {
        // ignore
      }
    }
  }

  internal static class Program {
    [STAThread]
    private static int Main(string[] args) {
      string detectedDir = WindowsIntegration.ReadRegisteredInstallLocation();
      if (string.IsNullOrEmpty(detectedDir)) {
        string selfDir = System.IO.Path.GetDirectoryName(Process.GetCurrentProcess().MainModule.FileName);
        if (!string.IsNullOrEmpty(selfDir) && File.Exists(System.IO.Path.Combine(selfDir, "JejakGit.exe"))) {
          detectedDir = selfDir;
        } else {
          detectedDir = WindowsIntegration.DefaultInstallDir();
        }
      }

      var opts = new UninstallOptions {
        InstallDir = detectedDir,
        DeleteAppData = false,
        Silent = false
      };

      for (int i = 0; i < args.Length; i++) {
        string arg = args[i].Trim();
        if (arg.Equals("/silent", StringComparison.OrdinalIgnoreCase) ||
            arg.Equals("/S", StringComparison.OrdinalIgnoreCase)) {
          opts.Silent = true;
        } else if (arg.Equals("/delete-app-data", StringComparison.OrdinalIgnoreCase) ||
                   arg.Equals("--delete-app-data", StringComparison.OrdinalIgnoreCase)) {
          opts.DeleteAppData = true;
        } else if (arg.StartsWith("/dir=", StringComparison.OrdinalIgnoreCase)) {
          opts.InstallDir = arg.Substring(5).Trim('"');
        }
      }

      if (opts.Silent) {
        try {
          UninstallWindow.RunUninstallWork(opts, delegate(double pct, string phase, string stats) {
            Console.WriteLine(string.Format("[{0:0}%] {1}", pct, phase));
          });
          return 0;
        } catch (Exception ex) {
          Console.Error.WriteLine(ex.Message);
          return 1;
        }
      }

      var app = new Application();
      var win = new UninstallWindow(opts);
      app.Run(win);
      return 0;
    }
  }
}
