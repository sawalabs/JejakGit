import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as git from '../src/gitService.mjs';

async function initTempRepo(withInitialCommit = true) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-wip-'));
  await git.runGit(dir, ['init', '-b', 'main']);
  await git.runGit(dir, ['config', 'user.name', 'Test User']);
  await git.runGit(dir, ['config', 'user.email', 'test@example.com']);
  if (withInitialCommit) {
    await fs.writeFile(path.join(dir, 'README.md'), 'line1\nline2\n', 'utf8');
    await git.stageFiles(dir, ['README.md']);
    await git.createCommit(dir, 'Initial commit');
  }
  return dir;
}

test('parseGitStatusPorcelainZ splits 4 buckets, MM dual entries, R NEW\\0OLD order, and ignores !!', () => {
  const raw = [
    'MM src/dual.ts',
    'AM src/added-then-mod.ts',
    'R  new dir/new name.ts',
    'old dir/old name.ts',
    'UU conflict.kt',
    '?? untracked/nested file.txt',
    '!! ignored.log',
    '',
  ].join('\0');

  const parsed = git.parseGitStatusPorcelainZ(raw);
  assert.deepEqual(
    parsed.conflicts.map((c) => ({ path: c.path, status: c.status })),
    [{ path: 'conflict.kt', status: 'UU' }]
  );
  assert.deepEqual(
    parsed.staged.map((s) => ({ path: s.path, status: s.status, oldPath: s.oldPath })),
    [
      { path: 'src/dual.ts', status: 'M', oldPath: undefined },
      { path: 'src/added-then-mod.ts', status: 'A', oldPath: undefined },
      { path: 'new dir/new name.ts', status: 'R', oldPath: 'old dir/old name.ts' },
    ]
  );
  assert.deepEqual(
    parsed.unstaged.map((u) => ({ path: u.path, status: u.status })),
    [
      { path: 'src/dual.ts', status: 'M' },
      { path: 'src/added-then-mod.ts', status: 'M' },
      { path: 'untracked/nested file.txt', status: 'untracked' },
    ]
  );
});

test('parseNumstatZ handles text, binary (-), and NUL-delimited rename stats without NaN', () => {
  const raw =
    '12\t4\tsrc/app.ts\0' +
    '-\t-\tassets/logo.png\0' +
    '3\t1\t\0old file.txt\0new file.txt\0';

  const stats = git.parseNumstatZ(raw);
  assert.deepEqual(stats.get('src/app.ts'), {
    additions: 12,
    deletions: 4,
    isBinary: false,
  });
  assert.deepEqual(stats.get('assets/logo.png'), {
    additions: 0,
    deletions: 0,
    isBinary: true,
  });
  assert.deepEqual(stats.get('new file.txt'), {
    additions: 3,
    deletions: 1,
    isBinary: false,
  });
});

test('getStatus detects nested untracked (-uall), MM dual-bucket unique dirtyCount, spaces rename, and ignored files', async (t) => {
  const repoDir = await initTempRepo(true);
  t.after(async () => {
    await fs.rm(repoDir, { recursive: true, force: true });
  });

  // 1. Nested untracked folder & file
  await fs.mkdir(path.join(repoDir, 'app/src/main'), { recursive: true });
  await fs.writeFile(path.join(repoDir, 'app/src/main/hello.kt'), 'fun a() {}\nfun b() {}\n', 'utf8');

  // 2. MM file (both staged and unstaged)
  await fs.writeFile(path.join(repoDir, 'README.md'), 'line1\nline2\nstaged-line\n', 'utf8');
  await git.stageFiles(repoDir, ['README.md']);
  await fs.writeFile(path.join(repoDir, 'README.md'), 'line1\nline2\nstaged-line\nunstaged-line\n', 'utf8');

  // 3. Ignored file via .gitignore
  await fs.writeFile(path.join(repoDir, '.gitignore'), 'ignored-secret.log\n', 'utf8');
  await fs.writeFile(path.join(repoDir, 'ignored-secret.log'), 'skip me\n', 'utf8');

  const status = await git.getStatus(repoDir);
  assert.ok(
    status.unstaged.some(
      (f) => f.path === 'app/src/main/hello.kt' && f.status === 'untracked' && f.additions === 2
    )
  );
  assert.ok(status.staged.some((f) => f.path === 'README.md' && f.status === 'M' && f.additions >= 1));
  assert.ok(status.unstaged.some((f) => f.path === 'README.md' && f.status === 'M' && f.additions >= 1));
  // Unique files: README.md, app/src/main/hello.kt, .gitignore => 3 (NOT 4)
  assert.equal(status.dirtyCount, 3);

  const ignored = await git.getIgnoredFiles(repoDir);
  assert.ok(ignored.includes('ignored-secret.log'));

  // Untracked diff preview
  const untrackedDiff = await git.getFileDiff(repoDir, {
    filePath: 'app/src/main/hello.kt',
    staged: false,
  });
  assert.match(untrackedDiff, /\+fun a\(\)/);

  // Path-traversal guard on discardFile
  await assert.rejects(
    () => git.discardFile(repoDir, '../outside.txt', true),
    /outside repository/i
  );

  // Discard untracked file safely removes it
  await git.discardFile(repoDir, 'app/src/main/hello.kt', true);
  const afterDiscard = await git.getStatus(repoDir);
  assert.ok(!afterDiscard.unstaged.some((f) => f.path === 'app/src/main/hello.kt'));

  // Rename with spaces
  await fs.writeFile(path.join(repoDir, 'space file.txt'), 'hello\n', 'utf8');
  await git.stageFiles(repoDir, ['space file.txt']);
  await git.createCommit(repoDir, 'Add space file');
  await git.runGit(repoDir, ['mv', 'space file.txt', 'renamed file.txt']);
  const renameStatus = await git.getStatus(repoDir);
  const renamed = renameStatus.staged.find((f) => f.path === 'renamed file.txt');
  assert.ok(renamed);
  assert.equal(renamed.status, 'R');
  assert.equal(renamed.oldPath, 'space file.txt');
});

test('getStatus handles unborn repo staged files, binary files, conflicts, and discardAllUnstaged', async (t) => {
  const unbornDir = await initTempRepo(false);
  t.after(async () => {
    await fs.rm(unbornDir, { recursive: true, force: true });
  });

  await fs.writeFile(path.join(unbornDir, 'init.txt'), 'a\nb\nc\n', 'utf8');
  await git.stageFiles(unbornDir, ['init.txt']);
  await fs.writeFile(path.join(unbornDir, 'img.bin'), Buffer.from([0x00, 0x01, 0x02, 0x03]));

  const unbornStatus = await git.getStatus(unbornDir);
  assert.deepEqual(
    unbornStatus.staged.map((s) => ({ path: s.path, status: s.status, additions: s.additions })),
    [{ path: 'init.txt', status: 'A', additions: 3 }]
  );
  const binEntry = unbornStatus.unstaged.find((u) => u.path === 'img.bin');
  assert.ok(binEntry);
  assert.equal(binEntry.isBinary, true);
  const binDiff = await git.getFileDiff(unbornDir, { filePath: 'img.bin', staged: false });
  assert.match(binDiff, /Binary.*file/i);

  await git.discardAllUnstaged(unbornDir);
  const postDiscardAll = await git.getStatus(unbornDir);
  assert.equal(postDiscardAll.unstaged.length, 0);
  assert.equal(postDiscardAll.staged.length, 1);

  // Merge conflict detection + resolution
  const conflictDir = await initTempRepo(true);
  t.after(async () => {
    await fs.rm(conflictDir, { recursive: true, force: true });
  });
  await git.createBranch(conflictDir, 'side');
  await fs.writeFile(path.join(conflictDir, 'README.md'), 'side change\n', 'utf8');
  await git.stageFiles(conflictDir, ['README.md']);
  await git.createCommit(conflictDir, 'Side commit');

  await git.checkoutRef(conflictDir, 'main');
  await fs.writeFile(path.join(conflictDir, 'README.md'), 'main change\n', 'utf8');
  await git.stageFiles(conflictDir, ['README.md']);
  await git.createCommit(conflictDir, 'Main commit');

  await assert.rejects(() => git.runGit(conflictDir, ['merge', 'side']));
  const conflictStatus = await git.getStatus(conflictDir);
  assert.equal(conflictStatus.conflicts.length, 1);
  assert.equal(conflictStatus.conflicts[0].path, 'README.md');
  assert.equal(conflictStatus.dirtyCount, 1);

  await git.resolveConflict(conflictDir, 'README.md', 'theirs');
  const resolvedStatus = await git.getStatus(conflictDir);
  assert.equal(resolvedStatus.conflicts.length, 0);
  assert.equal(resolvedStatus.staged.length, 1);
});
