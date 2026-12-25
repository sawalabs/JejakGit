import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);

test('DiskStateStore persists atomically, recovers from corrupt JSON, and caps recentRepos at 20', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-store-test-'));
  const bundlePath = path.join(tmpDir, 'store.cjs');
  const statePath = path.join(tmpDir, 'jejakgit-state.json');

  t.after(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  await build({
    entryPoints: [path.resolve('electron/store.ts')],
    outfile: bundlePath,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
  });

  const { DiskStateStore } = require(bundlePath);

  // 1. Corrupt JSON recovery
  await fs.writeFile(statePath, '{ broken json !!!', 'utf8');
  const store1 = new DiskStateStore(statePath);
  assert.equal(store1.getState().schemaVersion, 10);
  assert.equal(store1.getState().lastOpenRepoPath, null);

  // 2. Deduplicated recentRepos capped at 20
  for (let i = 0; i < 25; i++) {
    store1.recordRecentRepo({
      path: path.join(tmpDir, `repo-${i}`),
      name: `repo-${i}`,
      lastBranch: 'main',
      lastOpenedAt: new Date().toISOString(),
    });
  }
  // Re-record repo-5 to verify deduplication & move-to-front
  store1.recordRecentRepo({
    path: path.join(tmpDir, 'repo-5'),
    name: 'repo-5',
    lastBranch: 'feat/ui',
    lastOpenedAt: new Date().toISOString(),
  });

  assert.equal(store1.getState().recentRepos.length, 20);
  assert.equal(store1.getState().recentRepos[0].name, 'repo-5');
  assert.equal(store1.getState().recentRepos[0].lastBranch, 'feat/ui');
  assert.equal(store1.getState().lastOpenRepoPath, path.normalize(path.join(tmpDir, 'repo-5')));

  // 3. Per-repo UI state + layout + atomic flush
  store1.patchState({ layout: { leftSidebarWidth: 290, rightInspectorWidth: 360, logDrawerOpen: true, logDrawerHeight: 180, commitInfoHeight: 300, commitInfoCollapsed: false } });
  store1.updateRepoUiState(path.join(tmpDir, 'repo-5'), {
    lastSelectedCommitSha: 'abc1234',
    filterQuery: 'fix',
    refFilterQuery: 'natura',
    historyBranchFilter: 'main',
    historyGraphMode: 'graph',
    hideMerges: true,
    diffViewMode: 'split',
    rightPanelTab: 'working',
  });
  await store1.flush();

  // 4. Reload from disk in a fresh instance
  const store2 = new DiskStateStore(statePath);
  const reloaded = store2.getState();
  assert.equal(reloaded.layout.leftSidebarWidth, 290);
  assert.equal(reloaded.layout.logDrawerOpen, true);
  assert.equal(reloaded.recentRepos.length, 20);
  const repoUi = reloaded.repoStates[path.normalize(path.join(tmpDir, 'repo-5'))];
  assert.equal(repoUi.lastSelectedCommitSha, 'abc1234');
  assert.equal(repoUi.filterQuery, 'fix');
  assert.equal(repoUi.historyFilterQuery, 'fix');
  assert.equal(repoUi.refFilterQuery, 'natura');
  assert.equal(repoUi.historyBranchFilter, 'main');
  assert.equal(repoUi.historyGraphMode, 'graph');
  assert.equal(repoUi.hideMerges, true);
  assert.equal(repoUi.diffViewMode, 'split');
  assert.equal(repoUi.rightPanelTab, 'working');

  // 5. Remove recent clears lastOpenRepoPath when matching
  store2.removeRecentRepo(path.join(tmpDir, 'repo-5'));
  assert.equal(store2.getState().lastOpenRepoPath, null);

  // 6. Schema v1 -> v2 migration + multi-tab normalization & draft persistence
  const v1StatePath = path.join(tmpDir, 'v1-state.json');
  const legacyRepo = path.join(tmpDir, 'legacy-repo');
  await fs.writeFile(
    v1StatePath,
    JSON.stringify({
      schemaVersion: 1,
      lastOpenRepoPath: legacyRepo,
      recentRepos: [{ path: legacyRepo, name: 'legacy-repo', lastOpenedAt: '2026-01-01T00:00:00Z' }],
      repoStates: {
        [legacyRepo]: {
          lastSelectedCommitSha: 'deadbeef',
          filterQuery: 'perf',
          rightPanelTab: 'working',
        },
      },
    }),
    'utf8'
  );

  const migratedStore = new DiskStateStore(v1StatePath);
  const migrated = migratedStore.getState();
  assert.equal(migrated.schemaVersion, 10);
  assert.deepEqual(migrated.tabGroups, []);
  assert.equal(migrated.openTabs.length, 1);
  assert.equal(migrated.openTabs[0].type, 'repo');
  assert.equal(migrated.openTabs[0].groupId, null);
  assert.equal(migrated.openTabs[0].repoPath, path.normalize(legacyRepo));
  assert.equal(migrated.activeTabId, migrated.openTabs[0].id);
  assert.equal(migrated.repoStates[path.normalize(legacyRepo)].lastSelectedCommitSha, 'deadbeef');

  // Verify pinned-before-unpinned ordering, duplicate repo dedup, and commit drafts
  migratedStore.patchState({
    openTabs: [
      { id: 't1', type: 'repo', repoPath: path.join(tmpDir, 'a'), pinned: false, groupId: null },
      { id: 't2', type: 'repo', repoPath: path.join(tmpDir, 'b'), pinned: true, groupId: null },
      { id: 't3', type: 'repo', repoPath: path.join(tmpDir, 'A'), pinned: false, groupId: null }, // dup on Windows
    ],
    closedRepoPaths: [path.join(tmpDir, 'closed-1')],
  });
  migratedStore.updateRepoUiState(path.join(tmpDir, 'a'), {
    commitDraftSummary: 'feat: save draft',
    commitDraftDescription: 'multi-line draft',
    commitAmend: true,
    graphScrollTop: 256,
  });
  await migratedStore.flush();

  const reloadedV2 = new DiskStateStore(v1StatePath).getState();
  assert.equal(reloadedV2.openTabs.length, 2);
  assert.equal(reloadedV2.openTabs[0].id, 't2');
  assert.equal(reloadedV2.openTabs[0].pinned, true);
  assert.equal(reloadedV2.closedRepoPaths.length, 1);
  const draftUi = reloadedV2.repoStates[path.normalize(path.join(tmpDir, 'a'))];
  assert.equal(draftUi.commitDraftSummary, 'feat: save draft');
  assert.equal(draftUi.commitDraftDescription, 'multi-line draft');
  assert.equal(draftUi.commitAmend, true);
  assert.equal(draftUi.graphScrollTop, 256);
});
