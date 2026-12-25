import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);

function makeCommit(sha, parents = [], title = `Commit ${sha}`) {
  return {
    sha,
    shortSha: sha.slice(0, 7),
    parents,
    title,
    authorName: 'Test Dev',
    authorInitials: 'TD',
    authoredAt: '2026-12-20T00:00:00Z',
    relativeTime: '1h ago',
    committerName: 'Test Dev',
    committerInitials: 'TD',
    committedAt: '2026-12-20T00:00:00Z',
    refs: [],
    files: [],
  };
}

test('computeCommitGraph prunes missing parents (no staircase lane leak) and preserves authentic branch colors', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-graph-test-'));
  const bundlePath = path.join(tmpDir, 'graphLayout.cjs');
  t.after(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  await build({
    entryPoints: [path.resolve('src/features/git-client/utils/graphLayout.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: bundlePath,
  });

  const { computeCommitGraph } = require(bundlePath);

  // Full DAG:
  // c7 (merge c6, c5) -> c6 -> c4 -> c2 -> c1 -> c0
  //                    \-> c5 -> c3 -> c2
  const fullCommits = [
    makeCommit('c7', ['c6', 'c5'], 'Merge feat/fingerprint'),
    makeCommit('c6', ['c4'], 'feat: main follow-up'),
    makeCommit('c5', ['c3'], 'feat: fingerprint step 2'),
    makeCommit('c4', ['c2'], 'chore: unrelated'),
    makeCommit('c3', ['c2'], 'feat: fingerprint step 1'),
    makeCommit('c2', ['c1'], 'fix: core'),
    makeCommit('c1', ['c0'], 'feat: fingerprint base'),
    makeCommit('c0', [], 'init'),
  ];

  const fullGraph = computeCommitGraph(fullCommits);
  assert.equal(fullGraph.maxLanes, 2);
  const colorC5 = fullGraph.colorBySha.get('c5');
  const colorC1 = fullGraph.colorBySha.get('c1');
  assert.ok(colorC5 && colorC1);

  // Simulate filtering to non-adjacent commits whose parents (c4, c3, c0) are NOT present:
  // c6 (parent c4 missing), c5 (parent c3 missing), c1 (parent c0 missing)
  const filteredNonAdjacent = [fullCommits[1], fullCommits[2], fullCommits[6]];
  const prunedGraph = computeCommitGraph(filteredNonAdjacent, fullGraph.colorBySha);

  // Must NOT staircase to maxLanes=3; must collapse to lane 0!
  assert.equal(prunedGraph.maxLanes, 1);
  assert.equal(prunedGraph.edges.length, 0);
  assert.deepEqual(
    prunedGraph.nodes.map((n) => ({
      sha: n.commit.sha,
      lane: n.lane,
      color: n.color,
      hasOffscreenParent: n.hasOffscreenParent,
    })),
    [
      { sha: 'c6', lane: 0, color: fullGraph.colorBySha.get('c6'), hasOffscreenParent: true },
      { sha: 'c5', lane: 0, color: colorC5, hasOffscreenParent: true },
      { sha: 'c1', lane: 0, color: colorC1, hasOffscreenParent: true },
    ]
  );

  // When a parent IS in the filtered set (c5 -> c3), preserve that edge cleanly without leaking
  const filteredWithEdge = [fullCommits[1], fullCommits[2], fullCommits[4]];
  const edgeGraph = computeCommitGraph(filteredWithEdge, fullGraph.colorBySha);
  assert.equal(edgeGraph.maxLanes, 1);
  assert.equal(edgeGraph.edges.length, 1);
  assert.equal(edgeGraph.edges[0].fromSha, 'c5');
  assert.equal(edgeGraph.edges[0].toSha, 'c3');
});
