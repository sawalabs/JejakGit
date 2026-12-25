import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';

export interface TerminalShellOption {
  id: string;
  name: string;
  executable: string;
  available: boolean;
}

export interface TerminalSessionInfo {
  sessionId: string;
  shellId: string;
  shellName: string;
  cwd: string;
  busy: boolean;
}

interface InternalSession {
  id: string;
  shellId: string;
  shellName: string;
  executable: string;
  args: string[];
  cwd: string;
  busy: boolean;
  proc: ChildProcessWithoutNullStreams;
  stdoutCarry: string;
  closing: boolean;
}

const SENTINEL_PREFIX = '__JEJAK_TERM_DONE__';
const SENTINEL_REGEX = /__JEJAK_TERM_DONE__(-?\d+)\|([^\r\n_][^_\r\n]*(?:_[^_\r\n]+)*)__\r?\n?/;

function existsFile(p: string): boolean {
  try {
    return fs.existsSync(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function findGitBash(): string | null {
  if (process.platform !== 'win32') return null;
  const candidates = [
    'C:\\Program Files\\Git\\bin\\bash.exe',
    'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'bin', 'bash.exe'),
  ];
  for (const c of candidates) {
    if (c && existsFile(c)) return c;
  }
  return null;
}

function findPwsh(): string | null {
  if (process.platform !== 'win32') return null;
  const candidates = [
    'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
    'C:\\Program Files\\PowerShell\\7-preview\\pwsh.exe',
  ];
  for (const c of candidates) {
    if (existsFile(c)) return c;
  }
  return null;
}

export function listAvailableShells(): TerminalShellOption[] {
  if (process.platform === 'win32') {
    const pwsh = findPwsh();
    const gitBash = findGitBash();
    const systemRoot = process.env.SystemRoot || 'C:\\Windows';
    const powershellExe = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const cmdExe = process.env.ComSpec || path.join(systemRoot, 'System32', 'cmd.exe');

    const list: TerminalShellOption[] = [];
    if (pwsh) {
      list.push({ id: 'pwsh', name: 'PowerShell 7', executable: pwsh, available: true });
    }
    list.push({
      id: 'powershell',
      name: 'PowerShell',
      executable: existsFile(powershellExe) ? powershellExe : 'powershell.exe',
      available: true,
    });
    list.push({
      id: 'cmd',
      name: 'Command Prompt',
      executable: existsFile(cmdExe) ? cmdExe : 'cmd.exe',
      available: true,
    });
    if (gitBash) {
      list.push({ id: 'git-bash', name: 'Git Bash', executable: gitBash, available: true });
    }
    return list;
  }

  if (process.platform === 'darwin') {
    return [
      { id: 'zsh', name: 'Zsh', executable: '/bin/zsh', available: existsFile('/bin/zsh') },
      { id: 'bash', name: 'Bash', executable: '/bin/bash', available: existsFile('/bin/bash') },
    ].filter((s) => s.available);
  }

  return [
    { id: 'bash', name: 'Bash', executable: '/bin/bash', available: existsFile('/bin/bash') },
    { id: 'sh', name: 'sh', executable: '/bin/sh', available: existsFile('/bin/sh') },
  ].filter((s) => s.available);
}

function resolveShellSpec(shellId?: string): { id: string; name: string; executable: string; args: string[] } {
  const available = listAvailableShells();
  const chosen =
    (shellId ? available.find((s) => s.id === shellId) : undefined) ||
    available[0] || {
      id: process.platform === 'win32' ? 'powershell' : 'bash',
      name: process.platform === 'win32' ? 'PowerShell' : 'Bash',
      executable: process.platform === 'win32' ? 'powershell.exe' : '/bin/bash',
      available: true,
    };

  if (chosen.id === 'powershell' || chosen.id === 'pwsh') {
    return {
      id: chosen.id,
      name: chosen.name,
      executable: chosen.executable,
      args: ['-NoLogo', '-NoProfile', '-NoExit', '-Command', '-'],
    };
  }
  if (chosen.id === 'cmd') {
    return {
      id: chosen.id,
      name: chosen.name,
      executable: chosen.executable,
      args: ['/Q', '/K'],
    };
  }
  return {
    id: chosen.id,
    name: chosen.name,
    executable: chosen.executable,
    args: [],
  };
}

function resolveSafeCwd(rawCwd?: string): string {
  if (rawCwd && rawCwd.trim()) {
    try {
      const resolved = path.resolve(rawCwd.trim());
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        return resolved;
      }
    } catch {
      // fall through
    }
  }
  return os.homedir();
}

function killProcessTree(pid: number | undefined, proc: ChildProcessWithoutNullStreams) {
  if (!pid) {
    try {
      proc.kill('SIGKILL');
    } catch {
      // ignore
    }
    return;
  }
  if (process.platform === 'win32') {
    execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {
      // ignore errors if already exited
    });
  } else {
    try {
      proc.kill('SIGKILL');
    } catch {
      // ignore
    }
  }
}

export class TerminalManager extends EventEmitter {
  private sessions = new Map<string, InternalSession>();

  private spawnShellProcess(
    sessionId: string,
    spec: { id: string; name: string; executable: string; args: string[] },
    cwd: string
  ): ChildProcessWithoutNullStreams {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      FORCE_COLOR: '1',
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      GIT_PAGER: 'cat',
      PAGER: 'cat',
    };

    const proc = spawn(spec.executable, spec.args, {
      cwd,
      env,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    if (spec.id === 'powershell' || spec.id === 'pwsh') {
      proc.stdin.write(
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; [Console]::InputEncoding = [System.Text.Encoding]::UTF8\n'
      );
    }

    proc.stdout.on('data', (chunk: Buffer) => {
      const session = this.sessions.get(sessionId);
      if (!session || session.closing) return;

      const text = session.stdoutCarry + chunk.toString('utf8');
      session.stdoutCarry = '';

      // Check for sentinel marker
      const match = SENTINEL_REGEX.exec(text);
      if (match) {
        const before = text.slice(0, match.index);
        const after = text.slice(match.index + match[0].length);
        if (before) {
          this.emit('data', { sessionId, data: before });
        }
        const exitCode = Number(match[1]) || 0;
        const nextCwd = match[2]?.trim() || session.cwd;
        session.cwd = nextCwd;
        session.busy = false;
        this.emit('prompt', { sessionId, exitCode, cwd: nextCwd });
        if (after) {
          this.emit('data', { sessionId, data: after });
        }
        return;
      }

      // If text ends with a partial prefix of SENTINEL_PREFIX, hold it in carry buffer
      const partialIdx = text.lastIndexOf('__JEJAK');
      if (partialIdx !== -1 && text.length - partialIdx < SENTINEL_PREFIX.length + 260) {
        const head = text.slice(0, partialIdx);
        session.stdoutCarry = text.slice(partialIdx);
        if (head) {
          this.emit('data', { sessionId, data: head });
        }
        return;
      }

      if (text) {
        this.emit('data', { sessionId, data: text });
      }
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      const session = this.sessions.get(sessionId);
      if (!session || session.closing) return;
      const text = chunk.toString('utf8');
      if (text) {
        this.emit('data', { sessionId, data: text });
      }
    });

    proc.on('exit', (code) => {
      const session = this.sessions.get(sessionId);
      if (!session) return;
      if (session.closing) return;
      this.sessions.delete(sessionId);
      this.emit('exit', { sessionId, code: code ?? 0 });
    });

    proc.on('error', (err) => {
      const session = this.sessions.get(sessionId);
      if (!session || session.closing) return;
      this.emit('data', {
        sessionId,
        data: `\r\n\x1b[31mShell error: ${err.message}\x1b[0m\r\n`,
      });
    });

    return proc;
  }

  createSession(opts?: { cwd?: string; shellId?: string }): TerminalSessionInfo {
    const spec = resolveShellSpec(opts?.shellId);
    const cwd = resolveSafeCwd(opts?.cwd);
    const sessionId = crypto.randomUUID();
    const proc = this.spawnShellProcess(sessionId, spec, cwd);

    const session: InternalSession = {
      id: sessionId,
      shellId: spec.id,
      shellName: spec.name,
      executable: spec.executable,
      args: spec.args,
      cwd,
      busy: false,
      proc,
      stdoutCarry: '',
      closing: false,
    };

    this.sessions.set(sessionId, session);
    return {
      sessionId,
      shellId: spec.id,
      shellName: spec.name,
      cwd,
      busy: false,
    };
  }

  executeCommand(sessionId: string, command: string): { ok: boolean; busy: boolean } {
    const session = this.sessions.get(sessionId);
    if (!session || session.closing) {
      return { ok: false, busy: false };
    }

    const trimmed = command.trim();
    if (!trimmed) {
      this.emit('prompt', { sessionId, exitCode: 0, cwd: session.cwd });
      return { ok: true, busy: false };
    }

    session.busy = true;

    if (session.shellId === 'powershell' || session.shellId === 'pwsh') {
      const script = `${command}\n$__jg_ec = $LASTEXITCODE; if (-not $?) { if ($__jg_ec -eq 0 -or $null -eq $__jg_ec) { $__jg_ec = 1 } } elseif ($null -eq $__jg_ec) { $__jg_ec = 0 }; [Console]::Out.WriteLine("${SENTINEL_PREFIX}$__jg_ec|$((Get-Location).Path)__")\n`;
      session.proc.stdin.write(script);
    } else if (session.shellId === 'cmd') {
      const script = `${command}\r\n@echo ${SENTINEL_PREFIX}%ERRORLEVEL%^|%CD%__\r\n`;
      session.proc.stdin.write(script);
    } else {
      const script = `${command}\n__jg_ec=$?; printf "${SENTINEL_PREFIX}%s|%s__\\n" "$__jg_ec" "$PWD"\n`;
      session.proc.stdin.write(script);
    }

    return { ok: true, busy: true };
  }

  writeInput(sessionId: string, data: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session || session.closing) return false;
    try {
      session.proc.stdin.write(data);
      return true;
    } catch {
      return false;
    }
  }

  interruptSession(sessionId: string): TerminalSessionInfo | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.closing) return null;

    const oldProc = session.proc;
    session.closing = true;
    killProcessTree(oldProc.pid, oldProc);

    const spec = {
      id: session.shellId,
      name: session.shellName,
      executable: session.executable,
      args: session.args,
    };
    const nextProc = this.spawnShellProcess(sessionId, spec, session.cwd);
    session.proc = nextProc;
    session.busy = false;
    session.stdoutCarry = '';
    session.closing = false;

    this.emit('data', { sessionId, data: '^C\r\n' });
    this.emit('prompt', { sessionId, exitCode: 130, cwd: session.cwd });

    return {
      sessionId,
      shellId: session.shellId,
      shellName: session.shellName,
      cwd: session.cwd,
      busy: false,
    };
  }

  closeSession(sessionId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    session.closing = true;
    this.sessions.delete(sessionId);
    killProcessTree(session.proc.pid, session.proc);
    return true;
  }

  closeAllSessions(): void {
    for (const [id, session] of this.sessions.entries()) {
      session.closing = true;
      killProcessTree(session.proc.pid, session.proc);
      this.sessions.delete(id);
    }
  }
}
