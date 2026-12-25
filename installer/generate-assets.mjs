import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const assetsDir = path.join(__dirname, 'assets');
const buildIconPath = path.join(rootDir, 'build', 'icon.ico');

const CS_BG_GENERATOR = `
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

public static class JejakBgGen {
  private static void RenderBackground(string outPath, bool uninstallMode) {
    const int w = 1560;
    const int h = 1000;

    using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
      using (var g = Graphics.FromImage(bmp)) {
        g.SmoothingMode = SmoothingMode.HighQuality;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;

        // 1. Diagonal Obsidian Emerald base (#090C0C -> #0F1815 -> #13231D / calm slate-rose for uninstall)
        using (var bg = new LinearGradientBrush(
          new PointF(0f, 0f),
          new PointF(w, h),
          Color.FromArgb(255, 9, 12, 12),
          uninstallMode ? Color.FromArgb(255, 29, 18, 24) : Color.FromArgb(255, 19, 35, 29)
        )) {
          var cb = new ColorBlend(3);
          cb.Positions = new[] { 0.0f, 0.52f, 1.0f };
          cb.Colors = new[] {
            Color.FromArgb(255, 9, 12, 12),
            uninstallMode ? Color.FromArgb(255, 18, 21, 26) : Color.FromArgb(255, 15, 24, 21),
            uninstallMode ? Color.FromArgb(255, 29, 18, 24) : Color.FromArgb(255, 19, 35, 29)
          };
          bg.InterpolationColors = cb;
          g.FillRectangle(bg, 0, 0, w, h);
        }

        // 2. Ambient radial glows (kept left-biased so right glass card remains ultra-legible)
        Action<float, float, float, float, Color, int> drawGlow = (cx, cy, rx, ry, col, alpha) => {
          using (var gp = new GraphicsPath()) {
            gp.AddEllipse(cx - rx, cy - ry, rx * 2f, ry * 2f);
            using (var pgb = new PathGradientBrush(gp)) {
              pgb.CenterColor = Color.FromArgb(alpha, col);
              pgb.SurroundColors = new[] { Color.FromArgb(0, col) };
              g.FillPath(pgb, gp);
            }
          }
        };

        if (uninstallMode) {
          drawGlow(270f, 250f, 520f, 420f, Color.FromArgb(255, 251, 113, 133), 58);
          drawGlow(460f, 820f, 480f, 360f, Color.FromArgb(255, 148, 163, 184), 34);
          drawGlow(1240f, 160f, 440f, 340f, Color.FromArgb(255, 244, 63, 94), 24);
        } else {
          drawGlow(260f, 230f, 560f, 450f, Color.FromArgb(255, 16, 185, 129), 76);
          drawGlow(420f, 860f, 520f, 380f, Color.FromArgb(255, 56, 189, 248), 40);
          drawGlow(1260f, 150f, 480f, 360f, Color.FromArgb(255, 5, 150, 105), 34);
        }

        // 3. Subtle dot/grid tech texture at low opacity
        using (var dotBrush = new SolidBrush(Color.FromArgb(20, 236, 243, 240))) {
          for (int gx = 28; gx < w; gx += 44) {
            for (int gy = 28; gy < h; gy += 44) {
              g.FillRectangle(dotBrush, gx, gy, 2, 2);
            }
          }
        }
        using (var gridPen = new Pen(uninstallMode ? Color.FromArgb(10, 251, 113, 133) : Color.FromArgb(10, 52, 211, 153), 1f)) {
          for (int gx = 0; gx < w; gx += 176) {
            g.DrawLine(gridPen, gx, 0, gx, h);
          }
          for (int gy = 0; gy < h; gy += 176) {
            g.DrawLine(gridPen, 0, gy, w, gy);
          }
        }

        // 4. Flowing multi-lane Git trail illustration along left & bottom sweep
        Color lane0 = uninstallMode ? Color.FromArgb(135, 251, 113, 133) : Color.FromArgb(165, 16, 185, 129);
        Color lane1 = uninstallMode ? Color.FromArgb(95, 148, 163, 184) : Color.FromArgb(135, 56, 189, 248);
        Color lane2 = uninstallMode ? Color.FromArgb(85, 244, 63, 94) : Color.FromArgb(125, 52, 211, 153);
        Color lane3 = uninstallMode ? Color.FromArgb(80, 251, 146, 60) : Color.FromArgb(115, 245, 158, 11);

        // Main left vertical spine sweeping gently at bottom
        using (var p0 = new Pen(lane0, 6.5f))
        using (var gp = new GraphicsPath()) {
          p0.StartCap = LineCap.Round;
          p0.EndCap = LineCap.Round;
          gp.AddLine(132f, -20f, 132f, 700f);
          gp.AddBezier(132f, 700f, 132f, 840f, 240f, 920f, 520f, 945f);
          gp.AddBezier(520f, 945f, 840f, 975f, 1180f, 930f, 1600f, 895f);
          g.DrawPath(p0, gp);
        }

        // Sky / Slate branch curving upward into left-bottom & across
        using (var p1 = new Pen(lane1, 5.2f))
        using (var gp = new GraphicsPath()) {
          p1.StartCap = LineCap.Round;
          p1.EndCap = LineCap.Round;
          gp.AddBezier(132f, 640f, 132f, 535f, 256f, 540f, 268f, 415f);
          gp.AddBezier(268f, 415f, 280f, 300f, 396f, 310f, 420f, 180f);
          gp.AddBezier(420f, 180f, 434f, 100f, 510f, 40f, 610f, -20f);
          g.DrawPath(p1, gp);
        }

        // Emerald merge loop along lower canvas
        using (var p2 = new Pen(lane2, 4.8f))
        using (var gp = new GraphicsPath()) {
          p2.StartCap = LineCap.Round;
          p2.EndCap = LineCap.Round;
          gp.AddBezier(132f, 790f, 210f, 790f, 330f, 710f, 360f, 610f);
          gp.AddBezier(360f, 610f, 392f, 505f, 510f, 520f, 558f, 650f);
          gp.AddBezier(558f, 650f, 608f, 780f, 760f, 860f, 1040f, 882f);
          gp.AddBezier(1040f, 882f, 1260f, 898f, 1410f, 855f, 1590f, 815f);
          g.DrawPath(p2, gp);
        }

        // Magenta accent curve
        using (var p3 = new Pen(lane3, 4.2f))
        using (var gp = new GraphicsPath()) {
          p3.StartCap = LineCap.Round;
          p3.EndCap = LineCap.Round;
          gp.AddBezier(268f, 510f, 268f, 440f, 480f, 455f, 512f, 340f);
          gp.AddBezier(512f, 340f, 540f, 240f, 680f, 220f, 770f, 130f);
          g.DrawPath(p3, gp);
        }

        // Glowing commit nodes
        Action<float, float, float, Color> node = (cx, cy, r, col) => {
          using (var halo = new SolidBrush(Color.FromArgb(46, col))) {
            g.FillEllipse(halo, cx - r * 2.5f, cy - r * 2.5f, r * 5.0f, r * 5.0f);
          }
          using (var ring = new SolidBrush(Color.FromArgb(255, 13, 16, 24))) {
            g.FillEllipse(ring, cx - r * 1.45f, cy - r * 1.45f, r * 2.9f, r * 2.9f);
          }
          using (var core = new SolidBrush(Color.FromArgb(245, col))) {
            g.FillEllipse(core, cx - r, cy - r, r * 2f, r * 2f);
          }
          using (var center = new SolidBrush(Color.FromArgb(230, 255, 255, 255))) {
            g.FillEllipse(center, cx - r * 0.36f, cy - r * 0.36f, r * 0.72f, r * 0.72f);
          }
        };

        Color n0 = uninstallMode ? Color.FromArgb(255, 251, 113, 133) : Color.FromArgb(255, 52, 211, 153);
        Color n1 = uninstallMode ? Color.FromArgb(255, 148, 163, 184) : Color.FromArgb(255, 56, 189, 248);
        Color n2 = uninstallMode ? Color.FromArgb(255, 244, 63, 94) : Color.FromArgb(255, 16, 185, 129);
        Color n3 = uninstallMode ? Color.FromArgb(255, 251, 146, 60) : Color.FromArgb(255, 245, 158, 11);

        node(132f, 150f, 11f, n0);
        node(132f, 410f, 11f, n0);
        node(132f, 640f, 12f, n0);
        node(132f, 790f, 11f, n0);
        node(268f, 415f, 10f, n1);
        node(420f, 180f, 9f, n1);
        node(360f, 610f, 10f, n2);
        node(558f, 650f, 10f, n2);
        node(512f, 340f, 9f, n3);
        node(716f, 845f, 10f, n2);
        node(1040f, 882f, 9f, n2);
        node(1220f, 932f, 9f, n0);

        // Soft vignette over right-hand region so translucent card reads crisply over any wallpaper
        using (var scrim = new LinearGradientBrush(
          new Rectangle(520, 0, w - 520, h),
          Color.FromArgb(0, 9, 12, 12),
          Color.FromArgb(130, 9, 12, 12),
          LinearGradientMode.Horizontal
        )) {
          g.FillRectangle(scrim, 520, 0, w - 520, h);
        }
      }
      bmp.Save(outPath, ImageFormat.Png);
    }
  }

  public static void Generate(string bgOut, string unBgOut, bool overwriteBg, bool overwriteUnBg) {
    if (overwriteBg) RenderBackground(bgOut, false);
    if (overwriteUnBg) RenderBackground(unBgOut, true);
  }
}
`;

async function fileExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function findCustomAsset(baseName) {
  const candidates = [`${baseName}.png`, `${baseName}.jpg`, `${baseName}.jpeg`];
  for (const name of candidates) {
    const full = path.join(assetsDir, name);
    if (await fileExists(full)) {
      return full;
    }
  }
  return null;
}

export async function ensureInstallerAssets(options = {}) {
  const force = Boolean(options.force);
  await fs.mkdir(assetsDir, { recursive: true });

  const iconDest = path.join(assetsDir, 'icon.ico');
  if (fsSync.existsSync(buildIconPath) && (force || !(await fileExists(iconDest)))) {
    await fs.copyFile(buildIconPath, iconDest);
  }

  const existingBg = await findCustomAsset('background');
  const existingUnBg = await findCustomAsset('uninstall-bg');

  const needBg = force || !existingBg;
  const needUnBg = force || !existingUnBg;

  const bgOut = existingBg || path.join(assetsDir, 'background.png');
  const unBgOut = existingUnBg || path.join(assetsDir, 'uninstall-bg.png');

  if (needBg || needUnBg) {
    const psScript = `
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
${CS_BG_GENERATOR}
'@
[JejakBgGen]::Generate('${bgOut.replace(/'/g, "''")}', '${unBgOut.replace(/'/g, "''")}', $${needBg}, $${needUnBg})
`;
    await execFileAsync(
      'powershell',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      { windowsHide: true }
    );
  }

  return {
    backgroundPath: (await findCustomAsset('background')) || bgOut,
    uninstallBgPath: (await findCustomAsset('uninstall-bg')) || unBgOut,
    iconPath: iconDest,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const force = process.argv.includes('--force');
  const res = await ensureInstallerAssets({ force });
  console.log('Installer assets ready:', JSON.stringify(res, null, 2));
}
