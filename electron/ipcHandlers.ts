import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, clipboard, dialog, ipcMain, Notification, safeStorage, shell } from 'electron';
import { pathToFileURL } from 'node:url';
import * as git from './gitService';
import * as rebaseRunner from './rebaseRunner';
import * as externalTools from './externalTools';
import * as gitHostClient from './gitHostClient';
import * as updater from './updater';
import * as apiModelClient from './apiModelClient';
import * as mcpClient from './mcpCommitClient';
import { TerminalManager, listAvailableShells } from './terminalManager';
import type { DiskStateStore } from './store';
import type {
  ApiModelConfig,
  CommitOptions,
  CompareMode,
  ExternalToolId,
  GitHostAccount,
  GitOperationKind,
  InteractiveRebaseAction,
  IpcResult,
  McpServerConfig,
  PersistedAppState,
  RecentRepoEntry,
  RepoUiState,
} from './types';
import type { CommitGenerationContext, CommitStyleMode } from '../src/skills/commitSkill';

async function wrapIpc<T>(
  commandLabel: string,
  fn: () => Promise<T>
): Promise<IpcResult<T>> {
  const started = Date.now();
  try {
    const data = await fn();
    return {
      ok: true,
      data,
      command: commandLabel,
      durationMs: Date.now() - started,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const stderr =
      err && typeof err === 'object' && 'stderr' in err
        ? String((err as { stderr?: unknown }).stderr || '')
        : undefined;
    return {
      ok: false,
      error: message,
      stderr,
      command: commandLabel,
      durationMs: Date.now() - started,
    };
  }
}

async function requireValidRepo(repoPath: string): Promise<string> {
  const check = await git.validateRepo(repoPath);
  if (!check.valid || !check.root) {
    throw new Error(check.error || 'Not a valid git repository');
  }
  return check.root;
}

export function registerIpcHandlers(
  store: DiskStateStore,
  getMainWindow: () => BrowserWindow | null
): () => void {
  const terminalManager = new TerminalManager();
  terminalManager.on('data', (payload) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('jejakgit:terminal:data', payload);
    }
  });
  terminalManager.on('prompt', (payload) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('jejakgit:terminal:prompt', payload);
    }
  });
  terminalManager.on('exit', (payload) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('jejakgit:terminal:exit', payload);
    }
  });
  const repoWatchers = new Map<
    string,
    {
      gitWatcher?: fs.FSWatcher;
      worktreeWatcher?: fs.FSWatcher;
      timer: ReturnType<typeof setTimeout> | null;
      pendingReason: 'git' | 'worktree';
    }
  >();

  const IGNORED_WATCH_DIRS = [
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

  const RELEVANT_GIT_FILES = new Set([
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

  const isIgnoredWatchPath = (rawFilename?: string | Buffer | null): boolean => {
    if (!rawFilename) return false;
    const rel = String(rawFilename).replace(/\//g, path.sep);
    if (rel === '.git' || rel.startsWith(`.git${path.sep}`)) return true;
    const wrapped = `${path.sep}${rel}${path.sep}`;
    if (IGNORED_WATCH_DIRS.some((seg) => wrapped.includes(seg))) return true;
    if (rel.endsWith('.lock') || rel.endsWith('.tmp') || rel.endsWith('~')) return true;
    return false;
  };

  const stopWatchingRepo = (repoPath: string) => {
    const key = path.normalize(repoPath).toLowerCase();
    const entry = repoWatchers.get(key);
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    try {
      entry.gitWatcher?.close();
    } catch {
      // ignore close errors
    }
    try {
      entry.worktreeWatcher?.close();
    } catch {
      // ignore close errors
    }
    repoWatchers.delete(key);
  };

  ipcMain.handle('jejakgit:state:get', async () =>
    wrapIpc('state:get', async () => store.getState())
  );

  ipcMain.handle('jejakgit:state:patch', async (_e, patch: Partial<PersistedAppState>) =>
    wrapIpc('state:patch', async () => store.patchState(patch))
  );

  ipcMain.handle(
    'jejakgit:state:updateRepoUi',
    async (_e, repoPath: string, patch: Partial<RepoUiState>) =>
      wrapIpc('state:updateRepoUi', async () => store.updateRepoUiState(repoPath, patch))
  );

  ipcMain.handle('jejakgit:state:recordRecent', async (_e, entry: RecentRepoEntry) =>
    wrapIpc('state:recordRecent', async () => store.recordRecentRepo(entry))
  );

  ipcMain.handle('jejakgit:state:removeRecent', async (_e, repoPath: string) =>
    wrapIpc('state:removeRecent', async () => store.removeRecentRepo(repoPath))
  );

  ipcMain.handle('jejakgit:dialog:openDirectory', async () =>
    wrapIpc('dialog:openDirectory', async () => {
      const win = getMainWindow();
      const opts: Electron.OpenDialogOptions = {
        title: 'Select Git Repository Folder',
        properties: ['openDirectory', 'createDirectory'],
      };
      const res = win
        ? await dialog.showOpenDialog(win, opts)
        : await dialog.showOpenDialog(opts);
      if (res.canceled || res.filePaths.length === 0) return null;
      return res.filePaths[0];
    })
  );

  ipcMain.handle('jejakgit:fs:list', async (_e, dir?: string) =>
    wrapIpc('fs:list', async () => {
      try {
        return await git.listDirectory(dir);
      } catch {
        return git.listDirectory('');
      }
    })
  );

  ipcMain.handle('jejakgit:git:openRepo', async (_e, repoPath: string) =>
    wrapIpc(`open ${repoPath}`, async () => {
      const root = await requireValidRepo(repoPath);
      const refs = await git.getRefs(root);
      store.recordRecentRepo({
        path: root,
        name: path.basename(root),
        lastBranch: refs.headBranch,
        lastOpenedAt: new Date().toISOString(),
      });
      return { root };
    })
  );

  ipcMain.handle('jejakgit:git:initRepo', async (_e, repoPath: string, branch = 'main') =>
    wrapIpc(`git init -b ${branch}`, async () => {
      const root = await git.initRepo(repoPath, branch);
      store.recordRecentRepo({
        path: root,
        name: path.basename(root),
        lastBranch: branch,
        lastOpenedAt: new Date().toISOString(),
      });
      return { root };
    })
  );

  ipcMain.handle('jejakgit:git:cloneRepo', async (_e, url: string, repoPath: string) =>
    wrapIpc(`git clone ${url}`, async () => {
      const root = await git.cloneRepo(url, repoPath);
      const refs = await git.getRefs(root);
      store.recordRecentRepo({
        path: root,
        name: path.basename(root),
        lastBranch: refs.headBranch,
        lastOpenedAt: new Date().toISOString(),
      });
      return { root };
    })
  );

  ipcMain.handle('jejakgit:git:scanWorkspaceRepos', async (_e, rootDir: string, maxDepth = 2) =>
    wrapIpc(`scanWorkspaceRepos ${rootDir}`, async () => {
      return git.scanWorkspaceRepos(rootDir, maxDepth);
    })
  );

  ipcMain.handle('jejakgit:git:repoState', async (_e, repoPath: string, limit = 150) =>
    wrapIpc('git:repoState', async () => {
      const root = await requireValidRepo(repoPath);
      const [status, refs, graph, remotes, submodules] = await Promise.all([
        git.getStatus(root),
        git.getRefs(root),
        git.getCommitGraph(root, limit),
        git.getRemotes(root),
        git.getSubmodules(root),
      ]);
      store.recordRecentRepo({
        path: root,
        name: path.basename(root),
        lastBranch: refs.headBranch,
        lastOpenedAt: new Date().toISOString(),
      });
      return {
        repo: root,
        name: path.basename(root),
        status,
        refs,
        graph,
        remotes,
        submodules,
      };
    })
  );

  ipcMain.handle('jejakgit:git:repoSummary', async (_e, repoPath: string) =>
    wrapIpc('git:repoSummary', async () => {
      const root = await requireValidRepo(repoPath);
      return git.getRepoSummary(root);
    })
  );

  ipcMain.handle('jejakgit:git:status', async (_e, repoPath: string) =>
    wrapIpc('git status --porcelain=v1 -z -uall', async () => {
      const root = await requireValidRepo(repoPath);
      return git.getStatus(root);
    })
  );

  ipcMain.handle('jejakgit:git:ignoredFiles', async (_e, repoPath: string) =>
    wrapIpc('git status --ignored -z', async () => {
      const root = await requireValidRepo(repoPath);
      return git.getIgnoredFiles(root);
    })
  );

  ipcMain.handle('jejakgit:git:watchRepo', async (_e, repoPath: string) =>
    wrapIpc('git:watchRepo', async () => {
      const root = await requireValidRepo(repoPath);
      const key = path.normalize(root).toLowerCase();
      if (repoWatchers.has(key)) return { watching: true, fallbackPolling: false };

      const entry: {
        gitWatcher?: fs.FSWatcher;
        worktreeWatcher?: fs.FSWatcher;
        timer: ReturnType<typeof setTimeout> | null;
        pendingReason: 'git' | 'worktree';
      } = { timer: null, pendingReason: 'worktree' };

      const scheduleNotify = (reason: 'git' | 'worktree') => {
        if (!repoWatchers.has(key)) return;
        if (reason === 'git') entry.pendingReason = 'git';
        if (entry.timer) clearTimeout(entry.timer);
        entry.timer = setTimeout(() => {
          const emitReason = entry.pendingReason;
          entry.pendingReason = 'worktree';
          const win = getMainWindow();
          if (win && !win.isDestroyed()) {
            win.webContents.send('jejakgit:git:repoChanged', {
              repoPath: root,
              reason: emitReason,
            });
          }
        }, 400);
      };

      let fallbackPolling = false;
      const gitDir = path.join(root, '.git');
      try {
        entry.gitWatcher = fs.watch(gitDir, { recursive: false }, (_event, filename) => {
          const name = filename ? String(filename).replace(/\\/g, '/') : '';
          if (!name) {
            scheduleNotify('git');
            return;
          }
          if (name.endsWith('.lock') || name === 'objects' || name.startsWith('logs')) return;
          const topSegment = name.split('/')[0];
          if (!RELEVANT_GIT_FILES.has(topSegment)) return;
          scheduleNotify('git');
        });
        entry.gitWatcher.on('error', () => {
          try {
            entry.gitWatcher?.close();
          } catch {
            // ignore
          }
          entry.gitWatcher = undefined;
        });
      } catch {
        // ignore .git watch error
      }

      try {
        const supportsRecursive = process.platform === 'win32' || process.platform === 'darwin';
        entry.worktreeWatcher = fs.watch(
          root,
          { recursive: supportsRecursive },
          (_event, filename) => {
            if (isIgnoredWatchPath(filename)) return;
            scheduleNotify('worktree');
          }
        );
        entry.worktreeWatcher.on('error', () => {
          fallbackPolling = true;
          try {
            entry.worktreeWatcher?.close();
          } catch {
            // ignore
          }
          entry.worktreeWatcher = undefined;
        });
      } catch {
        fallbackPolling = true;
      }

      repoWatchers.set(key, entry);
      const win = getMainWindow();
      win?.once('closed', () => stopWatchingRepo(root));
      return {
        watching: Boolean(entry.worktreeWatcher || entry.gitWatcher),
        fallbackPolling: fallbackPolling || !entry.worktreeWatcher,
      };
    })
  );

  ipcMain.handle('jejakgit:git:unwatchRepo', async (_e, repoPath: string) =>
    wrapIpc('git:unwatchRepo', async () => {
      stopWatchingRepo(repoPath);
      return null;
    })
  );

  ipcMain.handle('jejakgit:git:commitDetails', async (_e, repoPath: string, sha: string) =>
    wrapIpc(`git show ${sha}`, async () => {
      const root = await requireValidRepo(repoPath);
      return git.getCommitDetails(root, sha);
    })
  );

  ipcMain.handle('jejakgit:git:commitPatch', async (_e, repoPath: string, sha: string) =>
    wrapIpc(`git show ${sha}`, async () => {
      const root = await requireValidRepo(repoPath);
      const patch = await git.getCommitPatch(root, sha);
      return { patch };
    })
  );

  ipcMain.handle(
    'jejakgit:git:fileDiff',
    async (_e, repoPath: string, opts: { file: string; sha?: string; staged?: boolean }) =>
      wrapIpc(`git diff ${opts.file}`, async () => {
        const root = await requireValidRepo(repoPath);
        const diff = await git.getFileDiff(root, {
          sha: opts.sha,
          filePath: opts.file,
          staged: opts.staged,
        });
        return { diff };
      })
  );

  ipcMain.handle('jejakgit:git:stage', async (_e, repoPath: string, files: string[]) =>
    wrapIpc(files.length ? `git add ${files.join(' ')}` : 'git add -A', async () => {
      const root = await requireValidRepo(repoPath);
      await git.stageFiles(root, files);
      return null;
    })
  );

  ipcMain.handle('jejakgit:git:unstage', async (_e, repoPath: string, files: string[]) =>
    wrapIpc(files.length ? `git reset HEAD ${files.join(' ')}` : 'git reset HEAD', async () => {
      const root = await requireValidRepo(repoPath);
      await git.unstageFiles(root, files);
      return null;
    })
  );

  ipcMain.handle(
    'jejakgit:git:discard',
    async (_e, repoPath: string, file: string, isUntracked?: boolean) =>
      wrapIpc(`discard ${file}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.discardFile(root, file, isUntracked);
        return null;
      })
  );

  ipcMain.handle('jejakgit:git:discardAllUnstaged', async (_e, repoPath: string) =>
    wrapIpc('discard all unstaged changes', async () => {
      const root = await requireValidRepo(repoPath);
      await git.discardAllUnstaged(root);
      return null;
    })
  );

  ipcMain.handle(
    'jejakgit:git:resolveConflict',
    async (_e, repoPath: string, file: string, strategy?: 'ours' | 'theirs' | 'stage') =>
      wrapIpc(`resolve conflict ${file}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.resolveConflict(root, file, strategy);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:conflictVersions',
    async (_e, repoPath: string, filePath: string) =>
      wrapIpc(`git show stages ${filePath}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.getConflictVersions(root, filePath);
      })
  );

  ipcMain.handle(
    'jejakgit:git:saveConflictResolution',
    async (
      _e,
      repoPath: string,
      filePath: string,
      opts: { content?: string; markResolved?: boolean; deleteFile?: boolean; lineEnding?: '\r\n' | '\n' }
    ) =>
      wrapIpc(
        opts.deleteFile
          ? `git rm ${filePath}`
          : opts.markResolved
          ? `save & git add ${filePath}`
          : `save conflict resolution ${filePath}`,
        async () => {
          const root = await requireValidRepo(repoPath);
          await git.saveConflictResolution(root, filePath, opts);
          return null;
        }
      )
  );

  ipcMain.handle(
    'jejakgit:git:operationAction',
    async (_e, repoPath: string, kind: GitOperationKind, action: 'continue' | 'skip' | 'abort') =>
      wrapIpc(`git ${kind === 'bisect' && action === 'abort' ? 'bisect reset' : `${kind} --${action}`}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.runOperationAction(root, kind, action);
      })
  );

  ipcMain.handle(
    'jejakgit:git:reflog',
    async (_e, repoPath: string, limit = 200) =>
      wrapIpc(`git reflog -n ${limit}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.getReflog(root, limit);
      })
  );

  ipcMain.handle(
    'jejakgit:git:commit',
    async (
      _e,
      repoPath: string,
      summary: string,
      description = '',
      amendOrOptions: boolean | CommitOptions = false
    ) => {
      const opts: CommitOptions =
        typeof amendOrOptions === 'boolean'
          ? { amend: amendOrOptions }
          : amendOrOptions || {};
      const flags = [
        opts.amend ? '--amend' : '',
        opts.signoff ? '-s' : '',
        opts.gpgSign ? '-S' : '',
        opts.noVerify ? '--no-verify' : '',
        opts.allowEmpty ? '--allow-empty' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return wrapIpc(
        `git commit${flags ? ` ${flags}` : ''} -m "${summary}"`,
        async () => {
          const root = await requireValidRepo(repoPath);
          await git.createCommit(root, summary, description, opts);
          return null;
        }
      );
    }
  );

  ipcMain.handle('jejakgit:git:commitContext', async (_e, repoPath: string) =>
    wrapIpc('git diff commit context', async () => {
      const root = await requireValidRepo(repoPath);
      return git.getCommitGenerationContext(root);
    })
  );

  ipcMain.handle('jejakgit:mcp:discoverTools', async (_e, config: McpServerConfig) =>
    wrapIpc(`discover tools (${mcpClient.maskMcpConfigForLog(config)})`, async () =>
      mcpClient.discoverMcpTools(config)
    )
  );

  ipcMain.handle(
    'jejakgit:mcp:generateCommit',
    async (
      _e,
      config: McpServerConfig,
      payload: {
        context: CommitGenerationContext;
        styleMode: CommitStyleMode;
        extraSkillRules?: string;
      }
    ) =>
      wrapIpc(`generate commit (${mcpClient.maskMcpConfigForLog(config)})`, async () =>
        mcpClient.generateCommitWithMcp(config, payload)
      )
  );

  ipcMain.handle('jejakgit:ai:testModel', async (_e, config: ApiModelConfig) =>
    wrapIpc(`test model (${apiModelClient.maskApiModelConfigForLog(config)})`, async () =>
      apiModelClient.testApiModelConnection(config)
    )
  );

  ipcMain.handle(
    'jejakgit:ai:generateCommit',
    async (
      _e,
      config: ApiModelConfig,
      payload: {
        context: CommitGenerationContext;
        styleMode: CommitStyleMode;
        extraSkillRules?: string;
      }
    ) =>
      wrapIpc(`generate commit (${apiModelClient.maskApiModelConfigForLog(config)})`, async () =>
        apiModelClient.generateCommitWithApiModel(config, payload)
      )
  );

  ipcMain.handle(
    'jejakgit:git:createBranch',
    async (_e, repoPath: string, name: string, startPoint = 'HEAD', checkout = true) =>
      wrapIpc(`git ${checkout ? 'checkout -b' : 'branch'} ${name} ${startPoint}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.createBranch(root, name, startPoint, checkout);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:deleteBranch',
    async (_e, repoPath: string, name: string, force = false) =>
      wrapIpc(`git branch ${force ? '-D' : '-d'} ${name}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.deleteBranch(root, name, force);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:renameBranch',
    async (_e, repoPath: string, oldName: string, newName: string) =>
      wrapIpc(`git branch -m ${oldName} ${newName}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.renameBranch(root, oldName, newName);
        return null;
      })
  );

  ipcMain.handle('jejakgit:git:deleteRemoteBranch', async (_e, repoPath: string, ref: string) =>
    wrapIpc(`git push --delete ${ref}`, async () => {
      const root = await requireValidRepo(repoPath);
      await git.deleteRemoteBranch(root, ref);
      return null;
    })
  );

  ipcMain.handle(
    'jejakgit:git:checkout',
    async (_e, repoPath: string, ref: string, isRemote = false) =>
      wrapIpc(`git checkout ${ref}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.checkoutRef(root, ref, isRemote);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:createTag',
    async (_e, repoPath: string, name: string, target = 'HEAD', message = '') =>
      wrapIpc(`git tag ${name} ${target}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.createTag(root, name, target, message);
        return null;
      })
  );

  ipcMain.handle('jejakgit:git:deleteTag', async (_e, repoPath: string, name: string) =>
    wrapIpc(`git tag -d ${name}`, async () => {
      const root = await requireValidRepo(repoPath);
      await git.deleteTag(root, name);
      return null;
    })
  );

  ipcMain.handle(
    'jejakgit:git:pushTag',
    async (_e, repoPath: string, name: string, remote = 'origin') =>
      wrapIpc(`git push ${remote} refs/tags/${name}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.pushTag(root, name, remote);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:applyStash',
    async (_e, repoPath: string, ref: string, pop = false) =>
      wrapIpc(`git stash ${pop ? 'pop' : 'apply'} ${ref}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.applyStash(root, ref, pop);
        return null;
      })
  );

  ipcMain.handle('jejakgit:git:dropStash', async (_e, repoPath: string, ref: string) =>
    wrapIpc(`git stash drop ${ref}`, async () => {
      const root = await requireValidRepo(repoPath);
      await git.dropStash(root, ref);
      return null;
    })
  );

  ipcMain.handle('jejakgit:git:showStash', async (_e, repoPath: string, ref: string) =>
    wrapIpc(`git stash show ${ref}`, async () => {
      const root = await requireValidRepo(repoPath);
      const diff = await git.showStash(root, ref);
      return { diff };
    })
  );

  ipcMain.handle('jejakgit:git:applyStashPatch', async (_e, repoPath: string, patchText: string) =>
    wrapIpc('git apply (stash patch)', async () => {
      const root = await requireValidRepo(repoPath);
      await git.applyStashPatch(root, patchText);
      return null;
    })
  );

  ipcMain.handle('jejakgit:git:merge', async (_e, repoPath: string, ref: string) =>
    wrapIpc(`git merge ${ref}`, async () => {
      const root = await requireValidRepo(repoPath);
      return git.mergeBranch(root, ref);
    })
  );

  ipcMain.handle('jejakgit:git:rebase', async (_e, repoPath: string, ref: string) =>
    wrapIpc(`git rebase ${ref}`, async () => {
      const root = await requireValidRepo(repoPath);
      return git.rebaseBranch(root, ref);
    })
  );

  ipcMain.handle('jejakgit:git:cherryPick', async (_e, repoPath: string, sha: string) =>
    wrapIpc(`git cherry-pick ${sha}`, async () => {
      const root = await requireValidRepo(repoPath);
      await git.cherryPickCommit(root, sha);
      return null;
    })
  );

  ipcMain.handle('jejakgit:git:revert', async (_e, repoPath: string, sha: string) =>
    wrapIpc(`git revert ${sha}`, async () => {
      const root = await requireValidRepo(repoPath);
      await git.revertCommit(root, sha);
      return null;
    })
  );

  ipcMain.handle(
    'jejakgit:git:reset',
    async (_e, repoPath: string, sha: string, mode: 'soft' | 'mixed' | 'hard') =>
      wrapIpc(`git reset --${mode} ${sha}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.resetToCommit(root, sha, mode);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:checkUndoCommit',
    async (_e, repoPath: string) =>
      wrapIpc('git check undo commit', async () => {
        const root = await requireValidRepo(repoPath);
        return git.checkUndoCommit(root);
      })
  );

  ipcMain.handle(
    'jejakgit:git:applyHunk',
    async (_e, repoPath: string, patchText: string, action: 'stage' | 'unstage' | 'discard') =>
      wrapIpc(`git apply (${action} hunk)`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.applyPatchHunk(root, patchText, action);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:fetchRemote',
    async (_e, repoPath: string, remote: string, prune = false, branch?: string) =>
      wrapIpc(`git fetch ${prune ? '--prune ' : ''}${remote}${branch ? ` ${branch}` : ''}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.fetchRemote(root, remote, prune, branch);
      })
  );

  ipcMain.handle(
    'jejakgit:git:pullBranch',
    async (_e, repoPath: string, remote: string, branch: string) =>
      wrapIpc(`git pull ${remote} ${branch}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.pullBranch(root, remote, branch);
      })
  );

  ipcMain.handle(
    'jejakgit:git:pushBranch',
    async (_e, repoPath: string, branch: string, setUpstream = false, remote = 'origin') =>
      wrapIpc(`git push ${setUpstream ? '-u ' : ''}${remote} ${branch}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.pushBranch(root, branch, setUpstream, remote);
      })
  );

  ipcMain.handle(
    'jejakgit:git:addRemote',
    async (_e, repoPath: string, name: string, url: string) =>
      wrapIpc(`git remote add ${name} ${url}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.addRemote(root, name, url);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:setRemoteUrl',
    async (_e, repoPath: string, name: string, url: string) =>
      wrapIpc(`git remote set-url ${name} ${url}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.setRemoteUrl(root, name, url);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:removeRemote',
    async (_e, repoPath: string, name: string) =>
      wrapIpc(`git remote remove ${name}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.removeRemote(root, name);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:deleteRemoteTag',
    async (_e, repoPath: string, name: string, remote = 'origin') =>
      wrapIpc(`git push ${remote} --delete refs/tags/${name}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.deleteRemoteTag(root, name, remote);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:stashBranch',
    async (_e, repoPath: string, name: string, ref: string) =>
      wrapIpc(`git stash branch ${name} ${ref}`, async () => {
        const root = await requireValidRepo(repoPath);
        await git.stashBranch(root, name, ref);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:clearStashes',
    async (_e, repoPath: string) =>
      wrapIpc('git stash clear', async () => {
        const root = await requireValidRepo(repoPath);
        await git.clearStashes(root);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:updateSubmodule',
    async (_e, repoPath: string, smPath?: string) =>
      wrapIpc(`git submodule update --init --recursive${smPath ? ` -- ${smPath}` : ''}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.updateSubmodule(root, smPath);
      })
  );

  ipcMain.handle(
    'jejakgit:git:syncSubmodule',
    async (_e, repoPath: string, smPath?: string) =>
      wrapIpc(`git submodule sync${smPath ? ` -- ${smPath}` : ''}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.syncSubmodule(root, smPath);
      })
  );

  ipcMain.handle('jejakgit:git:listWorktrees', async (_e, repoPath: string) =>
    wrapIpc('git worktree list', async () => {
      const root = await requireValidRepo(repoPath);
      return git.getWorktrees(root);
    })
  );

  ipcMain.handle(
    'jejakgit:git:addWorktree',
    async (_e, repoPath: string, targetPath: string, branch: string, createBranch = false) =>
      wrapIpc(`git worktree add ${targetPath}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.addWorktree(root, targetPath, branch, createBranch);
      })
  );

  ipcMain.handle(
    'jejakgit:git:removeWorktree',
    async (_e, repoPath: string, targetPath: string, force = false) =>
      wrapIpc(`git worktree remove ${targetPath}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.removeWorktree(root, targetPath, force);
      })
  );

  ipcMain.handle(
    'jejakgit:git:action',
    async (
      _e,
      repoPath: string,
      action: string,
      opts?: { message?: string; includeUntracked?: boolean }
    ) => {
      const stashArgs = ['stash', 'push'];
      if (opts?.includeUntracked) stashArgs.push('-u');
      stashArgs.push('-m', opts?.message || 'WIP from JejakGit');

      const map: Record<string, string[]> = {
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
      const args = map[action];
      if (!args) {
        return { ok: false as const, error: `Unsupported action: ${action}` };
      }
      return wrapIpc(`git ${args.join(' ')}`, async () => {
        const root = await requireValidRepo(repoPath);
        const output = await git.runGit(root, args);
        return { output };
      });
    }
  );

  ipcMain.handle('jejakgit:clipboard:writeText', async (_e, text: string) =>
    wrapIpc('clipboard:writeText', async () => {
      clipboard.writeText(String(text ?? ''));
      return null;
    })
  );

  ipcMain.handle('jejakgit:shell:openExternal', async (_e, url: string) =>
    wrapIpc('shell:openExternal', async () => {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Only http/https URLs are allowed');
      }
      await shell.openExternal(url);
      return null;
    })
  );

  ipcMain.handle('jejakgit:shell:showItemInFolder', async (_e, targetPath: string) =>
    wrapIpc('shell:showItemInFolder', async () => {
      const clean = String(targetPath || '').trim();
      if (!clean) throw new Error('Path is required');
      shell.showItemInFolder(path.resolve(clean));
      return null;
    })
  );

  ipcMain.handle('jejakgit:shell:openDataFolder', async () =>
    wrapIpc('shell:openDataFolder', async () => {
      const dataDir = app.getPath('userData');
      fs.mkdirSync(dataDir, { recursive: true });
      const err = await shell.openPath(dataDir);
      if (err) throw new Error(err);
      return dataDir;
    })
  );

  // Phase 2 — File History, Blame, Compare, Interactive Rebase
  ipcMain.handle(
    'jejakgit:git:fileHistory',
    async (_e, repoPath: string, filePath: string, limit?: number) =>
      wrapIpc(`git log --follow ${filePath}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.getFileHistory(root, filePath, limit);
      })
  );

  ipcMain.handle(
    'jejakgit:git:fileAtRevision',
    async (_e, repoPath: string, rev: string, filePath: string) =>
      wrapIpc(`git show ${rev}:${filePath}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.getFileAtRevision(root, rev, filePath);
      })
  );

  ipcMain.handle(
    'jejakgit:git:restoreFileRevision',
    async (_e, repoPath: string, rev: string, filePath: string) =>
      wrapIpc(`restore ${filePath} from ${rev}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.restoreFileToWorktree(root, rev, filePath);
      })
  );

  ipcMain.handle(
    'jejakgit:git:fileBlame',
    async (_e, repoPath: string, filePath: string, rev?: string) =>
      wrapIpc(`git blame ${filePath}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.getFileBlame(root, filePath, rev);
      })
  );

  ipcMain.handle(
    'jejakgit:git:compareRefs',
    async (_e, repoPath: string, baseRef: string, targetRef: string, mode?: CompareMode) =>
      wrapIpc(`compare ${baseRef}..${targetRef}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.compareRefs(root, baseRef, targetRef, mode);
      })
  );

  ipcMain.handle(
    'jejakgit:git:compareFileDiff',
    async (
      _e,
      repoPath: string,
      baseRef: string,
      targetRef: string,
      filePath: string,
      mode?: CompareMode
    ) =>
      wrapIpc(`diff ${baseRef}..${targetRef} -- ${filePath}`, async () => {
        const root = await requireValidRepo(repoPath);
        const diff = await git.getCompareFileDiff(root, baseRef, targetRef, filePath, mode);
        return { diff };
      })
  );

  ipcMain.handle(
    'jejakgit:git:prepareInteractiveRebase',
    async (_e, repoPath: string, baseSha: string) =>
      wrapIpc(`prepare interactive rebase ${baseSha}`, async () => {
        const root = await requireValidRepo(repoPath);
        return rebaseRunner.prepareInteractiveRebase(root, baseSha);
      })
  );

  ipcMain.handle(
    'jejakgit:git:executeInteractiveRebase',
    async (
      _e,
      repoPath: string,
      baseSha: string,
      plan: Array<{ sha: string; action: InteractiveRebaseAction; newMessage?: string; subject?: string }>
    ) =>
      wrapIpc(`git rebase -i ${baseSha}`, async () => {
        const root = await requireValidRepo(repoPath);
        return rebaseRunner.executeInteractiveRebase(root, baseSha, plan);
      })
  );

  ipcMain.handle(
    'jejakgit:git:getCommitRemotes',
    async (_e, repoPath: string, commitHash: string) =>
      wrapIpc(`git branch -r --contains ${commitHash}`, async () => {
        const root = await requireValidRepo(repoPath);
        return rebaseRunner.getCommitRemotes(root, commitHash);
      })
  );

  ipcMain.handle(
    'jejakgit:git:rewordCommit',
    async (
      _e,
      repoPath: string,
      input: { commitHash: string; newMessage: string; preserveMerges?: boolean; createBackupRef?: boolean }
    ) =>
      wrapIpc(`git reword ${input?.commitHash || ''}`, async () => {
        const root = await requireValidRepo(repoPath);
        return rebaseRunner.rewordCommit(root, input);
      })
  );

  ipcMain.handle(
    'jejakgit:git:restoreBackupRef',
    async (_e, repoPath: string, backupRef: string, deleteAfter = false) =>
      wrapIpc(`git reset --hard ${backupRef}`, async () => {
        const root = await requireValidRepo(repoPath);
        return rebaseRunner.restoreBackupRef(root, backupRef, deleteAfter);
      })
  );

  ipcMain.handle(
    'jejakgit:git:deleteBackupRef',
    async (_e, repoPath: string, backupRef: string) =>
      wrapIpc(`git update-ref -d ${backupRef}`, async () => {
        const root = await requireValidRepo(repoPath);
        await rebaseRunner.deleteBackupRef(root, backupRef);
        return null;
      })
  );

  ipcMain.handle(
    'jejakgit:git:addGitignore',
    async (_e, repoPath: string, pattern: string) =>
      wrapIpc(`gitignore add ${pattern}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.addGitignoreRule(root, pattern);
      })
  );

  ipcMain.handle(
    'jejakgit:git:removeGitignore',
    async (_e, repoPath: string, pattern: string) =>
      wrapIpc(`gitignore remove ${pattern}`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.removeGitignoreRule(root, pattern);
      })
  );

  ipcMain.handle(
    'jejakgit:git:getIdentity',
    async (_e, repoPath: string) =>
      wrapIpc('git config identity', async () => {
        const root = await requireValidRepo(repoPath);
        return git.getRepoIdentity(root);
      })
  );

  ipcMain.handle(
    'jejakgit:git:setLocalIdentity',
    async (_e, repoPath: string, name: string, email: string) =>
      wrapIpc(`git config user.name/email`, async () => {
        const root = await requireValidRepo(repoPath);
        return git.setRepoLocalIdentity(root, name, email);
      })
  );

  ipcMain.handle('jejakgit:tools:detect', async () =>
    wrapIpc('detect external tools', async () => {
      const overrides = store.getState().externalTools;
      return externalTools.detectExternalTools(overrides);
    })
  );

  ipcMain.handle(
    'jejakgit:tools:open',
    async (_e, toolId: ExternalToolId, targetPath: string, customOverrides?: Record<string, string>) =>
      wrapIpc(`open ${toolId}`, async () => {
        const overrides = customOverrides ?? store.getState().externalTools;
        await externalTools.openExternalTool(toolId, targetPath, overrides);
        return null;
      })
  );

  ipcMain.handle('jejakgit:dialog:pickWelcomeBackground', async () =>
    wrapIpc('pick welcome background', async () => {
      const win = getMainWindow();
      const res = win
        ? await dialog.showOpenDialog(win, {
            title: 'Choose Welcome Background Image',
            properties: ['openFile'],
            filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
          })
        : await dialog.showOpenDialog({
            title: 'Choose Welcome Background Image',
            properties: ['openFile'],
            filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
          });
      if (res.canceled || res.filePaths.length === 0) return null;
      const srcPath = res.filePaths[0];
      const bgDir = path.join(app.getPath('userData'), 'backgrounds');
      await fs.promises.mkdir(bgDir, { recursive: true });
      const ext = path.extname(srcPath) || '.png';
      const destPath = path.join(bgDir, `welcome-bg-${Date.now()}${ext}`);
      await fs.promises.copyFile(srcPath, destPath);
      return pathToFileURL(destPath).href;
    })
  );

  ipcMain.handle(
    'jejakgit:notify:show',
    async (_e, title: string, body: string, tabId?: string) =>
      wrapIpc('show notification', async () => {
        if (!Notification.isSupported()) return null;
        const notif = new Notification({ title, body });
        notif.on('click', () => {
          const win = getMainWindow();
          if (win) {
            if (win.isMinimized()) win.restore();
            win.focus();
            if (tabId) {
              win.webContents.send('jejakgit:notification:activateTab', tabId);
            }
          }
        });
        notif.show();
        return null;
      })
  );

  const encryptSecret = (plain: string): string => {
    const trimmed = String(plain || '').trim();
    if (!trimmed) return '';
    if (safeStorage.isEncryptionAvailable()) {
      return `dpapi:${safeStorage.encryptString(trimmed).toString('base64')}`;
    }
    return `b64:${Buffer.from(trimmed, 'utf8').toString('base64')}`;
  };

  const decryptSecret = (stored?: string): string => {
    if (!stored) return '';
    if (stored.startsWith('dpapi:')) {
      if (!safeStorage.isEncryptionAvailable()) return '';
      return safeStorage.decryptString(Buffer.from(stored.slice(6), 'base64'));
    }
    if (stored.startsWith('b64:')) {
      return Buffer.from(stored.slice(4), 'base64').toString('utf8');
    }
    return stored;
  };

  ipcMain.handle(
    'jejakgit:host:saveToken',
    async (_e, account: GitHostAccount, plainToken?: string) =>
      wrapIpc('save host token', async () => {
        const trimmed = String(plainToken || '').trim();
        if (!trimmed) return account;
        const preview =
          trimmed.length <= 8
            ? '•'.repeat(trimmed.length)
            : `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
        return {
          ...account,
          encryptedToken: encryptSecret(trimmed),
          tokenPreview: preview,
        };
      })
  );

  ipcMain.handle(
    'jejakgit:host:test',
    async (_e, account: GitHostAccount, plainToken?: string) =>
      wrapIpc(`test ${account.provider} connection`, async () => {
        const token = plainToken?.trim() || decryptSecret(account.encryptedToken);
        return gitHostClient.testHostConnection(account, token);
      })
  );

  ipcMain.handle(
    'jejakgit:host:prs',
    async (_e, remoteUrl: string, accounts: GitHostAccount[]) =>
      wrapIpc('fetch host PRs & CI', async () =>
        gitHostClient.fetchPullRequestsAndChecks(remoteUrl, accounts, decryptSecret)
      )
  );

  ipcMain.handle('jejakgit:host:autoConnect', async () =>
    wrapIpc('auto-connect host accounts', async () => {
      const detected = await gitHostClient.detectHostCredentials();
      return detected.map((d) => {
        const tok = d.token.trim();
        const preview =
          tok.length <= 8 ? '•'.repeat(tok.length) : `${tok.slice(0, 4)}...${tok.slice(-4)}`;
        return {
          id: `${d.provider}-${d.username.toLowerCase()}`,
          provider: d.provider,
          name: d.name,
          baseUrl: d.baseUrl,
          encryptedToken: encryptSecret(tok),
          tokenPreview: preview,
          username: d.username,
          lastStatus: 'ok' as const,
          lastError: null,
        };
      });
    })
  );

  ipcMain.handle(
    'jejakgit:host:listRepos',
    async (_e, accounts: GitHostAccount[]) =>
      wrapIpc('list host repositories', async () =>
        gitHostClient.listHostRepos(accounts, decryptSecret)
      )
  );

  ipcMain.handle(
    'jejakgit:host:createPr',
    async (
      _e,
      remoteUrl: string,
      accounts: GitHostAccount[],
      input: { title: string; body?: string; sourceBranch: string; targetBranch: string; draft?: boolean }
    ) =>
      wrapIpc('create pull request', async () =>
        gitHostClient.createHostPullRequest(remoteUrl, accounts, decryptSecret, input)
      )
  );

  ipcMain.handle('jejakgit:updater:check', async (_e, feedUrl: string) =>
    wrapIpc('check for updates', async () =>
      updater.checkForUpdates(app.getVersion(), feedUrl)
    )
  );

  ipcMain.handle(
    'jejakgit:updater:download',
    async (_e, downloadUrl: string, expectedSha256?: string, assetName?: string) =>
      wrapIpc('download & verify update', async () =>
        updater.downloadAndVerifyUpdate(downloadUrl, expectedSha256, assetName)
      )
  );

  ipcMain.handle('jejakgit:updater:install', async (_e, installerPath: string) =>
    wrapIpc('launch installer & quit', async () => {
      updater.launchDetachedInstaller(installerPath);
      setTimeout(() => app.quit(), 350);
      return null;
    })
  );

  ipcMain.handle('jejakgit:ssh:listKeys', async () =>
    wrapIpc('list ssh keys', async () => {
      const sshDir = path.join(os.homedir(), '.ssh');
      try {
        const entries = await fs.promises.readdir(sshDir, { withFileTypes: true });
        const ignored = new Set(['known_hosts', 'known_hosts.old', 'config', 'authorized_keys', '.ds_store']);
        const keys: Array<{ name: string; path: string }> = [];
        for (const ent of entries) {
          if (!ent.isFile()) continue;
          const lower = ent.name.toLowerCase();
          if (lower.endsWith('.pub') || lower.endsWith('.ppk') || ignored.has(lower)) continue;
          keys.push({ name: ent.name, path: path.join(sshDir, ent.name) });
        }
        return keys.sort((a, b) => a.name.localeCompare(b.name));
      } catch {
        return [];
      }
    })
  );

  ipcMain.handle('jejakgit:dialog:pickSshKey', async () =>
    wrapIpc('pick ssh private key', async () => {
      const win = getMainWindow();
      const sshDir = path.join(os.homedir(), '.ssh');
      const hasSshDir = fs.existsSync(sshDir);
      const opts: Electron.OpenDialogOptions = {
        title: 'Select SSH Private Key',
        defaultPath: hasSshDir ? sshDir : os.homedir(),
        properties: ['openFile', 'showHiddenFiles'],
      };
      const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
      if (res.canceled || res.filePaths.length === 0) return null;
      return res.filePaths[0];
    })
  );

  // Integrated Terminal IPC
  ipcMain.handle('jejakgit:terminal:shells', async () =>
    wrapIpc('list terminal shells', async () => listAvailableShells())
  );

  ipcMain.handle(
    'jejakgit:terminal:create',
    async (_e, opts?: { cwd?: string; shellId?: string }) =>
      wrapIpc('create terminal session', async () => terminalManager.createSession(opts))
  );

  ipcMain.handle(
    'jejakgit:terminal:execute',
    async (_e, sessionId: string, command: string) =>
      wrapIpc('execute terminal command', async () =>
        terminalManager.executeCommand(sessionId, command)
      )
  );

  ipcMain.handle('jejakgit:terminal:write', async (_e, sessionId: string, data: string) =>
    wrapIpc('write terminal input', async () => terminalManager.writeInput(sessionId, data))
  );

  ipcMain.handle('jejakgit:terminal:interrupt', async (_e, sessionId: string) =>
    wrapIpc('interrupt terminal session', async () =>
      terminalManager.interruptSession(sessionId)
    )
  );

  ipcMain.handle('jejakgit:terminal:close', async (_e, sessionId: string) =>
    wrapIpc('close terminal session', async () => terminalManager.closeSession(sessionId))
  );

  return () => {
    terminalManager.closeAllSessions();
  };
}
