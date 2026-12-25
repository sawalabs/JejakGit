import { spawn } from 'node:child_process';
import type { McpServerConfig } from './types';
import {
  cleanGeneratedCommitOutput,
  COMMIT_SKILL,
  type CommitGenerationContext,
  type CommitStyleMode,
} from '../src/skills/commitSkill';

export interface McpToolInfo {
  name: string;
  description?: string;
}

export interface McpGenerateResult {
  message: string;
  toolName: string;
  durationMs: number;
}

const MCP_TIMEOUT_MS = 15000;

export function maskMcpConfigForLog(config: McpServerConfig): string {
  if (config.transport === 'http') {
    const headerKeys = Object.keys(config.headers || {});
    return `mcp(http) "${config.name}" -> ${config.url || ''}${
      headerKeys.length > 0 ? ` [headers: ${headerKeys.join(', ')}]` : ''
    }`;
  }
  const envKeys = Object.keys(config.env || {});
  const args = (config.args || []).join(' ');
  return `mcp(stdio) "${config.name}" -> ${config.command || ''} ${args}${
    envKeys.length > 0 ? ` [env keys: ${envKeys.join(', ')}]` : ''
  }`.trim();
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: unknown;
  error?: { code?: number; message?: string; data?: unknown };
}

async function withStdioSession<T>(
  config: McpServerConfig,
  fn: (sendRpc: (method: string, params?: unknown, isNotification?: boolean) => Promise<unknown>) => Promise<T>
): Promise<T> {
  const command = String(config.command || '').trim();
  if (!command) {
    throw new Error('MCP stdio command is required');
  }
  const args = Array.isArray(config.args) ? config.args : [];
  const child = spawn(command, args, {
    cwd: config.cwd?.trim() || undefined,
    env: { ...process.env, ...(config.env || {}) },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let nextId = 1;
  let buffer = '';
  let stderrBuffer = '';
  const pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
  >();

  const rejectAll = (reason: Error) => {
    for (const [id, entry] of pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(reason);
      pending.delete(id);
    }
  };

  child.stderr.on('data', (chunk: Buffer) => {
    stderrBuffer += chunk.toString('utf8');
    if (stderrBuffer.length > 2000) stderrBuffer = stderrBuffer.slice(-2000);
  });

  child.stdout.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    let newlineIdx = buffer.indexOf('\n');
    while (newlineIdx !== -1) {
      const line = buffer.slice(0, newlineIdx).trim();
      buffer = buffer.slice(newlineIdx + 1);
      newlineIdx = buffer.indexOf('\n');
      if (!line) continue;
      try {
        const msg = JSON.parse(line) as JsonRpcResponse;
        if (msg.id !== undefined && msg.id !== null) {
          const waiter = pending.get(Number(msg.id));
          if (waiter) {
            clearTimeout(waiter.timer);
            pending.delete(Number(msg.id));
            if (msg.error) {
              waiter.reject(new Error(msg.error.message || 'MCP JSON-RPC error'));
            } else {
              waiter.resolve(msg.result);
            }
          }
        }
      } catch {
        // Ignore non-JSON stdout banner lines emitted by tools before JSON-RPC
      }
    }
  });

  child.on('error', (err) => {
    rejectAll(new Error(`Failed to spawn MCP server "${command}": ${err.message}`));
  });

  child.on('exit', (code) => {
    if (pending.size > 0) {
      rejectAll(
        new Error(
          `MCP server exited (code ${code ?? 'unknown'})${
            stderrBuffer.trim() ? `: ${stderrBuffer.trim()}` : ''
          }`
        )
      );
    }
  });

  const sendRpc = (
    method: string,
    params?: unknown,
    isNotification = false
  ): Promise<unknown> => {
    if (!child.stdin.writable) {
      return Promise.reject(new Error('MCP server stdin is closed'));
    }
    if (isNotification) {
      const payload = JSON.stringify({ jsonrpc: '2.0', method, params });
      child.stdin.write(`${payload}\n`);
      return Promise.resolve(null);
    }
    const id = nextId++;
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(
          new Error(
            `MCP request "${method}" timed out after ${MCP_TIMEOUT_MS / 1000}s${
              stderrBuffer.trim() ? ` (${stderrBuffer.trim()})` : ''
            }`
          )
        );
      }, MCP_TIMEOUT_MS);
      pending.set(id, { resolve, reject, timer });
      child.stdin.write(`${payload}\n`);
    });
  };

  try {
    await sendRpc('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'JejakGit', version: '0.1.0-alpha.1' },
    });
    await sendRpc('notifications/initialized', {}, true);
    return await fn(sendRpc);
  } finally {
    rejectAll(new Error('MCP session closed'));
    try {
      child.stdin.end();
    } catch {
      // ignore
    }
    try {
      if (!child.killed) {
        child.kill('SIGTERM');
        setTimeout(() => {
          try {
            if (!child.killed) child.kill('SIGKILL');
          } catch {
            // ignore
          }
        }, 300).unref();
      }
    } catch {
      // ignore
    }
  }
}

async function httpJsonRpc(
  url: string,
  headers: Record<string, string> | undefined,
  sessionId: string | null,
  body: Record<string, unknown>
): Promise<{ result: unknown; sessionId: string | null }> {
  const reqHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...(headers || {}),
  };
  if (sessionId) reqHeaders['Mcp-Session-Id'] = sessionId;

  const res = await fetch(url, {
    method: 'POST',
    headers: reqHeaders,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(MCP_TIMEOUT_MS),
  });

  const nextSessionId = res.headers.get('mcp-session-id') || sessionId;
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} from MCP endpoint${errText ? `: ${errText.slice(0, 200)}` : ''}`);
  }

  if (res.status === 202 || res.status === 204) {
    return { result: null, sessionId: nextSessionId };
  }

  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const raw = await res.text();
  if (!raw.trim()) return { result: null, sessionId: nextSessionId };

  let parsed: JsonRpcResponse | null = null;
  if (ct.includes('text/event-stream') || raw.includes('\ndata:') || raw.startsWith('data:')) {
    const dataLines = raw
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .filter(Boolean);
    for (let i = dataLines.length - 1; i >= 0; i--) {
      try {
        const candidate = JSON.parse(dataLines[i]) as JsonRpcResponse;
        if (candidate.result !== undefined || candidate.error !== undefined) {
          parsed = candidate;
          break;
        }
      } catch {
        // try earlier event
      }
    }
  } else {
    const candidate = JSON.parse(raw) as JsonRpcResponse | JsonRpcResponse[];
    parsed = Array.isArray(candidate) ? candidate[candidate.length - 1] ?? null : candidate;
  }

  if (!parsed) {
    throw new Error('Empty or invalid JSON-RPC response from MCP HTTP server');
  }
  if (parsed.error) {
    throw new Error(parsed.error.message || 'MCP HTTP JSON-RPC error');
  }
  return { result: parsed.result, sessionId: nextSessionId };
}

async function withHttpSession<T>(
  config: McpServerConfig,
  fn: (sendRpc: (method: string, params?: unknown, isNotification?: boolean) => Promise<unknown>) => Promise<T>
): Promise<T> {
  const url = String(config.url || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) {
    throw new Error('Valid http:// or https:// MCP URL is required');
  }
  let sessionId: string | null = null;
  let nextId = 1;

  const sendRpc = async (
    method: string,
    params?: unknown,
    isNotification = false
  ): Promise<unknown> => {
    const payload: Record<string, unknown> = isNotification
      ? { jsonrpc: '2.0', method, params }
      : { jsonrpc: '2.0', id: nextId++, method, params };
    const out = await httpJsonRpc(url, config.headers, sessionId, payload);
    sessionId = out.sessionId;
    return out.result;
  };

  await sendRpc('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'JejakGit', version: '1.0.0' },
  });
  await sendRpc('notifications/initialized', {}, true);
  return fn(sendRpc);
}

async function runMcpSession<T>(
  config: McpServerConfig,
  fn: (sendRpc: (method: string, params?: unknown, isNotification?: boolean) => Promise<unknown>) => Promise<T>
): Promise<T> {
  return config.transport === 'http' ? withHttpSession(config, fn) : withStdioSession(config, fn);
}

export async function discoverMcpTools(config: McpServerConfig): Promise<McpToolInfo[]> {
  return runMcpSession(config, async (sendRpc) => {
    const res = (await sendRpc('tools/list', {})) as {
      tools?: Array<{ name?: string; description?: string }>;
    } | null;
    const tools = Array.isArray(res?.tools) ? res.tools : [];
    return tools
      .filter((t) => typeof t?.name === 'string' && t.name.trim())
      .map((t) => ({
        name: t.name!.trim(),
        description: typeof t.description === 'string' ? t.description.trim() : undefined,
      }));
  });
}

export async function generateCommitWithMcp(
  config: McpServerConfig,
  input: {
    context: CommitGenerationContext;
    styleMode: CommitStyleMode;
    extraSkillRules?: string;
  }
): Promise<McpGenerateResult> {
  const started = Date.now();
  return runMcpSession(config, async (sendRpc) => {
    let toolName = config.selectedToolName?.trim() || '';
    if (!toolName) {
      const listRes = (await sendRpc('tools/list', {})) as {
        tools?: Array<{ name?: string }>;
      } | null;
      const tools = Array.isArray(listRes?.tools) ? listRes.tools : [];
      const commitMatch = tools.find((t) =>
        String(t.name || '').toLowerCase().includes('commit')
      );
      toolName = commitMatch?.name || tools[0]?.name || '';
    }
    if (!toolName) {
      throw new Error(`No MCP tools exposed by "${config.name}"`);
    }

    const extra = input.extraSkillRules?.trim()
      ? `\n\nADDITIONAL PROJECT RULES:\n${input.extraSkillRules.trim()}`
      : '';

    const args = {
      diff: input.context.diffText,
      stagedFiles: input.context.files.map((f) => f.path),
      files: input.context.files,
      source: input.context.source,
      branchName: input.context.branchName,
      recentCommits: input.context.recentCommits,
      styleMode: input.styleMode,
      skillInstructions: `${COMMIT_SKILL.prompt}${extra}`,
    };

    const callRes = (await sendRpc('tools/call', {
      name: toolName,
      arguments: args,
    })) as {
      isError?: boolean;
      content?: Array<{ type?: string; text?: string }>;
      message?: string;
    } | null;

    const textParts = Array.isArray(callRes?.content)
      ? callRes.content
          .map((c) => (typeof c?.text === 'string' ? c.text : ''))
          .filter(Boolean)
      : [];
    const rawText =
      textParts.join('\n').trim() ||
      (typeof callRes?.message === 'string' ? callRes.message.trim() : '');

    if (callRes?.isError) {
      throw new Error(rawText || `MCP tool "${toolName}" returned an error`);
    }

    const cleaned = cleanGeneratedCommitOutput(rawText);
    if (!cleaned) {
      throw new Error(`MCP tool "${toolName}" returned an empty commit message`);
    }

    return {
      message: cleaned,
      toolName,
      durationMs: Date.now() - started,
    };
  });
}
