import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

import * as git from '../src/gitService.mjs';
import * as externalTools from '../src/externalTools.mjs';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

async function runGit(cwd, args) {
  return execFileAsync('git', args, { cwd, windowsHide: true });
}

test('buildLinePatch builds valid partial patches for stage, unstage, and discard', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-linepatch-'));
  const bundlePath = path.join(tmpDir, 'buildLinePatch.cjs');

  await esbuild.build({
    entryPoints: [path.resolve('src/features/git-client/utils/buildLinePatch.ts')],
    outfile: bundlePath,
    bundle: true,
    platform: 'node',
    format: 'cjs',
  });

  const { buildLinePatch } = require(bundlePath);

  const rawLines = [
    '@@ -1,4 +1,5 @@',
    ' line1',
    '-oldLine2',
    '+newLine2',
    '+extraLine3',
    ' line4',
  ];

  // Empty selection -> null
  assert.equal(
    buildLinePatch({
      fileHeaders: ['--- a/app.txt', '+++ b/app.txt'],
      hunkHeader: rawLines[0],
      rawLines,
      selectedIndices: new Set(),
      action: 'stage',
    }),
    null
  );

  // Stage ONLY index 2 (+newLine2), keeping oldLine2 as context and dropping +extraLine3
  const stagePatch = buildLinePatch({
    fileHeaders: ['--- a/app.txt', '+++ b/app.txt'],
    hunkHeader: rawLines[0],
    rawLines,
    selectedIndices: new Set([2]),
    action: 'stage',
  });
  assert.ok(stagePatch.includes('@@ -1,3 +1,4 @@'));
  assert.ok(stagePatch.includes(' oldLine2\n+newLine2\n line4'));
  assert.ok(!stagePatch.includes('extraLine3'));

  // Unstage ONLY index 3 (+extraLine3), turning +newLine2 into context
  const unstagePatch = buildLinePatch({
    fileHeaders: ['--- a/app.txt', '+++ b/app.txt'],
    hunkHeader: rawLines[0],
    rawLines,
    selectedIndices: new Set([3]),
    action: 'unstage',
  });
  assert.ok(unstagePatch.includes('@@ -1,3 +1,4 @@'));
  assert.ok(unstagePatch.includes(' newLine2\n+extraLine3\n line4'));
  assert.ok(!unstagePatch.includes('-oldLine2'));
});

test('addGitignoreRule and removeGitignoreRule preserve CRLF and avoid duplicates', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-ignore-'));
  await runGit(tmpDir, ['init', '-b', 'main']);

  const gitignorePath = path.join(tmpDir, '.gitignore');
  await fs.writeFile(gitignorePath, 'node_modules/\r\ndist/\r\n', 'utf8');

  const first = await git.addGitignoreRule(tmpDir, '*.log');
  assert.equal(first.added, true);
  assert.equal(first.rule, '*.log');

  const dup = await git.addGitignoreRule(tmpDir, '*.log');
  assert.equal(dup.added, false);

  const contentAfterAdd = await fs.readFile(gitignorePath, 'utf8');
  assert.equal(contentAfterAdd, 'node_modules/\r\ndist/\r\n*.log\r\n');

  const rem = await git.removeGitignoreRule(tmpDir, '*.log');
  assert.equal(rem.removed, true);

  const contentAfterRemove = await fs.readFile(gitignorePath, 'utf8');
  assert.equal(contentAfterRemove, 'node_modules/\r\ndist/\r\n');
});

test('getRepoIdentity and setRepoLocalIdentity read and update local git config', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-id-'));
  await runGit(tmpDir, ['init', '-b', 'main']);

  await git.setRepoLocalIdentity(tmpDir, 'Jejak Dev', 'dev@jejakgit.local');
  const idInfo = await git.getRepoIdentity(tmpDir);
  assert.equal(idInfo.localName, 'Jejak Dev');
  assert.equal(idInfo.localEmail, 'dev@jejakgit.local');
  assert.equal(idInfo.effectiveName, 'Jejak Dev');
  assert.equal(idInfo.effectiveEmail, 'dev@jejakgit.local');
});

test('detectExternalTools returns structured tool list', async () => {
  const tools = await externalTools.detectExternalTools({});
  assert.ok(Array.isArray(tools));
  assert.ok(tools.some((t) => t.id === 'vscode'));
  assert.ok(tools.some((t) => t.id === 'explorer'));
});

test('DiskStateStore migrates v5 -> v6 non-destructively with identityProfiles & externalTools', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-store-v6-'));
  const bundlePath = path.join(tmpDir, 'store.cjs');
  const statePath = path.join(tmpDir, 'jejakgit-state.json');

  await esbuild.build({
    entryPoints: [path.resolve('electron/store.ts')],
    outfile: bundlePath,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['electron'],
  });

  const { DiskStateStore } = require(bundlePath);

  await fs.writeFile(
    statePath,
    JSON.stringify({
      schemaVersion: 5,
      lastOpenRepoPath: path.join(tmpDir, 'repo-a'),
      activeTabId: 'tab-1',
      openTabs: [{ id: 'tab-1', type: 'repo', repoPath: path.join(tmpDir, 'repo-a'), title: 'repo-a', groupId: 'grp-1' }],
      tabGroups: [{ id: 'grp-1', name: 'Work', color: 'emerald', collapsed: false, createdAt: '2026-01-01T00:00:00.000Z' }],
      recentRepos: [],
      commitAi: { apiModels: [], mcpServers: [], preferredEngine: 'local-skill', defaultCommitStyle: 'conventional', fallbackToLocalSkill: true },
    }),
    'utf8'
  );

  const store = new DiskStateStore(statePath);
  const state = store.getState();
  assert.equal(state.schemaVersion, 10);
  assert.equal(state.tabGroups.length, 1);
  assert.equal(state.tabGroups[0].name, 'Work');
  assert.deepEqual(state.identityProfiles, []);
  assert.deepEqual(state.externalTools, {});

  store.patchState({
    identityProfiles: [
      {
        id: 'prof-1',
        name: 'Work',
        gitUserName: 'Jane Work',
        gitUserEmail: 'jane@work.io',
        color: '#10B981',
      },
    ],
    externalTools: { vscode: 'C:\\Tools\\Code.exe' },
  });
  await store.flush();

  const reloaded = new DiskStateStore(statePath).getState();
  assert.equal(reloaded.identityProfiles.length, 1);
  assert.equal(reloaded.identityProfiles[0].gitUserEmail, 'jane@work.io');
  assert.equal(reloaded.externalTools.vscode, 'C:\\Tools\\Code.exe');
});
