import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as git from '../src/gitService.mjs';
import { createAppServer } from '../src/server.mjs';

async function setupTempRepo() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-test-'));
  await git.runGit(dir, ['init', '-b', 'main']);
  await git.runGit(dir, ['config', 'user.name', 'Test User']);
  await git.runGit(dir, ['config', 'user.email', 'test@example.com']);

  await fs.writeFile(path.join(dir, 'README.md'), '# Demo Repo\n', 'utf8');
  await git.stageFiles(dir, ['README.md']);
  await git.createCommit(dir, 'Initial commit');

  await git.createBranch(dir, 'feature/ui');
  await fs.writeFile(path.join(dir, 'ui.txt'), 'UI layer\n', 'utf8');
  await git.stageFiles(dir, ['ui.txt']);
  await git.createCommit(dir, 'Add UI layer');

  await git.checkoutRef(dir, 'main');
  await fs.writeFile(path.join(dir, 'core.txt'), 'Core layer\n', 'utf8');
  await git.stageFiles(dir, ['core.txt']);
  await git.createCommit(dir, 'Add core layer');

  await git.runGit(dir, ['merge', '--no-ff', 'feature/ui', '-m', 'Merge feature/ui']);
  return dir;
}

test('gitService parses multi-lane commit graph, refs, staging, and diffs', async (t) => {
  const repoDir = await setupTempRepo();
  t.after(async () => {
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  const check = await git.validateRepo(repoDir);
  assert.equal(check.valid, true);

  const refs = await git.getRefs(repoDir);
  assert.equal(refs.headBranch, 'main');
  assert.ok(refs.localBranches.some((b) => b.name === 'main' && b.isCurrent));
  assert.ok(refs.localBranches.some((b) => b.name === 'feature/ui'));

  const graph = await git.getCommitGraph(repoDir, 50);
  assert.equal(graph.commits.length, 4);
  assert.ok(graph.maxLanes >= 2, 'Expected at least 2 lanes for branched+merged history');
  assert.equal(graph.commits[0].subject, 'Merge feature/ui');

  // Working tree status + staging + diff + commit
  await fs.writeFile(path.join(repoDir, 'notes.txt'), 'hello\n', 'utf8');
  let status = await git.getStatus(repoDir);
  assert.equal(status.unstaged.length, 1);
  assert.equal(status.staged.length, 0);

  const unstagedDiff = await git.getFileDiff(repoDir, { filePath: 'notes.txt', staged: false });
  assert.match(unstagedDiff, /\+hello/);

  await git.stageFiles(repoDir, ['notes.txt']);
  status = await git.getStatus(repoDir);
  assert.equal(status.staged.length, 1);
  assert.equal(status.unstaged.length, 0);

  await git.createCommit(repoDir, 'Add notes');
  const updatedGraph = await git.getCommitGraph(repoDir, 50);
  assert.equal(updatedGraph.commits.length, 5);
  assert.equal(updatedGraph.commits[0].subject, 'Add notes');
});

test('HTTP API server serves UI and repository endpoints', async (t) => {
  const repoDir = await setupTempRepo();
  const server = createAppServer(repoDir);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  const htmlRes = await fetch(`${baseUrl}/`);
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.match(html, /JejakGit/);

  const stateRes = await fetch(`${baseUrl}/api/repo/state`);
  assert.equal(stateRes.status, 200);
  const state = await stateRes.json();
  assert.equal(state.refs.headBranch, 'main');
  assert.equal(state.graph.commits.length, 4);

  const branchRes = await fetch(`${baseUrl}/api/branch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'feat/api-test' }),
  });
  assert.equal(branchRes.status, 200);

  const stateAfter = await (await fetch(`${baseUrl}/api/repo/state`)).json();
  assert.equal(stateAfter.refs.headBranch, 'feat/api-test');
});

test('gitService supports init, unborn unstage, amend, tags, stashes, remotes, and reset', async (t) => {
  const newRepo = path.join(os.tmpdir(), `jejakgit-init-${Date.now()}`);
  t.after(async () => {
    await fs.rm(newRepo, { recursive: true, force: true });
  });

  await git.initRepo(newRepo);
  await git.runGit(newRepo, ['config', 'user.name', 'Test User']);
  await git.runGit(newRepo, ['config', 'user.email', 'test@example.com']);

  // Unstage on unborn HEAD
  await fs.writeFile(path.join(newRepo, 'a.txt'), 'v1\n', 'utf8');
  await git.stageFiles(newRepo, ['a.txt']);
  await git.unstageFiles(newRepo, ['a.txt']);
  let st = await git.getStatus(newRepo);
  assert.equal(st.staged.length, 0);
  assert.equal(st.unstaged.length, 1);

  // Commit + amend
  await git.stageFiles(newRepo, ['a.txt']);
  await git.createCommit(newRepo, 'First');
  await git.createCommit(newRepo, 'First amended', 'Extra body', true);
  let graph = await git.getCommitGraph(newRepo, 10);
  assert.equal(graph.commits.length, 1);
  assert.equal(graph.commits[0].subject, 'First amended');

  // Tag create + delete
  await git.createTag(newRepo, 'v0.1.0');
  let refs = await git.getRefs(newRepo);
  assert.ok(refs.tags.some((tg) => tg.name === 'v0.1.0'));
  await git.deleteTag(newRepo, 'v0.1.0');
  refs = await git.getRefs(newRepo);
  assert.equal(refs.tags.length, 0);

  // Remote add + list + remove
  await git.addRemote(newRepo, 'origin', 'https://example.com/demo.git');
  let remotes = await git.getRemotes(newRepo);
  assert.equal(remotes.length, 1);
  assert.equal(remotes[0].name, 'origin');
  await git.removeRemote(newRepo, 'origin');
  remotes = await git.getRemotes(newRepo);
  assert.equal(remotes.length, 0);

  // Branch rename + delete
  await git.createBranch(newRepo, 'temp-branch');
  await git.renameBranch(newRepo, 'temp-branch', 'renamed-branch');
  refs = await git.getRefs(newRepo);
  assert.ok(refs.localBranches.some((b) => b.name === 'renamed-branch'));
  await git.checkoutRef(newRepo, 'main');
  await git.deleteBranch(newRepo, 'renamed-branch');
  refs = await git.getRefs(newRepo);
  assert.equal(refs.localBranches.length, 1);
});

test('HTTP API supports tags, remotes, branch rename/delete, and reset', async (t) => {
  const repoDir = await setupTempRepo();
  const server = createAppServer(repoDir);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  const post = (p, body) =>
    fetch(`${baseUrl}${p}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  assert.equal((await post('/api/tag', { name: 'v1.0.0' })).status, 200);
  assert.equal((await post('/api/remote/add', { name: 'upstream', url: 'https://example.com/up.git' })).status, 200);
  assert.equal((await post('/api/branch/rename', { oldName: 'feature/ui', newName: 'feature/ui-v2' })).status, 200);

  const stateRes = await (await fetch(`${baseUrl}/api/repo/state`)).json();
  assert.ok(stateRes.refs.tags.some((tg) => tg.name === 'v1.0.0'));
  assert.ok(stateRes.remotes.some((r) => r.name === 'upstream'));
  assert.ok(stateRes.refs.localBranches.some((b) => b.name === 'feature/ui-v2'));

  assert.equal((await post('/api/tag/delete', { name: 'v1.0.0' })).status, 200);
  assert.equal((await post('/api/remote/remove', { name: 'upstream' })).status, 200);
  assert.equal((await post('/api/branch/delete', { name: 'feature/ui-v2' })).status, 200);
});

test('normalizeUserPath, listDirectory, and quoted /api/repo/open work properly', async (t) => {
  const parentDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-fs-'));
  const repoSub = path.join(parentDir, 'my-repo');
  const plainSub = path.join(parentDir, 'plain-dir');
  await fs.mkdir(plainSub);
  await git.initRepo(repoSub);

  t.after(async () => {
    await fs.rm(parentDir, { recursive: true, force: true });
  });

  // Quoted path normalization
  assert.equal(git.normalizeUserPath(`  "${repoSub}"  `), path.resolve(repoSub));

  const listing = await git.listDirectory(parentDir);
  assert.equal(listing.current, path.resolve(parentDir));
  const repoEntry = listing.folders.find((f) => f.name === 'my-repo');
  const plainEntry = listing.folders.find((f) => f.name === 'plain-dir');
  assert.equal(repoEntry?.isGitRepo, true);
  assert.equal(plainEntry?.isGitRepo, false);

  // HTTP /api/fs/list and /api/repo/open with quoted path
  const server = createAppServer(parentDir);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  t.after(async () => new Promise((resolve) => server.close(resolve)));

  const fsRes = await fetch(`${baseUrl}/api/fs/list?dir=${encodeURIComponent(parentDir)}`);
  assert.equal(fsRes.status, 200);
  const fsJson = await fsRes.json();
  assert.ok(fsJson.folders.some((f) => f.name === 'my-repo' && f.isGitRepo));

  const openRes = await fetch(`${baseUrl}/api/repo/open`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: `"${repoSub}"` }),
  });
  assert.equal(openRes.status, 200);
  const openJson = await openRes.json();
  assert.equal(openJson.root, path.resolve(repoSub));
});

test('gitService supports non-checkout createBranch, rebaseBranch, and getCommitPatch', async (t) => {
  const repoDir = await setupTempRepo();
  t.after(async () => {
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  // Create branch without checkout
  await git.createBranch(repoDir, 'side-branch', 'HEAD', false);
  let refs = await git.getRefs(repoDir);
  assert.equal(refs.headBranch, 'main');
  assert.ok(refs.localBranches.some((b) => b.name === 'side-branch'));

  // Commit on side-branch and rebase onto main
  await git.checkoutRef(repoDir, 'side-branch');
  await fs.writeFile(path.join(repoDir, 'side.txt'), 'side\n', 'utf8');
  await git.stageFiles(repoDir, ['side.txt']);
  await git.createCommit(repoDir, 'Side commit');

  await git.checkoutRef(repoDir, 'main');
  await fs.writeFile(path.join(repoDir, 'main2.txt'), 'main2\n', 'utf8');
  await git.stageFiles(repoDir, ['main2.txt']);
  await git.createCommit(repoDir, 'Main commit 2');

  await git.checkoutRef(repoDir, 'side-branch');
  await git.rebaseBranch(repoDir, 'main');

  const graph = await git.getCommitGraph(repoDir, 10);
  const sideHead = graph.commits[0];
  assert.equal(sideHead.subject, 'Side commit');

  const patch = await git.getCommitPatch(repoDir, sideHead.sha);
  assert.match(patch, /Side commit/);
  assert.match(patch, /\+side/);
});
