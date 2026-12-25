import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { ensureInstallerAssets } from './generate-assets.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const pkgMeta = JSON.parse(fsSync.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const appVersion = pkgMeta.version || '1.0.0';
const electronDistDir = path.join(rootDir, 'node_modules', 'electron', 'dist');
const rceditPath = path.join(rootDir, 'node_modules', 'electron-winstaller', 'vendor', 'rcedit.exe');
const releaseDir = path.join(rootDir, 'release');
const unpackedDir = path.join(releaseDir, 'win-unpacked');
const payloadZipPath = path.join(releaseDir, 'JejakGit-Payload.zip');
const stubExePath = path.join(releaseDir, 'SetupStub.exe');
const finalSetupPath = path.join(releaseDir, `JejakGit-Setup-${appVersion}-x64.exe`);

const cscPath = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
const wpfDir = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\WPF';
const manifestPath = path.join(__dirname, 'app.manifest');
const setupCoreCs = path.join(__dirname, 'src', 'SetupCore.cs');
const setupAppCs = path.join(__dirname, 'src', 'SetupApp.cs');
const uninstallAppCs = path.join(__dirname, 'src', 'UninstallApp.cs');

function assertExists(filePath, label) {
  if (!fsSync.existsSync(filePath)) {
    throw new Error(`Missing required ${label}: ${filePath}`);
  }
}

async function computeDirStats(dirPath) {
  let bytes = 0;
  let files = 0;
  const stack = [dirPath];
  while (stack.length > 0) {
    const cur = stack.pop();
    const entries = await fs.readdir(cur, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        stack.push(full);
      } else if (ent.isFile()) {
        const st = await fs.stat(full);
        bytes += st.size;
        files += 1;
      }
    }
  }
  return { bytes, files };
}

function wpfCompilerRefs() {
  return [
    `/lib:${wpfDir}`,
    '/reference:System.dll',
    '/reference:System.Core.dll',
    '/reference:System.Drawing.dll',
    '/reference:System.IO.Compression.dll',
    '/reference:System.IO.Compression.FileSystem.dll',
    '/reference:System.Web.Extensions.dll',
    '/reference:System.Windows.Forms.dll',
    '/reference:System.Xaml.dll',
    '/reference:WindowsBase.dll',
    '/reference:PresentationCore.dll',
    '/reference:PresentationFramework.dll',
  ];
}

async function compileWpfBinary({ outExe, iconPath, bgPath, sources }) {
  const args = [
    '/nologo',
    '/target:winexe',
    '/platform:x64',
    '/optimize+',
    `/out:${outExe}`,
    `/win32icon:${iconPath}`,
    `/win32manifest:${manifestPath}`,
    `/resource:${bgPath},JejakGitBg`,
    `/resource:${iconPath},JejakGitIcon.ico`,
    ...wpfCompilerRefs(),
    ...sources,
  ];
  await execFileAsync(cscPath, args, { windowsHide: true });
}

async function appendPayloadToStub({ stubPath, zipPath, outPath, metadata }) {
  const stubStat = await fs.stat(stubPath);
  const zipStat = await fs.stat(zipPath);

  const payloadOffset = BigInt(stubStat.size);
  const payloadLength = BigInt(zipStat.size);

  const metaJson = Buffer.from(JSON.stringify(metadata), 'utf8');
  const metaLength = BigInt(metaJson.length);

  const trailer = Buffer.alloc(32);
  trailer.writeBigUInt64LE(metaLength, 0);
  trailer.writeBigUInt64LE(payloadOffset, 8);
  trailer.writeBigUInt64LE(payloadLength, 16);
  trailer.write('JGSETU01', 24, 8, 'ascii');

  await fs.rm(outPath, { force: true });
  const outHandle = await fs.open(outPath, 'w');
  try {
    const stubBytes = await fs.readFile(stubPath);
    await outHandle.write(stubBytes, 0, stubBytes.length, null);

    // Stream ZIP in chunks so Node doesn't hold 2 copies unnecessarily
    const zipHandle = await fs.open(zipPath, 'r');
    try {
      const buf = Buffer.alloc(4 * 1024 * 1024);
      while (true) {
        const { bytesRead } = await zipHandle.read(buf, 0, buf.length, null);
        if (bytesRead <= 0) break;
        await outHandle.write(buf, 0, bytesRead, null);
      }
    } finally {
      await zipHandle.close();
    }

    await outHandle.write(metaJson, 0, metaJson.length, null);
    await outHandle.write(trailer, 0, trailer.length, null);
  } finally {
    await outHandle.close();
  }
}

async function main() {
  assertExists(cscPath, '.NET Framework 4.x C# compiler');
  assertExists(wpfDir, '.NET Framework 4.x WPF assemblies');
  assertExists(electronDistDir, 'Electron dist directory');
  assertExists(path.join(rootDir, 'dist', 'index.html'), 'Vite dist/index.html (run npm run build first)');
  assertExists(path.join(rootDir, 'dist-electron', 'main.cjs'), 'dist-electron/main.cjs (run npm run build:electron first)');

  console.log('1/6 Resolving installer assets (preserves custom background.png/jpg)...');
  const assets = await ensureInstallerAssets({ force: false });

  console.log('2/6 Assembling unpacked JejakGit runtime...');
  await fs.rm(unpackedDir, { recursive: true, force: true });
  await fs.mkdir(releaseDir, { recursive: true });
  await fs.cp(electronDistDir, unpackedDir, { recursive: true });

  const oldElectronExe = path.join(unpackedDir, 'electron.exe');
  const appExe = path.join(unpackedDir, 'JejakGit.exe');
  if (fsSync.existsSync(oldElectronExe)) {
    await fs.rename(oldElectronExe, appExe);
  }
  await fs.rm(path.join(unpackedDir, 'resources', 'default_app.asar'), { force: true });

  const appDir = path.join(unpackedDir, 'resources', 'app');
  await fs.mkdir(appDir, { recursive: true });
  await fs.cp(path.join(rootDir, 'dist'), path.join(appDir, 'dist'), { recursive: true });
  await fs.cp(path.join(rootDir, 'dist-electron'), path.join(appDir, 'dist-electron'), {
    recursive: true,
    filter: (src) => !src.endsWith('.map'),
  });
  await fs.mkdir(path.join(appDir, 'build'), { recursive: true });
  await fs.copyFile(assets.iconPath, path.join(appDir, 'build', 'icon.ico'));
  const iconPngSrc = path.join(rootDir, 'build', 'icon.png');
  if (fsSync.existsSync(iconPngSrc)) {
    await fs.copyFile(iconPngSrc, path.join(appDir, 'build', 'icon.png'));
  }

  const pkgRaw = JSON.parse(await fs.readFile(path.join(rootDir, 'package.json'), 'utf8'));
  const appVersion = pkgRaw.version || '1.0.0';
  await fs.writeFile(
    path.join(appDir, 'package.json'),
    JSON.stringify(
      {
        name: pkgRaw.name || 'jejakgit',
        productName: 'JejakGit',
        version: appVersion,
        description: pkgRaw.description || 'JejakGit Desktop Git Client',
        main: 'dist-electron/main.cjs',
      },
      null,
      2
    ),
    'utf8'
  );

  const numericFileVersion = (appVersion.split('-')[0] || '0.1.0').replace(/[^\d.]/g, '') || '0.1.0';
  if (fsSync.existsSync(rceditPath)) {
    await execFileAsync(
      rceditPath,
      [
        appExe,
        '--set-icon',
        assets.iconPath,
        '--set-version-string',
        'ProductName',
        'JejakGit',
        '--set-version-string',
        'FileDescription',
        'JejakGit — Git Desktop Client',
        '--set-version-string',
        'CompanyName',
        'sawalabs',
        '--set-version-string',
        'LegalCopyright',
        'Copyright © 2026 sawalabs',
        '--set-version-string',
        'OriginalFilename',
        'JejakGit.exe',
        '--set-version-string',
        'InternalName',
        'JejakGit',
        '--set-file-version',
        numericFileVersion,
        '--set-product-version',
        appVersion,
      ],
      { windowsHide: true }
    );
  }

  const signExe = async (targetExe) => {
    const pfxPath = process.env.JEJAKGIT_CERT_PFX || '';
    const pfxPass = process.env.JEJAKGIT_CERT_PASSWORD || '';
    const psScript = `
$ErrorActionPreference = 'Stop'
$target = '${targetExe.replace(/'/g, "''")}'
$pfx = '${pfxPath.replace(/'/g, "''")}'
$cert = $null
if ($pfx -and (Test-Path $pfx)) {
  $pass = '${pfxPass.replace(/'/g, "''")}'
  if ($pass) {
    $sec = ConvertTo-SecureString -String $pass -Force -AsPlainText
    $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($pfx, $sec)
  } else {
    $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($pfx)
  }
} else {
  $store = New-Object System.Security.Cryptography.X509Certificates.X509Store('My', 'CurrentUser')
  $store.Open('ReadOnly')
  $cert = $store.Certificates | Where-Object { $_.Subject -like '*CN=sawalabs*' -and ($_.EnhancedKeyUsageList | Where-Object { $_.ObjectId -eq '1.3.6.1.5.5.7.3.3' }) } | Sort-Object NotAfter -Descending | Select-Object -First 1
  $store.Close()
  if (-not $cert) {
    Import-Module PKI
    $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=sawalabs, O=sawalabs' -CertStoreLocation 'Cert:\\CurrentUser\\My' -NotAfter (Get-Date).AddYears(3)
  }
}
if ($cert) {
  $res = Set-AuthenticodeSignature -FilePath $target -Certificate $cert -HashAlgorithm SHA256
  Write-Output ("Signed " + [System.IO.Path]::GetFileName($target) + " (" + $res.Status + ")")
}
`;
    try {
      const { stdout } = await execFileAsync(
        'pwsh',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
        { windowsHide: true }
      );
      if (stdout?.trim()) console.log(stdout.trim());
    } catch (err) {
      console.warn(`Warning: Authenticode signing skipped for ${path.basename(targetExe)}:`, err instanceof Error ? err.message : String(err));
    }
  };

  await signExe(appExe);

  console.log('3/6 Compiling native WPF Uninstaller (Uninstall.exe)...');
  const uninstallExePath = path.join(unpackedDir, 'Uninstall.exe');
  await compileWpfBinary({
    outExe: uninstallExePath,
    iconPath: assets.iconPath,
    bgPath: assets.uninstallBgPath,
    sources: [setupCoreCs, uninstallAppCs],
  });
  await signExe(uninstallExePath);

  console.log('4/6 Creating JejakGit-Payload.zip & computing SHA-256...');
  const stats = await computeDirStats(unpackedDir);
  await fs.rm(payloadZipPath, { force: true });
  const zipPs = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
  '${unpackedDir.replace(/'/g, "''")}',
  '${payloadZipPath.replace(/'/g, "''")}',
  [System.IO.Compression.CompressionLevel]::Optimal,
  $false
)
`;
  await execFileAsync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', zipPs], {
    windowsHide: true,
  });

  const sha256 = await new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const rs = fsSync.createReadStream(payloadZipPath);
    rs.on('data', (chunk) => hash.update(chunk));
    rs.on('end', () => resolve(hash.digest('hex')));
    rs.on('error', reject);
  });

  console.log('5/6 Compiling native WPF SetupStub.exe...');
  await fs.rm(stubExePath, { force: true });
  await compileWpfBinary({
    outExe: stubExePath,
    iconPath: assets.iconPath,
    bgPath: assets.backgroundPath,
    sources: [setupCoreCs, setupAppCs],
  });

  console.log(`6/6 Appending payload + metadata + JGSETU01 trailer -> ${path.basename(finalSetupPath)}...`);
  const metadata = {
    appVersion,
    uncompressedBytes: stats.bytes,
    fileCount: stats.files,
    mainExe: 'JejakGit.exe',
    sha256,
  };
  await appendPayloadToStub({
    stubPath: stubExePath,
    zipPath: payloadZipPath,
    outPath: finalSetupPath,
    metadata,
  });

  await fs.rm(stubExePath, { force: true });
  await fs.rm(payloadZipPath, { force: true });

  await signExe(finalSetupPath);

  const setupSha256 = await new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const rs = fsSync.createReadStream(finalSetupPath);
    rs.on('data', (chunk) => hash.update(chunk));
    rs.on('end', () => resolve(hash.digest('hex')));
    rs.on('error', reject);
  });

  const latestManifestPath = path.join(releaseDir, 'latest.json');
  await fs.writeFile(
    latestManifestPath,
    JSON.stringify(
      {
        version: appVersion,
        assetName: path.basename(finalSetupPath),
        sha256: setupSha256,
        downloadUrl: `https://github.com/sawalabs/JejakGit/releases/download/v${appVersion}/${path.basename(finalSetupPath)}`,
        publishedAt: new Date().toISOString(),
      },
      null,
      2
    ),
    'utf8'
  );

  const finalStat = await fs.stat(finalSetupPath);
  const finalMb = (finalStat.size / (1024 * 1024)).toFixed(2);
  console.log(`\nBuilt 100% custom self-made installer: ${finalSetupPath} (${finalMb} MB)`);
  console.log(`Payload files: ${stats.files}, Uncompressed: ${(stats.bytes / (1024 * 1024)).toFixed(2)} MB, Setup SHA-256: ${setupSha256.slice(0, 16)}...`);
}

main().catch((err) => {
  console.error('Custom installer build failed:', err);
  process.exit(1);
});
