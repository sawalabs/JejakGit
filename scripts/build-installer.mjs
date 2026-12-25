import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { generateJejakGitIcons } from './generate-icon.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const electronDistDir = path.join(rootDir, 'node_modules', 'electron', 'dist');
const rceditPath = path.join(rootDir, 'node_modules', 'electron-winstaller', 'vendor', 'rcedit.exe');
const releaseDir = path.join(rootDir, 'release');
const unpackedDir = path.join(releaseDir, 'win-unpacked');
const payloadZipPath = path.join(releaseDir, 'app-payload.zip');
const installerExePath = path.join(releaseDir, 'JejakGitSetup.exe');
const installerCsPath = path.join(rootDir, 'scripts', 'installer', 'InstallerProgram.cs');
const cscPath = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';

function failIfMissing(filePath, label) {
  if (!fsSync.existsSync(filePath)) {
    throw new Error(`Missing required ${label}: ${filePath}`);
  }
}

async function main() {
  failIfMissing(electronDistDir, 'Electron runtime directory');
  failIfMissing(path.join(rootDir, 'dist', 'index.html'), 'built Vite frontend (run npm run build first)');
  failIfMissing(path.join(rootDir, 'dist-electron', 'main.cjs'), 'built Electron main bundle (run npm run build:electron first)');
  failIfMissing(installerCsPath, 'C# installer source');
  failIfMissing(cscPath, '.NET Framework C# compiler (csc.exe)');

  console.log('1/5 Generating JejakGit icons...');
  const { pngOut, icoOut } = await generateJejakGitIcons();

  console.log('2/5 Staging unpacked Electron application...');
  await fs.rm(unpackedDir, { recursive: true, force: true });
  await fs.mkdir(releaseDir, { recursive: true });
  await fs.cp(electronDistDir, unpackedDir, { recursive: true });

  const oldElectronExe = path.join(unpackedDir, 'electron.exe');
  const jejakgitExe = path.join(unpackedDir, 'JejakGit.exe');
  if (fsSync.existsSync(oldElectronExe)) {
    await fs.rename(oldElectronExe, jejakgitExe);
  }

  const defaultAsar = path.join(unpackedDir, 'resources', 'default_app.asar');
  await fs.rm(defaultAsar, { force: true });

  const appResourcesDir = path.join(unpackedDir, 'resources', 'app');
  await fs.mkdir(appResourcesDir, { recursive: true });
  await fs.cp(path.join(rootDir, 'dist'), path.join(appResourcesDir, 'dist'), { recursive: true });
  await fs.cp(path.join(rootDir, 'dist-electron'), path.join(appResourcesDir, 'dist-electron'), {
    recursive: true,
    filter: (src) => !src.endsWith('.map'),
  });
  await fs.mkdir(path.join(appResourcesDir, 'build'), { recursive: true });
  await fs.copyFile(pngOut, path.join(appResourcesDir, 'build', 'jejakgit.png'));
  await fs.copyFile(icoOut, path.join(appResourcesDir, 'build', 'jejakgit.ico'));

  const pkgRaw = JSON.parse(await fs.readFile(path.join(rootDir, 'package.json'), 'utf8'));
  const minimalPkg = {
    name: pkgRaw.name,
    productName: 'JejakGit',
    version: pkgRaw.version || '1.0.0',
    description: pkgRaw.description || 'JejakGit Desktop Git Client',
    main: 'dist-electron/main.cjs',
  };
  await fs.writeFile(
    path.join(appResourcesDir, 'package.json'),
    JSON.stringify(minimalPkg, null, 2),
    'utf8'
  );

  if (fsSync.existsSync(rceditPath)) {
    console.log('3/5 Stamping JejakGit.exe icon and version metadata...');
    await execFileAsync(
      rceditPath,
      [
        jejakgitExe,
        '--set-icon',
        icoOut,
        '--set-version-string',
        'ProductName',
        'JejakGit',
        '--set-version-string',
        'FileDescription',
        'JejakGit — Git GUI Desktop Client',
        '--set-version-string',
        'CompanyName',
        'JejakGit',
        '--set-file-version',
        minimalPkg.version,
        '--set-product-version',
        minimalPkg.version,
      ],
      { windowsHide: true }
    );
  } else {
    console.log('3/5 Skipping rcedit (rcedit.exe not found)...');
  }

  console.log('4/5 Compressing application payload archive...');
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
  await execFileAsync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', zipPs],
    { windowsHide: true }
  );

  console.log('5/5 Compiling standalone JejakGitSetup.exe (custom native installer)...');
  await fs.rm(installerExePath, { force: true });
  await execFileAsync(
    cscPath,
    [
      '/nologo',
      '/target:winexe',
      '/optimize+',
      `/out:${installerExePath}`,
      `/win32icon:${icoOut}`,
      `/resource:${payloadZipPath},JejakGitPayload.zip`,
      `/resource:${pngOut},JejakGitLogo.png`,
      '/reference:System.dll',
      '/reference:System.Core.dll',
      '/reference:System.Drawing.dll',
      '/reference:System.Windows.Forms.dll',
      '/reference:System.IO.Compression.dll',
      '/reference:System.IO.Compression.FileSystem.dll',
      installerCsPath,
    ],
    { windowsHide: true }
  );

  await fs.rm(payloadZipPath, { force: true });
  const stat = await fs.stat(installerExePath);
  const sizeMb = (stat.size / (1024 * 1024)).toFixed(1);
  console.log(`\nBuilt standalone installer: ${installerExePath} (${sizeMb} MB)`);
  console.log(`Built unpacked portable app: ${jejakgitExe}`);
}

main().catch((err) => {
  console.error('Installer build failed:', err);
  process.exit(1);
});
