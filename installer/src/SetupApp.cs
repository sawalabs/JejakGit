using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Shapes;
using WinForms = System.Windows.Forms;

[assembly: AssemblyTitle("JejakGit Setup")]
[assembly: AssemblyDescription("JejakGit Desktop Git Client Installer")]
[assembly: AssemblyProduct("JejakGit")]
[assembly: AssemblyCompany("sawalabs")]
[assembly: AssemblyCopyright("Copyright © 2026 sawalabs")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace JejakGitSetup {
  public sealed class SetupOptions {
    public string InstallDir { get; set; }
    public bool CreateDesktopShortcut { get; set; }
    public bool CreateStartMenuShortcut { get; set; }
    public bool AddContextMenu { get; set; }
    public bool LaunchAfterInstall { get; set; }
    public bool Silent { get; set; }
  }

  public sealed class SetupWindow : Window {
    private readonly SetupOptions _opts;
    private readonly AppendedPayloadInfo _payload;
    private readonly string _payloadInitError;

    private Grid _contentHost;
    private Button _minBtn;
    private Button _closeBtn;

    private TextBox _pathInput;
    private TextBlock _spaceText;
    private CheckBox _desktopToggle;
    private CheckBox _startMenuToggle;
    private CheckBox _ctxMenuToggle;
    private CheckBox _launchToggle;

    private Border _progressTrack;
    private Border _progressFill;
    private TextBlock _phaseText;
    private TextBlock _statsText;
    private TextBlock _currentFileText;
    private TextBox _detailsBox;
    private Border _detailsContainer;
    private TextBlock _detailsToggleText;
    private bool _detailsExpanded;
    private double _currentProgressPct;

    private volatile bool _isInstalling;
    private volatile bool _cancelRequested;

    public SetupWindow(SetupOptions opts, AppendedPayloadInfo payload, string payloadInitError) {
      _opts = opts;
      _payload = payload;
      _payloadInitError = payloadInitError;

      Title = "JejakGit Setup";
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
        // ignore icon fallback
      }

      string versionStr = (_payload != null && _payload.Metadata != null && !string.IsNullOrEmpty(_payload.Metadata.appVersion))
        ? "v" + _payload.Metadata.appVersion
        : "v1.0.0";

      Content = WpfTheme.BuildChromeShell(
        "JejakGit Setup",
        versionStr,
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
        if (_isInstalling) {
          MessageBoxResult res = MessageBox.Show(
            this,
            "Installation is currently in progress. Cancel setup?",
            "Cancel JejakGit Setup",
            MessageBoxButton.YesNo,
            MessageBoxImage.Question
          );
          if (res != MessageBoxResult.Yes) return;
          _cancelRequested = true;
        }
        Close();
      };

      if (!string.IsNullOrEmpty(_payloadInitError)) {
        ShowErrorView(_payloadInitError, false);
      } else {
        ShowWelcomeView();
      }
    }

    private void SetView(UIElement view) {
      _contentHost.Children.Clear();
      _contentHost.Children.Add(view);
      WpfTheme.FadeInView(view);
    }

    private FrameworkElement BuildFeatureRow(string pathData, string colorHex, string text) {
      var row = new StackPanel();
      row.Orientation = Orientation.Horizontal;
      row.Margin = new Thickness(0, 6, 0, 6);

      var iconBox = new Border();
      iconBox.Width = 26;
      iconBox.Height = 26;
      iconBox.CornerRadius = new CornerRadius(7);
      iconBox.Background = WpfTheme.Hex(colorHex, 32);
      iconBox.BorderBrush = WpfTheme.Hex(colorHex, 95);
      iconBox.BorderThickness = new Thickness(1);
      iconBox.Margin = new Thickness(0, 0, 11, 0);

      var path = new System.Windows.Shapes.Path();
      path.Data = Geometry.Parse(pathData);
      path.Stroke = WpfTheme.Hex(colorHex, 255);
      path.StrokeThickness = 1.8;
      path.StrokeStartLineCap = PenLineCap.Round;
      path.StrokeEndLineCap = PenLineCap.Round;
      path.Width = 14;
      path.Height = 14;
      path.Stretch = Stretch.Uniform;
      iconBox.Child = path;

      var lbl = new TextBlock();
      lbl.Text = text;
      lbl.Foreground = WpfTheme.Hex("#CBD5E1", 255);
      lbl.FontFamily = new FontFamily("Segoe UI");
      lbl.FontSize = 12.6;
      lbl.VerticalAlignment = VerticalAlignment.Center;

      row.Children.Add(iconBox);
      row.Children.Add(lbl);
      return row;
    }

    private void ShowWelcomeView() {
      var grid = new Grid();
      grid.Margin = new Thickness(28, 12, 28, 24);
      grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(316) });
      grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(24) });
      grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

      // Left column: Hero over background artwork
      var leftStack = new StackPanel();
      leftStack.VerticalAlignment = VerticalAlignment.Center;

      var iconContainer = new Border();
      iconContainer.Width = 60;
      iconContainer.Height = 60;
      iconContainer.CornerRadius = new CornerRadius(15);
      iconContainer.HorizontalAlignment = HorizontalAlignment.Left;
      iconContainer.Margin = new Thickness(0, 0, 0, 16);
      iconContainer.Effect = new DropShadowEffect {
        Color = (Color)ColorConverter.ConvertFromString("#10B981"),
        BlurRadius = 24,
        ShadowDepth = 0,
        Opacity = 0.42
      };

      ImageSource heroSrc = WpfTheme.LoadEmbeddedIconBestFrame("JejakGitIcon.ico");
      if (heroSrc != null) {
        var heroImg = new Image();
        heroImg.Source = heroSrc;
        heroImg.Width = 58;
        heroImg.Height = 58;
        RenderOptions.SetBitmapScalingMode(heroImg, BitmapScalingMode.HighQuality);
        iconContainer.Child = heroImg;
      }
      leftStack.Children.Add(iconContainer);

      var heroTitle = new TextBlock();
      heroTitle.Text = "JejakGit";
      heroTitle.FontFamily = new FontFamily("Segoe UI");
      heroTitle.FontSize = 28;
      heroTitle.FontWeight = FontWeights.Bold;
      heroTitle.Foreground = WpfTheme.Hex("#ECF3F0", 255);
      leftStack.Children.Add(heroTitle);

      var heroSub = new TextBlock();
      heroSub.Text = "Clean multi-repo Git client for tracking every change.";
      heroSub.FontFamily = new FontFamily("Segoe UI");
      heroSub.FontSize = 13.5;
      heroSub.TextWrapping = TextWrapping.Wrap;
      heroSub.Foreground = WpfTheme.Hex("#95A8A1", 255);
      heroSub.Margin = new Thickness(0, 6, 0, 22);
      leftStack.Children.Add(heroSub);

      leftStack.Children.Add(BuildFeatureRow(
        "M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9",
        "#34D399",
        "Multi-repo Tab Groups & visual trail"
      ));
      leftStack.Children.Add(BuildFeatureRow(
        "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 15h6M9 11h6",
        "#38BDF8",
        "Real-time Working Tree & Quick Diff"
      ));
      leftStack.Children.Add(BuildFeatureRow(
        "M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z",
        "#10B981",
        "AI Model & MCP Commit Generator"
      ));

      Grid.SetColumn(leftStack, 0);
      grid.Children.Add(leftStack);

      // Right column: Translucent Dark Card
      var card = new Border();
      card.CornerRadius = new CornerRadius(12);
      card.Background = WpfTheme.Brush(210, 15, 22, 20);
      card.BorderBrush = WpfTheme.Brush(64, 52, 211, 153);
      card.BorderThickness = new Thickness(1);
      card.Padding = new Thickness(22, 20, 22, 18);
      card.VerticalAlignment = VerticalAlignment.Center;

      var cardStack = new StackPanel();

      var cardTitle = new TextBlock();
      cardTitle.Text = "Welcome to JejakGit";
      cardTitle.FontFamily = new FontFamily("Segoe UI");
      cardTitle.FontSize = 17;
      cardTitle.FontWeight = FontWeights.SemiBold;
      cardTitle.Foreground = WpfTheme.Hex("#F1F5F9", 255);
      cardStack.Children.Add(cardTitle);

      var locLabel = new TextBlock();
      locLabel.Text = "Install location";
      locLabel.FontFamily = new FontFamily("Segoe UI");
      locLabel.FontSize = 11.5;
      locLabel.FontWeight = FontWeights.SemiBold;
      locLabel.Foreground = WpfTheme.Hex("#94A3B8", 255);
      locLabel.Margin = new Thickness(0, 14, 0, 6);
      cardStack.Children.Add(locLabel);

      var locRow = new Grid();
      locRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
      locRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(8) });
      locRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

      var pathBorder = new Border();
      pathBorder.CornerRadius = new CornerRadius(8);
      pathBorder.Background = WpfTheme.Hex("#10131C", 240);
      pathBorder.BorderBrush = WpfTheme.Hex("#32384A", 255);
      pathBorder.BorderThickness = new Thickness(1);
      pathBorder.Height = 34;

      _pathInput = new TextBox();
      _pathInput.Text = _opts.InstallDir;
      _pathInput.Background = Brushes.Transparent;
      _pathInput.BorderThickness = new Thickness(0);
      _pathInput.Foreground = WpfTheme.Hex("#E2E8F0", 255);
      _pathInput.CaretBrush = WpfTheme.Hex("#34D399", 255);
      _pathInput.FontFamily = new FontFamily("Consolas");
      _pathInput.FontSize = 11.5;
      _pathInput.VerticalContentAlignment = VerticalAlignment.Center;
      _pathInput.Padding = new Thickness(9, 0, 9, 0);
      _pathInput.TextChanged += delegate { UpdateSpaceEstimate(); };
      pathBorder.Child = _pathInput;
      Grid.SetColumn(pathBorder, 0);
      locRow.Children.Add(pathBorder);

      Button changeBtn = WpfTheme.CreateSecondaryButton("Change...", 0, 34);
      changeBtn.Click += delegate {
        using (var dlg = new WinForms.FolderBrowserDialog()) {
          dlg.Description = "Choose JejakGit installation folder";
          dlg.SelectedPath = _pathInput.Text.Trim();
          if (dlg.ShowDialog() == WinForms.DialogResult.OK && !string.IsNullOrEmpty(dlg.SelectedPath)) {
            string p = dlg.SelectedPath.Trim();
            if (!p.EndsWith("JejakGit", StringComparison.OrdinalIgnoreCase)) {
              p = System.IO.Path.Combine(p, "JejakGit");
            }
            _pathInput.Text = p;
          }
        }
      };
      Grid.SetColumn(changeBtn, 2);
      locRow.Children.Add(changeBtn);
      cardStack.Children.Add(locRow);

      _spaceText = new TextBlock();
      _spaceText.FontFamily = new FontFamily("Segoe UI");
      _spaceText.FontSize = 11;
      _spaceText.Foreground = WpfTheme.Hex("#64748B", 255);
      _spaceText.Margin = new Thickness(0, 6, 0, 12);
      cardStack.Children.Add(_spaceText);
      UpdateSpaceEstimate();

      _desktopToggle = WpfTheme.CreateToggleSwitch("Create Desktop shortcut", _opts.CreateDesktopShortcut, "#10B981");
      _startMenuToggle = WpfTheme.CreateToggleSwitch("Create Start Menu shortcut", _opts.CreateStartMenuShortcut, "#10B981");
      _ctxMenuToggle = WpfTheme.CreateToggleSwitch("Add \"Open with JejakGit\" to folder right-click menu", _opts.AddContextMenu, "#10B981");
      cardStack.Children.Add(_desktopToggle);
      cardStack.Children.Add(_startMenuToggle);
      cardStack.Children.Add(_ctxMenuToggle);

      Button installBtn = WpfTheme.CreatePrimaryGradientButton("Install JejakGit", "#059669", "#10B981", "#10B981", "#34D399", 40);
      installBtn.Margin = new Thickness(0, 16, 0, 10);
      installBtn.Click += delegate {
        _opts.InstallDir = _pathInput.Text.Trim();
        _opts.CreateDesktopShortcut = _desktopToggle.IsChecked == true;
        _opts.CreateStartMenuShortcut = _startMenuToggle.IsChecked == true;
        _opts.AddContextMenu = _ctxMenuToggle.IsChecked == true;
        StartInstallFlow();
      };
      cardStack.Children.Add(installBtn);

      var upgradeNote = new TextBlock();
      upgradeNote.Text = "Existing settings & tab groups are preserved on upgrade.";
      upgradeNote.FontFamily = new FontFamily("Segoe UI");
      upgradeNote.FontSize = 11;
      upgradeNote.Foreground = WpfTheme.Hex("#94A3B8", 220);
      upgradeNote.HorizontalAlignment = HorizontalAlignment.Center;
      cardStack.Children.Add(upgradeNote);

      card.Child = cardStack;
      Grid.SetColumn(card, 2);
      grid.Children.Add(card);

      SetView(grid);
    }

    private void UpdateSpaceEstimate() {
      if (_spaceText == null) return;
      long reqBytes = (_payload != null && _payload.Metadata != null && _payload.Metadata.uncompressedBytes > 0)
        ? _payload.Metadata.uncompressedBytes
        : 280L * 1024L * 1024L;
      long freeBytes = WindowsIntegration.GetFreeDriveBytes(_pathInput != null ? _pathInput.Text : _opts.InstallDir);
      string reqStr = WindowsIntegration.FormatBytes(reqBytes);
      string freeStr = freeBytes >= 0 ? WindowsIntegration.FormatBytes(freeBytes) : "Unknown";
      _spaceText.Text = string.Format("Requires ~{0}  •  Free space: {1}", reqStr, freeStr);
    }

    private void StartInstallFlow() {
      if (string.IsNullOrEmpty(_opts.InstallDir)) {
        ShowErrorView("Please specify a valid destination directory.", true);
        return;
      }

      List<Process> running = WindowsIntegration.FindRunningApp(_opts.InstallDir);
      if (running.Count > 0) {
        ShowRunningAppPrompt();
        return;
      }

      BeginExtraction();
    }

    private void ShowRunningAppPrompt() {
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

      var badge = new Border();
      badge.Width = 44;
      badge.Height = 44;
      badge.CornerRadius = new CornerRadius(22);
      badge.Background = WpfTheme.Hex("#F59E0B", 35);
      badge.BorderBrush = WpfTheme.Hex("#F59E0B", 140);
      badge.BorderThickness = new Thickness(1);
      badge.HorizontalAlignment = HorizontalAlignment.Left;
      badge.Margin = new Thickness(0, 0, 0, 14);
      var badgeTxt = new TextBlock();
      badgeTxt.Text = "!";
      badgeTxt.FontFamily = new FontFamily("Segoe UI");
      badgeTxt.FontSize = 20;
      badgeTxt.FontWeight = FontWeights.Bold;
      badgeTxt.Foreground = WpfTheme.Hex("#FBBF24", 255);
      badgeTxt.HorizontalAlignment = HorizontalAlignment.Center;
      badgeTxt.VerticalAlignment = VerticalAlignment.Center;
      badge.Child = badgeTxt;
      stack.Children.Add(badge);

      var title = new TextBlock();
      title.Text = "JejakGit is currently running";
      title.FontFamily = new FontFamily("Segoe UI");
      title.FontSize = 18;
      title.FontWeight = FontWeights.SemiBold;
      title.Foreground = WpfTheme.Hex("#F8FAFC", 255);
      stack.Children.Add(title);

      var desc = new TextBlock();
      desc.Text = "JejakGit must be closed before setup can update files in:\n" + _opts.InstallDir;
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
      cancelBtn.Click += delegate { ShowWelcomeView(); };

      Button closeAndContinueBtn = WpfTheme.CreatePrimaryGradientButton("Close App & Continue", "#059669", "#10B981", "#10B981", "#34D399", 36);
      closeAndContinueBtn.Padding = new Thickness(16, 0, 16, 0);
      closeAndContinueBtn.Click += delegate {
        closeAndContinueBtn.IsEnabled = false;
        ThreadPool.QueueUserWorkItem(delegate {
          WindowsIntegration.CloseRunningApp(_opts.InstallDir);
          Dispatcher.BeginInvoke((Action)delegate { BeginExtraction(); });
        });
      };

      btnRow.Children.Add(cancelBtn);
      btnRow.Children.Add(closeAndContinueBtn);
      stack.Children.Add(btnRow);

      card.Child = stack;
      SetView(card);
    }

    private void BeginExtraction() {
      _isInstalling = true;
      _cancelRequested = false;
      _currentProgressPct = 0;

      var card = new Border();
      card.Width = 540;
      card.CornerRadius = new CornerRadius(12);
      card.Background = WpfTheme.Brush(216, 15, 22, 20);
      card.BorderBrush = WpfTheme.Brush(72, 52, 211, 153);
      card.BorderThickness = new Thickness(1);
      card.Padding = new Thickness(28, 24, 28, 24);
      card.HorizontalAlignment = HorizontalAlignment.Center;
      card.VerticalAlignment = VerticalAlignment.Center;

      var stack = new StackPanel();

      // Pulsing emblem header
      var headerRow = new StackPanel();
      headerRow.Orientation = Orientation.Horizontal;
      headerRow.Margin = new Thickness(0, 0, 0, 16);

      var pulseEmblem = new Border();
      pulseEmblem.Width = 40;
      pulseEmblem.Height = 40;
      pulseEmblem.CornerRadius = new CornerRadius(10);
      pulseEmblem.Margin = new Thickness(0, 0, 14, 0);
      pulseEmblem.RenderTransformOrigin = new Point(0.5, 0.5);
      pulseEmblem.RenderTransform = new ScaleTransform(1.0, 1.0);
      ImageSource iconSrc = WpfTheme.LoadEmbeddedIconBestFrame("JejakGitIcon.ico");
      if (iconSrc != null) {
        var img = new Image();
        img.Source = iconSrc;
        img.Width = 38;
        img.Height = 38;
        RenderOptions.SetBitmapScalingMode(img, BitmapScalingMode.HighQuality);
        pulseEmblem.Child = img;
      }

      var pulseAnim = new DoubleAnimation(0.75, 1.0, TimeSpan.FromMilliseconds(900));
      pulseAnim.AutoReverse = true;
      pulseAnim.RepeatBehavior = RepeatBehavior.Forever;
      pulseEmblem.BeginAnimation(UIElement.OpacityProperty, pulseAnim);

      headerRow.Children.Add(pulseEmblem);

      var titleStack = new StackPanel();
      titleStack.VerticalAlignment = VerticalAlignment.Center;
      _phaseText = new TextBlock();
      _phaseText.Text = "Verifying installer payload...";
      _phaseText.FontFamily = new FontFamily("Segoe UI");
      _phaseText.FontSize = 16.5;
      _phaseText.FontWeight = FontWeights.SemiBold;
      _phaseText.Foreground = WpfTheme.Hex("#F8FAFC", 255);
      titleStack.Children.Add(_phaseText);

      var subDest = new TextBlock();
      subDest.Text = _opts.InstallDir;
      subDest.FontFamily = new FontFamily("Consolas");
      subDest.FontSize = 11;
      subDest.Foreground = WpfTheme.Hex("#64748B", 255);
      subDest.TextTrimming = TextTrimming.CharacterEllipsis;
      subDest.Margin = new Thickness(0, 2, 0, 0);
      titleStack.Children.Add(subDest);

      headerRow.Children.Add(titleStack);
      stack.Children.Add(headerRow);

      // Gradient Progress Bar
      _progressTrack = new Border();
      _progressTrack.Height = 10;
      _progressTrack.CornerRadius = new CornerRadius(5);
      _progressTrack.Background = WpfTheme.Hex("#111520", 255);
      _progressTrack.BorderBrush = WpfTheme.Hex("#2E3446", 255);
      _progressTrack.BorderThickness = new Thickness(1);
      _progressTrack.ClipToBounds = true;

      _progressFill = new Border();
      _progressFill.HorizontalAlignment = HorizontalAlignment.Left;
      _progressFill.Width = 0;
      _progressFill.CornerRadius = new CornerRadius(4);
      var grad = new LinearGradientBrush(
        (Color)ColorConverter.ConvertFromString("#10B981"),
        (Color)ColorConverter.ConvertFromString("#38BDF8"),
        0.0
      );
      grad.Freeze();
      _progressFill.Background = grad;
      _progressTrack.Child = _progressFill;
      _progressTrack.SizeChanged += delegate {
        UpdateProgressWidth(_currentProgressPct);
      };
      stack.Children.Add(_progressTrack);

      _statsText = new TextBlock();
      _statsText.Text = "0%  •  Preparing...";
      _statsText.FontFamily = new FontFamily("Consolas");
      _statsText.FontSize = 11.5;
      _statsText.Foreground = WpfTheme.Hex("#CBD5E1", 255);
      _statsText.Margin = new Thickness(0, 10, 0, 2);
      stack.Children.Add(_statsText);

      _currentFileText = new TextBlock();
      _currentFileText.Text = "Initializing stream...";
      _currentFileText.FontFamily = new FontFamily("Consolas");
      _currentFileText.FontSize = 10.5;
      _currentFileText.Foreground = WpfTheme.Hex("#64748B", 255);
      _currentFileText.TextTrimming = TextTrimming.CharacterEllipsis;
      stack.Children.Add(_currentFileText);

      // Collapsible Details toggle
      _detailsExpanded = false;
      var detailsBtn = new TextBlock();
      detailsBtn.Margin = new Thickness(0, 12, 0, 0);
      detailsBtn.Cursor = Cursors.Hand;
      detailsBtn.FontFamily = new FontFamily("Segoe UI");
      detailsBtn.FontSize = 11.5;
      detailsBtn.Foreground = WpfTheme.Hex("#34D399", 255);
      detailsBtn.Text = "▸ Show extraction details";
      _detailsToggleText = detailsBtn;

      _detailsContainer = new Border();
      _detailsContainer.Visibility = Visibility.Collapsed;
      _detailsContainer.Margin = new Thickness(0, 8, 0, 0);
      _detailsContainer.CornerRadius = new CornerRadius(8);
      _detailsContainer.Background = WpfTheme.Hex("#0D1018", 240);
      _detailsContainer.BorderBrush = WpfTheme.Hex("#282F42", 255);
      _detailsContainer.BorderThickness = new Thickness(1);
      _detailsContainer.Height = 110;

      _detailsBox = new TextBox();
      _detailsBox.IsReadOnly = true;
      _detailsBox.Background = Brushes.Transparent;
      _detailsBox.BorderThickness = new Thickness(0);
      _detailsBox.Foreground = WpfTheme.Hex("#94A3B8", 255);
      _detailsBox.FontFamily = new FontFamily("Consolas");
      _detailsBox.FontSize = 10.5;
      _detailsBox.Padding = new Thickness(8);
      _detailsBox.VerticalScrollBarVisibility = ScrollBarVisibility.Auto;
      _detailsBox.TextWrapping = TextWrapping.NoWrap;
      _detailsContainer.Child = _detailsBox;

      detailsBtn.MouseLeftButtonDown += delegate {
        _detailsExpanded = !_detailsExpanded;
        _detailsContainer.Visibility = _detailsExpanded ? Visibility.Visible : Visibility.Collapsed;
        _detailsToggleText.Text = _detailsExpanded ? "▾ Hide extraction details" : "▸ Show extraction details";
      };

      stack.Children.Add(detailsBtn);
      stack.Children.Add(_detailsContainer);

      card.Child = stack;
      SetView(card);

      ThreadPool.QueueUserWorkItem(delegate {
        try {
          RunInstallationWork(
            _opts,
            _payload,
            delegate { return _cancelRequested; },
            delegate(double pct, string phase, string stats, string curFile, string logLine) {
              Dispatcher.BeginInvoke((Action)delegate {
                _currentProgressPct = pct;
                UpdateProgressWidth(pct);
                if (!string.IsNullOrEmpty(phase)) _phaseText.Text = phase;
                if (!string.IsNullOrEmpty(stats)) _statsText.Text = stats;
                if (!string.IsNullOrEmpty(curFile)) _currentFileText.Text = curFile;
                if (!string.IsNullOrEmpty(logLine) && _detailsBox != null) {
                  _detailsBox.AppendText(logLine + Environment.NewLine);
                  _detailsBox.ScrollToEnd();
                }
              });
            }
          );

          Dispatcher.BeginInvoke((Action)delegate {
            _isInstalling = false;
            if (!_cancelRequested) {
              ShowCompleteView();
            }
          });
        } catch (Exception ex) {
          Dispatcher.BeginInvoke((Action)delegate {
            _isInstalling = false;
            ShowErrorView(ex.Message, true);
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

    private void ShowCompleteView() {
      var card = new Border();
      card.Width = 500;
      card.CornerRadius = new CornerRadius(12);
      card.Background = WpfTheme.Brush(216, 20, 23, 33);
      card.BorderBrush = WpfTheme.Hex("#22C55E", 125);
      card.BorderThickness = new Thickness(1);
      card.Padding = new Thickness(28, 26, 28, 24);
      card.HorizontalAlignment = HorizontalAlignment.Center;
      card.VerticalAlignment = VerticalAlignment.Center;

      var stack = new StackPanel();

      var checkBadge = new Border();
      checkBadge.Width = 52;
      checkBadge.Height = 52;
      checkBadge.CornerRadius = new CornerRadius(26);
      checkBadge.Background = WpfTheme.Hex("#22C55E", 35);
      checkBadge.BorderBrush = WpfTheme.Hex("#22C55E", 150);
      checkBadge.BorderThickness = new Thickness(1.5);
      checkBadge.HorizontalAlignment = HorizontalAlignment.Left;
      checkBadge.Margin = new Thickness(0, 0, 0, 16);
      checkBadge.Effect = new DropShadowEffect {
        Color = (Color)ColorConverter.ConvertFromString("#22C55E"),
        BlurRadius = 20,
        ShadowDepth = 0,
        Opacity = 0.45
      };

      var checkPath = new System.Windows.Shapes.Path();
      checkPath.Data = Geometry.Parse("M20 6L9 17l-5-5");
      checkPath.Stroke = WpfTheme.Hex("#4ADE80", 255);
      checkPath.StrokeThickness = 2.6;
      checkPath.StrokeStartLineCap = PenLineCap.Round;
      checkPath.StrokeEndLineCap = PenLineCap.Round;
      checkPath.Width = 24;
      checkPath.Height = 24;
      checkPath.Stretch = Stretch.Uniform;
      checkBadge.Child = checkPath;
      stack.Children.Add(checkBadge);

      var title = new TextBlock();
      title.Text = "JejakGit is ready";
      title.FontFamily = new FontFamily("Segoe UI");
      title.FontSize = 22;
      title.FontWeight = FontWeights.Bold;
      title.Foreground = WpfTheme.Hex("#F8FAFC", 255);
      stack.Children.Add(title);

      var desc = new TextBlock();
      desc.Text = "Your desktop Git workspace has been installed to:";
      desc.FontFamily = new FontFamily("Segoe UI");
      desc.FontSize = 13;
      desc.Foreground = WpfTheme.Hex("#94A3B8", 255);
      desc.Margin = new Thickness(0, 6, 0, 4);
      stack.Children.Add(desc);

      var pathRow = new StackPanel();
      pathRow.Orientation = Orientation.Horizontal;
      pathRow.Margin = new Thickness(0, 0, 0, 18);

      var pathTxt = new TextBlock();
      pathTxt.Text = _opts.InstallDir;
      pathTxt.FontFamily = new FontFamily("Consolas");
      pathTxt.FontSize = 11.5;
      pathTxt.Foreground = WpfTheme.Hex("#CBD5E1", 255);
      pathTxt.TextTrimming = TextTrimming.CharacterEllipsis;
      pathTxt.MaxWidth = 315;
      pathRow.Children.Add(pathTxt);

      var openLink = new TextBlock();
      openLink.Text = "Open install folder";
      openLink.FontFamily = new FontFamily("Segoe UI");
      openLink.FontSize = 11.5;
      openLink.Foreground = WpfTheme.Hex("#34D399", 255);
      openLink.TextDecorations = TextDecorations.Underline;
      openLink.Cursor = Cursors.Hand;
      openLink.Margin = new Thickness(12, 0, 0, 0);
      openLink.MouseLeftButtonDown += delegate {
        try {
          Process.Start(new ProcessStartInfo {
            FileName = "explorer.exe",
            Arguments = "\"" + _opts.InstallDir + "\"",
            UseShellExecute = true
          });
        } catch {
          // ignore
        }
      };
      pathRow.Children.Add(openLink);
      stack.Children.Add(pathRow);

      _launchToggle = WpfTheme.CreateToggleSwitch("Launch JejakGit now", _opts.LaunchAfterInstall, "#10B981");
      stack.Children.Add(_launchToggle);

      Button finishBtn = WpfTheme.CreatePrimaryGradientButton("Finish", "#16A34A", "#22C55E", "#22C55E", "#4ADE80", 40);
      finishBtn.Margin = new Thickness(0, 16, 0, 0);
      finishBtn.Click += delegate {
        if (_launchToggle.IsChecked == true) {
          LaunchInstalledApp(_opts.InstallDir, _payload);
        }
        Close();
      };
      stack.Children.Add(finishBtn);

      card.Child = stack;
      SetView(card);
    }

    private void ShowErrorView(string message, bool allowRetry) {
      var card = new Border();
      card.Width = 500;
      card.CornerRadius = new CornerRadius(12);
      card.Background = WpfTheme.Brush(222, 20, 23, 33);
      card.BorderBrush = WpfTheme.Hex("#EF4444", 150);
      card.BorderThickness = new Thickness(1);
      card.Padding = new Thickness(26, 24, 26, 24);
      card.HorizontalAlignment = HorizontalAlignment.Center;
      card.VerticalAlignment = VerticalAlignment.Center;

      var stack = new StackPanel();

      var title = new TextBlock();
      title.Text = "Installation could not complete";
      title.FontFamily = new FontFamily("Segoe UI");
      title.FontSize = 18;
      title.FontWeight = FontWeights.SemiBold;
      title.Foreground = WpfTheme.Hex("#F8FAFC", 255);
      stack.Children.Add(title);

      var errBox = new Border();
      errBox.CornerRadius = new CornerRadius(8);
      errBox.Background = WpfTheme.Hex("#EF4444", 26);
      errBox.BorderBrush = WpfTheme.Hex("#EF4444", 95);
      errBox.BorderThickness = new Thickness(1);
      errBox.Padding = new Thickness(12);
      errBox.Margin = new Thickness(0, 12, 0, 18);

      var errText = new TextBlock();
      errText.Text = message;
      errText.FontFamily = new FontFamily("Consolas");
      errText.FontSize = 11.5;
      errText.Foreground = WpfTheme.Hex("#FCA5A5", 255);
      errText.TextWrapping = TextWrapping.Wrap;
      errBox.Child = errText;
      stack.Children.Add(errBox);

      var btnRow = new StackPanel();
      btnRow.Orientation = Orientation.Horizontal;
      btnRow.HorizontalAlignment = HorizontalAlignment.Right;

      Button closeBtn = WpfTheme.CreateSecondaryButton("Close", 96, 36);
      closeBtn.Click += delegate { Close(); };
      btnRow.Children.Add(closeBtn);

      if (allowRetry) {
        closeBtn.Margin = new Thickness(0, 0, 10, 0);
        Button retryBtn = WpfTheme.CreatePrimaryGradientButton("Retry", "#059669", "#10B981", "#10B981", "#34D399", 36);
        retryBtn.Padding = new Thickness(18, 0, 18, 0);
        retryBtn.Click += delegate { ShowWelcomeView(); };
        btnRow.Children.Add(retryBtn);
      }

      stack.Children.Add(btnRow);
      card.Child = stack;
      SetView(card);
    }

    public static void LaunchInstalledApp(string installDir, AppendedPayloadInfo payload) {
      string mainExeName = (payload != null && payload.Metadata != null && !string.IsNullOrEmpty(payload.Metadata.mainExe))
        ? payload.Metadata.mainExe
        : "JejakGit.exe";
      string exePath = System.IO.Path.Combine(installDir, mainExeName);
      if (File.Exists(exePath)) {
        Process.Start(new ProcessStartInfo {
          FileName = exePath,
          WorkingDirectory = installDir,
          UseShellExecute = true
        });
      }
    }

    public static void RunInstallationWork(
      SetupOptions opts,
      AppendedPayloadInfo payload,
      Func<bool> isCancelled,
      Action<double, string, string, string, string> report
    ) {
      if (payload == null) {
        throw new InvalidOperationException("No installation payload found inside this executable.");
      }

      string targetDir = System.IO.Path.GetFullPath(opts.InstallDir.Trim());
      string mainExeName = (payload.Metadata != null && !string.IsNullOrEmpty(payload.Metadata.mainExe))
        ? payload.Metadata.mainExe
        : "JejakGit.exe";
      string exePath = System.IO.Path.Combine(targetDir, mainExeName);
      string uninstallExePath = System.IO.Path.Combine(targetDir, "Uninstall.exe");

      report(3.0, "Verifying payload integrity...", "Checking SHA-256 checksum...", "JejakGit-Payload.zip", "Verifying embedded payload SHA-256...");
      PayloadReader.VerifyPayloadSha256(payload);
      if (isCancelled()) return;

      report(8.0, "Preparing installation directory...", "Creating folder...", targetDir, "Target directory: " + targetDir);
      Directory.CreateDirectory(targetDir);

      long totalUncompressed = (payload.Metadata != null && payload.Metadata.uncompressedBytes > 0)
        ? payload.Metadata.uncompressedBytes
        : payload.PayloadLength;
      long extractedBytes = 0;
      int extractedFiles = 0;
      int totalFilesHint = (payload.Metadata != null && payload.Metadata.fileCount > 0)
        ? payload.Metadata.fileCount
        : 1;

      using (var fs = new FileStream(payload.ExePath, FileMode.Open, FileAccess.Read, FileShare.Read))
      using (var bounded = new BoundedReadStream(fs, payload.PayloadOffset, payload.PayloadLength))
      using (var archive = new ZipArchive(bounded, ZipArchiveMode.Read)) {
        int totalEntries = Math.Max(totalFilesHint, archive.Entries.Count);
        byte[] copyBuf = new byte[65536];
        long lastUiTick = 0;

        for (int i = 0; i < archive.Entries.Count; i++) {
          if (isCancelled()) return;
          ZipArchiveEntry entry = archive.Entries[i];
          string relPath = entry.FullName.Replace('/', System.IO.Path.DirectorySeparatorChar);
          string destPath = System.IO.Path.GetFullPath(System.IO.Path.Combine(targetDir, relPath));

          if (!destPath.StartsWith(targetDir + System.IO.Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) &&
              !string.Equals(destPath, targetDir, StringComparison.OrdinalIgnoreCase)) {
            continue;
          }

          if (string.IsNullOrEmpty(entry.Name)) {
            Directory.CreateDirectory(destPath);
            continue;
          }

          string parentDir = System.IO.Path.GetDirectoryName(destPath);
          if (!string.IsNullOrEmpty(parentDir)) {
            Directory.CreateDirectory(parentDir);
          }

          using (Stream entryStream = entry.Open())
          using (var outFs = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None)) {
            int read;
            while ((read = entryStream.Read(copyBuf, 0, copyBuf.Length)) > 0) {
              outFs.Write(copyBuf, 0, read);
              extractedBytes += read;
            }
          }

          extractedFiles++;
          long nowTick = Environment.TickCount;
          if (nowTick - lastUiTick >= 60 || extractedFiles == archive.Entries.Count) {
            lastUiTick = nowTick;
            double ratio = totalUncompressed > 0
              ? Math.Min(1.0, extractedBytes / (double)totalUncompressed)
              : (extractedFiles / (double)totalEntries);
            double pct = 10.0 + ratio * 76.0;
            string stats = string.Format(
              "{0:0}%  •  {1} / {2}  •  {3} files",
              pct,
              WindowsIntegration.FormatBytes(extractedBytes),
              WindowsIntegration.FormatBytes(totalUncompressed),
              extractedFiles
            );
            report(pct, "Extracting JejakGit files...", stats, entry.FullName, "Extracted " + entry.FullName);
          }
        }
      }

      if (isCancelled()) return;

      report(90.0, "Creating shortcuts...", "90%  •  Configuring Windows shortcuts...", "Desktop & Start Menu", "Applying shortcut preferences...");
      if (opts.CreateDesktopShortcut) {
        WindowsIntegration.CreateShortcut(
          WindowsIntegration.DesktopShortcutPath(),
          exePath,
          targetDir,
          exePath,
          "JejakGit — Git Desktop Client"
        );
      } else {
        WindowsIntegration.TryDeleteFile(WindowsIntegration.DesktopShortcutPath());
      }

      if (opts.CreateStartMenuShortcut) {
        WindowsIntegration.CreateShortcut(
          WindowsIntegration.StartMenuShortcutPath(),
          exePath,
          targetDir,
          exePath,
          "JejakGit — Git Desktop Client"
        );
      } else {
        WindowsIntegration.TryDeleteFile(WindowsIntegration.StartMenuShortcutPath());
      }

      if (opts.AddContextMenu) {
        report(94.0, "Registering Explorer menu...", "94%  •  Adding folder context menu...", "HKCU\\Software\\Classes\\Directory", "Registered Open with JejakGit context menu");
        WindowsIntegration.RegisterContextMenu(exePath);
      } else {
        WindowsIntegration.RemoveContextMenu();
      }

      try {
        File.WriteAllText(
          System.IO.Path.Combine(targetDir, ".jejakgit-install"),
          "JejakGit " + ((payload.Metadata != null && !string.IsNullOrEmpty(payload.Metadata.appVersion)) ? payload.Metadata.appVersion : "1.0.0")
        );
      } catch {
        // non-fatal marker write
      }

      report(97.0, "Finishing setup...", "97%  •  Registering Apps & Features...", "Uninstall.exe", "Registering HKCU Uninstall entry");
      string appVer = (payload.Metadata != null && !string.IsNullOrEmpty(payload.Metadata.appVersion))
        ? payload.Metadata.appVersion
        : "1.0.0";
      WindowsIntegration.RegisterUninstallEntry(targetDir, exePath, uninstallExePath, appVer, totalUncompressed);

      report(100.0, "Installation complete!", "100%  •  Ready to launch", exePath, "Setup completed successfully.");
    }
  }

  internal static class Program {
    [STAThread]
    private static int Main(string[] args) {
      var opts = new SetupOptions {
        InstallDir = WindowsIntegration.DefaultInstallDir(),
        CreateDesktopShortcut = true,
        CreateStartMenuShortcut = true,
        AddContextMenu = true,
        LaunchAfterInstall = true,
        Silent = false
      };

      for (int i = 0; i < args.Length; i++) {
        string arg = args[i].Trim();
        if (arg.Equals("/silent", StringComparison.OrdinalIgnoreCase) ||
            arg.Equals("/S", StringComparison.OrdinalIgnoreCase)) {
          opts.Silent = true;
        } else if (arg.StartsWith("/dir=", StringComparison.OrdinalIgnoreCase)) {
          opts.InstallDir = arg.Substring(5).Trim('"');
        } else if (arg.StartsWith("/D=", StringComparison.OrdinalIgnoreCase)) {
          opts.InstallDir = arg.Substring(3).Trim('"');
        } else if (arg.Equals("/no-desktop", StringComparison.OrdinalIgnoreCase)) {
          opts.CreateDesktopShortcut = false;
        } else if (arg.Equals("/no-startmenu", StringComparison.OrdinalIgnoreCase)) {
          opts.CreateStartMenuShortcut = false;
        } else if (arg.Equals("/no-context-menu", StringComparison.OrdinalIgnoreCase)) {
          opts.AddContextMenu = false;
        } else if (arg.Equals("/no-launch", StringComparison.OrdinalIgnoreCase)) {
          opts.LaunchAfterInstall = false;
        }
      }

      AppendedPayloadInfo payload = null;
      string payloadError = null;
      try {
        payload = PayloadReader.ReadFromSelf();
      } catch (Exception ex) {
        payloadError = ex.Message;
      }

      if (opts.Silent) {
        try {
          if (!string.IsNullOrEmpty(payloadError)) {
            throw new InvalidOperationException(payloadError);
          }
          WindowsIntegration.CloseRunningApp(opts.InstallDir);
          SetupWindow.RunInstallationWork(
            opts,
            payload,
            delegate { return false; },
            delegate(double pct, string phase, string stats, string file, string log) {
              if (!string.IsNullOrEmpty(log)) {
                Console.WriteLine(string.Format("[{0:0}%] {1}", pct, log));
              }
            }
          );
          if (opts.LaunchAfterInstall) {
            SetupWindow.LaunchInstalledApp(opts.InstallDir, payload);
          }
          return 0;
        } catch (Exception ex) {
          Console.Error.WriteLine(ex.Message);
          return 1;
        }
      }

      var app = new Application();
      var win = new SetupWindow(opts, payload, payloadError);
      app.Run(win);
      return 0;
    }
  }
}
