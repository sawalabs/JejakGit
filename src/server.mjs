import http from 'node:http';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as git from './gitService.mjs';
import * as rebaseRunner from './rebaseRunner.mjs';
import * as externalTools from './externalTools.mjs';
import * as gitHostClient from './gitHostClient.mjs';
import * as updater from './updater.mjs';
import * as apiModelClient from './apiModelClient.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const PUBLIC_DIR = path.resolve(__dirname, '../public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

const IGNORED_SSE_DIRS = [
  `${path.sep}.git${path.sep}`,
  `${path.sep}node_modules${path.sep}`,
  `${path.sep}.gradle${path.sep}`,
  `${path.sep}build${path.sep}`,
  `${path.sep}dist${path.sep}`,
  `${path.sep}dist-electron${path.sep}`,
  `${path.sep}release${path.sep}`,
  `${path.sep}.idea${path.sep}`,
  `${path.sep}.next${path.sep}`,
  `${path.sep}.turbo${path.sep}`,
  `${path.sep}.cache${path.sep}`,
  `${path.sep}.dart_tool${path.sep}`,
  `${path.sep}.pub-cache${path.sep}`,
  `${path.sep}.venv${path.sep}`,
  `${path.sep}venv${path.sep}`,
  `${path.sep}__pycache__${path.sep}`,
  `${path.sep}target${path.sep}`,
  `${path.sep}coverage${path.sep}`,
  `${path.sep}out${path.sep}`,
];

const RELEVANT_SSE_GIT_FILES = new Set([
  'index',
  'HEAD',
  'MERGE_HEAD',
  'REBASE_HEAD',
  'CHERRY_PICK_HEAD',
  'ORIG_HEAD',
  'FETCH_HEAD',
  'packed-refs',
  'refs',
]);

function isIgnoredSseWatchPath(rawFilename) {
  if (!rawFilename) return false;
  const rel = String(rawFilename).replace(/\//g, path.sep);
  if (rel === '.git' || rel.startsWith(`.git${path.sep}`)) return true;
  const wrapped = `${path.sep}${rel}${path.sep}`;
  if (IGNORED_SSE_DIRS.some((seg) => wrapped.includes(seg))) return true;
  return rel.endsWith('.lock') || rel.endsWith('.tmp') || rel.endsWith('~');
}

export function createAppServer(initialRepoPath = process.cwd()) {
  let defaultRepo = initialRepoPath;
  const sseWatchers = new Map();

  const stopSseRepoWatcher = (key) => {
    const entry = sseWatchers.get(key);
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    if (entry.keepalive) clearInterval(entry.keepalive);
    try {
      entry.gitWatcher?.close();
    } catch {
      // ignore
    }
    try {
      entry.worktreeWatcher?.close();
    } catch {
      // ignore
    }
    for (const client of entry.clients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    entry.clients.clear();
    sseWatchers.delete(key);
  };

  const subscribeSseRepo = (root, res) => {
    const key = path.normalize(root).toLowerCase();
    let entry = sseWatchers.get(key);
    if (!entry) {
      entry = {
        root,
        clients: new Set(),
        gitWatcher: undefined,
        worktreeWatcher: undefined,
        timer: null,
        pendingReason: 'worktree',
        watching: false,
        keepalive: null,
      };

      const scheduleBroadcast = (reason) => {
        if (!sseWatchers.has(key)) return;
        if (reason === 'git') entry.pendingReason = 'git';
        if (entry.timer) clearTimeout(entry.timer);
        entry.timer = setTimeout(() => {
          const emitReason = entry.pendingReason;
          entry.pendingReason = 'worktree';
          const payload = `event: repoChanged\ndata: ${JSON.stringify({
            repoPath: root,
            reason: emitReason,
          })}\n\n`;
          for (const client of entry.clients) {
            try {
              client.write(payload);
            } catch {
              // ignore broken client write
            }
          }
        }, 420);
      };

      try {
        entry.gitWatcher = fsSync.watch(
          path.join(root, '.git'),
          { recursive: false },
          (_ev, filename) => {
            const name = filename ? String(filename).replace(/\\/g, '/') : '';
            if (!name) {
              scheduleBroadcast('git');
              return;
            }
            if (name.endsWith('.lock') || name === 'objects' || name.startsWith('logs')) return;
            const topSegment = name.split('/')[0];
            if (!RELEVANT_SSE_GIT_FILES.has(topSegment)) return;
            scheduleBroadcast('git');
          }
        );
        entry.gitWatcher.on('error', () => {
          try {
            entry.gitWatcher?.close();
          } catch {
            // ignore
          }
          entry.gitWatcher = undefined;
        });
      } catch {
        // ignore .git watch failure
      }

      try {
        const supportsRecursive = process.platform === 'win32' || process.platform === 'darwin';
        entry.worktreeWatcher = fsSync.watch(
          root,
          { recursive: supportsRecursive },
          (_ev, filename) => {
            if (isIgnoredSseWatchPath(filename)) return;
            scheduleBroadcast('worktree');
          }
        );
        entry.worktreeWatcher.on('error', () => {
          entry.watching = false;
          try {
            entry.worktreeWatcher?.close();
          } catch {
            // ignore
          }
          entry.worktreeWatcher = undefined;
        });
        entry.watching = true;
      } catch {
        entry.watching = false;
      }

      entry.keepalive = setInterval(() => {
        for (const client of entry.clients) {
          try {
            client.write(': keepalive\n\n');
          } catch {
            // ignore
          }
        }
      }, 25000);
      entry.keepalive.unref?.();

      sseWatchers.set(key, entry);
    }

    entry.clients.add(res);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write(
      `event: ready\ndata: ${JSON.stringify({
        watching: Boolean(entry.watching),
        fallbackPolling: !entry.watching,
      })}\n\n`
    );

    return () => {
      entry.clients.delete(res);
      if (entry.clients.size === 0) {
        stopSseRepoWatcher(key);
      }
    };
  };

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;

      if (pathname.startsWith('/api/')) {
        const repoParam = url.searchParams.get('repo') || defaultRepo;

        if (pathname === '/api/health' && req.method === 'GET') {
          const check = await git.validateRepo(defaultRepo);
          return sendJson(res, 200, {
            ok: true,
            defaultRepo,
            isValidRepo: check.valid,
          });
        }

        if (pathname === '/api/fs/list' && req.method === 'GET') {
          const dirParam = url.searchParams.get('dir') || defaultRepo;
          try {
            const listing = await git.listDirectory(dirParam);
            return sendJson(res, 200, listing);
          } catch {
            const listing = await git.listDirectory('');
            return sendJson(res, 200, listing);
          }
        }

        if (pathname === '/api/fs/browse' && req.method === 'POST') {
          const selected = await git.pickNativeFolder();
          return sendJson(res, 200, { path: selected });
        }

        if (pathname === '/api/repo/open' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.path || !String(body.path).trim()) {
            return sendJson(res, 400, { error: 'Repository path is required' });
          }
          const check = await git.validateRepo(body.path);
          if (!check.valid) {
            return sendJson(res, 400, { error: check.error });
          }
          defaultRepo = check.root;
          return sendJson(res, 200, { root: check.root });
        }

        if (pathname === '/api/repo/init' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.path) return sendJson(res, 400, { error: 'Path is required' });
          const root = await git.initRepo(body.path, body.branch || 'main');
          defaultRepo = root;
          return sendJson(res, 200, { root });
        }

        if (pathname === '/api/repo/clone' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.url || !body.path) return sendJson(res, 400, { error: 'URL and target path are required' });
          const root = await git.cloneRepo(body.url, body.path);
          defaultRepo = root;
          return sendJson(res, 200, { root });
        }

        if (pathname === '/api/workspace/scan' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.rootDir) return sendJson(res, 400, { error: 'rootDir is required' });
          const repos = await git.scanWorkspaceRepos(body.rootDir, body.maxDepth ?? 2);
          return sendJson(res, 200, { repos });
        }

        if (pathname === '/api/events' && req.method === 'GET') {
          const check = await git.validateRepo(repoParam);
          if (!check.valid || !check.root) {
            return sendJson(res, 400, { error: check.error || 'Not a valid git repository' });
          }
          const unsubscribe = subscribeSseRepo(check.root, res);
          req.on('close', unsubscribe);
          res.on('close', unsubscribe);
          return;
        }

        if (pathname === '/api/status' && req.method === 'GET') {
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const status = await git.getStatus(check.root);
          return sendJson(res, 200, status);
        }

        if (pathname === '/api/ignored' && req.method === 'GET') {
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const files = await git.getIgnoredFiles(check.root);
          return sendJson(res, 200, { files });
        }

        if (pathname === '/api/repo/summary' && req.method === 'GET') {
          const check = await git.validateRepo(repoParam);
          if (!check.valid) {
            return sendJson(res, 400, { error: check.error, repo: repoParam });
          }
          const summary = await git.getRepoSummary(check.root);
          return sendJson(res, 200, summary);
        }

        if (pathname === '/api/repo/state' && req.method === 'GET') {
          const check = await git.validateRepo(repoParam);
          if (!check.valid) {
            return sendJson(res, 400, { error: check.error, repo: repoParam });
          }
          const limit = Number(url.searchParams.get('limit')) || 150;
          const [status, refs, graph, remotes, submodules] = await Promise.all([
            git.getStatus(check.root),
            git.getRefs(check.root),
            git.getCommitGraph(check.root, limit),
            git.getRemotes(check.root),
            git.getSubmodules(check.root),
          ]);
          return sendJson(res, 200, {
            repo: check.root,
            name: path.basename(check.root),
            status,
            refs,
            graph,
            remotes,
            submodules,
          });
        }

        if (pathname === '/api/commit' && req.method === 'GET') {
          const sha = url.searchParams.get('sha');
          if (!sha) return sendJson(res, 400, { error: 'Missing sha parameter' });
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const details = await git.getCommitDetails(check.root, sha);
          return sendJson(res, 200, details);
        }

        if (pathname === '/api/diff' && req.method === 'GET') {
          const filePath = url.searchParams.get('file');
          if (!filePath) return sendJson(res, 400, { error: 'Missing file parameter' });
          const sha = url.searchParams.get('sha') || undefined;
          const staged = url.searchParams.get('staged') === 'true';
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const diff = await git.getFileDiff(check.root, { sha, filePath, staged });
          return sendJson(res, 200, { diff });
        }

        if (pathname === '/api/stage' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.stageFiles(check.root, body.files || []);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/unstage' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.unstageFiles(check.root, body.files || []);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/discard' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.file) return sendJson(res, 400, { error: 'Missing file' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.discardFile(check.root, body.file, body.isUntracked);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/discard-all' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.discardAllUnstaged(check.root);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/commit' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.summary || !body.summary.trim()) {
            return sendJson(res, 400, { error: 'Commit summary is required' });
          }
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const opts =
            body.options && typeof body.options === 'object'
              ? body.options
              : Boolean(body.amend);
          await git.createCommit(check.root, body.summary.trim(), body.description || '', opts);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/commit/context' && req.method === 'GET') {
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const ctx = await git.getCommitGenerationContext(check.root);
          return sendJson(res, 200, ctx);
        }

        if (pathname === '/api/commit/patch' && req.method === 'GET') {
          const sha = url.searchParams.get('sha');
          if (!sha) return sendJson(res, 400, { error: 'Missing sha parameter' });
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const patch = await git.getCommitPatch(check.root, sha);
          return sendJson(res, 200, { patch });
        }

        if (pathname === '/api/branch' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.name || !body.name.trim()) {
            return sendJson(res, 400, { error: 'Branch name is required' });
          }
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.createBranch(
            check.root,
            body.name.trim(),
            body.startPoint || 'HEAD',
            body.checkout !== false
          );
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/branch/delete-remote' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.ref) return sendJson(res, 400, { error: 'Remote branch ref is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.deleteRemoteBranch(check.root, body.ref);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/branch/delete' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.name) return sendJson(res, 400, { error: 'Branch name is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.deleteBranch(check.root, body.name, Boolean(body.force));
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/branch/rename' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.oldName || !body.newName) return sendJson(res, 400, { error: 'Old and new branch names are required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.renameBranch(check.root, body.oldName, body.newName);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/checkout' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.ref) return sendJson(res, 400, { error: 'Missing ref' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          if (body.isRemote) {
            await git.checkoutRemoteBranch(check.root, body.ref);
          } else {
            await git.checkoutRef(check.root, body.ref);
          }
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/tag' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.name) return sendJson(res, 400, { error: 'Tag name is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.createTag(check.root, body.name, body.target || 'HEAD', body.message || '');
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/tag/delete' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.name) return sendJson(res, 400, { error: 'Tag name is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.deleteTag(check.root, body.name);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/tag/push' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.name) return sendJson(res, 400, { error: 'Tag name is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.pushTag(check.root, body.name, body.remote || 'origin');
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/rebase' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.ref) return sendJson(res, 400, { error: 'Target ref is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const output = await git.rebaseBranch(check.root, body.ref);
          return sendJson(res, 200, { ok: true, output });
        }

        if (pathname === '/api/stash/apply' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.ref) return sendJson(res, 400, { error: 'Stash ref is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.applyStash(check.root, body.ref, Boolean(body.pop));
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/stash/show' && req.method === 'GET') {
          const ref = url.searchParams.get('ref') || 'stash@{0}';
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const diff = await git.showStash(check.root, ref);
          return sendJson(res, 200, { diff });
        }

        if (pathname === '/api/stash/apply-patch' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.patch) return sendJson(res, 400, { error: 'Patch is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.applyStashPatch(check.root, body.patch);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/diff/apply-hunk' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.patch) return sendJson(res, 400, { error: 'Patch is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.applyPatchHunk(check.root, body.patch, body.action || 'stage');
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/stash/drop' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.ref) return sendJson(res, 400, { error: 'Stash ref is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.dropStash(check.root, body.ref);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/merge' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.ref) return sendJson(res, 400, { error: 'Target ref is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const output = await git.mergeBranch(check.root, body.ref);
          return sendJson(res, 200, { ok: true, output });
        }

        if (pathname === '/api/cherry-pick' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.sha) return sendJson(res, 400, { error: 'SHA is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.cherryPickCommit(check.root, body.sha);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/revert' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.sha) return sendJson(res, 400, { error: 'SHA is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.revertCommit(check.root, body.sha);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/reset' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.sha) return sendJson(res, 400, { error: 'SHA is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.resetToCommit(check.root, body.sha, body.mode || 'mixed');
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/git/check-undo' && req.method === 'GET') {
          const check = await git.validateRepo(url.searchParams.get('repo') || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const result = await git.checkUndoCommit(check.root);
          return sendJson(res, 200, result);
        }

        if (pathname === '/api/conflict/resolve' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.file) return sendJson(res, 400, { error: 'File is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.resolveConflict(check.root, body.file, body.strategy);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/conflict/versions' && req.method === 'GET') {
          const filePath = url.searchParams.get('file');
          if (!filePath) return sendJson(res, 400, { error: 'File is required' });
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const versions = await git.getConflictVersions(check.root, filePath);
          return sendJson(res, 200, versions);
        }

        if (pathname === '/api/conflict/save' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.file) return sendJson(res, 400, { error: 'File is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.saveConflictResolution(check.root, body.file, body.opts || {});
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/operation/action' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.kind || !body.action) {
            return sendJson(res, 400, { error: 'Operation kind and action are required' });
          }
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const output = await git.runOperationAction(check.root, body.kind, body.action);
          return sendJson(res, 200, { ok: true, output });
        }

        if (pathname === '/api/reflog' && req.method === 'GET') {
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const limit = Number(url.searchParams.get('limit')) || 200;
          const entries = await git.getReflog(check.root, limit);
          return sendJson(res, 200, { entries });
        }

        if (pathname === '/api/file/history' && req.method === 'GET') {
          const filePath = url.searchParams.get('file');
          if (!filePath) return sendJson(res, 400, { error: 'File path is required' });
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const limit = Number(url.searchParams.get('limit')) || 150;
          const entries = await git.getFileHistory(check.root, filePath, limit);
          return sendJson(res, 200, { entries });
        }

        if (pathname === '/api/file/show' && req.method === 'GET') {
          const filePath = url.searchParams.get('file');
          const rev = url.searchParams.get('rev') || 'HEAD';
          if (!filePath) return sendJson(res, 400, { error: 'File path is required' });
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const result = await git.getFileAtRevision(check.root, rev, filePath);
          return sendJson(res, 200, result);
        }

        if (pathname === '/api/file/restore' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.file || !body.rev) {
            return sendJson(res, 400, { error: 'File and revision are required' });
          }
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.restoreFileToWorktree(check.root, body.rev, body.file);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/file/blame' && req.method === 'GET') {
          const filePath = url.searchParams.get('file');
          const rev = url.searchParams.get('rev') || 'HEAD';
          if (!filePath) return sendJson(res, 400, { error: 'File path is required' });
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const entries = await git.getFileBlame(check.root, filePath, rev);
          return sendJson(res, 200, { entries });
        }

        if (pathname === '/api/compare' && req.method === 'GET') {
          const baseRef = url.searchParams.get('base');
          const targetRef = url.searchParams.get('target');
          const mode = url.searchParams.get('mode') === 'two-dot' ? 'two-dot' : 'three-dot';
          if (!baseRef || !targetRef) {
            return sendJson(res, 400, { error: 'Base and target refs are required' });
          }
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const summary = await git.compareRefs(check.root, baseRef, targetRef, mode);
          return sendJson(res, 200, summary);
        }

        if (pathname === '/api/compare/diff' && req.method === 'GET') {
          const baseRef = url.searchParams.get('base');
          const targetRef = url.searchParams.get('target');
          const filePath = url.searchParams.get('file');
          const mode = url.searchParams.get('mode') === 'two-dot' ? 'two-dot' : 'three-dot';
          if (!baseRef || !targetRef || !filePath) {
            return sendJson(res, 400, { error: 'Base, target, and file are required' });
          }
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const diff = await git.getCompareFileDiff(check.root, baseRef, targetRef, filePath, mode);
          return sendJson(res, 200, { diff });
        }

        if (pathname === '/api/rebase/prepare' && req.method === 'GET') {
          const baseSha = url.searchParams.get('base');
          if (!baseSha) return sendJson(res, 400, { error: 'Base commit SHA is required' });
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const preflight = await rebaseRunner.prepareInteractiveRebase(check.root, baseSha);
          return sendJson(res, 200, preflight);
        }

        if (pathname === '/api/rebase/execute' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.baseSha || !Array.isArray(body.plan)) {
            return sendJson(res, 400, { error: 'baseSha and plan are required' });
          }
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const result = await rebaseRunner.executeInteractiveRebase(check.root, body.baseSha, body.plan);
          return sendJson(res, 200, { ok: true, ...result });
        }

        if (pathname === '/api/git/commit-remotes' && req.method === 'GET') {
          const commitHash = url.searchParams.get('commitHash') || '';
          if (!commitHash) return sendJson(res, 400, { error: 'commitHash is required' });
          const check = await git.validateRepo(url.searchParams.get('repo') || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const result = await rebaseRunner.getCommitRemotes(check.root, commitHash);
          return sendJson(res, 200, result);
        }

        if (pathname === '/api/git/reword' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.commitHash || !body.newMessage) {
            return sendJson(res, 400, { error: 'commitHash and newMessage are required' });
          }
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const result = await rebaseRunner.rewordCommit(check.root, {
            commitHash: body.commitHash,
            newMessage: body.newMessage,
            preserveMerges: body.preserveMerges,
            createBackupRef: body.createBackupRef,
          });
          return sendJson(res, 200, { ok: true, ...result });
        }

        if (pathname === '/api/git/restore-backup' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.backupRef) return sendJson(res, 400, { error: 'backupRef is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const result = await rebaseRunner.restoreBackupRef(check.root, body.backupRef, Boolean(body.deleteAfter));
          return sendJson(res, 200, { ok: true, ...result });
        }

        if (pathname === '/api/git/delete-backup' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.backupRef) return sendJson(res, 400, { error: 'backupRef is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await rebaseRunner.deleteBackupRef(check.root, body.backupRef);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/gitignore/add' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.pattern) return sendJson(res, 400, { error: 'pattern is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const result = await git.addGitignoreRule(check.root, body.pattern);
          return sendJson(res, 200, result);
        }

        if (pathname === '/api/gitignore/remove' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.pattern) return sendJson(res, 400, { error: 'pattern is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const result = await git.removeGitignoreRule(check.root, body.pattern);
          return sendJson(res, 200, result);
        }

        if (pathname === '/api/repo/identity' && req.method === 'GET') {
          const check = await git.validateRepo(repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const result = await git.getRepoIdentity(check.root);
          return sendJson(res, 200, result);
        }

        if (pathname === '/api/repo/identity' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.name || !body.email) return sendJson(res, 400, { error: 'name and email are required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const result = await git.setRepoLocalIdentity(check.root, body.name, body.email);
          return sendJson(res, 200, result);
        }

        if (pathname === '/api/tools/detect' && req.method === 'GET') {
          const overridesParam = url.searchParams.get('overrides');
          let overrides = {};
          if (overridesParam) {
            try {
              overrides = JSON.parse(overridesParam);
            } catch {
              overrides = {};
            }
          }
          const tools = await externalTools.detectExternalTools(overrides);
          return sendJson(res, 200, { tools });
        }

        if (pathname === '/api/tools/open' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.toolId || !body.targetPath) {
            return sendJson(res, 400, { error: 'toolId and targetPath are required' });
          }
          const result = await externalTools.openExternalTool(body.toolId, body.targetPath, body.overrides || {});
          return sendJson(res, 200, result);
        }

        if (pathname === '/api/host/test' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.account) return sendJson(res, 400, { error: 'account is required' });
          const token = body.plainToken || (body.account.encryptedToken?.startsWith('b64:') ? Buffer.from(body.account.encryptedToken.slice(4), 'base64').toString('utf8') : body.account.encryptedToken || '');
          const result = await gitHostClient.testHostConnection(body.account, token);
          return sendJson(res, 200, result);
        }

        if (pathname === '/api/host/prs' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = await gitHostClient.fetchPullRequestsAndChecks(
            body.remoteUrl || '',
            Array.isArray(body.accounts) ? body.accounts : [],
            (enc) => (enc && enc.startsWith('b64:') ? Buffer.from(enc.slice(4), 'base64').toString('utf8') : enc || '')
          );
          return sendJson(res, 200, result);
        }

        if (pathname === '/api/host/auto-connect' && req.method === 'POST') {
          const detected = await gitHostClient.detectHostCredentials();
          const accounts = detected.map((d) => {
            const tok = d.token.trim();
            const preview =
              tok.length <= 8 ? '•'.repeat(tok.length) : `${tok.slice(0, 4)}...${tok.slice(-4)}`;
            return {
              id: `${d.provider}-${d.username.toLowerCase()}`,
              provider: d.provider,
              name: d.name,
              baseUrl: d.baseUrl,
              encryptedToken: `b64:${Buffer.from(tok, 'utf8').toString('base64')}`,
              tokenPreview: preview,
              username: d.username,
              lastStatus: 'ok',
              lastError: null,
            };
          });
          return sendJson(res, 200, { accounts });
        }

        if (pathname === '/api/host/repos' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const repos = await gitHostClient.listHostRepos(
            Array.isArray(body.accounts) ? body.accounts : [],
            (enc) => (enc && enc.startsWith('b64:') ? Buffer.from(enc.slice(4), 'base64').toString('utf8') : enc || '')
          );
          return sendJson(res, 200, { repos });
        }

        if (pathname === '/api/host/create-pr' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const pr = await gitHostClient.createHostPullRequest(
            body.remoteUrl || '',
            Array.isArray(body.accounts) ? body.accounts : [],
            (enc) => (enc && enc.startsWith('b64:') ? Buffer.from(enc.slice(4), 'base64').toString('utf8') : enc || ''),
            body.input || {}
          );
          return sendJson(res, 200, { ok: true, pr });
        }

        if (pathname === '/api/updater/check' && req.method === 'GET') {
          const feedUrl = url.searchParams.get('feedUrl') || '';
          const pkgRaw = await fs.readFile(path.resolve(__dirname, '../package.json'), 'utf8');
          const pkg = JSON.parse(pkgRaw);
          const result = await updater.checkForUpdates(pkg.version || '0.1.0-alpha.1', feedUrl);
          return sendJson(res, 200, result);
        }

        if (pathname === '/api/ssh/keys' && req.method === 'GET') {
          const sshDir = path.join(os.homedir(), '.ssh');
          try {
            const entries = await fs.readdir(sshDir, { withFileTypes: true });
            const ignored = new Set(['known_hosts', 'known_hosts.old', 'config', 'authorized_keys', '.ds_store']);
            const keys = entries
              .filter((e) => e.isFile())
              .filter((e) => {
                const lower = e.name.toLowerCase();
                return !lower.endsWith('.pub') && !lower.endsWith('.ppk') && !ignored.has(lower);
              })
              .map((e) => ({ name: e.name, path: path.join(sshDir, e.name) }))
              .sort((a, b) => a.name.localeCompare(b.name));
            return sendJson(res, 200, { keys });
          } catch {
            return sendJson(res, 200, { keys: [] });
          }
        }

        if (pathname === '/api/remote/add' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.name || !body.url) return sendJson(res, 400, { error: 'Remote name and URL are required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.addRemote(check.root, body.name, body.url);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/remote/set-url' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.name || !body.url) return sendJson(res, 400, { error: 'Remote name and URL are required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.setRemoteUrl(check.root, body.name, body.url);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/remote/remove' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.name) return sendJson(res, 400, { error: 'Remote name is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.removeRemote(check.root, body.name);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/remote/fetch' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.remote) return sendJson(res, 400, { error: 'Remote name is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const output = await git.fetchRemote(check.root, body.remote, Boolean(body.prune), body.branch);
          return sendJson(res, 200, { ok: true, output });
        }

        if (pathname === '/api/branch/pull' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.remote || !body.branch) return sendJson(res, 400, { error: 'Remote and branch are required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const output = await git.pullBranch(check.root, body.remote, body.branch);
          return sendJson(res, 200, { ok: true, output });
        }

        if (pathname === '/api/branch/push' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.branch) return sendJson(res, 400, { error: 'Branch name is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const output = await git.pushBranch(check.root, body.branch, Boolean(body.setUpstream), body.remote || 'origin');
          return sendJson(res, 200, { ok: true, output });
        }

        if (pathname === '/api/tag/delete-remote' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.name) return sendJson(res, 400, { error: 'Tag name is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.deleteRemoteTag(check.root, body.name, body.remote || 'origin');
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/stash/branch' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.name || !body.ref) return sendJson(res, 400, { error: 'Branch name and stash ref are required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.stashBranch(check.root, body.name, body.ref);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/stash/clear' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          await git.clearStashes(check.root);
          return sendJson(res, 200, { ok: true });
        }

        if (pathname === '/api/submodule/update' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const output = await git.updateSubmodule(check.root, body.path);
          return sendJson(res, 200, { ok: true, output });
        }

        if (pathname === '/api/submodule/sync' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const output = await git.syncSubmodule(check.root, body.path);
          return sendJson(res, 200, { ok: true, output });
        }

        if (pathname === '/api/worktrees' && req.method === 'GET') {
          const check = await git.validateRepo(url.searchParams.get('repo') || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const worktrees = await git.getWorktrees(check.root);
          return sendJson(res, 200, { worktrees });
        }

        if (pathname === '/api/worktrees/add' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.targetPath) return sendJson(res, 400, { error: 'targetPath is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const output = await git.addWorktree(
            check.root,
            body.targetPath,
            body.branch || '',
            Boolean(body.createBranch)
          );
          return sendJson(res, 200, { ok: true, output });
        }

        if (pathname === '/api/worktrees/remove' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (!body.targetPath) return sendJson(res, 400, { error: 'targetPath is required' });
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const output = await git.removeWorktree(check.root, body.targetPath, Boolean(body.force));
          return sendJson(res, 200, { ok: true, output });
        }

        if (pathname === '/api/ai/test' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = await apiModelClient.testApiModelConnection(body?.config || {});
          return sendJson(res, 200, { ok: true, ...result });
        }

        if (pathname === '/api/ai/generate' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = await apiModelClient.generateCommitWithApiModel(
            body?.config || {},
            body?.payload || {}
          );
          return sendJson(res, 200, { ok: true, ...result });
        }

        if (pathname === '/api/git/action' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const check = await git.validateRepo(body.repo || repoParam);
          if (!check.valid) return sendJson(res, 400, { error: check.error });
          const stashArgs = ['stash', 'push'];
          if (body.includeUntracked) stashArgs.push('-u');
          stashArgs.push('-m', body.message || 'WIP from JejakGit');

          const allowed = {
            fetch: ['fetch', '--all', '--prune'],
            'fetch-origin': ['fetch', 'origin'],
            'fetch-all': ['fetch', '--all'],
            'fetch-prune': ['fetch', '--all', '--prune'],
            'fetch-tags': ['fetch', '--tags'],
            pull: ['pull'],
            'pull-rebase': ['pull', '--rebase'],
            'pull-ff': ['pull', '--ff-only'],
            push: ['push'],
            'push-upstream': ['push', '-u', 'origin', 'HEAD'],
            'push-tags': ['push', '--tags'],
            'push-force-lease': ['push', '--force-with-lease'],
            stash: stashArgs,
            pop: ['stash', 'pop'],
          };
          const args = allowed[body.action];
          if (!args) return sendJson(res, 400, { error: `Unsupported action: ${body.action}` });
          const started = Date.now();
          const output = await git.runGit(check.root, args);
          return sendJson(res, 200, {
            ok: true,
            command: `git ${args.join(' ')}`,
            output,
            durationMs: Date.now() - started,
          });
        }

        return sendJson(res, 404, { error: 'Not found' });
      }

      // Static file serving (prefer Vite dist/ build when available, fallback to public/)
      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      let fullPath = path.resolve(DIST_DIR, relPath);
      if (!fullPath.startsWith(DIST_DIR)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      let content;
      try {
        content = await fs.readFile(fullPath);
      } catch {
        fullPath = path.resolve(PUBLIC_DIR, relPath);
        if (!fullPath.startsWith(PUBLIC_DIR)) {
          res.writeHead(403);
          return res.end('Forbidden');
        }
        content = await fs.readFile(fullPath);
      }
      const ext = path.extname(fullPath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(content);
    } catch (err) {
      sendJson(res, 500, { error: err.message || 'Internal server error' });
    }
  });

  server.on('close', () => {
    for (const key of Array.from(sseWatchers.keys())) {
      stopSseRepoWatcher(key);
    }
  });

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 4173;
  const repoArgIdx = process.argv.indexOf('--repo');
  const initialRepo =
    repoArgIdx !== -1 && process.argv[repoArgIdx + 1]
      ? path.resolve(process.argv[repoArgIdx + 1])
      : process.env.REPO_PATH || process.cwd();

  const server = createAppServer(initialRepo);
  server.listen(port, '127.0.0.1', () => {
    console.log(`JejakGit GUI running at http://127.0.0.1:${port}`);
  });
}
