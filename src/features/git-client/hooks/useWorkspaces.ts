import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ProjectWorkspace,
  TabGroupColorKey,
  TabRuntimeState,
  WorkspaceRepoEntry,
  WorkspaceRepoSummary,
  WorkspaceTab,
} from '../types';
import {
  fetchRealRepoSummary,
  normalizeRepoPathKey,
  runRealGitAction,
} from '../api/gitApi';
import { platformAdapter, type PersistedAppState } from '../../../services/platformAdapter';

export type WorkspaceBatchAction =
  | 'pull'
  | 'pull-ff'
  | 'pull-rebase'
  | 'fetch-all'
  | 'fetch-prune'
  | 'refresh';

export interface UseWorkspacesOptions {
  tabs: WorkspaceTab[];
  activeTabId: string;
  runtimeByTabId: Record<string, TabRuntimeState>;
  openRepoInTab: (
    repoPath: string,
    opts?: {
      mode?: 'auto' | 'new-tab' | 'replace-active';
      groupId?: string | null;
    }
  ) => Promise<string | undefined>;
  ensureWorkspaceTabGroup: (
    groupId: string,
    name: string,
    color: TabGroupColorKey,
    identityProfileId?: string | null
  ) => string;
  loadTabFull: (tabId: string, repoPath: string) => Promise<void>;
  loadTabSummary: (tabId: string, repoPath: string) => Promise<void>;
  setTabBusy: (tabId: string, busy: boolean) => void;
  onToast?: (msg: string, isError?: boolean) => void;
  onGitLog?: (
    command: string,
    status: 'ok' | 'fail',
    durationMs: number,
    output: string,
    tabId: string,
    repoName: string
  ) => void;
}

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useWorkspaces(options: UseWorkspacesOptions) {
  const [workspaces, setWorkspaces] = useState<ProjectWorkspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [bgSummaryByPath, setBgSummaryByPath] = useState<Record<string, WorkspaceRepoSummary>>({});
  const [busyPathKeys, setBusyPathKeys] = useState<Record<string, boolean>>({});
  const [batchBusy, setBatchBusy] = useState(false);

  const workspacesRef = useRef<ProjectWorkspace[]>([]);
  workspacesRef.current = workspaces;
  const activeWorkspaceIdRef = useRef<string | null>(null);
  activeWorkspaceIdRef.current = activeWorkspaceId;

  const hydrateFromState = useCallback((persisted: PersistedAppState) => {
    const list = Array.isArray(persisted.workspaces) ? persisted.workspaces : [];
    setWorkspaces(list);
    const activeId =
      persisted.activeWorkspaceId && list.some((w) => w.id === persisted.activeWorkspaceId)
        ? persisted.activeWorkspaceId
        : list[0]?.id ?? null;
    setActiveWorkspaceId(activeId);
    setHydrated(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    platformAdapter
      .getState()
      .then((persisted) => {
        if (!cancelled) hydrateFromState(persisted);
      })
      .catch(() => {
        if (!cancelled) setHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, [hydrateFromState]);

  const persistWorkspaces = useCallback(
    (nextWorkspaces: ProjectWorkspace[], nextActiveId: string | null) => {
      setWorkspaces(nextWorkspaces);
      setActiveWorkspaceId(nextActiveId);
      void platformAdapter.patchState({
        workspaces: nextWorkspaces,
        activeWorkspaceId: nextActiveId,
      });
    },
    []
  );

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? null,
    [workspaces, activeWorkspaceId]
  );

  const refreshRepoSummaryByPath = useCallback(async (repoPath: string) => {
    const key = normalizeRepoPathKey(repoPath);
    try {
      const sum = await fetchRealRepoSummary(repoPath);
      setBgSummaryByPath((prev) => ({
        ...prev,
        [key]: {
          branch: sum.branch,
          isDetached: sum.isDetached,
          dirtyCount: sum.dirtyCount,
          ahead: sum.ahead,
          behind: sum.behind,
          isBusy: false,
          hasError: false,
          errorMessage: null,
        },
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to read repo status';
      setBgSummaryByPath((prev) => ({
        ...prev,
        [key]: {
          branch: prev[key]?.branch ?? null,
          isDetached: prev[key]?.isDetached ?? false,
          dirtyCount: prev[key]?.dirtyCount ?? 0,
          ahead: prev[key]?.ahead ?? 0,
          behind: prev[key]?.behind ?? 0,
          isBusy: false,
          hasError: true,
          errorMessage: msg,
        },
      }));
    }
  }, []);

  // Fetch lightweight summaries for unopened repos in the active workspace
  useEffect(() => {
    if (!hydrated || !activeWorkspace) return;
    const openKeys = new Set(
      options.tabs
        .filter((t) => t.type === 'repo' && t.repoPath)
        .map((t) => normalizeRepoPathKey(t.repoPath!))
    );
    const missing = activeWorkspace.repos.filter(
      (r) => !openKeys.has(normalizeRepoPathKey(r.path))
    );
    if (missing.length === 0) return;

    let cancelled = false;
    void (async () => {
      for (const repo of missing) {
        if (cancelled) break;
        await refreshRepoSummaryByPath(repo.path);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeWorkspace, hydrated, options.tabs, refreshRepoSummaryByPath]);

  // Combined live summary map: open tabs take precedence over background summaries
  const summaryByRepoPath = useMemo(() => {
    const map: Record<string, WorkspaceRepoSummary> = { ...bgSummaryByPath };
    for (const tab of options.tabs) {
      if (tab.type !== 'repo' || !tab.repoPath) continue;
      const key = normalizeRepoPathKey(tab.repoPath);
      const rt = options.runtimeByTabId[tab.id];
      if (!rt) continue;
      map[key] = {
        branch: rt.badges.branch,
        isDetached: rt.badges.isDetached,
        dirtyCount: rt.badges.dirtyCount,
        ahead: rt.badges.ahead,
        behind: rt.badges.behind,
        isBusy: rt.badges.isBusy || Boolean(busyPathKeys[key]),
        hasError: rt.badges.hasError,
        errorMessage: rt.badges.errorMessage,
      };
    }
    for (const [k, busy] of Object.entries(busyPathKeys)) {
      if (busy && map[k]) {
        map[k] = { ...map[k], isBusy: true };
      } else if (busy) {
        map[k] = {
          branch: null,
          dirtyCount: 0,
          ahead: 0,
          behind: 0,
          isBusy: true,
        };
      }
    }
    return map;
  }, [bgSummaryByPath, busyPathKeys, options.runtimeByTabId, options.tabs]);

  const createWorkspace = useCallback(
    (input: {
      name: string;
      color: TabGroupColorKey;
      rootPath?: string | null;
      identityProfileId?: string | null;
      repos: Array<{ path: string; label?: string; color?: TabGroupColorKey }>;
    }) => {
      const now = new Date().toISOString();
      const wsId = createId('ws');
      const repos: WorkspaceRepoEntry[] = input.repos.map((r) => ({
        id: createId('wsr'),
        path: r.path,
        label: r.label?.trim() || r.path.split(/[\\/]/).filter(Boolean).pop() || r.path,
        color: r.color,
      }));
      const created: ProjectWorkspace = {
        id: wsId,
        name: input.name.trim().slice(0, 40) || 'Workspace',
        color: input.color,
        rootPath: input.rootPath ?? null,
        identityProfileId: input.identityProfileId ?? null,
        repos,
        createdAt: now,
        updatedAt: now,
      };
      persistWorkspaces([...workspacesRef.current, created], wsId);
      return created;
    },
    [persistWorkspaces]
  );

  const updateWorkspace = useCallback(
    (
      workspaceId: string,
      patch: {
        name?: string;
        color?: TabGroupColorKey;
        rootPath?: string | null;
        identityProfileId?: string | null;
        repos?: Array<{ id?: string; path: string; label: string; color?: TabGroupColorKey }>;
      }
    ) => {
      const now = new Date().toISOString();
      const next = workspacesRef.current.map((w) => {
        if (w.id !== workspaceId) return w;
        return {
          ...w,
          name: patch.name !== undefined ? patch.name.trim().slice(0, 40) || w.name : w.name,
          color: patch.color ?? w.color,
          rootPath: patch.rootPath !== undefined ? patch.rootPath : w.rootPath,
          identityProfileId:
            patch.identityProfileId !== undefined ? patch.identityProfileId : w.identityProfileId,
          repos: patch.repos
            ? patch.repos.map((r) => ({
                id: r.id || createId('wsr'),
                path: r.path,
                label: r.label.trim() || r.path.split(/[\\/]/).filter(Boolean).pop() || r.path,
                color: r.color,
              }))
            : w.repos,
          updatedAt: now,
        };
      });
      persistWorkspaces(next, activeWorkspaceIdRef.current);
    },
    [persistWorkspaces]
  );

  const deleteWorkspace = useCallback(
    (workspaceId: string) => {
      const next = workspacesRef.current.filter((w) => w.id !== workspaceId);
      const nextActive =
        activeWorkspaceIdRef.current === workspaceId
          ? next[0]?.id ?? null
          : activeWorkspaceIdRef.current;
      persistWorkspaces(next, nextActive);
    },
    [persistWorkspaces]
  );

  const selectWorkspace = useCallback(
    (workspaceId: string | null) => {
      persistWorkspaces(workspacesRef.current, workspaceId);
    },
    [persistWorkspaces]
  );

  const switchToSpace = useCallback(
    async (repoPath: string, workspaceOverride?: ProjectWorkspace | null) => {
      const ws = workspaceOverride ?? activeWorkspace;
      let groupId: string | null = null;
      if (ws) {
        groupId = options.ensureWorkspaceTabGroup(
          ws.id,
          ws.name,
          ws.color,
          ws.identityProfileId ?? null
        );
      }
      await options.openRepoInTab(repoPath, {
        mode: 'auto',
        groupId,
      });
    },
    [activeWorkspace, options]
  );

  const openAllWorkspaceTabs = useCallback(
    async (workspaceId?: string) => {
      const ws = workspaceId
        ? workspacesRef.current.find((w) => w.id === workspaceId)
        : activeWorkspace;
      if (!ws || ws.repos.length === 0) return;

      const groupId = options.ensureWorkspaceTabGroup(
        ws.id,
        ws.name,
        ws.color,
        ws.identityProfileId ?? null
      );
      for (const repo of ws.repos) {
        await options.openRepoInTab(repo.path, {
          mode: 'new-tab',
          groupId,
        });
      }
      options.onToast?.(`Opened ${ws.repos.length} space(s) in ${ws.name}`);
    },
    [activeWorkspace, options]
  );

  const runWorkspaceBatchAction = useCallback(
    async (workspaceId: string, action: WorkspaceBatchAction) => {
      const ws = workspacesRef.current.find((w) => w.id === workspaceId);
      if (!ws || ws.repos.length === 0) return;

      const labelMap: Record<WorkspaceBatchAction, string> = {
        refresh: 'Refreshed',
        'fetch-all': 'Fetched (--all)',
        'fetch-prune': 'Fetched & pruned',
        pull: 'Pulled',
        'pull-ff': 'Pulled (--ff-only)',
        'pull-rebase': 'Pulled (--rebase)',
      };

      setBatchBusy(true);
      let succeeded = 0;
      let failed = 0;
      const concurrency = 3;
      let cursor = 0;

      const runOne = async (repo: WorkspaceRepoEntry) => {
        const key = normalizeRepoPathKey(repo.path);
        const openTab = options.tabs.find(
          (t) => t.type === 'repo' && t.repoPath && normalizeRepoPathKey(t.repoPath) === key
        );
        const started = performance.now();
        setBusyPathKeys((prev) => ({ ...prev, [key]: true }));
        if (openTab) options.setTabBusy(openTab.id, true);

        try {
          if (action === 'refresh') {
            if (openTab) {
              if (openTab.id === options.activeTabId) {
                await options.loadTabFull(openTab.id, repo.path);
              } else {
                await options.loadTabSummary(openTab.id, repo.path);
              }
            } else {
              await refreshRepoSummaryByPath(repo.path);
            }
            options.onGitLog?.(
              'refresh space',
              'ok',
              Math.round(performance.now() - started),
              '',
              openTab?.id ?? ws.id,
              repo.label
            );
          } else {
            const res = await runRealGitAction(repo.path, action);
            options.onGitLog?.(
              res.command || `git ${action}`,
              'ok',
              res.durationMs ?? Math.round(performance.now() - started),
              (res.output || '').trim(),
              openTab?.id ?? ws.id,
              repo.label
            );
            if (openTab) {
              if (openTab.id === options.activeTabId) {
                await options.loadTabFull(openTab.id, repo.path);
              } else {
                await options.loadTabSummary(openTab.id, repo.path);
              }
            } else {
              await refreshRepoSummaryByPath(repo.path);
            }
          }
          succeeded += 1;
        } catch (err) {
          const msg = err instanceof Error ? err.message : `${action} failed`;
          options.onGitLog?.(
            action === 'refresh' ? 'refresh space' : `git ${action}`,
            'fail',
            Math.round(performance.now() - started),
            msg,
            openTab?.id ?? ws.id,
            repo.label
          );
          setBgSummaryByPath((prev) => ({
            ...prev,
            [key]: {
              branch: prev[key]?.branch ?? null,
              dirtyCount: prev[key]?.dirtyCount ?? 0,
              ahead: prev[key]?.ahead ?? 0,
              behind: prev[key]?.behind ?? 0,
              isBusy: false,
              hasError: true,
              errorMessage: msg,
            },
          }));
          failed += 1;
        } finally {
          setBusyPathKeys((prev) => {
            const next = { ...prev };
            delete next[key];
            return next;
          });
          if (openTab) options.setTabBusy(openTab.id, false);
        }
      };

      try {
        const workers = Array.from(
          { length: Math.min(concurrency, ws.repos.length) },
          async () => {
            while (cursor < ws.repos.length) {
              const next = ws.repos[cursor++];
              await runOne(next);
            }
          }
        );
        await Promise.all(workers);

        if (failed === 0) {
          options.onToast?.(`${labelMap[action]} ${succeeded}/${ws.repos.length} repos in ${ws.name}`);
        } else {
          options.onToast?.(
            `${labelMap[action]} in ${ws.name}: ${succeeded}/${ws.repos.length} succeeded, ${failed} failed — check Activity Log`,
            true
          );
        }
      } finally {
        setBatchBusy(false);
      }
    },
    [options, refreshRepoSummaryByPath]
  );

  return {
    workspaces,
    activeWorkspaceId,
    activeWorkspace,
    hydrated,
    batchBusy,
    summaryByRepoPath,
    createWorkspace,
    updateWorkspace,
    deleteWorkspace,
    selectWorkspace,
    switchToSpace,
    openAllWorkspaceTabs,
    runWorkspaceBatchAction,
    refreshRepoSummaryByPath,
  };
}
