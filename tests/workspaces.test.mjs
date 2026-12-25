import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import esbuild from 'esbuild';
import { scanWorkspaceRepos } from '../src/gitService.mjs';

const execFileAsync = promisify(execFile);

async function loadStoreModule(tmpDir) {
  const outFile = path.join(tmpDir, 'store.bundle.mjs');
  await esbuild.build({
    entryPoints: [path.resolve('electron/store.ts')],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    external: ['electron'],
  });
  return import(`file://${outFile.replace(/\\/g, '/')}`);
}

test('DiskStateStore migrates v8 -> v9 non-destructively and persists workspaces', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-ws-store-'));
  try {
    const { DiskStateStore } = await loadStoreModule(tmpDir);
    const stateFile = path.join(tmpDir, 'state.json');

    await fs.writeFile(
      stateFile,
      JSON.stringify({
        schemaVersion: 8,
        lastOpenRepoPath: '/tmp/backend',
        openTabs: [
          { id: 't1', type: 'repo', repoPath: '/tmp/backend', pinned: false, groupId: null },
        ],
        tabGroups: [],
        activeTabId: 't1',
        recentRepos: [{ path: '/tmp/backend', name: 'backend', lastOpenedAt: '2026-01-01T00:00:00.000Z' }],
      }),
      'utf8'
    );

    const store = new DiskStateStore(stateFile);
    const migrated = store.getState();
    assert.equal(migrated.schemaVersion, 10);
    assert.deepEqual(migrated.workspaces, []);
    assert.equal(migrated.activeWorkspaceId, null);
    assert.equal(migrated.preferences.workspaceSidebarOpen, true);
    assert.equal(migrated.openTabs.length, 1);

    const updated = store.patchState({
      activeWorkspaceId: 'ws-1',
      workspaces: [
        {
          id: 'ws-1',
          name: 'Fullstack App',
          color: 'indigo',
          rootPath: '/tmp/myapp',
          identityProfileId: null,
          repos: [
            { id: 'r1', path: '/tmp/myapp/backend', label: 'Backend' },
            { id: 'r2', path: '/tmp/myapp/frontend', label: 'Frontend' },
            { id: 'r3', path: '/tmp/myapp/android', label: 'Android' },
            { id: 'r4', path: '/tmp/myapp/desktop', label: 'Desktop' },
          ],
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });
    assert.equal(updated.workspaces.length, 1);
    assert.equal(updated.workspaces[0].repos.length, 4);
    assert.equal(updated.activeWorkspaceId, 'ws-1');
    await store.flush();

    const reloaded = new DiskStateStore(stateFile).getState();
    assert.equal(reloaded.workspaces.length, 1);
    assert.equal(reloaded.workspaces[0].name, 'Fullstack App');
    assert.equal(reloaded.activeWorkspaceId, 'ws-1');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('scanWorkspaceRepos discovers multi-stack git repos and skips non-git/ignored dirs', async () => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-ws-scan-'));
  try {
    const stacks = ['backend', 'frontend', 'android', 'desktop'];
    for (const s of stacks) {
      const dir = path.join(rootDir, s);
      await fs.mkdir(dir, { recursive: true });
      await execFileAsync('git', ['init', '-b', 'main'], { cwd: dir });
    }
    // Non-git folder & skipped node_modules folder
    await fs.mkdir(path.join(rootDir, 'docs'), { recursive: true });
    await fs.mkdir(path.join(rootDir, 'node_modules', 'fake-pkg'), { recursive: true });
    await execFileAsync('git', ['init'], { cwd: path.join(rootDir, 'node_modules', 'fake-pkg') });

    const discovered = await scanWorkspaceRepos(rootDir, 2);
    assert.equal(discovered.length, 4);
    assert.deepEqual(
      discovered.map((d) => d.name),
      ['android', 'backend', 'desktop', 'frontend']
    );
    assert.ok(discovered.every((d) => d.branch === 'main'));
  } finally {
    await fs.rm(rootDir, { recursive: true, force: true });
  }
});
