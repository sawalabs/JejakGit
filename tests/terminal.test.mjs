import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';

async function bundleTsModule(entryRelPath, tmpDir, outName) {
  const outFile = path.join(tmpDir, outName);
  await esbuild.build({
    entryPoints: [path.resolve(entryRelPath)],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    external: ['electron'],
  });
  return import(`file://${outFile.replace(/\\/g, '/')}`);
}

test('DiskStateStore migrates v9 -> v10 non-destructively with terminal drawer defaults', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-term-store-'));
  try {
    const { DiskStateStore } = await bundleTsModule('electron/store.ts', tmpDir, 'store.mjs');
    const stateFile = path.join(tmpDir, 'state.json');

    await fs.writeFile(
      stateFile,
      JSON.stringify({
        schemaVersion: 9,
        layout: {
          leftSidebarWidth: 250,
          rightInspectorWidth: 340,
          logDrawerOpen: true,
          logDrawerHeight: 180,
          commitInfoHeight: 280,
          commitInfoCollapsed: false,
        },
      }),
      'utf8'
    );

    const store = new DiskStateStore(stateFile);
    const migrated = store.getState();
    assert.equal(migrated.schemaVersion, 10);
    assert.equal(migrated.layout.terminalDrawerOpen, false);
    assert.equal(migrated.layout.terminalDrawerHeight, 240);
    assert.equal(migrated.layout.logDrawerOpen, true);

    const updated = store.patchState({
      layout: {
        ...migrated.layout,
        terminalDrawerOpen: true,
        terminalDrawerHeight: 310,
      },
    });
    assert.equal(updated.layout.terminalDrawerOpen, true);
    assert.equal(updated.layout.terminalDrawerHeight, 310);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('TerminalManager lists shells, executes command with cwd persistence, and cleans up', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-term-mgr-'));
  try {
    const { TerminalManager, listAvailableShells } = await bundleTsModule(
      'electron/terminalManager.ts',
      tmpDir,
      'terminalManager.mjs'
    );

    const shells = listAvailableShells();
    assert.ok(Array.isArray(shells) && shells.length > 0);
    assert.ok(shells.every((s) => s.id && s.name && s.executable));

    const mgr = new TerminalManager();
    const session = mgr.createSession({ cwd: tmpDir });
    assert.ok(session.sessionId);
    assert.equal(path.resolve(session.cwd), path.resolve(tmpDir));

    let output = '';
    mgr.on('data', (ev) => {
      if (ev.sessionId === session.sessionId) output += ev.data;
    });

    const promptPromise = new Promise((resolve) => {
      mgr.on('prompt', (ev) => {
        if (ev.sessionId === session.sessionId) resolve(ev);
      });
    });

    const res = mgr.executeCommand(session.sessionId, 'echo JEJAK_TERM_OK');
    assert.equal(res.ok, true);

    const promptEv = await promptPromise;
    assert.equal(promptEv.exitCode, 0);
    assert.ok(output.includes('JEJAK_TERM_OK'));

    mgr.closeAllSessions();
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
