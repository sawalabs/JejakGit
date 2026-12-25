import { execFile, spawn } from 'node:child_process';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ExternalToolId, ExternalToolInfo } from './types';

const execFileAsync = promisify(execFile);

interface ToolSpec {
  id: ExternalToolId;
  name: string;
  commands: string[];
  candidates: () => string[];
}

function getWinEnv(key: string): string {
  return process.env[key] || '';
}

const TOOL_SPECS: ToolSpec[] = [
  {
    id: 'vscode',
    name: 'VS Code',
    commands: ['code.cmd', 'code'],
    candidates: () => [
      path.join(getWinEnv('LOCALAPPDATA'), 'Programs', 'Microsoft VS Code', 'Code.exe'),
      path.join(getWinEnv('ProgramFiles'), 'Microsoft VS Code', 'Code.exe'),
      path.join(getWinEnv('ProgramFiles(x86)'), 'Microsoft VS Code', 'Code.exe'),
    ],
  },
  {
    id: 'android-studio',
    name: 'Android Studio',
    commands: ['studio64.exe', 'studio'],
    candidates: () => [
      path.join(getWinEnv('ProgramFiles'), 'Android', 'Android Studio', 'bin', 'studio64.exe'),
      path.join(getWinEnv('LOCALAPPDATA'), 'Programs', 'Android Studio', 'bin', 'studio64.exe'),
      path.join(getWinEnv('LOCALAPPDATA'), 'JetBrains', 'Toolbox', 'scripts', 'studio.cmd'),
    ],
  },
  {
    id: 'terminal',
    name: 'Windows Terminal',
    commands: ['wt.exe', 'wt'],
    candidates: () => [
      path.join(getWinEnv('LOCALAPPDATA'), 'Microsoft', 'WindowsApps', 'wt.exe'),
    ],
  },
  {
    id: 'powershell',
    name: 'PowerShell',
    commands: ['pwsh.exe', 'powershell.exe'],
    candidates: () => [
      path.join(getWinEnv('ProgramFiles'), 'PowerShell', '7', 'pwsh.exe'),
      path.join(getWinEnv('SystemRoot') || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ],
  },
  {
    id: 'git-bash',
    name: 'Git Bash',
    commands: ['git-bash.exe'],
    candidates: () => [
      path.join(getWinEnv('ProgramFiles'), 'Git', 'git-bash.exe'),
      path.join(getWinEnv('LOCALAPPDATA'), 'Programs', 'Git', 'git-bash.exe'),
    ],
  },
  {
    id: 'explorer',
    name: 'File Explorer',
    commands: ['explorer.exe'],
    candidates: () => [
      path.join(getWinEnv('SystemRoot') || 'C:\\Windows', 'explorer.exe'),
    ],
  },
];

let cachedDetected: Map<ExternalToolId, string | null> | null = null;

async function findInPath(cmd: string): Promise<string | null> {
  try {
    const checker = process.platform === 'win32' ? 'where' : 'which';
    const { stdout } = await execFileAsync(checker, [cmd], { windowsHide: true });
    const first = stdout.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
    return first && fsSync.existsSync(first) ? first : null;
  } catch {
    return null;
  }
}

async function detectOne(spec: ToolSpec): Promise<string | null> {
  for (const cand of spec.candidates()) {
    if (cand && fsSync.existsSync(cand)) return cand;
  }
  for (const cmd of spec.commands) {
    const found = await findInPath(cmd);
    if (found) return found;
  }
  return null;
}

export async function detectExternalTools(
  customOverrides?: Record<string, string>
): Promise<ExternalToolInfo[]> {
  if (!cachedDetected) {
    const map = new Map<ExternalToolId, string | null>();
    await Promise.all(
      TOOL_SPECS.map(async (spec) => {
        const found = await detectOne(spec);
        map.set(spec.id, found);
      })
    );
    cachedDetected = map;
  }

  return TOOL_SPECS.map((spec) => {
    const customPath = customOverrides?.[spec.id]?.trim() || undefined;
    const detectedPath = cachedDetected?.get(spec.id) ?? null;
    const effective = customPath || detectedPath;
    return {
      id: spec.id,
      name: spec.name,
      detectedPath,
      customPath,
      available: Boolean(effective && (spec.id === 'explorer' || fsSync.existsSync(effective) || !path.isAbsolute(effective))),
    };
  });
}

export async function openExternalTool(
  toolId: ExternalToolId,
  targetPath: string,
  customOverrides?: Record<string, string>
): Promise<null> {
  const dir = path.resolve(targetPath || os.homedir());
  const tools = await detectExternalTools(customOverrides);
  const spec = tools.find((t) => t.id === toolId);
  const exe = spec?.customPath || spec?.detectedPath;
  if (!exe) {
    throw new Error(`${spec?.name || toolId} was not found. Configure a custom path in Settings → External Tools.`);
  }

  let args: string[] = [dir];
  if (toolId === 'terminal') {
    args = ['-d', dir];
  } else if (toolId === 'powershell') {
    args = ['-NoExit', '-Command', `Set-Location -LiteralPath '${dir.replace(/'/g, "''")}'`];
  } else if (toolId === 'git-bash') {
    args = [`--cd=${dir}`];
  } else if (toolId === 'explorer') {
    args = [dir];
  }

  const child = spawn(exe, args, {
    cwd: dir,
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
  return null;
}
