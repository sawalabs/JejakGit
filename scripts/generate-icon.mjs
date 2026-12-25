import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const buildDir = path.join(rootDir, 'build');

// Renders the JejakGit J-trail + Git fork emblem directly from exact vector geometry
// with reinforced strokes at 16px and 24px for sharp Windows taskbar rendering.
const CS_ICON_GENERATOR = `
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

public static class IconGen {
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

  private static Bitmap RenderBitmap(int size) {
    var bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb);
    using (var g = Graphics.FromImage(bmp)) {
      g.SmoothingMode = SmoothingMode.HighQuality;
      g.InterpolationMode = InterpolationMode.HighQualityBicubic;
      g.PixelOffsetMode = PixelOffsetMode.HighQuality;
      g.Clear(Color.Transparent);

      float s = size / 64f;
      bool small = size <= 24;
      var tileRect = new RectangleF(2f * s, 2f * s, 60f * s, 60f * s);
      float radius = 15f * s;

      using (var tilePath = RoundedRect(tileRect, radius)) {
        using (var bgBrush = new LinearGradientBrush(
          new PointF(0, 0),
          new PointF(size, size),
          Color.FromArgb(255, 21, 32, 29),
          Color.FromArgb(255, 9, 12, 12)
        )) {
          g.FillPath(bgBrush, tilePath);
        }

        using (var borderPen = new Pen(Color.FromArgb(74, 52, 211, 153), Math.Max(1.0f, 1.5f * s))) {
          g.DrawPath(borderPen, tilePath);
        }
      }

      // Secondary fork curve: M42 33 C42 24 22 27 22 17
      float branchW = Math.Max(small ? 1.8f : 1.5f, (small ? 5.6f : 4.5f) * s);
      using (var branchPen = new Pen(Color.FromArgb(224, 236, 243, 240), branchW)) {
        branchPen.StartCap = LineCap.Round;
        branchPen.EndCap = LineCap.Round;
        using (var gp = new GraphicsPath()) {
          gp.AddBezier(42f * s, 33f * s, 42f * s, 24f * s, 22f * s, 27f * s, 22f * s, 17f * s);
          g.DrawPath(branchPen, gp);
        }
      }

      // Main J-trail: M42 17 L42 38 A10 10 0 0 1 22 38
      float trailW = Math.Max(small ? 2.1f : 1.8f, (small ? 6.2f : 5.0f) * s);
      using (var trailBrush = new LinearGradientBrush(
        new PointF(22f * s, 48f * s),
        new PointF(42f * s, 17f * s),
        Color.FromArgb(255, 5, 150, 105),
        Color.FromArgb(255, 52, 211, 153)
      ))
      using (var trailPen = new Pen(trailBrush, trailW))
      using (var jp = new GraphicsPath()) {
        trailPen.StartCap = LineCap.Round;
        trailPen.EndCap = LineCap.Round;
        jp.AddLine(42f * s, 17f * s, 42f * s, 38f * s);
        jp.AddArc(22f * s, 28f * s, 20f * s, 20f * s, 0f, 180f);
        g.DrawPath(trailPen, jp);
      }

      // Nodes
      Action<float, float, float, Color, Color, float> drawNode = (cx, cy, r, fillCol, strokeCol, sw) => {
        using (var fb = new SolidBrush(fillCol)) {
          g.FillEllipse(fb, (cx - r) * s, (cy - r) * s, r * 2f * s, r * 2f * s);
        }
        using (var sp = new Pen(strokeCol, Math.Max(1.0f, sw * s))) {
          g.DrawEllipse(sp, (cx - r) * s, (cy - r) * s, r * 2f * s, r * 2f * s);
        }
      };

      float nodeScale = small ? 1.12f : 1.0f;
      drawNode(22f, 38f, 5.0f * nodeScale, Color.FromArgb(255, 16, 185, 129), Color.FromArgb(255, 13, 17, 16), 2.0f);
      drawNode(22f, 17f, 4.8f * nodeScale, Color.FromArgb(255, 13, 17, 16), Color.FromArgb(255, 236, 243, 240), 3.2f);
      drawNode(42f, 17f, 5.2f * nodeScale, Color.FromArgb(255, 52, 211, 153), Color.FromArgb(255, 13, 17, 16), 2.0f);
    }
    return bmp;
  }

  public static void Generate(string pngOut, string icoOut) {
    int[] sizes = new[] { 16, 24, 32, 48, 64, 128, 256 };
    var pngFrames = new List<byte[]>();

    foreach (int sz in sizes) {
      using (var bmp = RenderBitmap(sz))
      using (var ms = new MemoryStream()) {
        bmp.Save(ms, ImageFormat.Png);
        byte[] bytes = ms.ToArray();
        pngFrames.Add(bytes);
        if (sz == 256) {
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
}
`;

export async function generateJejakIcons() {
  await fs.mkdir(buildDir, { recursive: true });
  const pngOut = path.join(buildDir, 'icon.png');
  const icoOut = path.join(buildDir, 'icon.ico');

  const psScript = `
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
${CS_ICON_GENERATOR}
'@
[IconGen]::Generate('${pngOut.replace(/'/g, "''")}', '${icoOut.replace(/'/g, "''")}')
`;

  await execFileAsync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
    { windowsHide: true }
  );

  return { pngOut, icoOut };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const res = await generateJejakIcons();
  console.log(`Generated JejakGit icons: ${res.pngOut}, ${res.icoOut}`);
}
