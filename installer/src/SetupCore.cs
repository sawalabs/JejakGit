using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using Microsoft.Win32;

namespace JejakGitSetup {
  public sealed class PayloadMetadata {
    public string appVersion { get; set; }
    public long uncompressedBytes { get; set; }
    public int fileCount { get; set; }
    public string mainExe { get; set; }
    public string sha256 { get; set; }
  }

  public sealed class AppendedPayloadInfo {
    public string ExePath { get; set; }
    public long PayloadOffset { get; set; }
    public long PayloadLength { get; set; }
    public PayloadMetadata Metadata { get; set; }
  }

  public sealed class BoundedReadStream : Stream {
    private readonly Stream _inner;
    private readonly long _offset;
    private readonly long _length;
    private long _position;

    public BoundedReadStream(Stream inner, long offset, long length) {
      _inner = inner;
      _offset = offset;
      _length = length;
      _position = 0;
      _inner.Seek(_offset, SeekOrigin.Begin);
    }

    public override bool CanRead { get { return true; } }
    public override bool CanSeek { get { return true; } }
    public override bool CanWrite { get { return false; } }
    public override long Length { get { return _length; } }

    public override long Position {
      get { return _position; }
      set { Seek(value, SeekOrigin.Begin); }
    }

    public override void Flush() { }

    public override int Read(byte[] buffer, int offset, int count) {
      long remaining = _length - _position;
      if (remaining <= 0) return 0;
      if (count > remaining) count = (int)remaining;
      _inner.Seek(_offset + _position, SeekOrigin.Begin);
      int read = _inner.Read(buffer, offset, count);
      _position += read;
      return read;
    }

    public override long Seek(long offset, SeekOrigin origin) {
      long next;
      if (origin == SeekOrigin.Begin) next = offset;
      else if (origin == SeekOrigin.Current) next = _position + offset;
      else next = _length + offset;

      if (next < 0) next = 0;
      if (next > _length) next = _length;
      _position = next;
      _inner.Seek(_offset + _position, SeekOrigin.Begin);
      return _position;
    }

    public override void SetLength(long value) { throw new NotSupportedException(); }
    public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
  }

  public static class PayloadReader {
    private static readonly byte[] MagicBytes = Encoding.ASCII.GetBytes("JGSETU01");

    public static AppendedPayloadInfo ReadFromSelf() {
      string exePath = Process.GetCurrentProcess().MainModule.FileName;
      return ReadFromFile(exePath);
    }

    public static AppendedPayloadInfo ReadFromFile(string exePath) {
      using (var fs = new FileStream(exePath, FileMode.Open, FileAccess.Read, FileShare.Read)) {
        if (fs.Length < 32) {
          throw new InvalidDataException("Installer executable does not contain an appended payload.");
        }

        long totalLen = fs.Length;
        int tailLen = (int)Math.Min(totalLen, 65536L);
        long scanStart = totalLen - tailLen;
        byte[] tailBuf = new byte[tailLen];
        fs.Seek(scanStart, SeekOrigin.Begin);
        int tailRead = 0;
        while (tailRead < tailLen) {
          int n = fs.Read(tailBuf, tailRead, tailLen - tailRead);
          if (n <= 0) break;
          tailRead += n;
        }

        int magicPos = -1;
        for (int i = tailRead - 8; i >= 24; i--) {
          bool match = true;
          for (int j = 0; j < 8; j++) {
            if (tailBuf[i + j] != MagicBytes[j]) {
              match = false;
              break;
            }
          }
          if (match) {
            magicPos = i;
            break;
          }
        }

        if (magicPos < 24) {
          throw new InvalidDataException("Invalid JejakGit installer trailer magic.");
        }

        long trailerOffset = scanStart + (long)magicPos - 24L;
        fs.Seek(trailerOffset, SeekOrigin.Begin);
        using (var br = new BinaryReader(fs, Encoding.UTF8, true)) {
          ulong metaLen = br.ReadUInt64();
          ulong payloadOffset = br.ReadUInt64();
          ulong payloadLen = br.ReadUInt64();
          byte[] magic = br.ReadBytes(8);

          for (int i = 0; i < 8; i++) {
            if (magic[i] != MagicBytes[i]) {
              throw new InvalidDataException("Invalid JejakGit installer trailer magic.");
            }
          }

          long metaOffset = (long)payloadOffset + (long)payloadLen;
          if (metaOffset + (long)metaLen != trailerOffset) {
            throw new InvalidDataException("Corrupt JejakGit installer payload offsets.");
          }

          fs.Seek(metaOffset, SeekOrigin.Begin);
          byte[] metaBytes = new byte[(int)metaLen];
          int offset = 0;
          while (offset < metaBytes.Length) {
            int n = fs.Read(metaBytes, offset, metaBytes.Length - offset);
            if (n <= 0) break;
            offset += n;
          }

          string json = Encoding.UTF8.GetString(metaBytes);
          var serializer = new JavaScriptSerializer();
          PayloadMetadata meta = serializer.Deserialize<PayloadMetadata>(json);
          if (meta == null) {
            throw new InvalidDataException("Failed to deserialize payload metadata.");
          }

          var info = new AppendedPayloadInfo();
          info.ExePath = exePath;
          info.PayloadOffset = (long)payloadOffset;
          info.PayloadLength = (long)payloadLen;
          info.Metadata = meta;
          return info;
        }
      }
    }

    public static void VerifyPayloadSha256(AppendedPayloadInfo info) {
      if (info == null || info.Metadata == null || string.IsNullOrEmpty(info.Metadata.sha256)) {
        return;
      }
      using (var fs = new FileStream(info.ExePath, FileMode.Open, FileAccess.Read, FileShare.Read))
      using (var bounded = new BoundedReadStream(fs, info.PayloadOffset, info.PayloadLength))
      using (var sha = new SHA256Managed()) {
        byte[] hash = sha.ComputeHash(bounded);
        var sb = new StringBuilder(hash.Length * 2);
        for (int i = 0; i < hash.Length; i++) {
          sb.Append(hash[i].ToString("x2"));
        }
        string actual = sb.ToString();
        if (!string.Equals(actual, info.Metadata.sha256.Trim(), StringComparison.OrdinalIgnoreCase)) {
          throw new InvalidDataException(
            string.Format("Payload SHA-256 verification failed. Expected {0}, got {1}.", info.Metadata.sha256, actual)
          );
        }
      }
    }
  }

  public static class WindowsIntegration {
    public const string UninstallRegKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\JejakGit";
    public const string DirCtxRegKey = @"Software\Classes\Directory\shell\JejakGit";
    public const string BgCtxRegKey = @"Software\Classes\Directory\Background\shell\JejakGit";

    public static string DefaultInstallDir() {
      string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
      return System.IO.Path.Combine(localAppData, "Programs", "JejakGit");
    }

    public static string DesktopShortcutPath() {
      return System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
        "JejakGit.lnk"
      );
    }

    public static string StartMenuShortcutPath() {
      return System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.Programs),
        "JejakGit.lnk"
      );
    }

    public static string AppDataSettingsDir() {
      return System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "JejakGit"
      );
    }

    public static List<Process> FindRunningApp(string targetDir) {
      var list = new List<Process>();
      string normTarget = string.IsNullOrEmpty(targetDir) ? "" : System.IO.Path.GetFullPath(targetDir);
      string[] procNames = new[] { "JejakGit" };
      for (int pIdx = 0; pIdx < procNames.Length; pIdx++) {
        try {
          Process[] procs = Process.GetProcessesByName(procNames[pIdx]);
          for (int i = 0; i < procs.Length; i++) {
            Process p = procs[i];
            try {
              string pPath = p.MainModule != null ? p.MainModule.FileName : "";
              if (string.IsNullOrEmpty(normTarget) ||
                  (!string.IsNullOrEmpty(pPath) && pPath.StartsWith(normTarget, StringComparison.OrdinalIgnoreCase))) {
                list.Add(p);
              }
            } catch {
              // ignore inaccessible processes
            }
          }
        } catch {
          // ignore
        }
      }
      return list;
    }

    public static void CloseRunningApp(string targetDir) {
      List<Process> procs = FindRunningApp(targetDir);
      for (int i = 0; i < procs.Count; i++) {
        Process p = procs[i];
        try {
          if (!p.HasExited) {
            p.CloseMainWindow();
          }
        } catch {
          // ignore
        }
      }
      Thread.Sleep(900);
      procs = FindRunningApp(targetDir);
      for (int i = 0; i < procs.Count; i++) {
        Process p = procs[i];
        try {
          if (!p.HasExited) {
            p.Kill();
            p.WaitForExit(3000);
          }
        } catch {
          // ignore
        }
      }
    }

    public static void CreateShortcut(string shortcutPath, string targetPath, string workingDir, string iconPath, string description) {
      string dir = System.IO.Path.GetDirectoryName(shortcutPath);
      if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) {
        Directory.CreateDirectory(dir);
      }
      Type shellType = Type.GetTypeFromProgID("WScript.Shell");
      if (shellType == null) {
        throw new InvalidOperationException("WScript.Shell COM interface is unavailable.");
      }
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

    public static void RemoveLegacyEntries() {
    }

    public static void RegisterContextMenu(string exePath) {
      using (RegistryKey k1 = Registry.CurrentUser.CreateSubKey(DirCtxRegKey)) {
        k1.SetValue("", "Open with JejakGit");
        k1.SetValue("Icon", "\"" + exePath + "\",0");
        using (RegistryKey cmd = k1.CreateSubKey("command")) {
          cmd.SetValue("", "\"" + exePath + "\" \"%1\"");
        }
      }
      using (RegistryKey k2 = Registry.CurrentUser.CreateSubKey(BgCtxRegKey)) {
        k2.SetValue("", "Open with JejakGit");
        k2.SetValue("Icon", "\"" + exePath + "\",0");
        using (RegistryKey cmd = k2.CreateSubKey("command")) {
          cmd.SetValue("", "\"" + exePath + "\" \"%V\"");
        }
      }
    }

    public static void RemoveContextMenu() {
      TryDeleteSubKeyTree(Registry.CurrentUser, DirCtxRegKey);
      TryDeleteSubKeyTree(Registry.CurrentUser, BgCtxRegKey);
    }

    public static void RegisterUninstallEntry(string targetDir, string exePath, string uninstallExePath, string version, long totalBytes) {
      int sizeKb = (int)Math.Max(1024L, totalBytes / 1024L);
      using (RegistryKey key = Registry.CurrentUser.CreateSubKey(UninstallRegKey)) {
        key.SetValue("DisplayName", "JejakGit");
        key.SetValue("DisplayVersion", string.IsNullOrEmpty(version) ? "1.0.0" : version);
        key.SetValue("Publisher", "sawalabs");
        key.SetValue("InstallLocation", targetDir);
        key.SetValue("DisplayIcon", "\"" + exePath + "\",0");
        key.SetValue("UninstallString", "\"" + uninstallExePath + "\"");
        key.SetValue("QuietUninstallString", "\"" + uninstallExePath + "\" /silent");
        key.SetValue("NoModify", 1, RegistryValueKind.DWord);
        key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        key.SetValue("EstimatedSize", sizeKb, RegistryValueKind.DWord);
      }
    }

    public static string ReadRegisteredInstallLocation() {
      try {
        using (RegistryKey key = Registry.CurrentUser.OpenSubKey(UninstallRegKey)) {
          if (key != null) {
            object val = key.GetValue("InstallLocation");
            if (val != null) return Convert.ToString(val);
          }
        }
      } catch {
        // ignore
      }
      return "";
    }

    public static void TryDeleteFile(string path) {
      try {
        if (!string.IsNullOrEmpty(path) && File.Exists(path)) File.Delete(path);
      } catch {
        // ignore
      }
    }

    public static void TryDeleteSubKeyTree(RegistryKey root, string subKey) {
      try {
        root.DeleteSubKeyTree(subKey, false);
      } catch {
        // ignore
      }
    }

    public static long GetFreeDriveBytes(string folderPath) {
      try {
        string root = System.IO.Path.GetPathRoot(System.IO.Path.GetFullPath(folderPath));
        if (!string.IsNullOrEmpty(root)) {
          var di = new DriveInfo(root);
          return di.AvailableFreeSpace;
        }
      } catch {
        // ignore
      }
      return -1;
    }

    public static string FormatBytes(long bytes) {
      if (bytes < 0) return "Unknown";
      double mb = bytes / (1024.0 * 1024.0);
      if (mb >= 1024.0) {
        return string.Format("{0:0.0} GB", mb / 1024.0);
      }
      return string.Format("{0:0} MB", Math.Max(1.0, mb));
    }
  }

  public static class WpfTheme {
    public static SolidColorBrush Brush(byte a, byte r, byte g, byte b) {
      var br = new SolidColorBrush(Color.FromArgb(a, r, g, b));
      br.Freeze();
      return br;
    }

    public static SolidColorBrush Hex(string hex, byte alpha) {
      string clean = hex.TrimStart('#');
      byte r = Convert.ToByte(clean.Substring(0, 2), 16);
      byte g = Convert.ToByte(clean.Substring(2, 2), 16);
      byte b = Convert.ToByte(clean.Substring(4, 2), 16);
      return Brush(alpha, r, g, b);
    }

    public static BitmapImage LoadEmbeddedBitmap(string resourceName) {
      Assembly asm = Assembly.GetExecutingAssembly();
      using (Stream stream = asm.GetManifestResourceStream(resourceName)) {
        if (stream == null) return null;
        var ms = new MemoryStream();
        stream.CopyTo(ms);
        ms.Position = 0;
        var bmp = new BitmapImage();
        bmp.BeginInit();
        bmp.CacheOption = BitmapCacheOption.OnLoad;
        bmp.StreamSource = ms;
        bmp.EndInit();
        bmp.Freeze();
        return bmp;
      }
    }

    public static ImageSource LoadEmbeddedIconBestFrame(string resourceName) {
      Assembly asm = Assembly.GetExecutingAssembly();
      using (Stream stream = asm.GetManifestResourceStream(resourceName)) {
        if (stream == null) return null;
        var ms = new MemoryStream();
        stream.CopyTo(ms);
        ms.Position = 0;
        var decoder = new IconBitmapDecoder(ms, BitmapCreateOptions.PreservePixelFormat, BitmapCacheOption.OnLoad);
        BitmapFrame best = null;
        for (int i = 0; i < decoder.Frames.Count; i++) {
          BitmapFrame f = decoder.Frames[i];
          if (best == null || f.PixelWidth > best.PixelWidth) {
            best = f;
          }
        }
        if (best != null) best.Freeze();
        return best;
      }
    }

    public static Button CreateGhostChromeButton(string label, bool isClose) {
      var btn = new Button();
      btn.Content = label;
      btn.Width = 30;
      btn.Height = 26;
      btn.FontFamily = new FontFamily("Segoe UI");
      btn.FontSize = isClose ? 13 : 14;
      btn.Foreground = Hex("#94A3B8", 255);
      btn.Background = Brushes.Transparent;
      btn.BorderThickness = new Thickness(0);
      btn.Cursor = Cursors.Hand;
      btn.Focusable = false;

      var borderFactory = new FrameworkElementFactory(typeof(Border));
      borderFactory.Name = "bd";
      borderFactory.SetValue(Border.BackgroundProperty, Brushes.Transparent);
      borderFactory.SetValue(Border.CornerRadiusProperty, new CornerRadius(6));

      var cpFactory = new FrameworkElementFactory(typeof(ContentPresenter));
      cpFactory.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
      cpFactory.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
      borderFactory.AppendChild(cpFactory);

      var tpl = new ControlTemplate(typeof(Button));
      tpl.VisualTree = borderFactory;

      var hoverTrigger = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
      hoverTrigger.Setters.Add(new Setter(Border.BackgroundProperty, isClose ? Brush(55, 239, 68, 68) : Brush(28, 255, 255, 255), "bd"));
      hoverTrigger.Setters.Add(new Setter(Control.ForegroundProperty, isClose ? Hex("#FCA5A5", 255) : Hex("#F1F5F9", 255)));
      tpl.Triggers.Add(hoverTrigger);

      btn.Template = tpl;
      return btn;
    }

    public static Button CreateSecondaryButton(string text, double width, double height) {
      var btn = new Button();
      btn.Content = text;
      if (width > 0) btn.Width = width;
      btn.Height = height;
      btn.Padding = new Thickness(14, 0, 14, 0);
      btn.FontFamily = new FontFamily("Segoe UI");
      btn.FontSize = 12;
      btn.FontWeight = FontWeights.SemiBold;
      btn.Foreground = Hex("#E2E8F0", 255);
      btn.Cursor = Cursors.Hand;

      var bd = new FrameworkElementFactory(typeof(Border));
      bd.Name = "bd";
      bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(8));
      bd.SetValue(Border.BackgroundProperty, Hex("#252A38", 230));
      bd.SetValue(Border.BorderBrushProperty, Hex("#3E465B", 255));
      bd.SetValue(Border.BorderThicknessProperty, new Thickness(1));

      var cp = new FrameworkElementFactory(typeof(ContentPresenter));
      cp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
      cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
      bd.AppendChild(cp);

      var tpl = new ControlTemplate(typeof(Button));
      tpl.VisualTree = bd;

      var hover = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
      hover.Setters.Add(new Setter(Border.BackgroundProperty, Hex("#2F3647", 255), "bd"));
      hover.Setters.Add(new Setter(Border.BorderBrushProperty, Hex("#10B981", 200), "bd"));
      tpl.Triggers.Add(hover);

      var disabled = new Trigger { Property = UIElement.IsEnabledProperty, Value = false };
      disabled.Setters.Add(new Setter(UIElement.OpacityProperty, 0.45));
      tpl.Triggers.Add(disabled);

      btn.Template = tpl;
      return btn;
    }

    public static Button CreatePrimaryGradientButton(string text, string startHex, string endHex, string hoverStartHex, string hoverEndHex, double height) {
      var normalBrush = new LinearGradientBrush(
        (Color)ColorConverter.ConvertFromString(startHex),
        (Color)ColorConverter.ConvertFromString(endHex),
        0.0
      );
      normalBrush.Freeze();

      var hoverBrush = new LinearGradientBrush(
        (Color)ColorConverter.ConvertFromString(hoverStartHex),
        (Color)ColorConverter.ConvertFromString(hoverEndHex),
        0.0
      );
      hoverBrush.Freeze();

      var btn = new Button();
      btn.Content = text;
      btn.Height = height;
      btn.FontFamily = new FontFamily("Segoe UI");
      btn.FontSize = 13.5;
      btn.FontWeight = FontWeights.SemiBold;
      btn.Foreground = Brushes.White;
      btn.Cursor = Cursors.Hand;

      var bd = new FrameworkElementFactory(typeof(Border));
      bd.Name = "bd";
      bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(9));
      bd.SetValue(Border.BackgroundProperty, normalBrush);
      bd.SetValue(Border.BorderBrushProperty, Brush(70, 255, 255, 255));
      bd.SetValue(Border.BorderThicknessProperty, new Thickness(1));

      var cp = new FrameworkElementFactory(typeof(ContentPresenter));
      cp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
      cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
      bd.AppendChild(cp);

      var tpl = new ControlTemplate(typeof(Button));
      tpl.VisualTree = bd;

      var hover = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
      hover.Setters.Add(new Setter(Border.BackgroundProperty, hoverBrush, "bd"));
      tpl.Triggers.Add(hover);

      var disabled = new Trigger { Property = UIElement.IsEnabledProperty, Value = false };
      disabled.Setters.Add(new Setter(UIElement.OpacityProperty, 0.5));
      tpl.Triggers.Add(disabled);

      btn.Template = tpl;
      return btn;
    }

    public static CheckBox CreateToggleSwitch(string labelText, bool initialChecked, string accentHex) {
      var cb = new CheckBox();
      cb.IsChecked = initialChecked;
      cb.Cursor = Cursors.Hand;
      cb.Margin = new Thickness(0, 4, 0, 4);

      var sp = new FrameworkElementFactory(typeof(StackPanel));
      sp.SetValue(StackPanel.OrientationProperty, Orientation.Horizontal);
      sp.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);

      // Pill track (34x18)
      var track = new FrameworkElementFactory(typeof(Border));
      track.Name = "track";
      track.SetValue(FrameworkElement.WidthProperty, 34.0);
      track.SetValue(FrameworkElement.HeightProperty, 18.0);
      track.SetValue(Border.CornerRadiusProperty, new CornerRadius(9));
      track.SetValue(Border.BackgroundProperty, Hex("#2A303E", 255));
      track.SetValue(Border.BorderBrushProperty, Hex("#3F485C", 255));
      track.SetValue(Border.BorderThicknessProperty, new Thickness(1));
      track.SetValue(FrameworkElement.MarginProperty, new Thickness(0, 0, 10, 0));

      var knob = new FrameworkElementFactory(typeof(Border));
      knob.Name = "knob";
      knob.SetValue(FrameworkElement.WidthProperty, 12.0);
      knob.SetValue(FrameworkElement.HeightProperty, 12.0);
      knob.SetValue(Border.CornerRadiusProperty, new CornerRadius(6));
      knob.SetValue(Border.BackgroundProperty, Hex("#CBD5E1", 255));
      knob.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Left);
      knob.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
      knob.SetValue(FrameworkElement.MarginProperty, new Thickness(2, 0, 2, 0));
      track.AppendChild(knob);

      var lbl = new FrameworkElementFactory(typeof(TextBlock));
      lbl.SetValue(TextBlock.TextProperty, labelText);
      lbl.SetValue(TextBlock.ForegroundProperty, Hex("#E2E8F0", 255));
      lbl.SetValue(TextBlock.FontFamilyProperty, new FontFamily("Segoe UI"));
      lbl.SetValue(TextBlock.FontSizeProperty, 12.2);
      lbl.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);

      sp.AppendChild(track);
      sp.AppendChild(lbl);

      var tpl = new ControlTemplate(typeof(CheckBox));
      tpl.VisualTree = sp;

      var checkedTrigger = new Trigger { Property = ToggleButton.IsCheckedProperty, Value = true };
      checkedTrigger.Setters.Add(new Setter(Border.BackgroundProperty, Hex(accentHex, 255), "track"));
      checkedTrigger.Setters.Add(new Setter(Border.BorderBrushProperty, Hex(accentHex, 255), "track"));
      checkedTrigger.Setters.Add(new Setter(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Right, "knob"));
      checkedTrigger.Setters.Add(new Setter(Border.BackgroundProperty, Brushes.White, "knob"));
      tpl.Triggers.Add(checkedTrigger);

      cb.Template = tpl;
      return cb;
    }

    public static FrameworkElement BuildChromeShell(
      string badgeTitle,
      string versionPill,
      string bgResourceName,
      string iconResourceName,
      double width,
      double height,
      out Grid contentHost,
      out Button minimizeBtn,
      out Button closeBtn,
      Window hostWindow
    ) {
      var outer = new Border();
      outer.Width = width;
      outer.Height = height;
      outer.CornerRadius = new CornerRadius(14);
      outer.BorderThickness = new Thickness(1);
      outer.BorderBrush = Brush(72, 52, 211, 153);
      outer.Background = Hex("#090C0C", 255);

      var rootGrid = new Grid();
      rootGrid.SizeChanged += delegate(object s, SizeChangedEventArgs e) {
        rootGrid.Clip = new RectangleGeometry(new Rect(0, 0, e.NewSize.Width, e.NewSize.Height), 13.5, 13.5);
      };

      // Background Image Layer (UniformToFill)
      BitmapImage bgImg = LoadEmbeddedBitmap(bgResourceName);
      if (bgImg != null) {
        var img = new Image();
        img.Source = bgImg;
        img.Stretch = Stretch.UniformToFill;
        img.HorizontalAlignment = HorizontalAlignment.Center;
        img.VerticalAlignment = VerticalAlignment.Center;
        RenderOptions.SetBitmapScalingMode(img, BitmapScalingMode.HighQuality);
        rootGrid.Children.Add(img);
      }

      // Soft dark scrim overlay ensuring readability across custom wallpapers
      var scrim = new Border();
      scrim.Background = Brush(96, 11, 13, 19);
      rootGrid.Children.Add(scrim);

      var shellRows = new Grid();
      shellRows.RowDefinitions.Add(new RowDefinition { Height = new GridLength(40) });
      shellRows.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) });

      // Top drag bar
      var topBar = new Grid();
      topBar.Background = Brush(45, 11, 13, 19);
      topBar.MouseLeftButtonDown += delegate(object s, MouseButtonEventArgs e) {
        if (e.ButtonState == MouseButtonState.Pressed) {
          hostWindow.DragMove();
        }
      };

      var leftBadge = new StackPanel();
      leftBadge.Orientation = Orientation.Horizontal;
      leftBadge.VerticalAlignment = VerticalAlignment.Center;
      leftBadge.Margin = new Thickness(16, 0, 0, 0);

      ImageSource iconSrc = LoadEmbeddedIconBestFrame(iconResourceName);
      if (iconSrc != null) {
        var miniIcon = new Image();
        miniIcon.Source = iconSrc;
        miniIcon.Width = 18;
        miniIcon.Height = 18;
        miniIcon.Margin = new Thickness(0, 0, 8, 0);
        RenderOptions.SetBitmapScalingMode(miniIcon, BitmapScalingMode.HighQuality);
        leftBadge.Children.Add(miniIcon);
      }

      var appLbl = new TextBlock();
      appLbl.Text = badgeTitle;
      appLbl.Foreground = Hex("#E2E8F0", 255);
      appLbl.FontFamily = new FontFamily("Segoe UI");
      appLbl.FontSize = 12.5;
      appLbl.FontWeight = FontWeights.SemiBold;
      appLbl.VerticalAlignment = VerticalAlignment.Center;
      leftBadge.Children.Add(appLbl);

      if (!string.IsNullOrEmpty(versionPill)) {
        var pill = new Border();
        pill.CornerRadius = new CornerRadius(5);
        pill.Background = Brush(38, 16, 185, 129);
        pill.BorderBrush = Brush(95, 52, 211, 153);
        pill.BorderThickness = new Thickness(1);
        pill.Padding = new Thickness(6, 1, 6, 1);
        pill.Margin = new Thickness(8, 0, 0, 0);
        pill.VerticalAlignment = VerticalAlignment.Center;
        var pillTxt = new TextBlock();
        pillTxt.Text = versionPill;
        pillTxt.FontFamily = new FontFamily("Consolas");
        pillTxt.FontSize = 10.5;
        pillTxt.Foreground = Hex("#6EE7B7", 255);
        pill.Child = pillTxt;
        leftBadge.Children.Add(pill);
      }

      topBar.Children.Add(leftBadge);

      var winBtns = new StackPanel();
      winBtns.Orientation = Orientation.Horizontal;
      winBtns.HorizontalAlignment = HorizontalAlignment.Right;
      winBtns.VerticalAlignment = VerticalAlignment.Center;
      winBtns.Margin = new Thickness(0, 0, 10, 0);

      minimizeBtn = CreateGhostChromeButton("–", false);
      minimizeBtn.Click += delegate { hostWindow.WindowState = WindowState.Minimized; };
      closeBtn = CreateGhostChromeButton("×", true);
      winBtns.Children.Add(minimizeBtn);
      winBtns.Children.Add(closeBtn);
      topBar.Children.Add(winBtns);

      Grid.SetRow(topBar, 0);
      shellRows.Children.Add(topBar);

      var host = new Grid();
      host.Background = Brushes.Transparent;
      host.MouseLeftButtonDown += delegate(object s, MouseButtonEventArgs e) {
        if (e.OriginalSource == host && e.ButtonState == MouseButtonState.Pressed) {
          hostWindow.DragMove();
        }
      };
      Grid.SetRow(host, 1);
      shellRows.Children.Add(host);
      contentHost = host;

      rootGrid.Children.Add(shellRows);
      outer.Child = rootGrid;
      return outer;
    }

    public static void FadeInView(UIElement view) {
      view.Opacity = 0;
      var anim = new DoubleAnimation(0.0, 1.0, TimeSpan.FromMilliseconds(220));
      anim.EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut };
      view.BeginAnimation(UIElement.OpacityProperty, anim);
    }
  }
}
