import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const execFileAsync = promisify(execFile);

/**
 * Normalize a user-supplied filesystem path (handles quotes, ~, and Windows drive roots).
 * @param {string} rawPath
 * @returns {string}
 */
export function normalizeUserPath(rawPath) {
  let p = String(rawPath || '').trim();
  if ((p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"))) {
    p = p.slice(1, -1).trim();
  }
  if (p === '~' || p.startsWith('~/') || p.startsWith('~\\')) {
    p = path.join(os.homedir(), p.slice(1));
  }
  if (/^[a-zA-Z]:$/.test(p)) {
    p = `${p}\\`;
  }
  return p ? path.resolve(p) : '';
}

/**
 * Execute a git command in the given repository directory.
 * @param {string} repoPath
 * @param {string[]} args
 * @returns {Promise<string>}
 */
export async function runGit(repoPath, args) {
  const { stdout } = await execFileAsync('git', ['-c', 'safe.directory=*', ...args], {
    cwd: repoPath,
    maxBuffer: 20 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout;
}

/**
 * Validate that a directory exists and is inside a git repository.
 * @param {string} repoPath
 * @returns {Promise<{ valid: boolean, root?: string, error?: string }>}
 */
export async function getRepoSummary(repoPath) {
  let branch = null;
  let isDetached = false;
  try {
    branch = (await runGit(repoPath, ['symbolic-ref', '--short', 'HEAD'])).trim();
  } catch {
    isDetached = true;
    try {
      const short = (await runGit(repoPath, ['rev-parse', '--short', 'HEAD'])).trim();
      branch = `HEAD (${short})`;
    } catch {
      branch = 'HEAD (unborn)';
    }
  }

  let dirtyCount = 0;
  try {
    const rawStatus = await runGit(repoPath, ['--no-optional-locks', 'status', '--porcelain=v1', '-z']);
    dirtyCount = rawStatus.split('\0').filter(Boolean).length;
  } catch {
    dirtyCount = 0;
  }

  let ahead = 0;
  let behind = 0;
  try {
    const counts = (await runGit(repoPath, ['rev-list', '--left-right', '--count', '@{u}...HEAD'])).trim();
    const parts = counts.split(/\s+/);
    if (parts.length >= 2) {
      behind = Number(parts[0]) || 0;
      ahead = Number(parts[1]) || 0;
    }
  } catch {
    // no upstream configured
  }

  return {
    repo: repoPath,
    name: path.basename(repoPath),
    branch,
    isDetached,
    dirtyCount,
    ahead,
    behind,
  };
}

export async function validateRepo(repoPath) {
  try {
    const cleanPath = normalizeUserPath(repoPath);
    if (!cleanPath) {
      return { valid: false, error: 'Repository path is empty' };
    }
    const stat = await fs.stat(cleanPath);
    if (!stat.isDirectory()) {
      return { valid: false, error: 'Path is not a directory' };
    }
    const root = (await runGit(cleanPath, ['rev-parse', '--show-toplevel'])).trim();
    return { valid: true, root: path.normalize(root) };
  } catch (err) {
    return { valid: false, error: err.message || 'Not a valid git repository' };
  }
}

/**
 * List subdirectories of a folder (plus whether each is a Git repository).
 * @param {string} [dirPath]
 */
export async function listDirectory(dirPath) {
  const resolved = dirPath ? normalizeUserPath(dirPath) : os.homedir();
  const entries = await fs.readdir(resolved, { withFileTypes: true });
  const folders = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('$') || entry.name === 'System Volume Information') continue;
    const full = path.join(resolved, entry.name);
    let isGitRepo = false;
    try {
      await fs.access(path.join(full, '.git'));
      isGitRepo = true;
    } catch {
      isGitRepo = false;
    }
    folders.push({ name: entry.name, path: full, isGitRepo });
  }

  folders.sort((a, b) => {
    if (a.isGitRepo !== b.isGitRepo) return a.isGitRepo ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const parent = path.dirname(resolved);
  let currentIsRepo = false;
  try {
    await fs.access(path.join(resolved, '.git'));
    currentIsRepo = true;
  } catch {
    currentIsRepo = false;
  }

  // On Windows, enumerate available drive letters
  const drives = [];
  if (process.platform === 'win32') {
    for (const code of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
      const drv = `${code}:\\`;
      try {
        await fs.access(drv);
        drives.push(drv);
      } catch {
        // drive not present
      }
    }
  }

  return {
    current: resolved,
    parent: parent !== resolved ? parent : null,
    currentIsRepo,
    drives,
    folders,
  };
}

const WORKSPACE_SCAN_SKIP = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-electron',
  'build',
  '.gradle',
  'target',
  'release',
  '.next',
  '.nuxt',
  'vendor',
  '.venv',
  'venv',
  '__pycache__',
]);

export async function scanWorkspaceRepos(rootDir, maxDepth = 2) {
  const resolved = normalizeUserPath(rootDir);
  if (!resolved) return [];
  const stat = await fs.stat(resolved);
  if (!stat.isDirectory()) return [];

  const found = [];
  const seen = new Set();

  async function detectBranch(repoDir) {
    try {
      const b = (await runGit(repoDir, ['symbolic-ref', '--short', 'HEAD'])).trim();
      return b || null;
    } catch {
      try {
        const short = (await runGit(repoDir, ['rev-parse', '--short', 'HEAD'])).trim();
        return short ? `HEAD (${short})` : 'HEAD';
      } catch {
        return null;
      }
    }
  }

  async function walk(dir, depth) {
    let isGit = false;
    try {
      await fs.access(path.join(dir, '.git'));
      isGit = true;
    } catch {
      isGit = false;
    }

    if (isGit) {
      const norm = path.normalize(dir);
      const key = process.platform === 'win32' ? norm.toLowerCase() : norm;
      if (!seen.has(key)) {
        seen.add(key);
        const branch = await detectBranch(norm);
        found.push({ path: norm, name: path.basename(norm) || norm, branch });
      }
      if (depth > 0) return;
    }

    if (depth >= maxDepth) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (
        entry.name.startsWith('$') ||
        entry.name === 'System Volume Information' ||
        WORKSPACE_SCAN_SKIP.has(entry.name)
      ) {
        continue;
      }
      await walk(path.join(dir, entry.name), depth + 1);
    }
  }

  await walk(resolved, 0);
  found.sort((a, b) => a.name.localeCompare(b.name));
  return found;
}

/**
 * Open a native Windows FolderBrowserDialog via PowerShell (returns selected path or null).
 */
export async function pickNativeFolder() {
  if (process.platform !== 'win32') return null;
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$f = New-Object System.Windows.Forms.FolderBrowserDialog',
    '$f.Description = "Select a Git Repository Folder"',
    '$f.ShowNewFolderButton = $true',
    '$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }',
    'try { if ($f.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath } } finally { $owner.Dispose(); $f.Dispose() }',
  ].join('; ');
  const { stdout } = await execFileAsync(
    'powershell',
    ['-NoLogo', '-NoProfile', '-STA', '-Command', script],
    { timeout: 120000, windowsHide: true }
  );
  const selected = stdout.trim();
  return selected || null;
}

const CONFLICT_CODES = new Set(['UU', 'AA', 'DD', 'AU', 'UA', 'DU', 'UD']);
const EMPTY_TREE_SHA = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const MAX_PREVIEW_BYTES = 512 * 1024;

function resolveRepoSafePath(repoPath, relPath) {
  const root = path.resolve(repoPath);
  const abs = path.resolve(root, relPath);
  const rootLower = process.platform === 'win32' ? root.toLowerCase() : root;
  const absLower = process.platform === 'win32' ? abs.toLowerCase() : abs;
  if (absLower !== rootLower && !absLower.startsWith(rootLower + path.sep)) {
    throw new Error(`Refusing path outside repository: ${relPath}`);
  }
  return abs;
}

export function parseNumstatZ(raw) {
  const map = new Map();
  if (!raw) return map;
  const tokens = raw.split('\0');
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok) continue;
    const firstTab = tok.indexOf('\t');
    const secondTab = firstTab >= 0 ? tok.indexOf('\t', firstTab + 1) : -1;
    if (firstTab < 0 || secondTab < 0) continue;

    const addStr = tok.slice(0, firstTab);
    const delStr = tok.slice(firstTab + 1, secondTab);
    let filePath = tok.slice(secondTab + 1);

    if (!filePath && i + 2 < tokens.length) {
      i++;
      filePath = tokens[++i] || '';
    }
    if (!filePath) continue;

    const isBinary = addStr === '-' || delStr === '-';
    map.set(filePath, {
      additions: isBinary ? 0 : Number.parseInt(addStr, 10) || 0,
      deletions: isBinary ? 0 : Number.parseInt(delStr, 10) || 0,
      isBinary,
    });
  }
  return map;
}

export function parseGitStatusPorcelainZ(raw) {
  const conflicts = [];
  const staged = [];
  const unstaged = [];
  if (!raw) return { conflicts, staged, unstaged };

  const entries = raw.split('\0');
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || entry.length < 4) continue;
    const x = entry[0];
    const y = entry[1];
    const xy = `${x}${y}`;
    const filePath = entry.slice(3);
    let oldPath;

    if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
      const next = entries[++i];
      if (next) oldPath = next;
    }

    if (xy === '!!') continue;

    if (CONFLICT_CODES.has(xy)) {
      conflicts.push({
        status: xy,
        path: filePath,
        oldPath,
        additions: 0,
        deletions: 0,
      });
      continue;
    }

    if (xy === '??') {
      unstaged.push({
        status: 'untracked',
        path: filePath,
        additions: 0,
        deletions: 0,
      });
      continue;
    }

    if (x !== ' ' && x !== '?' && x !== '!') {
      staged.push({
        status: x,
        path: filePath,
        oldPath,
        additions: 0,
        deletions: 0,
      });
    }
    if (y !== ' ' && y !== '?' && y !== '!') {
      unstaged.push({
        status: y,
        path: filePath,
        oldPath,
        additions: 0,
        deletions: 0,
      });
    }
  }

  return { conflicts, staged, unstaged };
}

async function countUntrackedFileLines(repoPath, relPath) {
  try {
    const abs = resolveRepoSafePath(repoPath, relPath);
    const st = await fs.stat(abs);
    if (!st.isFile() || st.size > MAX_PREVIEW_BYTES) {
      return { additions: 0, isBinary: st.isFile() && st.size > MAX_PREVIEW_BYTES };
    }
    const buf = await fs.readFile(abs);
    if (buf.includes(0)) return { additions: 0, isBinary: true };
    const text = buf.toString('utf8');
    if (!text) return { additions: 0, isBinary: false };
    return {
      additions: text.replace(/\r?\n$/, '').split(/\r?\n/).length,
      isBinary: false,
    };
  } catch {
    return { additions: 0, isBinary: false };
  }
}

/**
 * Parse `git status --porcelain=v1 -z -uall` into conflicts, staged, unstaged, and unique dirtyCount.
 * @param {string} repoPath
 */
export async function getStatus(repoPath) {
  const [raw, operation] = await Promise.all([
    runGit(repoPath, ['--no-optional-locks', 'status', '--porcelain=v1', '-z', '-uall']),
    getActiveGitOperation(repoPath),
  ]);
  const parsed = parseGitStatusPorcelainZ(raw);

  if (
    parsed.conflicts.length === 0 &&
    parsed.staged.length === 0 &&
    parsed.unstaged.length === 0
  ) {
    return { ...parsed, dirtyCount: 0, operation };
  }

  let stagedStats = new Map();
  let unstagedStats = new Map();

  try {
    let hasHead = true;
    try {
      await runGit(repoPath, ['rev-parse', '--verify', 'HEAD']);
    } catch {
      hasHead = false;
    }
    const stagedArgs = hasHead
      ? ['diff', '--cached', '--numstat', '-z']
      : ['diff', '--cached', '--numstat', '-z', EMPTY_TREE_SHA];
    stagedStats = parseNumstatZ(await runGit(repoPath, stagedArgs));
  } catch {
    // ignore diff --cached errors
  }

  try {
    unstagedStats = parseNumstatZ(await runGit(repoPath, ['diff', '--numstat', '-z']));
  } catch {
    // ignore diff errors
  }

  for (const item of parsed.staged) {
    const st = stagedStats.get(item.path);
    if (st) {
      item.additions = st.additions;
      item.deletions = st.deletions;
      item.isBinary = st.isBinary;
    }
  }

  await Promise.all(
    parsed.unstaged.map(async (item) => {
      if (item.status === 'untracked') {
        const info = await countUntrackedFileLines(repoPath, item.path);
        item.additions = info.additions;
        item.isBinary = info.isBinary;
      } else {
        const st = unstagedStats.get(item.path);
        if (st) {
          item.additions = st.additions;
          item.deletions = st.deletions;
          item.isBinary = st.isBinary;
        }
      }
    })
  );

  const uniqueDirty = new Set([
    ...parsed.conflicts.map((f) => f.path),
    ...parsed.staged.map((f) => f.path),
    ...parsed.unstaged.map((f) => f.path),
  ]);

  return {
    conflicts: parsed.conflicts,
    staged: parsed.staged,
    unstaged: parsed.unstaged,
    dirtyCount: uniqueDirty.size,
    operation,
  };
}

export async function getIgnoredFiles(repoPath) {
  const raw = await runGit(repoPath, ['status', '--ignored=matching', '--porcelain=v1', '-z']);
  const ignored = [];
  for (const entry of raw.split('\0')) {
    if (!entry || entry.length < 4) continue;
    if (entry.startsWith('!! ')) {
      ignored.push(entry.slice(3));
      if (ignored.length >= 500) break;
    }
  }
  return ignored;
}

function parseTrack(trackStr) {
  let ahead = 0;
  let behind = 0;
  if (!trackStr) return { ahead, behind };
  const aMatch = trackStr.match(/ahead (\d+)/);
  const bMatch = trackStr.match(/behind (\d+)/);
  if (aMatch) ahead = Number(aMatch[1]) || 0;
  if (bMatch) behind = Number(bMatch[1]) || 0;
  return { ahead, behind };
}

/**
 * List local branches, remote branches, tags, stashes, and current HEAD branch.
 * @param {string} repoPath
 */
export async function getRefs(repoPath) {
  let headBranch = '';
  let isDetached = false;
  try {
    headBranch = (await runGit(repoPath, ['symbolic-ref', '--short', 'HEAD'])).trim();
  } catch {
    isDetached = true;
    try {
      const short = (await runGit(repoPath, ['rev-parse', '--short', 'HEAD'])).trim();
      headBranch = `HEAD (${short})`;
    } catch {
      headBranch = 'HEAD (unborn)';
    }
  }

  const rawRefs = await runGit(repoPath, [
    'for-each-ref',
    '--format=%(refname)%09%(objectname:short)%09%(HEAD)%09%(upstream:short)%09%(upstream:track)%09%(committerdate:relative)',
    'refs/heads',
    'refs/remotes',
    'refs/tags',
  ]);

  const localBranches = [];
  const remoteBranches = [];
  const tags = [];

  for (const line of rawRefs.split('\n').filter(Boolean)) {
    const [refname, sha, headMark, upstream, track, relativeDate] = line.split('\t');
    if (refname.startsWith('refs/heads/')) {
      const { ahead, behind } = parseTrack(track);
      localBranches.push({
        name: refname.slice('refs/heads/'.length),
        fullRef: refname,
        sha,
        isCurrent: headMark === '*',
        upstream: upstream || null,
        ahead,
        behind,
        relativeDate: relativeDate || '',
      });
    } else if (refname.startsWith('refs/remotes/')) {
      const name = refname.slice('refs/remotes/'.length);
      if (!name.endsWith('/HEAD')) {
        remoteBranches.push({
          name,
          fullRef: refname,
          sha,
          relativeDate: relativeDate || '',
        });
      }
    } else if (refname.startsWith('refs/tags/')) {
      tags.push({
        name: refname.slice('refs/tags/'.length),
        fullRef: refname,
        sha,
        relativeDate: relativeDate || '',
      });
    }
  }

  let stashes = [];
  try {
    const rawStash = await runGit(repoPath, ['stash', 'list', '--format=%gd%x09%gs%x09%cr']);
    stashes = rawStash
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [ref, message = '', date = ''] = line.split('\t');
        return { ref, message, date };
      });
  } catch {
    stashes = [];
  }

  return { headBranch, isDetached, localBranches, remoteBranches, tags, stashes };
}

/**
 * Fetch commit history and compute topological lane assignments for SVG graph rendering.
 * @param {string} repoPath
 * @param {number} limit
 */
export async function getCommitGraph(repoPath, limit = 150) {
  const sep = '\x1f';
  const recSep = '\x1e';
  const format = ['%H', '%h', '%P', '%an', '%ae', '%ar', '%at', '%D', '%s'].join(sep) + recSep;

  let raw = '';
  try {
    raw = await runGit(repoPath, [
      'log',
      '--all',
      '--topo-order',
      `--max-count=${limit}`,
      `--format=${format}`,
    ]);
  } catch {
    // Empty repository with no commits yet
    return { commits: [], maxLanes: 1 };
  }

  const commits = raw
    .split(recSep)
    .map((r) => r.trim())
    .filter(Boolean)
    .map((record) => {
      const [sha, shortSha, parentsRaw, author, email, relativeDate, timestamp, refsRaw, subject] =
        record.split(sep);
      const parents = parentsRaw ? parentsRaw.split(' ').filter(Boolean) : [];
      const refs = refsRaw
        ? refsRaw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      return {
        sha,
        shortSha,
        parents,
        author,
        email,
        relativeDate,
        timestamp: Number(timestamp) || 0,
        refs,
        subject,
      };
    });

  // Assign lanes for multi-lane DAG layout
  const activeLanes = []; // array of expected commit SHAs or null
  let maxLanes = 1;

  for (let row = 0; row < commits.length; row++) {
    const c = commits[row];
    let lane = activeLanes.indexOf(c.sha);
    if (lane === -1) {
      lane = activeLanes.indexOf(null);
      if (lane === -1) {
        lane = activeLanes.length;
        activeLanes.push(c.sha);
      } else {
        activeLanes[lane] = c.sha;
      }
    }

    c.lane = lane;
    c.colorIndex = lane % 8;

    // Replace current commit slot with first parent, or free it
    if (c.parents.length > 0) {
      const firstParent = c.parents[0];
      const existingFirstParentLane = activeLanes.indexOf(firstParent);
      if (existingFirstParentLane !== -1 && existingFirstParentLane !== lane) {
        // Merge back into existing lane
        activeLanes[lane] = null;
      } else {
        activeLanes[lane] = firstParent;
      }

      // Additional parents (merges) get lanes if not already tracked
      for (let pIdx = 1; pIdx < c.parents.length; pIdx++) {
        const pSha = c.parents[pIdx];
        if (activeLanes.indexOf(pSha) === -1) {
          const free = activeLanes.indexOf(null);
          if (free !== -1) {
            activeLanes[free] = pSha;
          } else {
            activeLanes.push(pSha);
          }
        }
      }
    } else {
      activeLanes[lane] = null;
    }

    // Trim trailing nulls
    while (activeLanes.length > 0 && activeLanes[activeLanes.length - 1] === null) {
      activeLanes.pop();
    }

    if (activeLanes.length > maxLanes) {
      maxLanes = activeLanes.length;
    }
    c.activeLanesAfter = activeLanes.slice();
  }

  // Build sha -> row/lane lookup for edges
  const posBySha = new Map();
  commits.forEach((c, idx) => posBySha.set(c.sha, { row: idx, lane: c.lane }));

  for (const c of commits) {
    c.parentLinks = c.parents.map((pSha) => {
      const target = posBySha.get(pSha);
      return target
        ? { sha: pSha, targetRow: target.row, targetLane: target.lane }
        : { sha: pSha, targetRow: null, targetLane: null };
    });
  }

  return { commits, maxLanes: Math.max(maxLanes, 1) };
}

/**
 * Get commit details and changed files for a specific commit SHA.
 * @param {string} repoPath
 * @param {string} sha
 */
export async function getCommitDetails(repoPath, sha) {
  const sep = '\x1f';
  const format = [
    '%H',
    '%h',
    '%T',
    '%P',
    '%an',
    '%ae',
    '%aI',
    '%cn',
    '%ce',
    '%cI',
    '%G?',
    '%s',
    '%b',
  ].join(sep);

  const [metaRaw, filesRaw, numstatRaw, branchesRaw, tagsRaw] = await Promise.all([
    runGit(repoPath, ['show', '--no-patch', `--format=${format}`, sha]),
    runGit(repoPath, ['diff-tree', '--no-commit-id', '--name-status', '-r', '--root', sha]),
    runGit(repoPath, ['show', '--numstat', '--format=', sha]).catch(() => ''),
    runGit(repoPath, ['branch', '-a', '--contains', sha]).catch(() => ''),
    runGit(repoPath, ['tag', '--contains', sha]).catch(() => ''),
  ]);

  const [
    fullSha = '',
    shortSha = '',
    treeSha = '',
    parentsRaw = '',
    author = '',
    email = '',
    authorIso = '',
    committer = '',
    committerEmail = '',
    committerIso = '',
    signatureStatus = 'N',
    subject = '',
    body = '',
  ] = metaRaw.split(sep);

  const statsMap = new Map();
  let totalAdditions = 0;
  let totalDeletions = 0;

  for (const line of numstatRaw.split('\n').filter(Boolean)) {
    const [addStr, delStr, ...fileParts] = line.split('\t');
    const fileName = fileParts.join('\t');
    if (!fileName) continue;
    const additions = addStr === '-' ? 0 : Number.parseInt(addStr, 10) || 0;
    const deletions = delStr === '-' ? 0 : Number.parseInt(delStr, 10) || 0;
    totalAdditions += additions;
    totalDeletions += deletions;
    statsMap.set(fileName, { additions, deletions });
  }

  const files = filesRaw
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [status, ...rest] = line.split('\t');
      const filePath = rest.join('\t');
      const st = statsMap.get(filePath) || { additions: 0, deletions: 0 };
      return { status, path: filePath, additions: st.additions, deletions: st.deletions };
    });

  const containingBranches = branchesRaw
    .split('\n')
    .map((l) => l.replace(/^[*+\s]+/, '').trim())
    .filter((l) => l && !l.includes(' -> ') && !l.startsWith('(HEAD detached'))
    .map((l) => (l.startsWith('remotes/') ? l.slice('remotes/'.length) : l));

  const containingTags = tagsRaw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return {
    sha: fullSha.trim(),
    shortSha: shortSha.trim(),
    treeSha: treeSha.trim(),
    parents: parentsRaw ? parentsRaw.split(' ').filter(Boolean) : [],
    author,
    email,
    date: authorIso,
    authoredAt: authorIso,
    committer,
    committerEmail,
    committedAt: committerIso,
    signatureStatus: signatureStatus.trim() || 'N',
    subject,
    body: (body || '').trim(),
    files,
    totalAdditions,
    totalDeletions,
    containingBranches: Array.from(new Set(containingBranches)),
    containingTags: Array.from(new Set(containingTags)),
  };
}

/**
 * Get unified diff for a file in a commit or in working tree (staged/unstaged).
 * @param {string} repoPath
 * @param {{ sha?: string, filePath: string, staged?: boolean }} opts
 */
export async function getFileDiff(repoPath, { sha, filePath, staged = false }) {
  if (!filePath) return '';
  if (sha) {
    return runGit(repoPath, ['show', '--format=', sha, '--', filePath]);
  }
  if (staged) {
    let hasHead = true;
    try {
      await runGit(repoPath, ['rev-parse', '--verify', 'HEAD']);
    } catch {
      hasHead = false;
    }
    return hasHead
      ? runGit(repoPath, ['diff', '--cached', '--', filePath])
      : runGit(repoPath, ['diff', '--cached', EMPTY_TREE_SHA, '--', filePath]);
  }
  const statusOut = await runGit(repoPath, [
    '--no-optional-locks',
    'status',
    '--porcelain=v1',
    '-z',
    '--',
    filePath,
  ]);
  if (statusOut.startsWith('??')) {
    const abs = resolveRepoSafePath(repoPath, filePath);
    const st = await fs.stat(abs).catch(() => null);
    if (!st) return '(untracked file no longer exists)';
    if (st.isDirectory()) {
      return `Directory or nested git repository (${filePath}) — preview skipped`;
    }
    if (!st.isFile()) {
      return `(not a regular file: ${filePath})`;
    }
    if (st.size > MAX_PREVIEW_BYTES) {
      return `Binary or large untracked file (${st.size} bytes) — preview skipped`;
    }
    const buf = await fs.readFile(abs);
    if (buf.includes(0)) {
      return `Binary untracked file (${buf.length} bytes)`;
    }
    const content = buf.toString('utf8');
    const splitLines = content === '' ? [] : content.replace(/\r?\n$/, '').split(/\r?\n/);
    const lines = splitLines.map((l) => `+${l}`).join('\n');
    return `--- /dev/null\n+++ b/${filePath}\n@@ -0,0 +1,${splitLines.length} @@\n${lines}`;
  }
  return runGit(repoPath, ['diff', '--', filePath]);
}

export async function stageFiles(repoPath, files) {
  if (!files || files.length === 0) {
    return runGit(repoPath, ['add', '-A']);
  }
  return runGit(repoPath, ['add', '--', ...files]);
}

export async function unstageFiles(repoPath, files) {
  let hasHead = true;
  try {
    await runGit(repoPath, ['rev-parse', '--verify', 'HEAD']);
  } catch {
    hasHead = false;
  }
  if (!hasHead) {
    if (!files || files.length === 0) {
      return runGit(repoPath, ['rm', '--cached', '-r', '--ignore-unmatch', '.']);
    }
    return runGit(repoPath, ['rm', '--cached', '--ignore-unmatch', '--', ...files]);
  }
  if (!files || files.length === 0) {
    return runGit(repoPath, ['reset', 'HEAD']);
  }
  return runGit(repoPath, ['reset', 'HEAD', '--', ...files]);
}

export async function createCommit(repoPath, summary, description = '', amendOrOptions = false) {
  const opts =
    typeof amendOrOptions === 'boolean' ? { amend: amendOrOptions } : amendOrOptions || {};
  const args = ['commit'];
  if (opts.amend) args.push('--amend');
  if (opts.signoff) args.push('-s');
  if (opts.gpgSign) args.push('-S');
  if (opts.noVerify) args.push('--no-verify');
  if (opts.allowEmpty) args.push('--allow-empty');
  if (opts.authorOverride && String(opts.authorOverride).trim()) {
    const cleanAuthor = String(opts.authorOverride).replace(/[\r\n\0]/g, '').trim();
    if (cleanAuthor) args.push(`--author=${cleanAuthor}`);
  }
  args.push('-m', summary);
  if (description && description.trim()) {
    args.push('-m', description.trim());
  }
  return runGit(repoPath, args);
}

const MAX_AI_DIFF_CHARS = 16 * 1024;

export async function getCommitGenerationContext(repoPath) {
  let branchName = 'HEAD';
  try {
    branchName = (await runGit(repoPath, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim() || 'HEAD';
  } catch {
    branchName = 'HEAD';
  }

  let recentCommits = [];
  try {
    const rawLog = await runGit(repoPath, ['log', '-n', '5', '--pretty=%s']);
    recentCommits = rawLog
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    recentCommits = [];
  }

  let gitUserName = '';
  let gitUserEmail = '';
  try {
    gitUserName = (await runGit(repoPath, ['config', 'user.name'])).trim();
  } catch {
    gitUserName = '';
  }
  try {
    gitUserEmail = (await runGit(repoPath, ['config', 'user.email'])).trim();
  } catch {
    gitUserEmail = '';
  }

  const status = await getStatus(repoPath);
  const useStaged = status.staged.length > 0;
  const targetFiles = useStaged
    ? status.staged
    : status.unstaged.length > 0
    ? status.unstaged
    : status.conflicts;
  const source =
    targetFiles.length === 0 ? 'empty' : useStaged ? 'staged' : 'unstaged';

  let diffText = '';
  if (source !== 'empty') {
    let statOut = '';
    try {
      statOut = await runGit(repoPath, useStaged ? ['diff', '--cached', '--stat'] : ['diff', '--stat']);
    } catch {
      statOut = '';
    }

    let rawDiff = '';
    try {
      rawDiff = await runGit(repoPath, useStaged ? ['diff', '--cached'] : ['diff']);
    } catch {
      rawDiff = '';
    }

    if (!useStaged) {
      const untracked = targetFiles.filter(
        (f) => f.status === 'untracked' || f.status === '?'
      );
      for (const uf of untracked.slice(0, 6)) {
        if (rawDiff.length >= MAX_AI_DIFF_CHARS) break;
        try {
          const snippet = await getFileDiff(repoPath, { filePath: uf.path, staged: false });
          if (snippet) rawDiff += `\n${snippet}`;
        } catch {
          // ignore
        }
      }
    }

    const combined = [statOut.trim(), rawDiff.trim()].filter(Boolean).join('\n\n');
    diffText =
      combined.length > MAX_AI_DIFF_CHARS
        ? `${combined.slice(0, MAX_AI_DIFF_CHARS)}\n\n... [diff truncated at ${MAX_AI_DIFF_CHARS} chars]`
        : combined;
  }

  return {
    source,
    branchName,
    recentCommits,
    files: targetFiles.map((f) => ({
      path: f.path,
      status: f.status,
      additions: f.additions ?? 0,
      deletions: f.deletions ?? 0,
    })),
    diffText,
    gitUserName,
    gitUserEmail,
  };
}

export async function createBranch(repoPath, name, startPoint = 'HEAD', checkout = true) {
  const safeName = validateGitArg(name, 'Branch name');
  const safeStart = validateGitArg(startPoint || 'HEAD', 'Start point');
  if (checkout) {
    return runGit(repoPath, ['checkout', '-b', safeName, safeStart]);
  }
  return runGit(repoPath, ['branch', safeName, safeStart]);
}

export async function rebaseBranch(repoPath, targetRef) {
  const safeRef = validateGitArg(targetRef, 'Ref');
  return runGit(repoPath, ['rebase', safeRef]);
}

export async function deleteRemoteBranch(repoPath, remoteRef) {
  const safeRef = validateGitArg(remoteRef, 'Remote branch');
  const slashIdx = safeRef.indexOf('/');
  if (slashIdx <= 0) {
    throw new Error(`Invalid remote branch format: ${remoteRef}`);
  }
  const remote = validateRemoteName(safeRef.slice(0, slashIdx));
  const branch = validateGitArg(safeRef.slice(slashIdx + 1), 'Branch name');
  return runGit(repoPath, ['push', remote, '--delete', branch]);
}

export async function pushTag(repoPath, name, remote = 'origin') {
  const safeRemote = validateRemoteName(remote);
  const safeName = validateGitArg(name, 'Tag name');
  return runGit(repoPath, ['push', safeRemote, `refs/tags/${safeName}`]);
}

export async function getCommitPatch(repoPath, sha) {
  const safeSha = validateGitArg(sha, 'Commit SHA');
  return runGit(repoPath, ['show', safeSha]);
}

export async function deleteBranch(repoPath, name, force = false) {
  const safeName = validateGitArg(name, 'Branch name');
  return runGit(repoPath, ['branch', force ? '-D' : '-d', safeName]);
}

export async function renameBranch(repoPath, oldName, newName) {
  const safeOld = validateGitArg(oldName, 'Branch name');
  const safeNew = validateGitArg(newName, 'New branch name');
  return runGit(repoPath, ['branch', '-m', safeOld, safeNew]);
}

export async function checkoutRef(repoPath, ref) {
  const safeRef = validateGitArg(ref, 'Ref');
  return runGit(repoPath, ['checkout', safeRef]);
}

export async function checkoutRemoteBranch(repoPath, remoteRef) {
  const safeRef = validateGitArg(remoteRef, 'Remote branch');
  const localName = validateGitArg(safeRef.includes('/') ? safeRef.split('/').slice(1).join('/') : safeRef, 'Branch name');
  return runGit(repoPath, ['checkout', '-B', localName, '--track', safeRef]);
}

export async function createTag(repoPath, name, target = 'HEAD', message = '') {
  const safeName = validateGitArg(name, 'Tag name');
  const safeTarget = validateGitArg(target || 'HEAD', 'Tag target');
  if (message && message.trim()) {
    return runGit(repoPath, ['tag', '-a', safeName, safeTarget, '-m', message.trim()]);
  }
  return runGit(repoPath, ['tag', safeName, safeTarget]);
}

export async function deleteTag(repoPath, name) {
  const safeName = validateGitArg(name, 'Tag name');
  return runGit(repoPath, ['tag', '-d', safeName]);
}

export async function applyStash(repoPath, ref, pop = false) {
  const safeRef = validateGitArg(ref, 'Stash ref');
  return runGit(repoPath, ['stash', pop ? 'pop' : 'apply', safeRef]);
}

export async function dropStash(repoPath, ref) {
  const safeRef = validateGitArg(ref, 'Stash ref');
  return runGit(repoPath, ['stash', 'drop', safeRef]);
}

export async function showStash(repoPath, ref) {
  const safeRef = validateGitArg(ref, 'Stash ref');
  return runGit(repoPath, ['stash', 'show', '-p', '--stat', safeRef]);
}

export async function applyStashPatch(repoPath, patchText) {
  const { spawn } = await import('node:child_process');
  const args = ['-c', 'safe.directory=*', 'apply', '--unidiff-zero'];
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, { cwd: repoPath, windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr.trim() || `git apply exited with code ${code}`));
    });
    child.stdin.write(patchText);
    child.stdin.end();
  });
}

export async function applyPatchHunk(repoPath, patchText, action = 'stage') {
  const { spawn } = await import('node:child_process');
  const args = ['-c', 'safe.directory=*', 'apply', '--unidiff-zero'];
  if (action === 'stage') args.push('--cached');
  else if (action === 'unstage') args.push('--cached', '--reverse');
  else if (action === 'discard') args.push('--reverse');

  return new Promise((resolve, reject) => {
    const child = spawn('git', args, { cwd: repoPath, windowsHide: true });
    let stderr = '';
    let stdout = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr.trim() || `git apply exited with code ${code}`));
    });
    child.stdin.write(patchText);
    child.stdin.end();
  });
}

export async function mergeBranch(repoPath, ref) {
  const safeRef = validateGitArg(ref, 'Ref');
  return runGit(repoPath, ['merge', safeRef]);
}

export async function cherryPickCommit(repoPath, sha) {
  const safeSha = validateGitArg(sha, 'Commit SHA');
  return runGit(repoPath, ['cherry-pick', safeSha]);
}

export async function revertCommit(repoPath, sha) {
  const safeSha = validateGitArg(sha, 'Commit SHA');
  return runGit(repoPath, ['revert', '--no-edit', safeSha]);
}

export async function resetToCommit(repoPath, sha, mode = 'mixed') {
  const safeSha = validateGitArg(sha, 'Commit SHA');
  const allowed = new Set(['soft', 'mixed', 'hard']);
  const safeMode = allowed.has(mode) ? mode : 'mixed';
  return runGit(repoPath, ['reset', `--${safeMode}`, safeSha]);
}

export async function checkUndoCommit(repoPath) {
  try {
    await runGit(repoPath, ['rev-parse', '--verify', 'HEAD']);
  } catch {
    return {
      canUndo: false,
      reason: 'No commits in this repository yet',
      pushedToRemote: false,
      remoteRefs: [],
    };
  }

  try {
    await runGit(repoPath, ['rev-parse', '--verify', 'HEAD~1']);
  } catch {
    return {
      canUndo: false,
      reason: 'Cannot undo the initial root commit',
      pushedToRemote: false,
      remoteRefs: [],
    };
  }

  const infoRaw = await runGit(repoPath, ['log', '-1', '--format=%h%x00%s', 'HEAD']);
  const [shaPart = '', ...subjParts] = infoRaw.trim().split('\0');
  const sha = shaPart.trim();
  const subject = subjParts.join('\0').trim();

  let remoteRefs = [];
  try {
    const branchesRaw = await runGit(repoPath, ['branch', '-r', '--contains', 'HEAD']);
    remoteRefs = branchesRaw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => Boolean(line) && !line.includes('->'));
  } catch {
    remoteRefs = [];
  }

  return {
    canUndo: true,
    sha,
    subject,
    pushedToRemote: remoteRefs.length > 0,
    remoteRefs,
  };
}

export async function resolveConflict(repoPath, filePath, strategy) {
  if (strategy === 'ours' || strategy === 'theirs') {
    await runGit(repoPath, ['checkout', `--${strategy}`, '--', filePath]);
  }
  return runGit(repoPath, ['add', '--', filePath]);
}

export async function getRemotes(repoPath) {
  const raw = await runGit(repoPath, ['remote', '-v']);
  const map = new Map();
  for (const line of raw.split('\n').filter(Boolean)) {
    const [name, rest] = line.split('\t');
    if (!name || !rest) continue;
    const url = rest.replace(/\s+\((fetch|push)\)$/, '');
    if (!map.has(name)) map.set(name, { name, url });
  }
  return Array.from(map.values());
}

export function validateRemoteName(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new Error('Remote name is required');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(trimmed) || trimmed.includes('..')) {
    throw new Error('Invalid remote name. Use letters, numbers, ".", "_", or "-" without spaces.');
  }
  return trimmed;
}

export function validateRemoteUrl(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) throw new Error('Remote URL is required');
  if (/[\r\n\0]/.test(trimmed) || trimmed.startsWith('-')) {
    throw new Error('Invalid remote URL');
  }
  const okScheme =
    /^https?:\/\/\S+$/i.test(trimmed) ||
    /^ssh:\/\/\S+$/i.test(trimmed) ||
    /^file:\/\/\S+$/i.test(trimmed) ||
    /^[A-Za-z0-9._-]+@[A-Za-z0-9._-]+:.+$/.test(trimmed) ||
    path.isAbsolute(trimmed) ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('../');
  if (!okScheme) {
    throw new Error('Remote URL must be https://, http://, ssh://, git@host:repo, or a valid local path');
  }
  return trimmed;
}

export function validateGitArg(value, label = 'Git argument') {
  const trimmed = String(value || '').trim();
  if (!trimmed) throw new Error(`${label} is required`);
  if (/[\r\n\0]/.test(trimmed) || trimmed.startsWith('-')) {
    throw new Error(`Invalid ${label}`);
  }
  return trimmed;
}

export async function addRemote(repoPath, name, url) {
  return runGit(repoPath, ['remote', 'add', validateRemoteName(name), validateRemoteUrl(url)]);
}

export async function setRemoteUrl(repoPath, name, url) {
  return runGit(repoPath, ['remote', 'set-url', validateRemoteName(name), validateRemoteUrl(url)]);
}

export async function removeRemote(repoPath, name) {
  return runGit(repoPath, ['remote', 'remove', validateRemoteName(name)]);
}

export async function fetchRemote(repoPath, remote, prune = false, branch) {
  const safeRemote = validateRemoteName(remote);
  const args = ['fetch'];
  if (prune) args.push('--prune');
  args.push(safeRemote);
  if (branch && String(branch).trim() && !String(branch).trim().startsWith('-')) {
    args.push(String(branch).trim());
  }
  return runGit(repoPath, args);
}

export async function pullBranch(repoPath, remote, branch) {
  const safeRemote = validateRemoteName(remote);
  const safeBranch = String(branch || '').trim();
  if (!safeBranch || safeBranch.startsWith('-')) throw new Error('Branch name is required');
  return runGit(repoPath, ['pull', safeRemote, safeBranch]);
}

export async function pushBranch(repoPath, branch, setUpstream = false, remote = 'origin') {
  const safeRemote = validateRemoteName(remote);
  const safeBranch = String(branch || '').trim();
  if (!safeBranch || safeBranch.startsWith('-')) throw new Error('Branch name is required');
  const args = ['push'];
  if (setUpstream) args.push('-u');
  args.push(safeRemote, safeBranch);
  return runGit(repoPath, args);
}

export async function deleteRemoteTag(repoPath, name, remote = 'origin') {
  const safeName = validateGitArg(name, 'Tag name');
  return runGit(repoPath, ['push', validateRemoteName(remote), '--delete', `refs/tags/${safeName}`]);
}

export async function stashBranch(repoPath, name, ref) {
  const safeName = validateGitArg(name, 'Branch name');
  const safeRef = validateGitArg(ref, 'Stash ref');
  return runGit(repoPath, ['stash', 'branch', safeName, safeRef]);
}

export async function clearStashes(repoPath) {
  return runGit(repoPath, ['stash', 'clear']);
}

export async function getSubmodules(repoPath) {
  const cfgPath = path.join(repoPath, '.gitmodules');
  try {
    await fs.access(cfgPath);
  } catch {
    return [];
  }
  const byKey = new Map();
  try {
    const rawCfg = await runGit(repoPath, [
      'config',
      '--file',
      '.gitmodules',
      '--get-regexp',
      '^submodule\\..*\\.(path|url)$',
    ]);
    for (const line of rawCfg.split('\n').filter(Boolean)) {
      const spaceIdx = line.indexOf(' ');
      if (spaceIdx <= 0) continue;
      const fullKey = line.slice(0, spaceIdx);
      const val = line.slice(spaceIdx + 1).trim();
      const match = fullKey.match(/^submodule\.(.+)\.(path|url)$/);
      if (!match) continue;
      const [, name, prop] = match;
      const entry = byKey.get(name) ?? { name };
      if (prop === 'path') entry.path = val;
      if (prop === 'url') entry.url = val;
      byKey.set(name, entry);
    }
  } catch {
    return [];
  }

  const statusMap = new Map();
  try {
    const rawStatus = await runGit(repoPath, ['submodule', 'status']);
    for (const line of rawStatus.split('\n').filter(Boolean)) {
      const m = line.match(/^([+\-U ])([0-9a-f]{7,40})\s+(\S+)/i);
      if (!m) continue;
      const [, code, sha, smPath] = m;
      const status =
        code === '-'
          ? 'uninitialized'
          : code === '+'
          ? 'modified'
          : code === 'U'
          ? 'conflict'
          : 'clean';
      statusMap.set(smPath, { sha: sha.slice(0, 7), status });
    }
  } catch {
    // ignore uninitialized status
  }

  return Array.from(byKey.values())
    .filter((item) => Boolean(item.path))
    .map((item) => {
      const st = statusMap.get(item.path);
      return {
        name: item.name,
        path: item.path,
        sha: st?.sha || '-------',
        url: item.url,
        status: st?.status || 'clean',
      };
    });
}

export async function updateSubmodule(repoPath, smPath) {
  const args = ['submodule', 'update', '--init', '--recursive'];
  if (smPath && String(smPath).trim()) args.push('--', String(smPath).trim());
  return runGit(repoPath, args);
}

export async function syncSubmodule(repoPath, smPath) {
  const args = ['submodule', 'sync'];
  if (smPath && String(smPath).trim()) args.push('--', String(smPath).trim());
  return runGit(repoPath, args);
}

export async function getWorktrees(repoPath) {
  try {
    const raw = await runGit(repoPath, ['worktree', 'list', '--porcelain']);
    const blocks = raw.split(/\r?\n\r?\n/).map((b) => b.trim()).filter(Boolean);
    const items = [];
    for (let i = 0; i < blocks.length; i++) {
      const lines = blocks[i].split(/\r?\n/);
      let wtPath = '';
      let head = '';
      let branch = '';
      let isBare = false;
      let prunable = false;
      for (const ln of lines) {
        if (ln.startsWith('worktree ')) wtPath = ln.slice(9).trim();
        else if (ln.startsWith('HEAD ')) head = ln.slice(5).trim();
        else if (ln.startsWith('branch ')) {
          const ref = ln.slice(7).trim();
          branch = ref.startsWith('refs/heads/') ? ref.slice(11) : ref;
        } else if (ln === 'detached') branch = '(detached)';
        else if (ln === 'bare') isBare = true;
        else if (ln.startsWith('prunable')) prunable = true;
      }
      if (wtPath) {
        items.push({
          path: wtPath,
          head,
          branch: branch || (isBare ? '(bare)' : '(detached)'),
          isMain: i === 0,
          isBare,
          prunable,
        });
      }
    }
    return items;
  } catch {
    return [];
  }
}

export async function addWorktree(repoPath, targetPath, branch, createBranch = false) {
  const cleanPath = normalizeUserPath(targetPath);
  if (!cleanPath) throw new Error('Worktree path is required');
  const args = ['worktree', 'add'];
  if (createBranch && branch && branch.trim()) {
    args.push('-b', branch.trim(), cleanPath);
  } else {
    args.push(cleanPath);
    if (branch && branch.trim()) args.push(branch.trim());
  }
  return runGit(repoPath, args);
}

export async function removeWorktree(repoPath, targetPath, force = false) {
  const cleanPath = normalizeUserPath(targetPath);
  if (!cleanPath) throw new Error('Worktree path is required');
  const args = ['worktree', 'remove'];
  if (force) args.push('--force');
  args.push(cleanPath);
  return runGit(repoPath, args);
}

export async function initRepo(targetPath, initialBranch = 'main') {
  const clean = normalizeUserPath(targetPath);
  if (!clean) throw new Error('Target path is required');
  const branch = validateGitArg(initialBranch || 'main', 'Initial branch');
  await fs.mkdir(clean, { recursive: true });
  await runGit(clean, ['init', '-b', branch]);
  return clean;
}

export async function cloneRepo(url, targetPath) {
  const safeUrl = validateRemoteUrl(url);
  const clean = normalizeUserPath(targetPath);
  if (!clean) throw new Error('Target path is required');
  const parent = path.dirname(clean);
  await fs.mkdir(parent, { recursive: true });
  await execFileAsync('git', ['clone', '--', safeUrl, clean], {
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  return clean;
}

export async function discardFile(repoPath, filePath, isUntrackedHint) {
  const statusOut = await runGit(repoPath, ['status', '--porcelain=v1', '-z', '--', filePath]);
  if (isUntrackedHint || statusOut.startsWith('??')) {
    const abs = resolveRepoSafePath(repoPath, filePath);
    await fs.rm(abs, { force: true, recursive: true });
    return '';
  }
  return runGit(repoPath, ['checkout', '--', filePath]);
}

export async function discardAllUnstaged(repoPath) {
  const st = await getStatus(repoPath);
  const trackedPaths = [];
  for (const item of st.unstaged) {
    if (item.status === 'untracked') {
      const abs = resolveRepoSafePath(repoPath, item.path);
      await fs.rm(abs, { force: true, recursive: true });
    } else {
      trackedPaths.push(item.path);
    }
  }
  if (trackedPaths.length > 0) {
    await runGit(repoPath, ['checkout', '--', ...trackedPaths]);
  }
  return '';
}

const MAX_CONFLICT_BYTES = 2 * 1024 * 1024;

async function readTrimmedIfExists(filePath) {
  try {
    return (await fs.readFile(filePath, 'utf8')).trim();
  } catch {
    return '';
  }
}

export async function getActiveGitOperation(repoPath) {
  try {
    const rawPaths = await runGit(repoPath, [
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
      '--git-path',
      'BISECT_LOG',
      '--git-path',
      'MERGE_MSG',
    ]);
    const lines = rawPaths
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((rel) => path.resolve(repoPath, rel));

    const [
      mergeHeadPath,
      rebaseMergeDir,
      rebaseApplyDir,
      cherryPickHeadPath,
      revertHeadPath,
      bisectLogPath,
      mergeMsgPath,
    ] = lines;

    if (rebaseMergeDir && fsSync.existsSync(rebaseMergeDir)) {
      const [msgnum, end, headName] = await Promise.all([
        readTrimmedIfExists(path.join(rebaseMergeDir, 'msgnum')),
        readTrimmedIfExists(path.join(rebaseMergeDir, 'end')),
        readTrimmedIfExists(path.join(rebaseMergeDir, 'head-name')),
      ]);
      const step = msgnum ? Number.parseInt(msgnum, 10) : undefined;
      const total = end ? Number.parseInt(end, 10) : undefined;
      return {
        kind: 'rebase',
        label: 'Rebase in progress',
        step: Number.isFinite(step) ? step : undefined,
        total: Number.isFinite(total) ? total : undefined,
        incomingLabel: headName ? headName.replace(/^refs\/heads\//, '') : undefined,
      };
    }

    if (rebaseApplyDir && fsSync.existsSync(rebaseApplyDir)) {
      const [msgnum, end, headName] = await Promise.all([
        readTrimmedIfExists(path.join(rebaseApplyDir, 'next')),
        readTrimmedIfExists(path.join(rebaseApplyDir, 'last')),
        readTrimmedIfExists(path.join(rebaseApplyDir, 'head-name')),
      ]);
      const step = msgnum ? Number.parseInt(msgnum, 10) : undefined;
      const total = end ? Number.parseInt(end, 10) : undefined;
      return {
        kind: 'rebase',
        label: 'Rebase in progress',
        step: Number.isFinite(step) ? step : undefined,
        total: Number.isFinite(total) ? total : undefined,
        incomingLabel: headName ? headName.replace(/^refs\/heads\//, '') : undefined,
      };
    }

    if (mergeHeadPath && fsSync.existsSync(mergeHeadPath)) {
      const [sha, msg] = await Promise.all([
        readTrimmedIfExists(mergeHeadPath),
        mergeMsgPath ? readTrimmedIfExists(mergeMsgPath) : Promise.resolve(''),
      ]);
      const firstLine = msg.split(/\r?\n/)[0]?.trim();
      return {
        kind: 'merge',
        label: 'Merge in progress',
        incomingLabel: firstLine || (sha ? sha.slice(0, 7) : undefined),
      };
    }

    if (cherryPickHeadPath && fsSync.existsSync(cherryPickHeadPath)) {
      const sha = await readTrimmedIfExists(cherryPickHeadPath);
      return {
        kind: 'cherry-pick',
        label: 'Cherry-pick in progress',
        incomingLabel: sha ? sha.slice(0, 7) : undefined,
      };
    }

    if (revertHeadPath && fsSync.existsSync(revertHeadPath)) {
      const sha = await readTrimmedIfExists(revertHeadPath);
      return {
        kind: 'revert',
        label: 'Revert in progress',
        incomingLabel: sha ? sha.slice(0, 7) : undefined,
      };
    }

    if (bisectLogPath && fsSync.existsSync(bisectLogPath)) {
      return {
        kind: 'bisect',
        label: 'Bisect in progress',
      };
    }

    return null;
  } catch {
    return null;
  }
}

export async function runOperationAction(repoPath, kind, action) {
  if (kind === 'bisect') {
    if (action !== 'abort') {
      throw new Error('Only abort/reset is supported for bisect from the banner.');
    }
    return runGit(repoPath, ['bisect', 'reset']);
  }
  if (action === 'abort') {
    return runGit(repoPath, [kind, '--abort']);
  }
  if (action === 'skip') {
    if (kind === 'merge') {
      throw new Error('Merge does not support --skip.');
    }
    return runGit(repoPath, [kind, '--skip']);
  }
  // continue (override GIT_EDITOR so headless/sandbox environments never choke on GIT_EDITOR=false)
  const { stdout } = await execFileAsync('git', ['-c', 'safe.directory=*', '-c', 'core.editor=true', kind, '--continue'], {
    cwd: repoPath,
    maxBuffer: 20 * 1024 * 1024,
    windowsHide: true,
    env: {
      ...process.env,
      GIT_EDITOR: 'true',
      GIT_SEQUENCE_EDITOR: 'true',
      EDITOR: 'true',
    },
  });
  return stdout;
}

async function readGitStageText(repoPath, stage, filePath) {
  try {
    return await runGit(repoPath, ['show', `:${stage}:${filePath}`]);
  } catch {
    return null;
  }
}

export async function getConflictVersions(repoPath, filePath) {
  const abs = resolveRepoSafePath(repoPath, filePath);
  let xy = 'UU';
  try {
    const raw = await runGit(repoPath, [
      '--no-optional-locks',
      'status',
      '--porcelain=v1',
      '-z',
      '--',
      filePath,
    ]);
    const first = raw.split('\0').find(Boolean);
    if (first && first.length >= 2) xy = first.slice(0, 2);
  } catch {
    // keep default UU
  }

  const [base, ours, theirs] = await Promise.all([
    readGitStageText(repoPath, 1, filePath),
    readGitStageText(repoPath, 2, filePath),
    readGitStageText(repoPath, 3, filePath),
  ]);

  let workingExists = false;
  let workingText = '';
  let isBinary = false;
  try {
    const st = await fs.stat(abs);
    workingExists = st.isFile();
    if (workingExists) {
      if (st.size > MAX_CONFLICT_BYTES) {
        isBinary = true;
      } else {
        const buf = await fs.readFile(abs);
        if (buf.includes(0)) isBinary = true;
        else workingText = buf.toString('utf8');
      }
    }
  } catch {
    workingExists = false;
  }

  const lineEnding =
    /\r\n/.test(workingText) || /\r\n/.test(ours || '') || /\r\n/.test(theirs || '')
      ? '\r\n'
      : '\n';

  return {
    filePath,
    xy,
    isDeleteConflict: xy === 'DU' || xy === 'UD' || xy === 'DD',
    isBinary,
    lineEnding,
    base,
    ours,
    theirs,
    workingText,
    workingExists,
  };
}

export async function saveConflictResolution(repoPath, filePath, opts = {}) {
  const abs = resolveRepoSafePath(repoPath, filePath);
  if (opts.deleteFile) {
    await fs.rm(abs, { force: true, recursive: true });
    await runGit(repoPath, ['rm', '-f', '--ignore-unmatch', '--', filePath]);
    return null;
  }

  const existingStat = await fs.lstat(abs).catch(() => null);
  if (existingStat?.isDirectory()) {
    throw new Error(
      `Cannot write resolved text to "${filePath}" because a directory exists at that path. Use "Delete File" or resolve the directory conflict directly.`
    );
  }

  const eol = opts.lineEnding === '\r\n' ? '\r\n' : '\n';
  const normalized = String(opts.content ?? '').replace(/\r\n/g, '\n').replace(/\n/g, eol);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, normalized, 'utf8');

  if (opts.markResolved) {
    await runGit(repoPath, ['add', '--', filePath]);
  }
  return null;
}

function classifyReflogAction(gs) {
  const s = gs.toLowerCase();
  if (s.startsWith('commit (amend)')) return 'amend';
  if (s.startsWith('commit')) return 'commit';
  if (s.startsWith('reset:')) return 'reset';
  if (s.startsWith('checkout:')) return 'checkout';
  if (s.startsWith('rebase')) return 'rebase';
  if (s.startsWith('merge')) return 'merge';
  if (s.startsWith('pull')) return 'pull';
  if (s.startsWith('branch:')) return 'branch';
  return 'other';
}

export async function getReflog(repoPath, limit = 200) {
  const safeLimit = Math.max(1, Math.min(500, Math.round(limit)));
  let raw = '';
  try {
    raw = await runGit(repoPath, [
      'reflog',
      '-n',
      String(safeLimit),
      '--format=%x1e%H%x1f%h%x1f%gD%x1f%gs%x1f%an%x1f%aI%x1f%ar',
    ]);
  } catch {
    return [];
  }

  const entries = [];
  for (const rec of raw.split('\x1e')) {
    const trimmed = rec.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('\x1f');
    if (parts.length < 6) continue;
    const [sha, shortSha, selector, rawAction, author, authoredAt, relativeTime = ''] = parts;
    const colonIdx = rawAction.indexOf(':');
    const message = colonIdx >= 0 ? rawAction.slice(colonIdx + 1).trim() : rawAction.trim();
    entries.push({
      sha,
      shortSha,
      selector,
      rawAction,
      actionKind: classifyReflogAction(rawAction),
      message: message || rawAction,
      author,
      authoredAt,
      relativeTime,
    });
  }
  return entries;
}

function formatRelativeEpoch(epochSec) {
  if (!epochSec) return '';
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - epochSec);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 2592000) return `${Math.floor(diffSec / 86400)}d ago`;
  if (diffSec < 31536000) return `${Math.floor(diffSec / 2592000)}mo ago`;
  return `${Math.floor(diffSec / 31536000)}y ago`;
}

export async function getFileHistory(repoPath, filePath, limit = 150) {
  if (!filePath) return [];
  const safeLimit = Math.max(1, Math.min(300, Math.round(limit)));
  let raw = '';
  try {
    raw = await runGit(repoPath, [
      'log',
      '--follow',
      '-n',
      String(safeLimit),
      '--name-status',
      '--format=%x1e%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%ar%x1f%s',
      '--',
      filePath,
    ]);
  } catch {
    return [];
  }

  const entries = [];
  for (const rec of raw.split('\x1e')) {
    const trimmed = rec.trim();
    if (!trimmed) continue;
    const lines = trimmed.split(/\r?\n/).filter((l) => l.length > 0);
    if (lines.length === 0) continue;
    const meta = lines[0].split('\x1f');
    if (meta.length < 7) continue;
    const [sha, shortSha, authorName, authorEmail, authoredAt, relativeTime, subject] = meta;

    let status = 'M';
    let revPath = filePath;
    let previousPath;

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split('\t');
      if (cols.length >= 2) {
        status = cols[0].slice(0, 1);
        if ((status === 'R' || status === 'C') && cols.length >= 3) {
          previousPath = cols[1];
          revPath = cols[2];
        } else {
          revPath = cols[1];
        }
        break;
      }
    }

    entries.push({
      sha,
      shortSha,
      authorName,
      authorEmail,
      authoredAt,
      relativeTime,
      subject,
      status,
      filePath: revPath,
      previousPath,
    });
  }
  return entries;
}

export async function getFileAtRevision(repoPath, rev, filePath) {
  const { stdout } = await execFileAsync(
    'git',
    ['-c', 'safe.directory=*', 'show', `${rev}:${filePath}`],
    {
      cwd: repoPath,
      encoding: 'buffer',
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    }
  );
  const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
  if (buf.includes(0) || buf.length > 2 * 1024 * 1024) {
    return { content: '', isBinary: true };
  }
  return { content: buf.toString('utf8'), isBinary: false };
}

export async function restoreFileToWorktree(repoPath, rev, filePath) {
  const abs = resolveRepoSafePath(repoPath, filePath);
  const { stdout } = await execFileAsync(
    'git',
    ['-c', 'safe.directory=*', 'show', `${rev}:${filePath}`],
    {
      cwd: repoPath,
      encoding: 'buffer',
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
    }
  );
  const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, buf);
  return null;
}

export async function getFileBlame(repoPath, filePath, rev = 'HEAD') {
  if (!filePath) return [];
  const targetRev = String(rev || 'HEAD').trim() || 'HEAD';

  const preview = await getFileAtRevision(repoPath, targetRev, filePath);
  if (preview.isBinary) {
    throw new Error(`Cannot blame binary or oversized file: ${filePath}`);
  }

  const raw = await runGit(repoPath, [
    'blame',
    '--line-porcelain',
    targetRev,
    '--',
    filePath,
  ]);

  const shaCache = new Map();
  const entries = [];
  const lines = raw.split(/\r?\n/);
  let i = 0;

  while (i < lines.length) {
    const hdr = lines[i];
    if (!hdr) {
      i++;
      continue;
    }
    const hdrMatch = /^([0-9a-f]{40})\s+\d+\s+(\d+)/i.exec(hdr);
    if (!hdrMatch) {
      i++;
      continue;
    }
    const sha = hdrMatch[1];
    const lineNumber = Number.parseInt(hdrMatch[2], 10);
    i++;

    let meta = shaCache.get(sha) ?? {
      author: 'Unknown',
      authorMail: '',
      authorTime: 0,
      summary: '',
    };

    let content = '';
    while (i < lines.length) {
      const l = lines[i];
      if (l.startsWith('\t')) {
        content = l.slice(1);
        i++;
        break;
      }
      if (l.startsWith('author ')) meta.author = l.slice('author '.length).trim();
      else if (l.startsWith('author-mail ')) {
        meta.authorMail = l.slice('author-mail '.length).replace(/[<>]/g, '').trim();
      } else if (l.startsWith('author-time ')) {
        meta.authorTime = Number.parseInt(l.slice('author-time '.length).trim(), 10) || 0;
      } else if (l.startsWith('summary ')) {
        meta.summary = l.slice('summary '.length).trim();
      } else if (l.startsWith('previous ')) {
        const rest = l.slice('previous '.length).trim();
        const sp = rest.indexOf(' ');
        if (sp > 0) {
          meta.previousSha = rest.slice(0, sp).trim();
          meta.previousFilename = rest.slice(sp + 1).trim();
        }
      }
      i++;
    }

    shaCache.set(sha, meta);
    entries.push({
      lineNumber,
      sha,
      shortSha: sha.slice(0, 7),
      author: meta.author,
      authorMail: meta.authorMail,
      authorTime: meta.authorTime,
      relativeTime: formatRelativeEpoch(meta.authorTime),
      summary: meta.summary,
      previousSha: meta.previousSha,
      previousFilename: meta.previousFilename,
      content,
    });
  }

  return entries;
}

export async function compareRefs(repoPath, baseRef, targetRef, mode = 'three-dot') {
  const base = String(baseRef || '').trim();
  const target = String(targetRef || '').trim();
  if (!base || !target) throw new Error('Both base and target refs are required');

  let ahead = 0;
  let behind = 0;
  try {
    const countsRaw = (
      await runGit(repoPath, ['rev-list', '--left-right', '--count', `${base}...${target}`])
    ).trim();
    const parts = countsRaw.split(/\s+/);
    if (parts.length >= 2) {
      behind = Number.parseInt(parts[0], 10) || 0;
      ahead = Number.parseInt(parts[1], 10) || 0;
    }
  } catch {
    // ignore
  }

  const rangeExpr = mode === 'two-dot' ? `${base}..${target}` : `${base}...${target}`;
  const commits = [];
  try {
    const rawLog = await runGit(repoPath, [
      'log',
      '-n',
      '150',
      '--format=%x1e%H%x1f%h%x1f%s%x1f%an%x1f%aI%x1f%ar',
      rangeExpr,
    ]);
    for (const rec of rawLog.split('\x1e')) {
      const trimmed = rec.trim();
      if (!trimmed) continue;
      const [sha, shortSha, subject, authorName, authoredAt, relativeTime = ''] = trimmed.split('\x1f');
      if (!sha) continue;
      commits.push({ sha, shortSha, subject, authorName, authoredAt, relativeTime });
    }
  } catch {
    // ignore
  }

  const diffArgs = mode === 'two-dot' ? [base, target] : [`${base}...${target}`];
  const [nameStatusRaw, numstatRaw] = await Promise.all([
    runGit(repoPath, ['diff', '--name-status', '-z', ...diffArgs]).catch(() => ''),
    runGit(repoPath, ['diff', '--numstat', '-z', ...diffArgs]).catch(() => ''),
  ]);

  const statsMap = parseNumstatZ(numstatRaw);
  const files = [];
  let totalAdditions = 0;
  let totalDeletions = 0;

  const tokens = nameStatusRaw.split('\0');
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok) continue;
    const statusChar = tok.slice(0, 1);
    let filePath = tokens[++i] || '';
    let oldPath;
    if ((statusChar === 'R' || statusChar === 'C') && i + 1 < tokens.length) {
      oldPath = filePath;
      filePath = tokens[++i] || '';
    }
    if (!filePath) continue;
    const st = statsMap.get(filePath) ?? { additions: 0, deletions: 0, isBinary: false };
    totalAdditions += st.additions;
    totalDeletions += st.deletions;
    files.push({
      status: statusChar,
      path: filePath,
      oldPath,
      additions: st.additions,
      deletions: st.deletions,
      isBinary: st.isBinary,
    });
  }

  return {
    baseRef: base,
    targetRef: target,
    mode,
    ahead,
    behind,
    commits,
    files,
    totalAdditions,
    totalDeletions,
  };
}

export async function getCompareFileDiff(repoPath, baseRef, targetRef, filePath, mode = 'three-dot') {
  if (!filePath) return '';
  const diffArgs =
    mode === 'two-dot'
      ? ['diff', String(baseRef).trim(), String(targetRef).trim(), '--', filePath]
      : ['diff', `${String(baseRef).trim()}...${String(targetRef).trim()}`, '--', filePath];
  return runGit(repoPath, diffArgs);
}

export async function addGitignoreRule(repoPath, rule) {
  const cleanRule = String(rule || '').replace(/[\r\n\0]/g, '').trim();
  if (!cleanRule) throw new Error('Ignore rule cannot be empty');

  const ignorePath = resolveRepoSafePath(repoPath, '.gitignore');
  let existing = '';
  try {
    existing = await fs.readFile(ignorePath, 'utf8');
  } catch {
    existing = '';
  }

  const eol = /\r\n/.test(existing) ? '\r\n' : process.platform === 'win32' && !existing ? '\r\n' : '\n';
  const lines = existing ? existing.split(/\r?\n/) : [];
  if (lines.some((l) => l.trim() === cleanRule)) {
    return { added: false, rule: cleanRule };
  }

  const trimmedEnd = existing.replace(/[\r\n]+$/, '');
  const next = trimmedEnd ? `${trimmedEnd}${eol}${cleanRule}${eol}` : `${cleanRule}${eol}`;
  const tmpPath = `${ignorePath}.tmp-${Date.now()}`;
  await fs.writeFile(tmpPath, next, 'utf8');
  await fs.rename(tmpPath, ignorePath);
  return { added: true, rule: cleanRule };
}

export async function removeGitignoreRule(repoPath, rule) {
  const cleanRule = String(rule || '').replace(/[\r\n\0]/g, '').trim();
  if (!cleanRule) return { removed: false, rule: cleanRule };
  const ignorePath = resolveRepoSafePath(repoPath, '.gitignore');
  let existing = '';
  try {
    existing = await fs.readFile(ignorePath, 'utf8');
  } catch {
    return { removed: false, rule: cleanRule };
  }
  const eol = /\r\n/.test(existing) ? '\r\n' : '\n';
  const lines = existing.split(/\r?\n/);
  const filtered = lines.filter((l) => l.trim() !== cleanRule);
  if (filtered.length === lines.length) {
    return { removed: false, rule: cleanRule };
  }
  const next = filtered.join(eol);
  const tmpPath = `${ignorePath}.tmp-${Date.now()}`;
  await fs.writeFile(tmpPath, next, 'utf8');
  await fs.rename(tmpPath, ignorePath);
  return { removed: true, rule: cleanRule };
}

export async function getRepoIdentity(repoPath) {
  const readCfg = async (args) => {
    try {
      return (await runGit(repoPath, args)).trim();
    } catch {
      return '';
    }
  };
  const [localName, localEmail, effectiveName, effectiveEmail] = await Promise.all([
    readCfg(['config', '--local', '--get', 'user.name']),
    readCfg(['config', '--local', '--get', 'user.email']),
    readCfg(['config', '--get', 'user.name']),
    readCfg(['config', '--get', 'user.email']),
  ]);
  return { localName, localEmail, effectiveName, effectiveEmail };
}

export async function setRepoLocalIdentity(repoPath, userName, userEmail) {
  const name = String(userName || '').replace(/[\r\n\0]/g, '').trim();
  const email = String(userEmail || '').replace(/[\r\n\0]/g, '').trim();
  if (!name || !email) {
    throw new Error('Both Git user.name and user.email are required');
  }
  await runGit(repoPath, ['config', '--local', 'user.name', name]);
  await runGit(repoPath, ['config', '--local', 'user.email', email]);
  return null;
}
