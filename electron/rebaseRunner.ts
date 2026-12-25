import { execFile, spawn } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  InteractiveRebaseAction,
  InteractiveRebasePlanItem,
  InteractiveRebasePreflight,
} from './types';

const execFileAsync = promisify(execFile);

async function runGit(repoPath: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', ['-c', 'safe.directory=*', ...args], {
    cwd: repoPath,
    maxBuffer: 20 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout;
}

export async function prepareInteractiveRebase(
  repoPath: string,
  baseSha: string
): Promise<InteractiveRebasePreflight> {
  let currentBranch = 'HEAD';
  let isDetached = false;
  try {
    currentBranch = (await runGit(repoPath, ['symbolic-ref', '--short', 'HEAD'])).trim();
  } catch {
    isDetached = true;
  }

  let isDirty = false;
  try {
    const rawSt = await runGit(repoPath, ['--no-optional-locks', 'status', '--porcelain=v1', '-z']);
    isDirty = rawSt.split('\0').some(Boolean);
  } catch {
    isDirty = false;
  }

  let isAncestor = false;
  try {
    await runGit(repoPath, ['merge-base', '--is-ancestor', baseSha, 'HEAD']);
    isAncestor = true;
  } catch {
    isAncestor = false;
  }

  const baseShortSha = (await runGit(repoPath, ['rev-parse', '--short', baseSha]).catch(() => baseSha.slice(0, 7))).trim();

  if (!isAncestor || isDetached) {
    return {
      baseCommitSha: baseSha,
      baseShortSha,
      currentBranch,
      isDetached,
      isDirty,
      isAncestor,
      hasMergeCommits: false,
      includesPushedCommits: false,
      commits: [],
    };
  }

  let hasMergeCommits = false;
  try {
    const mergeCount = Number.parseInt(
      (await runGit(repoPath, ['rev-list', '--merges', '--count', `${baseSha}..HEAD`])).trim(),
      10
    );
    hasMergeCommits = Number.isFinite(mergeCount) && mergeCount > 0;
  } catch {
    hasMergeCommits = false;
  }

  let unpushedSet: Set<string> | null = null;
  let hasUpstream = false;
  try {
    await runGit(repoPath, ['rev-parse', '--verify', '@{u}']);
    hasUpstream = true;
    const rawUnpushed = await runGit(repoPath, ['rev-list', '@{u}..HEAD']);
    unpushedSet = new Set(rawUnpushed.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
  } catch {
    hasUpstream = false;
  }

  const rawLog = await runGit(repoPath, [
    'log',
    '--reverse',
    '--format=%x1e%H%x1f%h%x1f%s%x1f%b%x1f%an%x1f%ar',
    `${baseSha}..HEAD`,
  ]);

  const commits: InteractiveRebasePlanItem[] = [];
  let includesPushedCommits = false;

  for (const rec of rawLog.split('\x1e')) {
    const trimmed = rec.replace(/^\r?\n/, '');
    if (!trimmed) continue;
    const [sha, shortSha, subject, body, authorName, relativeTime] = trimmed.split('\x1f');
    if (!sha) continue;
    const isPushed = hasUpstream && unpushedSet ? !unpushedSet.has(sha.trim()) : false;
    if (isPushed) includesPushedCommits = true;
    commits.push({
      sha: sha.trim(),
      shortSha: (shortSha || sha.slice(0, 7)).trim(),
      subject: (subject || '').trim(),
      body: (body || '').trim(),
      authorName: (authorName || 'Unknown').trim(),
      relativeTime: (relativeTime || '').trim(),
      action: 'pick',
      isPushed,
    });
  }

  return {
    baseCommitSha: baseSha,
    baseShortSha,
    currentBranch,
    isDetached,
    isDirty,
    isAncestor,
    hasMergeCommits,
    includesPushedCommits,
    commits,
  };
}

const SEQUENCE_EDITOR_SCRIPT = `
'use strict';
const fs = require('fs');
const todoPath = process.argv[2];
const planPath = process.env.JEJAKGIT_REBASE_PLAN;
const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
const lines = [];
for (const item of plan.items) {
  const act = item.action === 'reword' || item.action === 'squash' || item.action === 'fixup' || item.action === 'drop'
    ? item.action
    : 'pick';
  lines.push(act + ' ' + item.sha + ' ' + (item.subject || ''));
}
fs.writeFileSync(todoPath, lines.join('\\n') + '\\n', 'utf8');
`;

const MESSAGE_EDITOR_SCRIPT = `
'use strict';
const fs = require('fs');
const msgPath = process.argv[2];
const planPath = process.env.JEJAKGIT_REBASE_PLAN;
const cursorPath = process.env.JEJAKGIT_REBASE_CURSOR;
const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
let idx = 0;
try {
  idx = Number.parseInt(fs.readFileSync(cursorPath, 'utf8'), 10) || 0;
} catch {}
const nextMsg = plan.messages[idx];
fs.writeFileSync(cursorPath, String(idx + 1), 'utf8');
if (typeof nextMsg === 'string' && nextMsg.trim().length > 0) {
  fs.writeFileSync(msgPath, nextMsg.trim() + '\\n', 'utf8');
}
`;

export async function executeInteractiveRebase(
  repoPath: string,
  baseSha: string,
  plan: Array<{ sha: string; action: InteractiveRebaseAction; newMessage?: string; subject?: string }>
): Promise<{ hasConflicts: boolean; output: string }> {
  if (!plan || plan.length === 0) {
    throw new Error('Interactive rebase plan cannot be empty.');
  }
  const firstNonDrop = plan.find((p) => p.action !== 'drop');
  if (firstNonDrop && (firstNonDrop.action === 'squash' || firstNonDrop.action === 'fixup')) {
    throw new Error('The first non-dropped commit cannot be squash or fixup.');
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-rebase-'));
  const planPath = path.join(tmpDir, 'plan.json');
  const cursorPath = path.join(tmpDir, 'cursor.txt');
  const seqScriptPath = path.join(tmpDir, 'seq-editor.cjs');
  const msgScriptPath = path.join(tmpDir, 'msg-editor.cjs');

  // Collect ordered custom messages for actions that open an editor (reword, squash)
  const messages: Array<string | null> = [];
  for (let i = 0; i < plan.length; i++) {
    const cur = plan[i];
    if (cur.action === 'reword') {
      messages.push(cur.newMessage ?? null);
    } else if (cur.action === 'squash') {
      // Git opens one combined editor at the end of a consecutive squash/fixup chain
      const next = plan[i + 1];
      const nextContinues = next && (next.action === 'squash' || next.action === 'fixup');
      if (!nextContinues) {
        messages.push(cur.newMessage ?? null);
      }
    }
  }

  await fs.writeFile(planPath, JSON.stringify({ items: plan, messages }), 'utf8');
  await fs.writeFile(cursorPath, '0', 'utf8');
  await fs.writeFile(seqScriptPath, SEQUENCE_EDITOR_SCRIPT, 'utf8');
  await fs.writeFile(msgScriptPath, MESSAGE_EDITOR_SCRIPT, 'utf8');

  const nodeBin = process.execPath.replace(/\\/g, '/');
  const seqCmd = `"${nodeBin}" "${seqScriptPath.replace(/\\/g, '/')}"`;
  const msgCmd = `"${nodeBin}" "${msgScriptPath.replace(/\\/g, '/')}"`;

  try {
    const { stdout, stderr } = await execFileAsync(
      'git',
      ['-c', 'safe.directory=*', 'rebase', '-i', baseSha],
      {
        cwd: repoPath,
        maxBuffer: 20 * 1024 * 1024,
        windowsHide: true,
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: '1',
          GIT_SEQUENCE_EDITOR: seqCmd,
          GIT_EDITOR: msgCmd,
          JEJAKGIT_REBASE_PLAN: planPath,
          JEJAKGIT_REBASE_CURSOR: cursorPath,
        },
      }
    );
    return { hasConflicts: false, output: `${stdout || ''}\n${stderr || ''}`.trim() };
  } catch (err: unknown) {
    // Check if rebase paused on conflicts cleanly
    try {
      const pathsRaw = await runGit(repoPath, [
        'rev-parse',
        '--git-path',
        'rebase-merge',
        '--git-path',
        'rebase-apply',
      ]);
      const dirs = pathsRaw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((rel) => path.resolve(repoPath, rel));
      if (dirs.some((d) => fsSync.existsSync(d))) {
        const msg = err instanceof Error ? err.message : 'Rebase paused with conflicts';
        return { hasConflicts: true, output: msg };
      }
    } catch {
      // ignore detection error
    }
    throw err;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export interface CommitRemotesResult {
  pushedToRemote: boolean;
  remoteBranches: string[];
  remotes: string[];
}

export async function getCommitRemotes(
  repoPath: string,
  commitHash: string
): Promise<CommitRemotesResult> {
  try {
    const raw = await runGit(repoPath, ['branch', '-r', '--contains', commitHash]);
    const remoteBranches = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => Boolean(l) && !l.includes('->'));
    const remotes = Array.from(
      new Set(
        remoteBranches
          .map((rb) => rb.split('/')[0]?.trim())
          .filter((r): r is string => Boolean(r))
      )
    );
    return {
      pushedToRemote: remoteBranches.length > 0,
      remoteBranches,
      remotes,
    };
  } catch {
    return { pushedToRemote: false, remoteBranches: [], remotes: [] };
  }
}

const REWORD_SEQUENCE_EDITOR_SCRIPT = `
'use strict';
const fs = require('fs');
const todoPath = process.argv[2];
const targetFull = (process.env.JEJAKGIT_TARGET_FULL || '').toLowerCase();
const targetShort = (process.env.JEJAKGIT_TARGET_SHORT || '').toLowerCase();
const content = fs.readFileSync(todoPath, 'utf8');
const lines = content.split(/\\r?\\n/);
let replaced = false;
const updated = lines.map((line) => {
  if (!replaced) {
    const pickMatch = /^(pick)\\s+([0-9a-fA-F]+)(\\s.*)?$/.exec(line);
    if (pickMatch) {
      const h = pickMatch[2].toLowerCase();
      if (
        (targetFull && (targetFull.startsWith(h) || h.startsWith(targetFull))) ||
        (targetShort && (h.startsWith(targetShort) || targetShort.startsWith(h)))
      ) {
        replaced = true;
        return 'reword ' + pickMatch[2] + (pickMatch[3] || '');
      }
    }
    const mergeMatch = /^(merge\\s+)-C(\\s+[0-9a-fA-F]+.*)?$/.exec(line);
    if (mergeMatch && mergeMatch[2]) {
      const hashToken = mergeMatch[2].trim().split(/\\s+/)[0].toLowerCase();
      if (
        (targetFull && (targetFull.startsWith(hashToken) || hashToken.startsWith(targetFull))) ||
        (targetShort && (hashToken.startsWith(targetShort) || targetShort.startsWith(hashToken)))
      ) {
        replaced = true;
        return mergeMatch[1] + '-c' + mergeMatch[2];
      }
    }
  }
  return line;
});
fs.writeFileSync(todoPath, updated.join('\\n'), 'utf8');
`;

const REWORD_MESSAGE_EDITOR_SCRIPT = `
'use strict';
const fs = require('fs');
const msgPath = process.argv[2];
const messageFile = process.env.JEJAKGIT_REWORD_MSG_FILE;
const msg = fs.readFileSync(messageFile, 'utf8');
fs.writeFileSync(msgPath, msg.trimEnd() + '\\n', 'utf8');
`;

async function hasActiveGitOperation(repoPath: string): Promise<boolean> {
  const pathsRaw = await runGit(repoPath, [
    'rev-parse',
    '--git-path',
    'MERGE_HEAD',
    '--git-path',
    'rebase-merge',
    '--git-path',
    'rebase-apply',
    '--git-path',
    'CHERRY_PICK_HEAD',
    '--git-path',
    'REVERT_HEAD',
  ]).catch(() => '');
  const dirs = pathsRaw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((rel) => path.resolve(repoPath, rel));
  return dirs.some((d) => fsSync.existsSync(d));
}

export interface RewordCommitInput {
  commitHash: string;
  newMessage: string;
  preserveMerges?: boolean;
  createBackupRef?: boolean;
}

export interface RewordCommitResult {
  backupRef: string | null;
  previousHead: string;
  newHead: string;
}

export async function rewordCommit(
  repoPath: string,
  input: RewordCommitInput
): Promise<RewordCommitResult> {
  const cleanMsg = (input.newMessage || '').trim();
  if (!cleanMsg) {
    throw new Error('Commit message cannot be empty.');
  }
  const preserveMerges = input.preserveMerges !== false;
  const createBackupRef = input.createBackupRef !== false;

  // 1. Ensure clean working tree and no active merge/rebase
  const rawSt = await runGit(repoPath, ['--no-optional-locks', 'status', '--porcelain=v1', '-z']);
  if (rawSt.split('\0').some(Boolean)) {
    throw new Error('Working tree has uncommitted changes. Commit or stash them before rewording.');
  }
  if (await hasActiveGitOperation(repoPath)) {
    throw new Error('Another Git operation (merge/rebase) is in progress. Finish or abort it first.');
  }

  let currentBranch = '';
  try {
    currentBranch = (await runGit(repoPath, ['symbolic-ref', '--short', 'HEAD'])).trim();
  } catch {
    throw new Error('Cannot reword commit while HEAD is detached.');
  }

  const fullHash = (await runGit(repoPath, ['rev-parse', '--verify', input.commitHash])).trim();
  const shortHash = (await runGit(repoPath, ['rev-parse', '--short', fullHash])).trim();
  const previousHead = (await runGit(repoPath, ['rev-parse', '--verify', 'HEAD'])).trim();

  // Ensure target commit is an ancestor of HEAD
  try {
    await runGit(repoPath, ['merge-base', '--is-ancestor', fullHash, 'HEAD']);
  } catch {
    throw new Error(`Commit ${shortHash} is not an ancestor of ${currentBranch}.`);
  }

  let isRoot = false;
  try {
    await runGit(repoPath, ['rev-parse', '--verify', `${fullHash}^`]);
  } catch {
    isRoot = true;
  }

  // 2. Create backup ref before rebase
  let backupRef: string | null = null;
  if (createBackupRef) {
    const safeBranch = currentBranch.replace(/[^a-zA-Z0-9._/-]/g, '-');
    backupRef = `refs/jejakgit-backup/${safeBranch}-${Date.now()}`;
    await runGit(repoPath, ['update-ref', backupRef, previousHead]);
  }

  // 3. Prepare non-interactive editor scripts
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'jejakgit-reword-'));
  const msgFilePath = path.join(tmpDir, 'message.txt');
  const seqScriptPath = path.join(tmpDir, 'seq-editor.cjs');
  const msgScriptPath = path.join(tmpDir, 'msg-editor.cjs');

  await fs.writeFile(msgFilePath, cleanMsg + '\n', 'utf8');
  await fs.writeFile(seqScriptPath, REWORD_SEQUENCE_EDITOR_SCRIPT, 'utf8');
  await fs.writeFile(msgScriptPath, REWORD_MESSAGE_EDITOR_SCRIPT, 'utf8');

  const nodeBin = process.execPath.replace(/\\/g, '/');
  const seqCmd = `"${nodeBin}" "${seqScriptPath.replace(/\\/g, '/')}"`;
  const msgCmd = `"${nodeBin}" "${msgScriptPath.replace(/\\/g, '/')}"`;

  const rebaseArgs = ['-c', 'safe.directory=*', 'rebase', '-i'];
  if (preserveMerges) rebaseArgs.push('--rebase-merges');
  rebaseArgs.push(isRoot ? '--root' : `${fullHash}^`);

  try {
    await execFileAsync('git', rebaseArgs, {
      cwd: repoPath,
      maxBuffer: 20 * 1024 * 1024,
      windowsHide: true,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        GIT_SEQUENCE_EDITOR: seqCmd,
        GIT_EDITOR: msgCmd,
        JEJAKGIT_TARGET_FULL: fullHash,
        JEJAKGIT_TARGET_SHORT: shortHash,
        JEJAKGIT_REWORD_MSG_FILE: msgFilePath,
      },
    });
    const newHead = (await runGit(repoPath, ['rev-parse', '--verify', 'HEAD'])).trim();
    return { backupRef, previousHead, newHead };
  } catch (err: unknown) {
    // Auto-abort rebase & restore backup first
    await runGit(repoPath, ['rebase', '--abort']).catch(() => {});
    if (backupRef) {
      await runGit(repoPath, ['reset', '--hard', backupRef]).catch(() => {});
    } else {
      await runGit(repoPath, ['reset', '--hard', previousHead]).catch(() => {});
    }

    // If preserveMerges was requested and rebase conflicted replaying a historical merge commit,
    // rewrite the commit DAG directly via commit-tree so resolved merge trees are preserved.
    if (preserveMerges) {
      try {
        const newHead = await rewordViaCommitTree(
          repoPath,
          fullHash,
          cleanMsg,
          currentBranch,
          previousHead
        );
        return { backupRef, previousHead, newHead };
      } catch {
        // Fall through to report original error if commit-tree fallback also fails
      }
    }

    const rawErr =
      (err && typeof err === 'object' && 'stderr' in err && typeof (err as { stderr?: unknown }).stderr === 'string'
        ? (err as { stderr: string }).stderr
        : '') ||
      (err instanceof Error ? err.message : String(err));
    const cleanLines = rawErr
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(
        (l) =>
          Boolean(l) &&
          !/^Rebasing \(\d+\/\d+\)/.test(l) &&
          !/^Command failed:/.test(l)
      );
    const detail = cleanLines.slice(-3).join(' | ') || (err instanceof Error ? err.message : String(err));
    throw new Error(
      `Reword aborted & restored (${detail})`
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function rewordViaCommitTree(
  repoPath: string,
  targetFullHash: string,
  newMessage: string,
  currentBranch: string,
  previousHead: string
): Promise<string> {
  // List all commits reachable from HEAD that are descendants of targetFullHash (inclusive)
  const descendantsRaw = await runGit(repoPath, [
    'rev-list',
    '--topo-order',
    '--reverse',
    '--ancestry-path',
    `${targetFullHash}..HEAD`,
  ]);
  const commitsToRewrite = [
    targetFullHash,
    ...descendantsRaw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
  ];

  const mapped = new Map<string, string>();
  for (const sha of commitsToRewrite) {
    const metaRaw = await runGit(repoPath, [
      'log',
      '-1',
      '--format=%T%x00%P%x00%an%x00%ae%x00%aI%x00%cn%x00%ce%x00%cI%x00%B',
      sha,
    ]);
    const parts = metaRaw.split('\0');
    const [treeSha, parentsStr, an, ae, aI, cn, ce, cI, ...msgParts] = parts;
    const origMsg = msgParts.join('\0');
    const parents = parentsStr
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => mapped.get(p) ?? p);

    const args = ['-c', 'safe.directory=*', 'commit-tree', treeSha.trim()];
    for (const p of parents) {
      args.push('-p', p);
    }

    const msgToUse = sha === targetFullHash ? newMessage.trimEnd() + '\n' : origMsg;
    const newSha = await new Promise<string>((resolve, reject) => {
      const child = spawn('git', args, {
        cwd: repoPath,
        windowsHide: true,
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: an,
          GIT_AUTHOR_EMAIL: ae,
          GIT_AUTHOR_DATE: aI,
          GIT_COMMITTER_NAME: cn,
          GIT_COMMITTER_EMAIL: ce,
          GIT_COMMITTER_DATE: cI,
        },
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d) => {
        stdout += d.toString();
      });
      child.stderr.on('data', (d) => {
        stderr += d.toString();
      });
      child.on('close', (code) => {
        if (code === 0) resolve(stdout.trim());
        else reject(new Error(stderr.trim() || `git commit-tree exited with code ${code}`));
      });
      child.stdin.write(msgToUse, 'utf8');
      child.stdin.end();
    });
    mapped.set(sha, newSha);
  }

  const newHead = mapped.get(previousHead);
  if (!newHead) {
    throw new Error('Failed to map new HEAD during reword.');
  }
  await runGit(repoPath, ['update-ref', `refs/heads/${currentBranch}`, newHead, previousHead]);
  await runGit(repoPath, ['reset', '--hard', newHead]);
  return newHead;
}

export async function restoreBackupRef(
  repoPath: string,
  backupRef: string,
  deleteAfter = false
): Promise<{ restoredTo: string }> {
  if (!backupRef || !backupRef.startsWith('refs/jejakgit-backup/')) {
    throw new Error('Invalid JejakGit backup ref.');
  }
  await runGit(repoPath, ['rev-parse', '--verify', backupRef]);
  await runGit(repoPath, ['rebase', '--abort']).catch(() => {});
  await runGit(repoPath, ['reset', '--hard', backupRef]);
  if (deleteAfter) {
    await runGit(repoPath, ['update-ref', '-d', backupRef]).catch(() => {});
  }
  return { restoredTo: backupRef };
}

export async function deleteBackupRef(repoPath: string, backupRef: string): Promise<void> {
  if (!backupRef || !backupRef.startsWith('refs/jejakgit-backup/')) {
    return;
  }
  await runGit(repoPath, ['update-ref', '-d', backupRef]).catch(() => {});
}
