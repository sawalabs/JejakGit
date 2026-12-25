import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import {
  getActiveGitOperation,
  getConflictVersions,
  getFileDiff,
  getReflog,
  getStatus,
  runOperationAction,
  saveConflictResolution,
} from '../src/gitService.mjs';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

async function runGit(cwd, args) {
  return execFileAsync('git', args, { cwd, windowsHide: true });
}

async function createConflictedMergeRepo() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-phase1-'));
  await runGit(dir, ['init', '-b', 'main']);
  await runGit(dir, ['config', 'user.name', 'Jejak Dev']);
  await runGit(dir, ['config', 'user.email', 'dev@jejakgit.local']);

  const targetFile = path.join(dir, 'conflict.txt');
  await fs.writeFile(targetFile, 'line1\r\nshared\r\nline3\r\n', 'utf8');
  await runGit(dir, ['add', 'conflict.txt']);
  await runGit(dir, ['commit', '-m', 'base commit']);

  await runGit(dir, ['checkout', '-b', 'feature']);
  await fs.writeFile(targetFile, 'line1\r\nincoming-feature\r\nline3\r\n', 'utf8');
  await runGit(dir, ['add', 'conflict.txt']);
  await runGit(dir, ['commit', '-m', 'feature change']);

  await runGit(dir, ['checkout', 'main']);
  await fs.writeFile(targetFile, 'line1\r\ncurrent-main\r\nline3\r\n', 'utf8');
  await runGit(dir, ['add', 'conflict.txt']);
  await runGit(dir, ['commit', '-m', 'main change']);

  // Trigger merge conflict
  await assert.rejects(() => runGit(dir, ['merge', 'feature']));
  return dir;
}

test('Phase 1: detects active merge operation, loads 3-way conflict stages, preserves CRLF on resolve, and continues merge', async (t) => {
  const repoDir = await createConflictedMergeRepo();
  t.after(async () => {
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  const op = await getActiveGitOperation(repoDir);
  assert.ok(op);
  assert.equal(op.kind, 'merge');
  assert.equal(op.label, 'Merge in progress');

  const status = await getStatus(repoDir);
  assert.equal(status.conflicts.length, 1);
  assert.equal(status.conflicts[0].path, 'conflict.txt');
  assert.equal(status.operation?.kind, 'merge');

  const versions = await getConflictVersions(repoDir, 'conflict.txt');
  assert.equal(versions.xy, 'UU');
  assert.equal(versions.isDeleteConflict, false);
  assert.equal(versions.isBinary, false);
  assert.equal(versions.lineEnding, '\r\n');
  assert.match(versions.base || '', /shared/);
  assert.match(versions.ours || '', /current-main/);
  assert.match(versions.theirs || '', /incoming-feature/);
  assert.match(versions.workingText, /<<<<<<< HEAD/);

  await saveConflictResolution(repoDir, 'conflict.txt', {
    content: 'line1\ncurrent-main\nincoming-feature\nline3\n',
    markResolved: true,
    lineEnding: versions.lineEnding,
  });

  const diskBytes = await fs.readFile(path.join(repoDir, 'conflict.txt'), 'utf8');
  assert.ok(diskBytes.includes('\r\n'));

  const afterSave = await getStatus(repoDir);
  assert.equal(afterSave.conflicts.length, 0);

  await runOperationAction(repoDir, 'merge', 'continue');
  const afterContinue = await getActiveGitOperation(repoDir);
  assert.equal(afterContinue, null);
});

test('Phase 1: runOperationAction abort restores clean state and getReflog lists HEAD movements', async (t) => {
  const repoDir = await createConflictedMergeRepo();
  t.after(async () => {
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  await runOperationAction(repoDir, 'merge', 'abort');
  const op = await getActiveGitOperation(repoDir);
  assert.equal(op, null);

  const reflog = await getReflog(repoDir, 50);
  assert.ok(reflog.length >= 4);
  assert.equal(reflog[0].selector, 'HEAD@{0}');
  assert.ok(reflog.some((e) => e.actionKind === 'checkout'));
  assert.ok(reflog.some((e) => e.actionKind === 'commit'));
});

test('Phase 1: DiskStateStore migrates v4 -> v5 without losing tabs, groups, recentRepos, or commitAi', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-store-v5-'));
  const bundlePath = path.join(tmpDir, 'store.cjs');
  const statePath = path.join(tmpDir, 'jejakgit-state.json');
  t.after(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  await build({
    entryPoints: [path.resolve('electron/store.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['electron'],
    outfile: bundlePath,
  });

  const { DiskStateStore } = require(bundlePath);

  await fs.writeFile(
    statePath,
    JSON.stringify({
      schemaVersion: 4,
      lastOpenRepoPath: path.join(tmpDir, 'repo-a'),
      recentRepos: [{ path: path.join(tmpDir, 'repo-a'), name: 'repo-a', lastOpenedAt: '2026-12-20T00:00:00Z' }],
      tabGroups: [{ id: 'grp-core', name: 'Core', color: 'emerald', collapsed: false, createdAt: '2026-12-20T00:00:00Z' }],
      openTabs: [{ id: 'tab-a', type: 'repo', repoPath: path.join(tmpDir, 'repo-a'), pinned: false, groupId: 'grp-core' }],
      activeTabId: 'tab-a',
      commitAi: {
        preferredEngine: 'api',
        activeApiModelId: 'mdl-1',
        apiModels: [{ id: 'mdl-1', name: 'My Model', provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', enabled: true }],
        activeMcpServerId: 'mcp-1',
        mcpServers: [{ id: 'mcp-1', name: 'Commit MCP', enabled: true, transport: 'stdio', command: 'node', args: ['s.js'] }],
        defaultCommitStyle: 'conventional',
        fallbackToLocalSkill: true,
      },
    }),
    'utf8'
  );

  const store = new DiskStateStore(statePath);
  const state = store.getState();
  assert.equal(state.schemaVersion, 10);
  assert.equal(state.openTabs.length, 1);
  assert.equal(state.tabGroups.length, 1);
  assert.equal(state.recentRepos.length, 1);
  assert.equal(state.commitAi.apiModels.length, 1);
  assert.equal(state.commitAi.mcpServers.length, 1);
  assert.equal(state.commitAi.activeApiModelId, 'mdl-1');
  assert.equal(state.commitAi.activeMcpServerId, 'mcp-1');
});

test('Phase 1: getFileDiff and getConflictVersions safely handle directories without EISDIR', async (t) => {
  const repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-eisdir-guard-'));
  t.after(async () => {
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  await runGit(repoDir, ['init', '-b', 'main']);
  await runGit(repoDir, ['config', 'user.email', 'dev@jejakgit.test']);
  await runGit(repoDir, ['config', 'user.name', 'Jejak Dev']);
  await fs.writeFile(path.join(repoDir, 'README.md'), 'init\n', 'utf8');
  await runGit(repoDir, ['add', 'README.md']);
  await runGit(repoDir, ['commit', '-m', 'init']);

  // Create an untracked nested git repository directory (git status reports "?? nested/")
  const nestedDir = path.join(repoDir, 'nested');
  await fs.mkdir(nestedDir, { recursive: true });
  await runGit(nestedDir, ['init', '-b', 'main']);
  await fs.writeFile(path.join(nestedDir, 'inner.txt'), 'nested\n', 'utf8');

  const st = await getStatus(repoDir);
  assert.ok(st.unstaged.some((f) => f.path.startsWith('nested')));

  const diffMsg = await getFileDiff(repoDir, { filePath: 'nested/', staged: false });
  assert.match(diffMsg, /Directory or nested git repository/);

  const conflictInfo = await getConflictVersions(repoDir, 'nested');
  assert.equal(conflictInfo.workingExists, false);
  assert.equal(conflictInfo.workingText, '');
});
