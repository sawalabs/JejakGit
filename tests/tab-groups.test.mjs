import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);

function makeTab(id, opts = {}) {
  return {
    id,
    type: opts.type || 'repo',
    repoPath: opts.repoPath ?? `D:/repos/${id}`,
    title: opts.title ?? id,
    pinned: Boolean(opts.pinned),
    groupId: opts.groupId ?? null,
    lastActivatedAt: '2026-12-20T00:00:00Z',
  };
}

function makeGroup(id, name, color = 'purple', collapsed = false) {
  return {
    id,
    name,
    color,
    collapsed,
    createdAt: '2026-12-20T00:00:00Z',
  };
}

test('tabGroupHelpers enforces pinned-left, orphan/empty cleanup, contiguity, and drag moves', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-tabgroups-test-'));
  const bundlePath = path.join(tmpDir, 'tabGroupHelpers.cjs');
  t.after(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  await build({
    entryPoints: [path.resolve('src/features/git-client/utils/tabGroupHelpers.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: bundlePath,
  });

  const {
    reconcileTabsAndGroups,
    moveTabInBar,
    moveGroupBlockInBar,
    getGroupStatusRollup,
  } = require(bundlePath);

  const gFront = makeGroup('g-fe', 'Frontend', 'cyan', false);
  const gBack = makeGroup('g-be', 'Backend', 'emerald', true);
  const gEmpty = makeGroup('g-empty', 'Empty', 'rose', false);

  // Scattered group members + pinned tab with stray groupId + orphan groupId
  const scatteredTabs = [
    makeTab('t1', { groupId: 'g-fe' }),
    makeTab('t2', { groupId: null }),
    makeTab('pin1', { pinned: true, groupId: 'g-fe' }),
    makeTab('t3', { groupId: 'g-be' }),
    makeTab('t4', { groupId: 'g-fe' }),
    makeTab('t5', { groupId: 'g-missing' }),
  ];

  const reconciled = reconcileTabsAndGroups(scatteredTabs, [gFront, gBack, gEmpty]);
  assert.deepEqual(
    reconciled.tabs.map((x) => ({ id: x.id, pinned: x.pinned, groupId: x.groupId })),
    [
      { id: 'pin1', pinned: true, groupId: null },
      { id: 't1', pinned: false, groupId: 'g-fe' },
      { id: 't4', pinned: false, groupId: 'g-fe' },
      { id: 't2', pinned: false, groupId: null },
      { id: 't3', pinned: false, groupId: 'g-be' },
      { id: 't5', pinned: false, groupId: null },
    ]
  );
  // Empty group g-empty must be pruned automatically
  assert.deepEqual(
    reconciled.groups.map((g) => g.id),
    ['g-fe', 'g-be']
  );

  // Dragging ungrouped t2 onto collapsed g-be chip (targetIndex = -1) moves t2 into g-be
  const movedIntoCollapsed = moveTabInBar(
    reconciled.tabs,
    reconciled.groups,
    't2',
    -1,
    'g-be'
  );
  assert.deepEqual(
    movedIntoCollapsed.tabs.map((x) => ({ id: x.id, groupId: x.groupId })),
    [
      { id: 'pin1', groupId: null },
      { id: 't1', groupId: 'g-fe' },
      { id: 't4', groupId: 'g-fe' },
      { id: 't3', groupId: 'g-be' },
      { id: 't2', groupId: 'g-be' },
      { id: 't5', groupId: null },
    ]
  );

  // Drag whole g-be group block before g-fe (targetIndex = 1 -> right after pin1)
  const movedGroup = moveGroupBlockInBar(
    movedIntoCollapsed.tabs,
    movedIntoCollapsed.groups,
    'g-be',
    1
  );
  assert.deepEqual(
    movedGroup.tabs.map((x) => ({ id: x.id, groupId: x.groupId })),
    [
      { id: 'pin1', groupId: null },
      { id: 't3', groupId: 'g-be' },
      { id: 't2', groupId: 'g-be' },
      { id: 't1', groupId: 'g-fe' },
      { id: 't4', groupId: 'g-fe' },
      { id: 't5', groupId: null },
    ]
  );

  // Dragging a grouped tab out into ungrouped space removes its groupId
  const ungrouped = moveTabInBar(movedGroup.tabs, movedGroup.groups, 't3', 6, null);
  assert.equal(ungrouped.tabs.find((x) => x.id === 't3')?.groupId, null);

  // Status rollup
  const rollup = getGroupStatusRollup(
    [makeTab('a'), makeTab('b')],
    {
      a: { badges: { dirtyCount: 2, isBusy: false, hasError: false }, commitDraftSummary: '' },
      b: { badges: { dirtyCount: 0, isBusy: true, hasError: true }, commitDraftSummary: 'wip' },
    }
  );
  assert.deepEqual(rollup, {
    memberCount: 2,
    repoCount: 2,
    isBusy: true,
    hasError: true,
    dirtyReposCount: 1,
    dirtyTotalCount: 2,
    hasDraft: true,
  });
});

test('DiskStateStore migrates v2 -> v3 and persists tabGroups & closedTabRecords cleanly', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-store-v3-'));
  const bundlePath = path.join(tmpDir, 'store.cjs');
  const v2Path = path.join(tmpDir, 'v2-state.json');
  t.after(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  await build({
    entryPoints: [path.resolve('electron/store.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: bundlePath,
  });

  const { DiskStateStore } = require(bundlePath);

  await fs.writeFile(
    v2Path,
    JSON.stringify({
      schemaVersion: 2,
      openTabs: [
        { id: 'tab-1', type: 'repo', repoPath: path.join(tmpDir, 'repo-1'), pinned: false },
      ],
      activeTabId: 'tab-1',
      closedRepoPaths: [path.join(tmpDir, 'closed-repo')],
    }),
    'utf8'
  );

  const s1 = new DiskStateStore(v2Path);
  const migrated = s1.getState();
  assert.equal(migrated.schemaVersion, 10);
  assert.deepEqual(migrated.tabGroups, []);
  assert.equal(migrated.openTabs[0].groupId, null);
  assert.deepEqual(migrated.closedTabRecords, [
    { path: path.normalize(path.join(tmpDir, 'closed-repo')), groupId: null },
  ]);

  s1.patchState({
    tabGroups: [
      makeGroup('grp-fe', 'Frontend', 'cyan', true),
      makeGroup('grp-empty', 'Ghost', 'amber', false),
    ],
    openTabs: [
      { id: 'tab-1', type: 'repo', repoPath: path.join(tmpDir, 'repo-1'), pinned: false, groupId: 'grp-fe' },
      { id: 'tab-2', type: 'repo', repoPath: path.join(tmpDir, 'repo-2'), pinned: true, groupId: 'grp-fe' },
    ],
    closedTabRecords: [{ path: path.join(tmpDir, 'closed-1'), groupId: 'grp-fe' }],
  });
  await s1.flush();

  const s2 = new DiskStateStore(v2Path).getState();
  assert.equal(s2.tabGroups.length, 1);
  assert.equal(s2.tabGroups[0].id, 'grp-fe');
  assert.equal(s2.tabGroups[0].collapsed, true);
  // Pinned tab tab-2 comes first and has groupId === null
  assert.equal(s2.openTabs[0].id, 'tab-2');
  assert.equal(s2.openTabs[0].groupId, null);
  assert.equal(s2.openTabs[1].id, 'tab-1');
  assert.equal(s2.openTabs[1].groupId, 'grp-fe');
  assert.equal(s2.closedTabRecords[0].groupId, 'grp-fe');
});
