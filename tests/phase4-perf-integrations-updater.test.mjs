import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import esbuild from 'esbuild';

import * as gitHostClient from '../src/gitHostClient.mjs';
import * as updater from '../src/updater.mjs';

const require = createRequire(import.meta.url);

test('computeCommitGraph handles 5,000 commits quickly and respects custom rowHeight', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-graph5k-'));
  const bundlePath = path.join(tmpDir, 'graphLayout.cjs');

  await esbuild.build({
    entryPoints: [path.resolve('src/features/git-client/utils/graphLayout.ts')],
    outfile: bundlePath,
    bundle: true,
    platform: 'node',
    format: 'cjs',
  });

  const { computeCommitGraph } = require(bundlePath);

  const commits = [];
  for (let i = 0; i < 5000; i++) {
    const sha = String(i).padStart(8, '0');
    const parentSha = i < 4999 ? String(i + 1).padStart(8, '0') : null;
    commits.push({
      sha,
      shortSha: sha.slice(0, 7),
      title: `feat: commit ${i}`,
      authorName: 'Dev',
      authorInitials: 'DV',
      relativeTime: '1d ago',
      parents: parentSha ? [parentSha] : [],
      refs: [],
    });
  }

  const started = performance.now();
  const layout28 = computeCommitGraph(commits, undefined, undefined, 28);
  const elapsedMs = performance.now() - started;

  assert.equal(layout28.nodes.length, 5000);
  assert.equal(layout28.svgHeight, 5000 * 28);
  assert.equal(layout28.nodes[0].y, 14);
  assert.equal(layout28.nodes[1].y, 28 + 14);
  assert.ok(elapsedMs < 1000, `Expected < 1000ms, got ${elapsedMs}ms`);
});

test('parseRemoteHostRepo parses GitHub/GitLab/Gitea SSH and HTTPS URLs', () => {
  const ghSsh = gitHostClient.parseRemoteHostRepo('git@github.com:sawalabs/JejakGit.git');
  assert.deepEqual(ghSsh, {
    host: 'github.com',
    owner: 'sawalabs',
    repo: 'JejakGit',
    webUrl: 'https://github.com/sawalabs/JejakGit',
  });

  const glHttps = gitHostClient.parseRemoteHostRepo('https://gitlab.example.com/team/sub/app.git');
  assert.deepEqual(glHttps, {
    host: 'gitlab.example.com',
    owner: 'team/sub',
    repo: 'app',
    webUrl: 'https://gitlab.example.com/team/sub/app',
  });
});

test('compareSemver compares stable and prerelease versions accurately', () => {
  assert.equal(updater.compareSemver('0.1.0-alpha.2', '0.1.0-alpha.1'), 1);
  assert.equal(updater.compareSemver('0.1.0', '0.1.0-alpha.5'), 1);
  assert.equal(updater.compareSemver('0.2.0', '0.1.9'), 1);
  assert.equal(updater.compareSemver('0.1.0-alpha.1', '0.1.0-alpha.1'), 0);
  assert.equal(updater.compareSemver('0.1.0-alpha.1', '0.1.0'), -1);
});

test('DiskStateStore migrates v6 -> v7 non-destructively with hostAccounts and Phase 4 prefs', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-store-v7-'));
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
      schemaVersion: 6,
      lastOpenRepoPath: null,
      openTabs: [],
      tabGroups: [],
      recentRepos: [],
      identityProfiles: [{ id: 'p1', name: 'Work', gitUserName: 'Jane', gitUserEmail: 'jane@work.io', color: 'emerald' }],
      externalTools: { vscode: 'C:\\Code.exe' },
      commitAi: { apiModels: [], mcpServers: [], preferredEngine: 'auto', defaultCommitStyle: 'conventional', fallbackToLocalSkill: true },
    }),
    'utf8'
  );

  const store = new DiskStateStore(statePath);
  const state = store.getState();
  assert.equal(state.schemaVersion, 10);
  assert.equal(state.identityProfiles.length, 1);
  assert.equal(state.externalTools.vscode, 'C:\\Code.exe');
  assert.deepEqual(state.hostAccounts, []);
  assert.equal(state.preferences.rowDensity, 'comfortable');
  assert.equal(state.preferences.diffFontSize, 12);
  assert.equal(state.preferences.autoFetchInterval, 'off');
  assert.equal(state.preferences.autoFetchScope, 'pinned-active');
});
