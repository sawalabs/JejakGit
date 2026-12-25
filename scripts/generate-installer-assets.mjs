import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const buildDir = path.join(rootDir, 'build');

const CS_ASSET_GENERATOR = `
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;

public static class JejakGitAssetGen {
  private static GraphicsPath RoundedRect(RectangleF bounds, float radius) {
    float d = radius * 2f;
    var path = new GraphicsPath();
    path.AddArc(bounds.X, bounds.Y, d, d, 180, 90);
    path.AddArc(bounds.Right - d, bounds.Y, d, d, 270, 90);
    path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
    path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90, 90);
    path.CloseFigure();
    return path;
  }

  private static void DrawEmblem(Graphics g, float ox, float oy, float boxSize) {
    float s = boxSize / 256f;
    float pad = 12f * s;
    var tileRect = new RectangleF(ox + pad, oy + pad, boxSize - pad * 2f, boxSize - pad * 2f);
    float radius = 52f * s;

    using (var tilePath = RoundedRect(tileRect, radius)) {
      using (var bgBrush = new LinearGradientBrush(
        new PointF(ox, oy),
        new PointF(ox + boxSize, oy + boxSize),
        Color.FromArgb(255, 28, 32, 41),
        Color.FromArgb(255, 20, 22, 26)
      )) {
        g.FillPath(bgBrush, tilePath);
      }

      using (var glowPath = new GraphicsPath()) {
        glowPath.AddEllipse(ox + 28f * s, oy + 14f * s, 200f * s, 180f * s);
        using (var pgb = new PathGradientBrush(glowPath)) {
          pgb.CenterColor = Color.FromArgb(78, 139, 92, 246);
          pgb.SurroundColors = new[] { Color.FromArgb(0, 139, 92, 246) };
          g.SetClip(tilePath);
          g.FillPath(pgb, glowPath);
          g.ResetClip();
        }
      }

      using (var borderPen = new Pen(Color.FromArgb(160, 139, 92, 246), Math.Max(1.2f, 5f * s))) {
        g.DrawPath(borderPen, tilePath);
      }
    }

    float strokeTrunk = Math.Max(2.2f, 20f * s);
    using (var trunkPen = new Pen(Color.FromArgb(255, 167, 139, 250), strokeTrunk)) {
      trunkPen.StartCap = LineCap.Round;
      trunkPen.EndCap = LineCap.Round;
      g.DrawLine(trunkPen, ox + 90f * s, oy + 66f * s, ox + 90f * s, oy + 190f * s);
    }

    float strokeBranch = Math.Max(2.0f, 18f * s);
    using (var branchPen = new Pen(Color.FromArgb(255, 56, 189, 248), strokeBranch)) {
      branchPen.StartCap = LineCap.Round;
      branchPen.EndCap = LineCap.Round;
      using (var gp = new GraphicsPath()) {
        gp.AddBezier(
          ox + 90f * s, oy + 162f * s,
          ox + 90f * s, oy + 124f * s,
          ox + 168f * s, oy + 134f * s,
          ox + 168f * s, oy + 88f * s
        );
        g.DrawPath(branchPen, gp);
      }
    }

    Action<float, float, float, Color> drawNode = (cx, cy, r, coreColor) => {
      using (var ringBrush = new SolidBrush(Color.FromArgb(255, 20, 22, 28))) {
        g.FillEllipse(ringBrush, cx - r * 1.42f, cy - r * 1.42f, r * 2.84f, r * 2.84f);
      }
      using (var nodeBrush = new SolidBrush(coreColor)) {
        g.FillEllipse(nodeBrush, cx - r, cy - r, r * 2f, r * 2f);
      }
      using (var dotBrush = new SolidBrush(Color.FromArgb(230, 255, 255, 255))) {
        float ir = r * 0.36f;
        g.FillEllipse(dotBrush, cx - ir, cy - ir, ir * 2f, ir * 2f);
      }
    };

    drawNode(ox + 90f * s, oy + 66f * s, 19f * s, Color.FromArgb(255, 139, 92, 246));
    drawNode(ox + 90f * s, oy + 188f * s, 19f * s, Color.FromArgb(255, 167, 139, 250));
    drawNode(ox + 168f * s, oy + 88f * s, 18f * s, Color.FromArgb(255, 56, 189, 248));
  }

  private static Bitmap RenderIconBitmap(int size) {
    var bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb);
    using (var g = Graphics.FromImage(bmp)) {
      g.SmoothingMode = SmoothingMode.HighQuality;
      g.InterpolationMode = InterpolationMode.HighQualityBicubic;
      g.PixelOffsetMode = PixelOffsetMode.HighQuality;
      g.Clear(Color.Transparent);
      DrawEmblem(g, 0f, 0f, size);
    }
    return bmp;
  }

  private static void SaveIcon(string icoOut, string pngOut) {
    int[] sizes = new[] { 16, 24, 32, 48, 64, 128, 256 };
    var pngFrames = new List<byte[]>();

    foreach (int sz in sizes) {
      using (var bmp = RenderIconBitmap(sz))
      using (var ms = new MemoryStream()) {
        bmp.Save(ms, ImageFormat.Png);
        byte[] bytes = ms.ToArray();
        pngFrames.Add(bytes);
        if (sz == 256 && !string.IsNullOrEmpty(pngOut)) {
          File.WriteAllBytes(pngOut, bytes);
        }
      }
    }

    using (var fs = new FileStream(icoOut, FileMode.Create, FileAccess.Write))
    using (var bw = new BinaryWriter(fs)) {
      bw.Write((ushort)0);
      bw.Write((ushort)1);
      bw.Write((ushort)sizes.Length);

      int offset = 6 + (16 * sizes.Length);
      for (int i = 0; i < sizes.Length; i++) {
        int sz = sizes[i];
        byte[] data = pngFrames[i];
        bw.Write((byte)(sz >= 256 ? 0 : sz));
        bw.Write((byte)(sz >= 256 ? 0 : sz));
        bw.Write((byte)0);
        bw.Write((byte)0);
        bw.Write((ushort)1);
        bw.Write((ushort)32);
        bw.Write((uint)data.Length);
        bw.Write((uint)offset);
        offset += data.Length;
      }

      foreach (byte[] data in pngFrames) {
        bw.Write(data);
      }
    }
  }

  private static void DrawGraphLines(Graphics g, int w, int h, bool uninstallMode) {
    Color cPurple = uninstallMode ? Color.FromArgb(95, 251, 113, 133) : Color.FromArgb(135, 139, 92, 246);
    Color cCyan = uninstallMode ? Color.FromArgb(65, 148, 163, 184) : Color.FromArgb(110, 56, 189, 248);
    Color cGreen = uninstallMode ? Color.FromArgb(55, 244, 63, 94) : Color.FromArgb(95, 34, 197, 94);
    Color cPink = uninstallMode ? Color.FromArgb(50, 251, 146, 60) : Color.FromArgb(85, 236, 72, 153);

    // Main vertical lane along bottom-left
    using (var p1 = new Pen(cPurple, 2.5f)) {
      p1.StartCap = LineCap.Round;
      p1.EndCap = LineCap.Round;
      g.DrawLine(p1, 26f, 154f, 26f, h - 18f);
    }

    // Cyan fork curving right
    using (var p2 = new Pen(cCyan, 2.2f))
    using (var gp = new GraphicsPath()) {
      gp.AddBezier(26f, 276f, 26f, 238f, 64f, 244f, 64f, 196f);
      gp.AddBezier(64f, 196f, 64f, 174f, 96f, 178f, 96f, 154f);
      g.DrawPath(p2, gp);
    }

    // Emerald sub-branch
    using (var p3 = new Pen(cGreen, 2.0f))
    using (var gp = new GraphicsPath()) {
      gp.AddBezier(26f, 294f, 26f, 268f, 112f, 266f, 112f, 224f);
      gp.AddLine(112f, 224f, 112f, 192f);
      g.DrawPath(p3, gp);
    }

    // Pink accent lane
    using (var p4 = new Pen(cPink, 1.8f))
    using (var gp = new GraphicsPath()) {
      gp.AddBezier(64f, 232f, 64f, 206f, 138f, 212f, 138f, 174f);
      g.DrawPath(p4, gp);
    }

    Action<float, float, float, Color> node = (cx, cy, r, col) => {
      using (var halo = new SolidBrush(Color.FromArgb(45, col))) {
        g.FillEllipse(halo, cx - r * 2.1f, cy - r * 2.1f, r * 4.2f, r * 4.2f);
      }
      using (var ring = new SolidBrush(Color.FromArgb(255, 17, 20, 28))) {
        g.FillEllipse(ring, cx - r * 1.35f, cy - r * 1.35f, r * 2.7f, r * 2.7f);
      }
      using (var fill = new SolidBrush(Color.FromArgb(235, col))) {
        g.FillEllipse(fill, cx - r, cy - r, r * 2f, r * 2f);
      }
      using (var core = new SolidBrush(Color.FromArgb(225, 255, 255, 255))) {
        g.FillEllipse(core, cx - r * 0.35f, cy - r * 0.35f, r * 0.7f, r * 0.7f);
      }
    };

    node(26f, 172f, 4.2f, uninstallMode ? Color.FromArgb(255, 251, 113, 133) : Color.FromArgb(255, 167, 139, 250));
    node(26f, 224f, 4.2f, uninstallMode ? Color.FromArgb(255, 251, 113, 133) : Color.FromArgb(255, 139, 92, 246));
    node(26f, 284f, 4.5f, uninstallMode ? Color.FromArgb(255, 244, 63, 94) : Color.FromArgb(255, 139, 92, 246));
    node(64f, 202f, 3.8f, uninstallMode ? Color.FromArgb(255, 148, 163, 184) : Color.FromArgb(255, 56, 189, 248));
    node(96f, 162f, 3.4f, uninstallMode ? Color.FromArgb(255, 148, 163, 184) : Color.FromArgb(255, 56, 189, 248));
    node(112f, 212f, 3.8f, uninstallMode ? Color.FromArgb(255, 251, 146, 60) : Color.FromArgb(255, 34, 197, 94));
    node(138f, 176f, 3.2f, uninstallMode ? Color.FromArgb(255, 251, 146, 60) : Color.FromArgb(255, 236, 72, 153));
  }

  private static void SaveSidebarBmp(string outPath, bool uninstallMode) {
    const int w = 164;
    const int h = 314;
    using (var bmp = new Bitmap(w, h, PixelFormat.Format24bppRgb)) {
      using (var g = Graphics.FromImage(bmp)) {
        g.SmoothingMode = SmoothingMode.HighQuality;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

        using (var bg = new LinearGradientBrush(
          new Rectangle(0, 0, w, h),
          Color.FromArgb(255, 15, 17, 22),
          uninstallMode ? Color.FromArgb(255, 36, 20, 29) : Color.FromArgb(255, 30, 23, 48),
          LinearGradientMode.Vertical
        )) {
          var blend = new ColorBlend(3);
          blend.Positions = new[] { 0.0f, 0.55f, 1.0f };
          blend.Colors = new[] {
            Color.FromArgb(255, 15, 17, 22),
            Color.FromArgb(255, 24, 27, 37),
            uninstallMode ? Color.FromArgb(255, 38, 22, 31) : Color.FromArgb(255, 30, 23, 48)
          };
          bg.InterpolationColors = blend;
          g.FillRectangle(bg, 0, 0, w, h);
        }

        // Upper-third ambient glow behind emblem
        using (var glowPath = new GraphicsPath()) {
          glowPath.AddEllipse(16f, 4f, 132f, 128f);
          using (var pgb = new PathGradientBrush(glowPath)) {
            pgb.CenterColor = uninstallMode
              ? Color.FromArgb(72, 251, 113, 133)
              : Color.FromArgb(88, 139, 92, 246);
            pgb.SurroundColors = new[] { Color.FromArgb(0, 15, 17, 22) };
            g.FillPath(pgb, glowPath);
          }
        }

        // Subtle right-edge hairline separating sidebar from light/system NSIS page
        using (var edgePen = new Pen(
          uninstallMode ? Color.FromArgb(140, 251, 113, 133) : Color.FromArgb(140, 139, 92, 246),
          1.0f
        )) {
          g.DrawLine(edgePen, w - 1, 0, w - 1, h);
        }

        DrawGraphLines(g, w, h, uninstallMode);
        DrawEmblem(g, 52f, 24f, 60f);

        using (var titleFont = new Font("Segoe UI", 13f, FontStyle.Bold, GraphicsUnit.Point))
        using (var titleBrush = new SolidBrush(Color.FromArgb(255, 241, 245, 249)))
        using (var sf = new StringFormat { Alignment = StringAlignment.Center }) {
          g.DrawString("JejakGit", titleFont, titleBrush, new RectangleF(8f, 92f, w - 16f, 26f), sf);
        }

        using (var subFont = new Font("Segoe UI", 8.2f, FontStyle.Regular, GraphicsUnit.Point))
        using (var subBrush = new SolidBrush(uninstallMode ? Color.FromArgb(255, 253, 164, 175) : Color.FromArgb(255, 148, 163, 184)))
        using (var sf = new StringFormat { Alignment = StringAlignment.Center }) {
          g.DrawString(
            uninstallMode ? "Uninstall Wizard" : "Git Desktop Client",
            subFont,
            subBrush,
            new RectangleF(8f, 118f, w - 16f, 18f),
            sf
          );
        }
      }
      bmp.Save(outPath, ImageFormat.Bmp);
    }
  }

  private static void SaveHeaderBmp(string outPath) {
    const int w = 150;
    const int h = 57;
    using (var bmp = new Bitmap(w, h, PixelFormat.Format24bppRgb)) {
      using (var g = Graphics.FromImage(bmp)) {
        g.SmoothingMode = SmoothingMode.HighQuality;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;

        using (var bg = new LinearGradientBrush(
          new Rectangle(0, 0, w, h),
          Color.FromArgb(255, 20, 22, 26),
          Color.FromArgb(255, 28, 26, 44),
          LinearGradientMode.Horizontal
        )) {
          g.FillRectangle(bg, 0, 0, w, h);
        }

        // Minimal faint graph line leading into right-aligned emblem
        using (var linePen = new Pen(Color.FromArgb(95, 139, 92, 246), 1.8f))
        using (var gp = new GraphicsPath()) {
          gp.AddBezier(10f, 38f, 44f, 38f, 54f, 20f, 94f, 24f);
          g.DrawPath(linePen, gp);
        }
        using (var linePen2 = new Pen(Color.FromArgb(70, 56, 189, 248), 1.4f)) {
          g.DrawLine(linePen2, 24f, 44f, 96f, 44f);
        }
        using (var dotBrush = new SolidBrush(Color.FromArgb(190, 56, 189, 248))) {
          g.FillEllipse(dotBrush, 45f, 31f, 5f, 5f);
        }

        // Thin #8B5CF6 bottom hairline
        using (var borderPen = new Pen(Color.FromArgb(255, 139, 92, 246), 2.0f)) {
          g.DrawLine(borderPen, 0, h - 1, w, h - 1);
        }

        DrawEmblem(g, 102f, 9f, 38f);
      }
      bmp.Save(outPath, ImageFormat.Bmp);
    }
  }

  public static void GenerateAll(string buildDir) {
    Directory.CreateDirectory(buildDir);
    SaveIcon(Path.Combine(buildDir, "icon.ico"), Path.Combine(buildDir, "icon.png"));
    SaveSidebarBmp(Path.Combine(buildDir, "installerSidebar.bmp"), false);
    SaveSidebarBmp(Path.Combine(buildDir, "uninstallerSidebar.bmp"), true);
    SaveHeaderBmp(Path.Combine(buildDir, "installerHeader.bmp"));
  }
}
`;

function verifyBmp(filePath, expectedWidth, expectedHeight) {
  const buf = fsSync.readFileSync(filePath);
  if (buf.toString('ascii', 0, 2) !== 'BM') {
    throw new Error(`Invalid BMP magic header in ${filePath}`);
  }
  const width = buf.readInt32LE(18);
  const height = Math.abs(buf.readInt32LE(22));
  const bpp = buf.readUInt16LE(28);
  const compression = buf.readUInt32LE(30);
  if (width !== expectedWidth || height !== expectedHeight || bpp !== 24 || compression !== 0) {
    throw new Error(
      `Invalid BMP format in ${filePath}: got ${width}x${height} ${bpp}bpp compression=${compression}, expected ${expectedWidth}x${expectedHeight} 24bpp compression=0`
    );
  }
  return { width, height, bpp, compression, bytes: buf.length };
}

function verifyIco(filePath, expectedCount) {
  const buf = fsSync.readFileSync(filePath);
  const reserved = buf.readUInt16LE(0);
  const type = buf.readUInt16LE(2);
  const count = buf.readUInt16LE(4);
  if (reserved !== 0 || type !== 1 || count !== expectedCount) {
    throw new Error(`Invalid ICO header in ${filePath}: reserved=${reserved} type=${type} count=${count}`);
  }
  const sizes = [];
  for (let i = 0; i < count; i++) {
    const off = 6 + i * 16;
    const w = buf.readUInt8(off) || 256;
    const h = buf.readUInt8(off + 1) || 256;
    sizes.push(`${w}x${h}`);
  }
  return { count, sizes, bytes: buf.length };
}

export async function generateInstallerAssets() {
  await fs.mkdir(buildDir, { recursive: true });
  const psScript = `
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
${CS_ASSET_GENERATOR}
'@
[JejakGitAssetGen]::GenerateAll('${buildDir.replace(/'/g, "''")}')
`;

  await execFileAsync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
    { windowsHide: true }
  );

  // Also keep jejakgit.ico / jejakgit.png synced if referenced by older scripts
  await fs.copyFile(path.join(buildDir, 'icon.ico'), path.join(buildDir, 'jejakgit.ico'));
  await fs.copyFile(path.join(buildDir, 'icon.png'), path.join(buildDir, 'jejakgit.png'));

  const icoInfo = verifyIco(path.join(buildDir, 'icon.ico'), 7);
  const sidebarInfo = verifyBmp(path.join(buildDir, 'installerSidebar.bmp'), 164, 314);
  const unSidebarInfo = verifyBmp(path.join(buildDir, 'uninstallerSidebar.bmp'), 164, 314);
  const headerInfo = verifyBmp(path.join(buildDir, 'installerHeader.bmp'), 150, 57);

  return { icoInfo, sidebarInfo, unSidebarInfo, headerInfo };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const report = await generateInstallerAssets();
  console.log('Verified JejakGit installer assets:', JSON.stringify(report, null, 2));
}
