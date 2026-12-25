import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as git from '../src/gitService.mjs';

const execFileAsync = promisify(execFile);

test('gitService sidebar helpers validate remotes, manage stash branch/clear, and read submodules', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-sidebar-'));
  t.after(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  await execFileAsync('git', ['init', '-b', 'main'], { cwd: tmpDir });
  await execFileAsync('git', ['config', 'user.name', 'Tester'], { cwd: tmpDir });
  await execFileAsync('git', ['config', 'user.email', 'tester@example.com'], { cwd: tmpDir });
  await fs.writeFile(path.join(tmpDir, 'README.md'), 'init\n');
  await execFileAsync('git', ['add', '.'], { cwd: tmpDir });
  await execFileAsync('git', ['commit', '-m', 'chore: init'], { cwd: tmpDir });

  // Validation checks
  assert.equal(git.validateRemoteName('origin'), 'origin');
  assert.throws(() => git.validateRemoteName('bad remote'), /Invalid remote name/);
  assert.throws(() => git.validateRemoteUrl('-bad'), /Invalid remote URL/);
  assert.equal(git.validateRemoteUrl('git@github.com:org/repo.git'), 'git@github.com:org/repo.git');

  // Remote add / set-url / remove
  await git.addRemote(tmpDir, 'upstream', 'https://github.com/org/repo.git');
  let remotes = await git.getRemotes(tmpDir);
  assert.equal(remotes.length, 1);
  assert.equal(remotes[0].url, 'https://github.com/org/repo.git');

  await git.setRemoteUrl(tmpDir, 'upstream', 'git@github.com:org/repo-v2.git');
  remotes = await git.getRemotes(tmpDir);
  assert.equal(remotes[0].url, 'git@github.com:org/repo-v2.git');

  await git.removeRemote(tmpDir, 'upstream');
  remotes = await git.getRemotes(tmpDir);
  assert.equal(remotes.length, 0);

  // Stash branch & clear
  await fs.writeFile(path.join(tmpDir, 'README.md'), 'stashed edit\n');
  await execFileAsync('git', ['stash', 'push', '-m', 'wip edit'], { cwd: tmpDir });
  await fs.writeFile(path.join(tmpDir, 'README.md'), 'second edit\n');
  await execFileAsync('git', ['stash', 'push', '-m', 'second wip'], { cwd: tmpDir });

  await git.stashBranch(tmpDir, 'feat/from-stash', 'stash@{0}');
  const refsAfterStashBranch = await git.getRefs(tmpDir);
  assert.equal(refsAfterStashBranch.headBranch, 'feat/from-stash');
  assert.equal(refsAfterStashBranch.stashes.length, 1);

  await git.clearStashes(tmpDir);
  const refsAfterClear = await git.getRefs(tmpDir);
  assert.equal(refsAfterClear.stashes.length, 0);

  // Empty submodules when no .gitmodules
  const emptySm = await git.getSubmodules(tmpDir);
  assert.deepEqual(emptySm, []);

  // .gitmodules parsing
  await fs.writeFile(
    path.join(tmpDir, '.gitmodules'),
    '[submodule "deps/lib"]\n\tpath = deps/lib\n\turl = https://github.com/org/lib.git\n'
  );
  const parsedSm = await git.getSubmodules(tmpDir);
  assert.equal(parsedSm.length, 1);
  assert.equal(parsedSm[0].name, 'deps/lib');
  assert.equal(parsedSm[0].path, 'deps/lib');
  assert.equal(parsedSm[0].url, 'https://github.com/org/lib.git');
});
