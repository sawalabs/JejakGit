import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  compareRefs,
  getCompareFileDiff,
  getFileAtRevision,
  getFileBlame,
  getFileHistory,
  restoreFileToWorktree,
} from '../src/gitService.mjs';
import { executeInteractiveRebase, prepareInteractiveRebase } from '../src/rebaseRunner.mjs';

const execFileAsync = promisify(execFile);

async function runGit(cwd, args) {
  return execFileAsync('git', args, { cwd, windowsHide: true });
}

test('Phase 2: getFileHistory follows renames, getFileBlame parses porcelain, and restoreFileToWorktree writes without committing', async (t) => {
  const repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-p2-file-'));
  t.after(async () => {
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  await runGit(repoDir, ['init', '-b', 'main']);
  await runGit(repoDir, ['config', 'user.email', 'dev@jejakgit.test']);
  await runGit(repoDir, ['config', 'user.name', 'Jejak Dev']);

  await fs.writeFile(path.join(repoDir, 'old.txt'), 'alpha\nbeta\n', 'utf8');
  await runGit(repoDir, ['add', 'old.txt']);
  await runGit(repoDir, ['commit', '-m', 'chore: add old.txt']);

  await runGit(repoDir, ['mv', 'old.txt', 'renamed.txt']);
  await fs.writeFile(path.join(repoDir, 'renamed.txt'), 'alpha\nbeta\ngamma\n', 'utf8');
  await runGit(repoDir, ['add', 'renamed.txt']);
  await runGit(repoDir, ['commit', '-m', 'feat: rename old.txt to renamed.txt']);

  const history = await getFileHistory(repoDir, 'renamed.txt', 50);
  assert.equal(history.length, 2);
  assert.equal(history[0].previousPath, 'old.txt');
  assert.equal(history[1].filePath, 'old.txt');

  const blame = await getFileBlame(repoDir, 'renamed.txt', 'HEAD');
  assert.equal(blame.length, 3);
  assert.equal(blame[0].content, 'alpha');
  assert.equal(blame[2].content, 'gamma');
  assert.equal(blame[2].author, 'Jejak Dev');

  const oldVer = await getFileAtRevision(repoDir, history[1].sha, history[1].filePath);
  assert.equal(oldVer.isBinary, false);
  assert.equal(oldVer.content.replace(/\r\n/g, '\n'), 'alpha\nbeta\n');

  await restoreFileToWorktree(repoDir, history[1].sha, history[1].filePath);
  const restored = await fs.readFile(path.join(repoDir, 'old.txt'), 'utf8');
  assert.equal(restored.replace(/\r\n/g, '\n'), 'alpha\nbeta\n');
});

test('Phase 2: compareRefs and getCompareFileDiff support three-dot and two-dot modes', async (t) => {
  const repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-p2-cmp-'));
  t.after(async () => {
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  await runGit(repoDir, ['init', '-b', 'main']);
  await runGit(repoDir, ['config', 'user.email', 'dev@jejakgit.test']);
  await runGit(repoDir, ['config', 'user.name', 'Jejak Dev']);

  await fs.writeFile(path.join(repoDir, 'app.ts'), 'export const v = 1;\n', 'utf8');
  await runGit(repoDir, ['add', 'app.ts']);
  await runGit(repoDir, ['commit', '-m', 'base']);

  await runGit(repoDir, ['checkout', '-b', 'feat/a']);
  await fs.writeFile(path.join(repoDir, 'app.ts'), 'export const v = 2;\n', 'utf8');
  await fs.writeFile(path.join(repoDir, 'extra.ts'), 'export const e = true;\n', 'utf8');
  await runGit(repoDir, ['add', '.']);
  await runGit(repoDir, ['commit', '-m', 'feat: update v and add extra']);

  await runGit(repoDir, ['checkout', 'main']);
  await fs.writeFile(path.join(repoDir, 'main-only.txt'), 'main\n', 'utf8');
  await runGit(repoDir, ['add', '.']);
  await runGit(repoDir, ['commit', '-m', 'chore: main commit']);

  const threeDot = await compareRefs(repoDir, 'main', 'feat/a', 'three-dot');
  assert.equal(threeDot.ahead, 1);
  assert.equal(threeDot.behind, 1);
  assert.ok(threeDot.files.some((f) => f.path === 'extra.ts'));
  assert.ok(!threeDot.files.some((f) => f.path === 'main-only.txt'));

  const twoDot = await compareRefs(repoDir, 'main', 'feat/a', 'two-dot');
  assert.ok(twoDot.files.some((f) => f.path === 'main-only.txt'));

  const diff = await getCompareFileDiff(repoDir, 'main', 'feat/a', 'app.ts', 'three-dot');
  assert.match(diff, /\+export const v = 2;/);
});

test('Phase 2: prepareInteractiveRebase and executeInteractiveRebase reword, squash, and drop cleanly', async (t) => {
  const repoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-p2-rebase-'));
  t.after(async () => {
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  await runGit(repoDir, ['init', '-b', 'main']);
  await runGit(repoDir, ['config', 'user.email', 'dev@jejakgit.test']);
  await runGit(repoDir, ['config', 'user.name', 'Jejak Dev']);

  await fs.writeFile(path.join(repoDir, 'a.txt'), '1\n', 'utf8');
  await runGit(repoDir, ['add', '.']);
  await runGit(repoDir, ['commit', '-m', 'c0: root']);
  const { stdout: baseOut } = await runGit(repoDir, ['rev-parse', 'HEAD']);
  const baseSha = baseOut.trim();

  await fs.writeFile(path.join(repoDir, 'b.txt'), '2\n', 'utf8');
  await runGit(repoDir, ['add', '.']);
  await runGit(repoDir, ['commit', '-m', 'c1: first']);

  await fs.writeFile(path.join(repoDir, 'c.txt'), '3\n', 'utf8');
  await runGit(repoDir, ['add', '.']);
  await runGit(repoDir, ['commit', '-m', 'c2: second']);

  await fs.writeFile(path.join(repoDir, 'd.txt'), '4\n', 'utf8');
  await runGit(repoDir, ['add', '.']);
  await runGit(repoDir, ['commit', '-m', 'c3: drop me']);

  const preflight = await prepareInteractiveRebase(repoDir, baseSha);
  assert.equal(preflight.isAncestor, true);
  assert.equal(preflight.isDirty, false);
  assert.equal(preflight.commits.length, 3);
  assert.equal(preflight.commits[0].subject, 'c1: first');

  const res = await executeInteractiveRebase(repoDir, baseSha, [
    { sha: preflight.commits[0].sha, action: 'reword', newMessage: 'c1: reworded root feature', subject: preflight.commits[0].subject },
    { sha: preflight.commits[1].sha, action: 'squash', newMessage: 'c1+c2: combined feature', subject: preflight.commits[1].subject },
    { sha: preflight.commits[2].sha, action: 'drop', subject: preflight.commits[2].subject },
  ]);
  assert.equal(res.hasConflicts, false);

  const { stdout: logAfter } = await runGit(repoDir, ['log', '--oneline']);
  assert.match(logAfter, /c1\+c2: combined feature/);
  assert.doesNotMatch(logAfter, /drop me/);
});
