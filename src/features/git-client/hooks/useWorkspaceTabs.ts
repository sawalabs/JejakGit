import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  TabBadgeSnapshot,
  TabExpandedSections,
  TabGroup,
  TabGroupColorKey,
  TabRuntimeState,
  WorkspaceTab,
} from '../types';
import {
  deterministicTabColor,
  fetchRealRepoState,
  fetchRealRepoSummary,
  fetchRealWorkingStatus,
  invalidateCommitDetailsCache,
  normalizeRepoPathKey,
  runRealGitAction,
} from '../api/gitApi';
import { MOCK_COMMITS, MOCK_SUBMODULES } from '../mockData';
import {
  platformAdapter,
  type ClosedTabRecord,
  type PersistedAppState,
  type RepoUiState,
} from '../../../services/platformAdapter';
import {
  createGroupId,
  moveGroupBlockInBar,
  moveTabInBar,
  reconcileTabsAndGroups,
} from '../utils/tabGroupHelpers';
import type { GroupBatchAction } from '../utils/gitContextMenuItems';

export const DEFAULT_EXPANDED_SECTIONS: TabExpandedSections = {
  local: true,
  remote: true,
  tags: true,
  stashes: true,
  prs: false,
  submodules: false,
};

export function createTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function folderNameFromPath(p: string | null): string {
  if (!p) return 'New Tab';
  return p.split(/[\\/]/).filter(Boolean).pop() || p;
}

export function createEmptyBadge(): TabBadgeSnapshot {
  return {
    branch: null,
    isDetached: false,
    dirtyCount: 0,
    ahead: 0,
    behind: 0,
    isBusy: false,
    hasError: false,
    errorMessage: null,
  };
}

export function createInitialRuntime(
  repoName = '',
  persistedUi?: RepoUiState
): TabRuntimeState {
  return {
    loaded: false,
    isMock: false,
    repoName,
    commits: [],
    workingFiles: [],
    localBranches: [],
    remoteBranches: [],
    tags: [],
    stashes: [],
    remotes: [],
    submodules: [],
    operation: null,
    badges: createEmptyBadge(),
    selectedCommitSha: persistedUi?.lastSelectedCommitSha ?? null,
    selectedFilePath: null,
    historyFilterQuery: persistedUi?.historyFilterQuery ?? persistedUi?.filterQuery ?? '',
    refFilterQuery: persistedUi?.refFilterQuery ?? '',
    historyBranchFilter: persistedUi?.historyBranchFilter ?? null,
    historyGraphMode: persistedUi?.historyGraphMode === 'graph' ? 'graph' : 'compact',
    filterScope: persistedUi?.filterScope ?? 'all',
    hideMerges: Boolean(persistedUi?.hideMerges),
    filterAuthor: 'all',
    filterDateRange: 'all',
    diffViewMode: persistedUi?.diffViewMode === 'split' ? 'split' : 'unified',
    expandedSections: {
      ...DEFAULT_EXPANDED_SECTIONS,
      ...(persistedUi?.expandedSections || {}),
    },
    expandedRemotes: persistedUi?.expandedRemotes || {},
    rightPanelTab: persistedUi?.rightPanelTab === 'working' ? 'working' : 'commit',
    graphScrollTop: persistedUi?.graphScrollTop ?? 0,
    commitDraftSummary: persistedUi?.commitDraftSummary ?? '',
    commitDraftDescription: persistedUi?.commitDraftDescription ?? '',
    commitAmend: Boolean(persistedUi?.commitAmend),
    error: null,
  };
}

export function createWelcomeTab(
  id = createTabId(),
  groupId: string | null = null
): WorkspaceTab {
  return {
    id,
    type: 'welcome',
    repoPath: null,
    title: 'New Tab',
    pinned: false,
    groupId,
    lastActivatedAt: new Date().toISOString(),
  };
}

export function sortPinnedFirst(tabs: WorkspaceTab[]): WorkspaceTab[] {
  const pinned = tabs.filter((t) => t.pinned).map((t) => ({ ...t, groupId: null }));
  const unpinned = tabs.filter((t) => !t.pinned);
  return [...pinned, ...unpinned];
}

export interface UseWorkspaceTabsOptions {
  onHydratedLayout?: (persisted: PersistedAppState) => void;
  onRepoRecordRecent?: (recentRepos: string[]) => void;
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

export function useWorkspaceTabs(options: UseWorkspaceTabsOptions = {}) {
  const initialTab = useMemo(() => createWelcomeTab(), []);
  const [tabs, setTabs] = useState<WorkspaceTab[]>([initialTab]);
  const [tabGroups, setTabGroups] = useState<TabGroup[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>(initialTab.id);
  const [runtimeByTabId, setRuntimeByTabId] = useState<Record<string, TabRuntimeState>>({
    [initialTab.id]: createInitialRuntime(''),
  });
  const [closedTabRecords, setClosedTabRecords] = useState<ClosedTabRecord[]>([]);
  const [hydrated, setHydrated] = useState<boolean>(false);

  const tabsRef = useRef<WorkspaceTab[]>(tabs);
  const tabGroupsRef = useRef<TabGroup[]>(tabGroups);
  const activeTabIdRef = useRef<string>(activeTabId);
  const runtimeRef = useRef<Record<string, TabRuntimeState>>(runtimeByTabId);
  const requestSeqByTabRef = useRef<Map<string, number>>(new Map());
  const statusSeqByTabRef = useRef<Map<string, number>>(new Map());
  const inFlightStatusByRepoRef = useRef<Map<string, Promise<void>>>(new Map());
  const closedTabRecordsRef = useRef<ClosedTabRecord[]>(closedTabRecords);
  const watchFallbackByTabRef = useRef<Set<string>>(new Set());
  const repoStatesCacheRef = useRef<Record<string, RepoUiState>>({});

  tabsRef.current = tabs;
  tabGroupsRef.current = tabGroups;
  activeTabIdRef.current = activeTabId;
  runtimeRef.current = runtimeByTabId;
  closedTabRecordsRef.current = closedTabRecords;

  const closedTabsStack = useMemo(
    () => closedTabRecords.map((r) => r.path),
    [closedTabRecords]
  );

  const commitTabsAndGroups = useCallback(
    (nextTabs: WorkspaceTab[], nextGroups: TabGroup[]) => {
      const reconciled = reconcileTabsAndGroups(nextTabs, nextGroups);
      tabsRef.current = reconciled.tabs;
      tabGroupsRef.current = reconciled.groups;
      setTabs(reconciled.tabs);
      setTabGroups(reconciled.groups);
      return reconciled;
    },
    []
  );

  const nextRequestId = useCallback((tabId: string): number => {
    const next = (requestSeqByTabRef.current.get(tabId) ?? 0) + 1;
    requestSeqByTabRef.current.set(tabId, next);
    return next;
  }, []);

  const isCurrentRequest = useCallback((tabId: string, reqId: number, expectedPath?: string) => {
    if (requestSeqByTabRef.current.get(tabId) !== reqId) return false;
    const tab = tabsRef.current.find((t) => t.id === tabId);
    if (!tab) return false;
    if (
      expectedPath !== undefined &&
      normalizeRepoPathKey(tab.repoPath || '') !== normalizeRepoPathKey(expectedPath)
    ) {
      return false;
    }
    return true;
  }, []);

  const updateTabRuntime = useCallback(
    (tabId: string, updater: (prev: TabRuntimeState) => TabRuntimeState) => {
      setRuntimeByTabId((prev) => {
        if (!tabsRef.current.some((t) => t.id === tabId)) return prev;
        const cur = prev[tabId] ?? createInitialRuntime('');
        return { ...prev, [tabId]: updater(cur) };
      });
    },
    []
  );

  const setTabBusy = useCallback(
    (tabId: string, isBusy: boolean) => {
      updateTabRuntime(tabId, (cur) => ({
        ...cur,
        badges: { ...cur.badges, isBusy },
      }));
    },
    [updateTabRuntime]
  );

  const loadTabFull = useCallback(
    async (tabId: string, repoPath: string, restoreUi?: RepoUiState, limit = 400) => {
      const reqId = nextRequestId(tabId);
      invalidateCommitDetailsCache(repoPath);

      setRuntimeByTabId((prev) => {
        if (!tabsRef.current.some((t) => t.id === tabId)) return prev;
        const cur = prev[tabId] ?? createInitialRuntime(folderNameFromPath(repoPath), restoreUi);
        return {
          ...prev,
          [tabId]: {
            ...cur,
            error: null,
            badges: { ...cur.badges, isBusy: true, hasError: false, errorMessage: null },
          },
        };
      });

      try {
        const payload = await fetchRealRepoState(repoPath, limit);
        if (!isCurrentRequest(tabId, reqId, repoPath)) return;

        let ui = restoreUi;
        if (!ui) {
          const cached =
            repoStatesCacheRef.current[payload.repo] ??
            Object.entries(repoStatesCacheRef.current).find(
              ([k]) => normalizeRepoPathKey(k) === normalizeRepoPathKey(payload.repo)
            )?.[1];
          ui = cached;
        }

        // Update tab normalized path/title if Git resolved symlink/casing
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  type: 'repo',
                  repoPath: payload.repo,
                  title: payload.name || folderNameFromPath(payload.repo),
                  colorTag: t.colorTag || deterministicTabColor(payload.repo),
                  isMock: false,
                }
              : t
          )
        );

        setRuntimeByTabId((prev) => {
          if (!tabsRef.current.some((t) => t.id === tabId)) return prev;
          const cur = prev[tabId] ?? createInitialRuntime(payload.name, ui);
          const candidateSha = ui?.lastSelectedCommitSha ?? cur.selectedCommitSha;
          const validSha =
            candidateSha && payload.commits.some((c) => c.sha === candidateSha)
              ? candidateSha
              : payload.commits[0]?.sha ?? null;

          const nextTab: 'working' | 'commit' =
            ui?.rightPanelTab === 'working'
              ? 'working'
              : !cur.loaded && payload.commits.length === 0
              ? 'working'
              : cur.loaded
              ? cur.rightPanelTab
              : 'commit';

          return {
            ...prev,
            [tabId]: {
              ...cur,
              loaded: true,
              isMock: false,
              repoName: payload.name,
              commits: payload.commits,
              workingFiles: payload.workingFiles,
              localBranches: payload.localBranches,
              remoteBranches: payload.remoteBranches,
              tags: payload.tags,
              stashes: payload.stashes,
              remotes: payload.remotes,
              submodules: payload.submodules ?? [],
              operation: payload.operation ?? null,
              selectedCommitSha: validSha,
              historyFilterQuery: cur.loaded
                ? cur.historyFilterQuery
                : ui?.historyFilterQuery ?? ui?.filterQuery ?? cur.historyFilterQuery,
              refFilterQuery: cur.loaded
                ? cur.refFilterQuery
                : ui?.refFilterQuery ?? cur.refFilterQuery,
              historyBranchFilter: cur.loaded
                ? cur.historyBranchFilter
                : ui?.historyBranchFilter ?? cur.historyBranchFilter,
              historyGraphMode: cur.loaded
                ? cur.historyGraphMode
                : ui?.historyGraphMode === 'graph'
                ? 'graph'
                : cur.historyGraphMode,
              filterScope: cur.loaded ? cur.filterScope : ui?.filterScope ?? cur.filterScope,
              hideMerges: cur.loaded ? cur.hideMerges : Boolean(ui?.hideMerges ?? cur.hideMerges),
              diffViewMode: cur.loaded
                ? cur.diffViewMode
                : ui?.diffViewMode === 'split'
                ? 'split'
                : cur.diffViewMode,
              expandedSections: cur.loaded
                ? cur.expandedSections
                : { ...DEFAULT_EXPANDED_SECTIONS, ...(ui?.expandedSections || {}) },
              expandedRemotes: cur.loaded
                ? cur.expandedRemotes
                : ui?.expandedRemotes || cur.expandedRemotes,
              rightPanelTab: nextTab,
              error: null,
              badges: {
                branch: payload.headBranch,
                isDetached: payload.isDetached,
                dirtyCount: payload.dirtyCount,
                conflictCount: payload.conflictCount,
                ahead: payload.ahead,
                behind: payload.behind,
                isBusy: false,
                hasError: false,
                errorMessage: null,
              },
            },
          };
        });

        const persistedAfter = await platformAdapter.recordRecentRepo({
          path: payload.repo,
          name: payload.name || folderNameFromPath(payload.repo),
          lastBranch: payload.headBranch,
          lastOpenedAt: new Date().toISOString(),
        });
        options.onRepoRecordRecent?.(persistedAfter.recentRepos.map((r) => r.path));
      } catch (err) {
        if (!isCurrentRequest(tabId, reqId, repoPath)) return;
        const msg = err instanceof Error ? err.message : 'Failed to load repository';
        setRuntimeByTabId((prev) => {
          if (!tabsRef.current.some((t) => t.id === tabId)) return prev;
          const cur = prev[tabId] ?? createInitialRuntime(folderNameFromPath(repoPath));
          return {
            ...prev,
            [tabId]: {
              ...cur,
              loaded: true,
              error: msg,
              badges: {
                ...cur.badges,
                isBusy: false,
                hasError: true,
                errorMessage: msg,
              },
            },
          };
        });
      }
    },
    [nextRequestId, isCurrentRequest, options]
  );

  const loadTabSummary = useCallback(
    async (tabId: string, repoPath: string) => {
      const reqId = nextRequestId(tabId);
      try {
        const sum = await fetchRealRepoSummary(repoPath);
        if (!isCurrentRequest(tabId, reqId, repoPath)) return;
        setRuntimeByTabId((prev) => {
          if (!tabsRef.current.some((t) => t.id === tabId)) return prev;
          const cur = prev[tabId] ?? createInitialRuntime(sum.name);
          return {
            ...prev,
            [tabId]: {
              ...cur,
              repoName: sum.name,
              error: null,
              badges: {
                ...cur.badges,
                branch: sum.branch,
                isDetached: sum.isDetached,
                dirtyCount: sum.dirtyCount,
                ahead: sum.ahead,
                behind: sum.behind,
                hasError: false,
                errorMessage: null,
              },
            },
          };
        });
      } catch (err) {
        if (!isCurrentRequest(tabId, reqId, repoPath)) return;
        const msg = err instanceof Error ? err.message : 'Repository unavailable';
        setRuntimeByTabId((prev) => {
          if (!tabsRef.current.some((t) => t.id === tabId)) return prev;
          const cur = prev[tabId] ?? createInitialRuntime(folderNameFromPath(repoPath));
          return {
            ...prev,
            [tabId]: {
              ...cur,
              error: msg,
              badges: {
                ...cur.badges,
                hasError: true,
                errorMessage: msg,
              },
            },
          };
        });
      }
    },
    [nextRequestId, isCurrentRequest]
  );

  const refreshTabStatus = useCallback((tabId: string, repoPath: string): Promise<void> => {
    const repoKey = normalizeRepoPathKey(repoPath);
    const existing = inFlightStatusByRepoRef.current.get(repoKey);
    if (existing) return existing;

    const statusSeq = (statusSeqByTabRef.current.get(tabId) ?? 0) + 1;
    statusSeqByTabRef.current.set(tabId, statusSeq);
    const fullSeqAtStart = requestSeqByTabRef.current.get(tabId) ?? 0;

    const promise = (async () => {
      try {
        const res = await fetchRealWorkingStatus(repoPath);
        const tab = tabsRef.current.find((t) => t.id === tabId);
        if (!tab) return;
        if (normalizeRepoPathKey(tab.repoPath || '') !== repoKey) return;
        if (statusSeqByTabRef.current.get(tabId) !== statusSeq) return;
        if ((requestSeqByTabRef.current.get(tabId) ?? 0) !== fullSeqAtStart) return;

        setRuntimeByTabId((prev) => {
          if (!tabsRef.current.some((t) => t.id === tabId)) return prev;
          const cur = prev[tabId];
          if (!cur) return prev;
          const serializeStatus = (
            files: TabRuntimeState['workingFiles'],
            dirty: number,
            conflicts: number,
            op: TabRuntimeState['operation']
          ) =>
            `${dirty}:${conflicts}:${op?.kind ?? ''}:${op?.step ?? ''}:${op?.total ?? ''}:${files
              .map(
                (f) =>
                  `${f.staged ? 1 : 0}|${f.isConflict ? 1 : 0}|${f.status}|${f.path}|${f.additions ?? 0}|${f.deletions ?? 0}`
              )
              .join(';')}`;
          const prevSig = serializeStatus(
            cur.workingFiles,
            cur.badges.dirtyCount,
            cur.badges.conflictCount ?? 0,
            cur.operation ?? null
          );
          const nextSig = serializeStatus(
            res.workingFiles,
            res.dirtyCount,
            res.conflictCount,
            res.operation ?? null
          );
          if (prevSig === nextSig && !cur.badges.hasError) {
            return prev;
          }
          return {
            ...prev,
            [tabId]: {
              ...cur,
              workingFiles: res.workingFiles,
              operation: res.operation,
              badges: {
                ...cur.badges,
                dirtyCount: res.dirtyCount,
                conflictCount: res.conflictCount,
                hasError: false,
                errorMessage: null,
              },
            },
          };
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to refresh working status';
        setRuntimeByTabId((prev) => {
          if (!tabsRef.current.some((t) => t.id === tabId)) return prev;
          const cur = prev[tabId];
          if (!cur) return prev;
          return {
            ...prev,
            [tabId]: {
              ...cur,
              badges: {
                ...cur.badges,
                hasError: true,
                errorMessage: msg,
              },
            },
          };
        });
      } finally {
        inFlightStatusByRepoRef.current.delete(repoKey);
      }
    })();

    inFlightStatusByRepoRef.current.set(repoKey, promise);
    return promise;
  }, []);

  // Hydrate v2 openTabs & activeTabId on startup with lazy background badge loading
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const persisted = await platformAdapter.getState();
        if (cancelled) return;
        repoStatesCacheRef.current = persisted.repoStates || {};
        options.onHydratedLayout?.(persisted);
        options.onRepoRecordRecent?.(persisted.recentRepos.map((r) => r.path));

        const restoredGroups: TabGroup[] = Array.isArray(persisted.tabGroups)
          ? persisted.tabGroups
          : [];
        const validGroupSet = new Set(restoredGroups.map((g) => g.id));
        const restoredClosedRecords: ClosedTabRecord[] = Array.isArray(
          persisted.closedTabRecords
        )
          ? persisted.closedTabRecords.map((r) => ({
              path: r.path,
              groupId: r.groupId && validGroupSet.has(r.groupId) ? r.groupId : null,
            }))
          : (persisted.closedRepoPaths || []).map((p) => ({ path: p, groupId: null }));
        setClosedTabRecords(restoredClosedRecords);

        if (persisted.openTabs && persisted.openTabs.length > 0) {
          const rawRestoredTabs: WorkspaceTab[] = persisted.openTabs.map((entry) => {
            const pinned = Boolean(entry.pinned);
            const groupId =
              !pinned && entry.groupId && validGroupSet.has(entry.groupId)
                ? entry.groupId
                : null;
            return entry.type === 'repo' && entry.repoPath
              ? {
                  id: entry.id,
                  type: 'repo',
                  repoPath: entry.repoPath,
                  title: folderNameFromPath(entry.repoPath),
                  pinned,
                  groupId,
                  colorTag: deterministicTabColor(entry.repoPath),
                  lastActivatedAt: new Date().toISOString(),
                }
              : createWelcomeTab(entry.id, groupId);
          });

          const reconciled = reconcileTabsAndGroups(rawRestoredTabs, restoredGroups);
          const restoredTabs = reconciled.tabs;
          const finalGroups = reconciled.groups;

          const targetActiveId =
            persisted.activeTabId && restoredTabs.some((t) => t.id === persisted.activeTabId)
              ? persisted.activeTabId
              : restoredTabs[0].id;

          const initialRuntimes: Record<string, TabRuntimeState> = {};
          for (const t of restoredTabs) {
            const ui = t.repoPath ? persisted.repoStates[t.repoPath] : undefined;
            initialRuntimes[t.id] = createInitialRuntime(t.title, ui);
          }

          tabsRef.current = restoredTabs;
          tabGroupsRef.current = finalGroups;
          activeTabIdRef.current = targetActiveId;
          runtimeRef.current = initialRuntimes;
          setTabs(restoredTabs);
          setTabGroups(finalGroups);
          setActiveTabId(targetActiveId);
          setRuntimeByTabId(initialRuntimes);
          setHydrated(true);

          const activeTab = restoredTabs.find((t) => t.id === targetActiveId);
          if (activeTab?.type === 'repo' && activeTab.repoPath) {
            void loadTabFull(
              activeTab.id,
              activeTab.repoPath,
              persisted.repoStates[activeTab.repoPath]
            );
          }

          // Sequential low-priority badge loading for inactive repo tabs
          const backgroundTabs = restoredTabs.filter(
            (t) => t.id !== targetActiveId && t.type === 'repo' && t.repoPath
          );
          for (const bgTab of backgroundTabs) {
            if (cancelled) break;
            if (bgTab.repoPath) {
              await loadTabSummary(bgTab.id, bgTab.repoPath);
            }
          }
          return;
        }

        // Web mode fallback: if running against HTTP server pointing at a valid cwd repo
        if (!platformAdapter.isDesktop) {
          try {
            const res = await fetch('/api/health');
            const health = (await res.json()) as { isValidRepo?: boolean; defaultRepo?: string };
            if (!cancelled && health.isValidRepo && health.defaultRepo) {
              const id = createTabId();
              const repoTab: WorkspaceTab = {
                id,
                type: 'repo',
                repoPath: health.defaultRepo,
                title: folderNameFromPath(health.defaultRepo),
                pinned: false,
                groupId: null,
                colorTag: deterministicTabColor(health.defaultRepo),
                lastActivatedAt: new Date().toISOString(),
              };
              const rt = createInitialRuntime(
                repoTab.title,
                persisted.repoStates[health.defaultRepo]
              );
              tabsRef.current = [repoTab];
              activeTabIdRef.current = id;
              runtimeRef.current = { [id]: rt };
              setTabs([repoTab]);
              setActiveTabId(id);
              setRuntimeByTabId({ [id]: rt });
              setHydrated(true);
              void loadTabFull(id, health.defaultRepo, persisted.repoStates[health.defaultRepo]);
              return;
            }
          } catch {
            // stay on welcome tab
          }
        }

        setHydrated(true);
      } catch {
        if (!cancelled) setHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen to Electron working-tree & .git watcher events and refresh changed repo tabs gently
  useEffect(() => {
    const unsub = platformAdapter.onRepoChanged(({ repoPath: changedRepoPath, reason }) => {
      const key = normalizeRepoPathKey(changedRepoPath);
      const matching = tabsRef.current.filter(
        (t) => t.type === 'repo' && t.repoPath && normalizeRepoPathKey(t.repoPath) === key
      );
      for (const tab of matching) {
        const rt = runtimeRef.current[tab.id];
        if (rt?.badges.isBusy) continue;
        if (tab.id === activeTabIdRef.current) {
          if (reason === 'worktree' && rt?.loaded) {
            void refreshTabStatus(tab.id, tab.repoPath!);
          } else {
            void loadTabFull(tab.id, tab.repoPath!);
          }
        } else {
          void loadTabSummary(tab.id, tab.repoPath!);
        }
      }
    });
    return unsub;
  }, [loadTabFull, loadTabSummary, refreshTabStatus]);

  const activeTabRecord = tabs.find((t) => t.id === activeTabId) ?? null;
  const activeWatchTarget =
    activeTabRecord &&
    activeTabRecord.type === 'repo' &&
    activeTabRecord.repoPath &&
    !activeTabRecord.isMock
      ? activeTabRecord.repoPath
      : null;

  // Watch ONLY the currently active repository tab (1 active watcher max)
  useEffect(() => {
    if (!activeWatchTarget || !activeTabId) return;
    let cancelled = false;
    const targetTabId = activeTabId;
    const targetRepo = activeWatchTarget;

    void platformAdapter
      .watchRepo(targetRepo)
      .then((watchResult) => {
        if (cancelled) return;
        if (watchResult?.fallbackPolling) {
          watchFallbackByTabRef.current.add(targetTabId);
        } else {
          watchFallbackByTabRef.current.delete(targetTabId);
        }
      })
      .catch(() => {
        if (!cancelled) {
          watchFallbackByTabRef.current.add(targetTabId);
        }
      });

    return () => {
      cancelled = true;
      watchFallbackByTabRef.current.delete(targetTabId);
      void platformAdapter.unwatchRepo(targetRepo);
    };
  }, [activeTabId, activeWatchTarget]);

  // Refresh active tab status on window focus / visibility + adaptive backoff ONLY when watcher fallback is needed
  useEffect(() => {
    let lastFocusTrigger = 0;
    let fallbackTimer: number | null = null;
    let fallbackDelayMs = 6000;
    let lastStatusSig = '';

    const computeSig = (rt: TabRuntimeState | undefined) => {
      if (!rt) return '';
      return `${rt.badges.branch ?? ''}:${rt.badges.dirtyCount}:${rt.badges.conflictCount ?? 0}:${rt.workingFiles.length}`;
    };

    const clearFallbackTimer = () => {
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const scheduleFallbackPoll = () => {
      clearFallbackTimer();
      if (document.visibilityState !== 'visible') return;
      const active = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
      if (!active || active.type !== 'repo' || !active.repoPath || active.isMock) return;
      if (!watchFallbackByTabRef.current.has(active.id)) return;

      fallbackTimer = window.setTimeout(async () => {
        fallbackTimer = null;
        if (document.visibilityState !== 'visible') return;
        const curActive = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
        if (!curActive || curActive.type !== 'repo' || !curActive.repoPath || curActive.isMock) return;
        if (!watchFallbackByTabRef.current.has(curActive.id)) return;
        const rt = runtimeRef.current[curActive.id];
        if (rt?.loaded && !rt.badges.isBusy) {
          const prevSig = computeSig(rt);
          await refreshTabStatus(curActive.id, curActive.repoPath);
          const nextSig = computeSig(runtimeRef.current[curActive.id]);
          if (nextSig !== prevSig || nextSig !== lastStatusSig) {
            fallbackDelayMs = 6000;
          } else {
            fallbackDelayMs = Math.min(30000, fallbackDelayMs * 2);
          }
          lastStatusSig = nextSig;
        }
        scheduleFallbackPoll();
      }, fallbackDelayMs);
    };

    const refreshActiveOnFocus = () => {
      const now = Date.now();
      if (now - lastFocusTrigger < 500) return;
      lastFocusTrigger = now;
      fallbackDelayMs = 6000;
      const active = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
      if (!active || active.type !== 'repo' || !active.repoPath || active.isMock) return;
      const rt = runtimeRef.current[active.id];
      if (rt?.badges.isBusy) return;
      if (rt?.loaded) {
        void refreshTabStatus(active.id, active.repoPath);
      } else {
        void loadTabFull(active.id, active.repoPath);
      }
      scheduleFallbackPoll();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshActiveOnFocus();
      } else {
        clearFallbackTimer();
      }
    };

    const unsubElectronFocus = platformAdapter.onWindowFocus(refreshActiveOnFocus);
    window.addEventListener('focus', refreshActiveOnFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    // Check briefly after mount/tab activation whether fallback polling is actually needed
    const initProbe = window.setTimeout(() => {
      scheduleFallbackPoll();
    }, 2000);

    return () => {
      unsubElectronFocus();
      window.removeEventListener('focus', refreshActiveOnFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearTimeout(initProbe);
      clearFallbackTimer();
    };
  }, [activeTabId, activeWatchTarget, loadTabFull, refreshTabStatus]);

  const persistTabWorkspaceNow = useCallback(() => {
    const curTabs = tabsRef.current;
    const curGroups = tabGroupsRef.current;
    const curActiveId = activeTabIdRef.current;
    const curClosed = closedTabRecordsRef.current;
    const activeTab = curTabs.find((t) => t.id === curActiveId);
    const persistedTabs = curTabs
      .filter((t) => !t.isMock)
      .map((t) => ({
        id: t.id,
        type: t.type,
        repoPath: t.repoPath,
        pinned: Boolean(t.pinned),
        groupId: t.pinned ? null : t.groupId ?? null,
      }));
    const validGroupIds = new Set(
      persistedTabs.map((t) => t.groupId).filter((g): g is string => Boolean(g))
    );
    const persistedGroups = curGroups.filter((g) => validGroupIds.has(g.id));
    void platformAdapter.patchState({
      openTabs: persistedTabs,
      tabGroups: persistedGroups,
      activeTabId: persistedTabs.some((t) => t.id === curActiveId)
        ? curActiveId
        : persistedTabs[0]?.id ?? null,
      closedRepoPaths: curClosed.map((r) => r.path).slice(0, 15),
      closedTabRecords: curClosed.slice(0, 15),
      lastOpenRepoPath:
        activeTab?.type === 'repo' && !activeTab.isMock ? activeTab.repoPath : null,
    });
  }, []);

  // Persist tab bar state + tabGroups (fast 50ms debounce + flush on beforeunload/pagehide)
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      persistTabWorkspaceNow();
    }, 50);
    return () => clearTimeout(timer);
  }, [hydrated, tabs, tabGroups, activeTabId, closedTabRecords, persistTabWorkspaceNow]);

  useEffect(() => {
    if (!hydrated) return;
    const flushOnExit = () => persistTabWorkspaceNow();
    window.addEventListener('beforeunload', flushOnExit);
    window.addEventListener('pagehide', flushOnExit);
    return () => {
      window.removeEventListener('beforeunload', flushOnExit);
      window.removeEventListener('pagehide', flushOnExit);
    };
  }, [hydrated, persistTabWorkspaceNow]);

  // Activate tab, auto-expand collapsed group if needed, and lazy-load history
  const activateTab = useCallback(
    (tabId: string) => {
      const target = tabsRef.current.find((t) => t.id === tabId);
      if (!target) return;
      if (target.groupId) {
        const grp = tabGroupsRef.current.find((g) => g.id === target.groupId);
        if (grp?.collapsed) {
          const nextGroups = tabGroupsRef.current.map((g) =>
            g.id === target.groupId ? { ...g, collapsed: false } : g
          );
          tabGroupsRef.current = nextGroups;
          setTabGroups(nextGroups);
        }
      }
      setActiveTabId(tabId);
      setTabs((prev) =>
        prev.map((t) =>
          t.id === tabId ? { ...t, lastActivatedAt: new Date().toISOString() } : t
        )
      );
      if (target.type === 'repo' && target.repoPath && !target.isMock) {
        const rt = runtimeRef.current[tabId];
        if (!rt || !rt.loaded) {
          const ui = repoStatesCacheRef.current[target.repoPath];
          void loadTabFull(tabId, target.repoPath, ui);
        } else {
          void refreshTabStatus(tabId, target.repoPath);
        }
      }
    },
    [loadTabFull, refreshTabStatus]
  );

  // Open a repository (no duplicates; converts welcome tab or opens new tab)
  const openRepoInTab = useCallback(
    async (
      repoPath: string,
      opts?: {
        mode?: 'auto' | 'new-tab' | 'replace-active';
        restoreUi?: RepoUiState;
        groupId?: string | null;
      }
    ) => {
      const normKey = normalizeRepoPathKey(repoPath);
      const existing = tabsRef.current.find(
        (t) => t.type === 'repo' && t.repoPath && normalizeRepoPathKey(t.repoPath) === normKey
      );
      if (existing) {
        activateTab(existing.id);
        return existing.id;
      }

      const mode = opts?.mode ?? 'auto';
      const active = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
      const shouldReplace =
        mode === 'replace-active' || (mode === 'auto' && active?.type === 'welcome');

      const requestedGroupId =
        opts?.groupId && tabGroupsRef.current.some((g) => g.id === opts.groupId)
          ? opts.groupId
          : null;

      if (shouldReplace && active) {
        const preservedGroupId = requestedGroupId ?? (active.pinned ? null : active.groupId ?? null);
        const updatedTab: WorkspaceTab = {
          ...active,
          type: 'repo',
          repoPath,
          title: folderNameFromPath(repoPath),
          groupId: preservedGroupId,
          colorTag: deterministicTabColor(repoPath),
          isMock: false,
          lastActivatedAt: new Date().toISOString(),
        };
        const nextRt = createInitialRuntime(updatedTab.title, opts?.restoreUi);
        const nextGroups = preservedGroupId
          ? tabGroupsRef.current.map((g) =>
              g.id === preservedGroupId ? { ...g, collapsed: false } : g
            )
          : tabGroupsRef.current;
        commitTabsAndGroups(
          tabsRef.current.map((t) => (t.id === active.id ? updatedTab : t)),
          nextGroups
        );
        setRuntimeByTabId((prev) => ({ ...prev, [active.id]: nextRt }));
        await loadTabFull(active.id, repoPath, opts?.restoreUi);
        return active.id;
      }

      const newId = createTabId();
      const newTab: WorkspaceTab = {
        id: newId,
        type: 'repo',
        repoPath,
        title: folderNameFromPath(repoPath),
        pinned: false,
        groupId: requestedGroupId,
        colorTag: deterministicTabColor(repoPath),
        isMock: false,
        lastActivatedAt: new Date().toISOString(),
      };
      const newRt = createInitialRuntime(newTab.title, opts?.restoreUi);
      const nextGroups = requestedGroupId
        ? tabGroupsRef.current.map((g) =>
            g.id === requestedGroupId ? { ...g, collapsed: false } : g
          )
        : tabGroupsRef.current;
      commitTabsAndGroups([...tabsRef.current, newTab], nextGroups);
      setRuntimeByTabId((prev) => ({ ...prev, [newId]: newRt }));
      setActiveTabId(newId);
      await loadTabFull(newId, repoPath, opts?.restoreUi);
      return newId;
    },
    [activateTab, commitTabsAndGroups, loadTabFull]
  );

  // Open CLI-passed repository folder (?openRepo=...) once workspace hydration finishes
  const cliRepoHandledRef = useRef(false);
  useEffect(() => {
    if (!hydrated || cliRepoHandledRef.current) return;
    cliRepoHandledRef.current = true;
    const cliRepo = new URLSearchParams(window.location.search).get('openRepo');
    if (cliRepo && cliRepo.trim()) {
      void openRepoInTab(cliRepo.trim());
    }
  }, [hydrated, openRepoInTab]);

  // Open folder passed to a second Electron instance (e.g. Explorer "Open with JejakGit")
  useEffect(() => {
    if (!hydrated) return;
    return platformAdapter.onOpenRepo((repoPath) => {
      if (repoPath && repoPath.trim()) {
        void openRepoInTab(repoPath.trim(), { mode: 'new-tab' });
      }
    });
  }, [hydrated, openRepoInTab]);

  // Open Demo fixture in a tab
  const openDemoTab = useCallback(() => {
    const existingDemo = tabsRef.current.find((t) => t.isMock);
    if (existingDemo) {
      activateTab(existingDemo.id);
      return existingDemo.id;
    }
    const active = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
    const id = active?.type === 'welcome' ? active.id : createTabId();
    const demoTab: WorkspaceTab = {
      id,
      type: 'repo',
      repoPath: null,
      title: 'sample-repo',
      pinned: active?.pinned ?? false,
      groupId: active?.type === 'welcome' && !active.pinned ? active.groupId ?? null : null,
      isMock: true,
      colorTag: '#10B981',
      lastActivatedAt: new Date().toISOString(),
    };
    const demoRuntime: TabRuntimeState = {
      ...createInitialRuntime('sample-repo'),
      loaded: true,
      isMock: true,
      commits: MOCK_COMMITS,
      localBranches: [
        { name: 'master', sha: '9f4a21c', isCurrent: true, upstream: 'origin/master', ahead: 2, behind: 1, relativeDate: '1h ago' },
        { name: 'feat/session-quota', sha: '4d82e10', isCurrent: false, upstream: 'origin/feat/session-quota', ahead: 1, behind: 0, relativeDate: '2h ago' },
        { name: 'fix/vulkan-resize', sha: '1a904f8', isCurrent: false, upstream: null, ahead: 0, behind: 0, relativeDate: '4h ago' },
        { name: '35-x-y', sha: 'e87a11b', isCurrent: false, upstream: 'origin/35-x-y', ahead: 0, behind: 0, relativeDate: '7h ago' },
      ],
      remoteBranches: [
        { name: 'origin/master', sha: '9f4a21c', relativeDate: '1h ago' },
        { name: 'origin/feat/session-quota', sha: '4d82e10', relativeDate: '2h ago' },
        { name: 'origin/35-x-y', sha: 'e87a11b', relativeDate: '7h ago' },
        { name: 'roller/chromium-132', sha: '5a09f77', relativeDate: '11h ago' },
        { name: 'upstream/main', sha: 'a449d02', relativeDate: '2d ago' },
      ],
      tags: [
        { name: 'v12.0.0-nightly', sha: '9f4a21c', relativeDate: '1h ago' },
        { name: 'v35.0.0-beta.4', sha: '8b51a03', relativeDate: '21h ago' },
        { name: 'v35.0.0-alpha.1', sha: '1f90c3b', relativeDate: '4d ago' },
      ],
      remotes: [
        { name: 'origin', url: 'https://github.com/electron/electron.git' },
        { name: 'upstream', url: 'https://github.com/electron/electron-upstream.git' },
      ],
      submodules: MOCK_SUBMODULES,
      selectedCommitSha: MOCK_COMMITS[0].sha,
      badges: {
        branch: 'master',
        isDetached: false,
        dirtyCount: 0,
        ahead: 2,
        behind: 1,
        isBusy: false,
        hasError: false,
        errorMessage: null,
      },
    };
    const nextTabs =
      active?.type === 'welcome'
        ? tabsRef.current.map((t) => (t.id === id ? demoTab : t))
        : [...tabsRef.current, demoTab];
    commitTabsAndGroups(nextTabs, tabGroupsRef.current);
    setRuntimeByTabId((prev) => ({ ...prev, [id]: demoRuntime }));
    setActiveTabId(id);
    return id;
  }, [activateTab, commitTabsAndGroups]);

  const openNewTab = useCallback(
    (groupId: string | null = null) => {
      const validGroupId =
        groupId && tabGroupsRef.current.some((g) => g.id === groupId) ? groupId : null;
      const welcome = createWelcomeTab(createTabId(), validGroupId);
      const nextGroups = validGroupId
        ? tabGroupsRef.current.map((g) =>
            g.id === validGroupId ? { ...g, collapsed: false } : g
          )
        : tabGroupsRef.current;
      commitTabsAndGroups([...tabsRef.current, welcome], nextGroups);
      setRuntimeByTabId((prev) => ({ ...prev, [welcome.id]: createInitialRuntime('') }));
      setActiveTabId(welcome.id);
      return welcome.id;
    },
    [commitTabsAndGroups]
  );

  const cleanupClosedTabResources = useCallback((closedTabs: WorkspaceTab[]) => {
    for (const ct of closedTabs) {
      requestSeqByTabRef.current.delete(ct.id);
      statusSeqByTabRef.current.delete(ct.id);
      watchFallbackByTabRef.current.delete(ct.id);
      if (ct.type === 'repo' && ct.repoPath && !ct.isMock) {
        invalidateCommitDetailsCache(ct.repoPath);
        void platformAdapter.unwatchRepo(ct.repoPath);
      }
    }
    const closedRecords = closedTabs
      .filter((ct) => ct.type === 'repo' && ct.repoPath && !ct.isMock)
      .map((ct) => ({ path: ct.repoPath!, groupId: ct.groupId ?? null }));
    if (closedRecords.length > 0) {
      setClosedTabRecords((prev) => {
        const merged = [...closedRecords.reverse(), ...prev];
        const seen = new Set<string>();
        const deduped: ClosedTabRecord[] = [];
        for (const rec of merged) {
          const k = normalizeRepoPathKey(rec.path);
          if (seen.has(k)) continue;
          seen.add(k);
          deduped.push(rec);
          if (deduped.length >= 15) break;
        }
        return deduped;
      });
    }
  }, []);

  const closeTab = useCallback(
    (tabId: string, force = false) => {
      const target = tabsRef.current.find((t) => t.id === tabId);
      if (!target) return;
      if (target.pinned && !force) return;

      const idx = tabsRef.current.findIndex((t) => t.id === tabId);
      const remaining = tabsRef.current.filter((t) => t.id !== tabId);
      cleanupClosedTabResources([target]);

      if (remaining.length === 0) {
        // Never close window on last tab: replace cleanly with ungrouped New Tab welcome screen
        const fallback = createWelcomeTab();
        commitTabsAndGroups([fallback], []);
        setRuntimeByTabId({ [fallback.id]: createInitialRuntime('') });
        setActiveTabId(fallback.id);
        return;
      }

      const reconciled = commitTabsAndGroups(remaining, tabGroupsRef.current);
      setRuntimeByTabId((prev) => {
        const next = { ...prev };
        delete next[tabId];
        return next;
      });

      if (activeTabIdRef.current === tabId) {
        const nextTab =
          reconciled.tabs[Math.min(idx, reconciled.tabs.length - 1)] ?? reconciled.tabs[0];
        if (nextTab) activateTab(nextTab.id);
      }
    },
    [activateTab, cleanupClosedTabResources, commitTabsAndGroups]
  );

  const closeOtherTabs = useCallback(
    (keepTabId: string) => {
      const toClose = tabsRef.current.filter((t) => t.id !== keepTabId && !t.pinned);
      if (toClose.length === 0) return;
      const keepSet = new Set(
        tabsRef.current.filter((t) => t.id === keepTabId || t.pinned).map((t) => t.id)
      );
      const nextTabs = tabsRef.current.filter((t) => keepSet.has(t.id));
      cleanupClosedTabResources(toClose);
      commitTabsAndGroups(nextTabs, tabGroupsRef.current);
      setRuntimeByTabId((prev) => {
        const next: Record<string, TabRuntimeState> = {};
        for (const t of nextTabs) if (prev[t.id]) next[t.id] = prev[t.id];
        return next;
      });
      if (!keepSet.has(activeTabIdRef.current)) {
        activateTab(keepTabId);
      }
    },
    [activateTab, cleanupClosedTabResources, commitTabsAndGroups]
  );

  const closeTabsToRight = useCallback(
    (anchorTabId: string) => {
      const idx = tabsRef.current.findIndex((t) => t.id === anchorTabId);
      if (idx < 0) return;
      const toClose = tabsRef.current.filter((t, i) => i > idx && !t.pinned);
      if (toClose.length === 0) return;
      const closeSet = new Set(toClose.map((t) => t.id));
      const nextTabs = tabsRef.current.filter((t) => !closeSet.has(t.id));
      cleanupClosedTabResources(toClose);
      commitTabsAndGroups(nextTabs, tabGroupsRef.current);
      setRuntimeByTabId((prev) => {
        const next: Record<string, TabRuntimeState> = {};
        for (const t of nextTabs) if (prev[t.id]) next[t.id] = prev[t.id];
        return next;
      });
      if (closeSet.has(activeTabIdRef.current)) {
        activateTab(anchorTabId);
      }
    },
    [activateTab, cleanupClosedTabResources, commitTabsAndGroups]
  );

  const closeAllUnpinnedTabs = useCallback(() => {
    const pinned = tabsRef.current.filter((t) => t.pinned);
    const unpinned = tabsRef.current.filter((t) => !t.pinned);
    if (unpinned.length === 0) return;
    cleanupClosedTabResources(unpinned);

    if (pinned.length === 0) {
      const fallback = createWelcomeTab();
      commitTabsAndGroups([fallback], []);
      setRuntimeByTabId({ [fallback.id]: createInitialRuntime('') });
      setActiveTabId(fallback.id);
      return;
    }

    commitTabsAndGroups(pinned, []);
    setRuntimeByTabId((prev) => {
      const next: Record<string, TabRuntimeState> = {};
      for (const t of pinned) if (prev[t.id]) next[t.id] = prev[t.id];
      return next;
    });
    if (!pinned.some((t) => t.id === activeTabIdRef.current)) {
      activateTab(pinned[pinned.length - 1].id);
    }
  }, [activateTab, cleanupClosedTabResources, commitTabsAndGroups]);

  const pinTab = useCallback(
    (tabId: string, pinned: boolean) => {
      const nextTabs = tabsRef.current.map((t) =>
        t.id === tabId
          ? { ...t, pinned, groupId: pinned ? null : t.groupId ?? null }
          : t
      );
      commitTabsAndGroups(nextTabs, tabGroupsRef.current);
    },
    [commitTabsAndGroups]
  );

  const reorderTabs = useCallback(
    (dragTabId: string, targetIndex: number, targetGroupId?: string | null) => {
      const res = moveTabInBar(
        tabsRef.current,
        tabGroupsRef.current,
        dragTabId,
        targetIndex,
        targetGroupId
      );
      tabsRef.current = res.tabs;
      tabGroupsRef.current = res.groups;
      setTabs(res.tabs);
      setTabGroups(res.groups);
    },
    []
  );

  const reorderGroup = useCallback((dragGroupId: string, targetIndex: number) => {
    const res = moveGroupBlockInBar(
      tabsRef.current,
      tabGroupsRef.current,
      dragGroupId,
      targetIndex
    );
    tabsRef.current = res.tabs;
    tabGroupsRef.current = res.groups;
    setTabs(res.tabs);
    setTabGroups(res.groups);
  }, []);

  const createGroupFromTab = useCallback(
    (tabId: string, name: string, color: TabGroupColorKey): TabGroup | null => {
      if (!tabsRef.current.some((t) => t.id === tabId)) return null;
      const newGroup: TabGroup = {
        id: createGroupId(),
        name: name.trim().slice(0, 32) || 'Group',
        color,
        collapsed: false,
        createdAt: new Date().toISOString(),
      };
      const nextTabs = tabsRef.current.map((t) =>
        t.id === tabId ? { ...t, pinned: false, groupId: newGroup.id } : t
      );
      commitTabsAndGroups(nextTabs, [...tabGroupsRef.current, newGroup]);
      return newGroup;
    },
    [commitTabsAndGroups]
  );

  const createNewGroupWithTab = useCallback(
    (name: string, color: TabGroupColorKey): TabGroup => {
      const newGroup: TabGroup = {
        id: createGroupId(),
        name: name.trim().slice(0, 32) || 'Group',
        color,
        collapsed: false,
        createdAt: new Date().toISOString(),
      };
      const welcome = createWelcomeTab(createTabId(), newGroup.id);
      commitTabsAndGroups([...tabsRef.current, welcome], [...tabGroupsRef.current, newGroup]);
      setRuntimeByTabId((prev) => ({ ...prev, [welcome.id]: createInitialRuntime('') }));
      setActiveTabId(welcome.id);
      return newGroup;
    },
    [commitTabsAndGroups]
  );

  const renameOrRecolorGroup = useCallback(
    (groupId: string, patch: { name?: string; color?: TabGroupColorKey }) => {
      const nextGroups = tabGroupsRef.current.map((g) =>
        g.id === groupId
          ? {
              ...g,
              name:
                patch.name !== undefined
                  ? patch.name.trim().slice(0, 32) || g.name
                  : g.name,
              color: patch.color ?? g.color,
            }
          : g
      );
      tabGroupsRef.current = nextGroups;
      setTabGroups(nextGroups);
    },
    []
  );

  const ensureWorkspaceTabGroup = useCallback(
    (
      groupId: string,
      name: string,
      color: TabGroupColorKey,
      identityProfileId?: string | null
    ): string => {
      const existing = tabGroupsRef.current.find((g) => g.id === groupId);
      if (existing) {
        if (
          existing.name !== name ||
          existing.color !== color ||
          (identityProfileId !== undefined && existing.identityProfileId !== identityProfileId)
        ) {
          commitTabsAndGroups(
            tabsRef.current,
            tabGroupsRef.current.map((g) =>
              g.id === groupId
                ? {
                    ...g,
                    name,
                    color,
                    identityProfileId:
                      identityProfileId !== undefined ? identityProfileId : g.identityProfileId,
                  }
                : g
            )
          );
        }
        return groupId;
      }
      const nextGroup: TabGroup = {
        id: groupId,
        name: name.trim().slice(0, 32) || 'Workspace',
        color,
        collapsed: false,
        createdAt: new Date().toISOString(),
        identityProfileId: identityProfileId ?? null,
      };
      commitTabsAndGroups(tabsRef.current, [...tabGroupsRef.current, nextGroup]);
      return groupId;
    },
    [commitTabsAndGroups]
  );

  const assignGroupIdentity = useCallback(
    (groupId: string, profileId: string | null) => {
      const nextGroups = tabGroupsRef.current.map((g) =>
        g.id === groupId ? { ...g, identityProfileId: profileId } : g
      );
      tabGroupsRef.current = nextGroups;
      setTabGroups(nextGroups);
    },
    []
  );

  const toggleGroupCollapsed = useCallback((groupId: string, collapsed?: boolean) => {
    const nextGroups = tabGroupsRef.current.map((g) =>
      g.id === groupId ? { ...g, collapsed: collapsed ?? !g.collapsed } : g
    );
    tabGroupsRef.current = nextGroups;
    setTabGroups(nextGroups);
  }, []);

  const focusGroup = useCallback((groupId: string) => {
    const groups = tabGroupsRef.current;
    const isAlreadyFocused =
      groups.length > 1 &&
      groups.every((g) => (g.id === groupId ? !g.collapsed : g.collapsed));
    const nextGroups = isAlreadyFocused
      ? groups.map((g) => ({ ...g, collapsed: false }))
      : groups.map((g) => ({ ...g, collapsed: g.id !== groupId }));
    tabGroupsRef.current = nextGroups;
    setTabGroups(nextGroups);
  }, []);

  const setAllGroupsCollapsed = useCallback((collapsed: boolean) => {
    const nextGroups = tabGroupsRef.current.map((g) => ({ ...g, collapsed }));
    tabGroupsRef.current = nextGroups;
    setTabGroups(nextGroups);
  }, []);

  const addTabToGroup = useCallback(
    (tabId: string, groupId: string) => {
      if (!tabGroupsRef.current.some((g) => g.id === groupId)) return;
      const nextTabs = tabsRef.current.map((t) =>
        t.id === tabId ? { ...t, pinned: false, groupId } : t
      );
      const nextGroups = tabGroupsRef.current.map((g) =>
        g.id === groupId ? { ...g, collapsed: false } : g
      );
      commitTabsAndGroups(nextTabs, nextGroups);
    },
    [commitTabsAndGroups]
  );

  const removeTabFromGroup = useCallback(
    (tabId: string) => {
      const nextTabs = tabsRef.current.map((t) =>
        t.id === tabId ? { ...t, groupId: null } : t
      );
      commitTabsAndGroups(nextTabs, tabGroupsRef.current);
    },
    [commitTabsAndGroups]
  );

  const ungroupTabs = useCallback(
    (groupId: string) => {
      const nextTabs = tabsRef.current.map((t) =>
        t.groupId === groupId ? { ...t, groupId: null } : t
      );
      const nextGroups = tabGroupsRef.current.filter((g) => g.id !== groupId);
      commitTabsAndGroups(nextTabs, nextGroups);
    },
    [commitTabsAndGroups]
  );

  const closeGroupTabs = useCallback(
    (groupId: string) => {
      const toClose = tabsRef.current.filter((t) => !t.pinned && t.groupId === groupId);
      if (toClose.length === 0) return;
      const closeIds = new Set(toClose.map((t) => t.id));
      const remaining = tabsRef.current.filter((t) => !closeIds.has(t.id));
      cleanupClosedTabResources(toClose);

      if (remaining.length === 0) {
        const fallback = createWelcomeTab();
        commitTabsAndGroups([fallback], []);
        setRuntimeByTabId({ [fallback.id]: createInitialRuntime('') });
        setActiveTabId(fallback.id);
        return;
      }

      const nextGroups = tabGroupsRef.current.filter((g) => g.id !== groupId);
      const reconciled = commitTabsAndGroups(remaining, nextGroups);
      setRuntimeByTabId((prev) => {
        const next = { ...prev };
        for (const id of closeIds) delete next[id];
        return next;
      });
      if (closeIds.has(activeTabIdRef.current)) {
        const firstTab = reconciled.tabs[0];
        if (firstTab) activateTab(firstTab.id);
      }
    },
    [activateTab, cleanupClosedTabResources, commitTabsAndGroups]
  );

  const runGroupGitAction = useCallback(
    async (groupId: string, action: GroupBatchAction) => {
      const group = tabGroupsRef.current.find((g) => g.id === groupId);
      const members = tabsRef.current.filter(
        (t) => !t.pinned && t.groupId === groupId && t.type === 'repo'
      );
      if (!group || members.length === 0) return;

      const labelMap: Record<GroupBatchAction, string> = {
        refresh: 'Refreshed',
        fetch: 'Fetched',
        'fetch-all': 'Fetched (--all)',
        'fetch-prune': 'Fetched & pruned',
        'fetch-tags': 'Fetched tags',
        pull: 'Pulled',
        'pull-ff': 'Pulled (--ff-only)',
        'pull-rebase': 'Pulled (--rebase)',
      };

      let succeeded = 0;
      let failed = 0;
      let skipped = 0;
      const concurrency = 3;
      let cursor = 0;

      const runOne = async (tab: WorkspaceTab) => {
        const rt = runtimeRef.current[tab.id];
        if (rt?.badges.isBusy) {
          skipped += 1;
          return;
        }
        const tName = rt?.repoName || tab.title;
        if (tab.isMock || !tab.repoPath) {
          options.onGitLog?.(
            action === 'refresh' ? 'refresh workspace' : `git ${action}`,
            'ok',
            4,
            '',
            tab.id,
            tName
          );
          succeeded += 1;
          return;
        }

        const started = performance.now();
        setTabBusy(tab.id, true);
        try {
          if (action === 'refresh') {
            await loadTabFull(tab.id, tab.repoPath);
            options.onGitLog?.(
              'refresh status & graph',
              'ok',
              Math.round(performance.now() - started),
              '',
              tab.id,
              tName
            );
          } else {
            const gitAct = action === 'fetch' ? 'fetch-prune' : action;
            const res = await runRealGitAction(tab.repoPath, gitAct);
            options.onGitLog?.(
              res.command || `git ${gitAct}`,
              'ok',
              res.durationMs ?? Math.round(performance.now() - started),
              (res.output || '').trim(),
              tab.id,
              tName
            );
            if (tab.id === activeTabIdRef.current) {
              await loadTabFull(tab.id, tab.repoPath);
            } else {
              await loadTabSummary(tab.id, tab.repoPath);
            }
          }
          succeeded += 1;
        } catch (err) {
          const msg = err instanceof Error ? err.message : `${action} failed`;
          options.onGitLog?.(
            action === 'refresh' ? 'refresh workspace' : `git ${action}`,
            'fail',
            Math.round(performance.now() - started),
            msg,
            tab.id,
            tName
          );
          failed += 1;
        } finally {
          setTabBusy(tab.id, false);
        }
      };

      const workers = Array.from({ length: Math.min(concurrency, members.length) }, async () => {
        while (cursor < members.length) {
          const next = members[cursor++];
          await runOne(next);
        }
      });
      await Promise.all(workers);

      const totalAttempted = members.length - skipped;
      if (failed === 0 && skipped === 0) {
        options.onToast?.(`${labelMap[action]} ${succeeded}/${members.length} repos in ${group.name}`);
      } else {
        const parts = [`${succeeded}/${totalAttempted} succeeded`];
        if (failed > 0) parts.push(`${failed} failed`);
        if (skipped > 0) parts.push(`${skipped} busy/skipped`);
        options.onToast?.(
          `${labelMap[action]} in ${group.name}: ${parts.join(', ')} — check Activity Log`,
          failed > 0
        );
      }
    },
    [loadTabFull, loadTabSummary, options, setTabBusy]
  );

  const reopenClosedTab = useCallback(async () => {
    const stack = [...closedTabRecords];
    while (stack.length > 0) {
      const candidate = stack.shift()!;
      const normKey = normalizeRepoPathKey(candidate.path);
      const alreadyOpen = tabsRef.current.some(
        (t) => t.type === 'repo' && t.repoPath && normalizeRepoPathKey(t.repoPath) === normKey
      );
      if (!alreadyOpen) {
        setClosedTabRecords(stack);
        const restoredGroupId =
          candidate.groupId && tabGroupsRef.current.some((g) => g.id === candidate.groupId)
            ? candidate.groupId
            : null;
        await openRepoInTab(candidate.path, { mode: 'new-tab', groupId: restoredGroupId });
        return true;
      }
    }
    setClosedTabRecords([]);
    return false;
  }, [closedTabRecords, openRepoInTab]);

  const cycleTab = useCallback(
    (delta: 1 | -1) => {
      const list = tabsRef.current;
      if (list.length <= 1) return;
      const idx = list.findIndex((t) => t.id === activeTabIdRef.current);
      const nextIdx = (idx + delta + list.length) % list.length;
      activateTab(list[nextIdx].id);
    },
    [activateTab]
  );

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId]
  );

  const activeRuntime = useMemo(
    () => runtimeByTabId[activeTab.id] ?? createInitialRuntime(''),
    [runtimeByTabId, activeTab.id]
  );

  return {
    hydrated,
    tabs,
    tabGroups,
    activeTabId,
    activeTab,
    activeRuntime,
    runtimeByTabId,
    closedTabsStack,
    activateTab,
    openNewTab,
    openRepoInTab,
    openDemoTab,
    closeTab,
    closeOtherTabs,
    closeTabsToRight,
    closeAllUnpinnedTabs,
    pinTab,
    reorderTabs,
    reorderGroup,
    createGroupFromTab,
    createNewGroupWithTab,
    renameOrRecolorGroup,
    assignGroupIdentity,
    ensureWorkspaceTabGroup,
    toggleGroupCollapsed,
    focusGroup,
    setAllGroupsCollapsed,
    addTabToGroup,
    removeTabFromGroup,
    ungroupTabs,
    closeGroupTabs,
    runGroupGitAction,
    reopenClosedTab,
    cycleTab,
    loadTabFull,
    loadTabSummary,
    refreshTabStatus,
    updateTabRuntime,
    setTabBusy,
  };
}
