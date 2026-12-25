import type {
  CommitAiSettings,
  IpcResult,
  PersistedAppState,
  RecentRepoEntry,
  RepoUiState,
  TerminalDataEvent,
  TerminalExitEvent,
  TerminalPromptEvent,
  TerminalSessionInfo,
  TerminalShellOption,
} from '../../electron/types';

export type {
  ActiveGitOperation,
  ApiModelConfig,
  ApiModelProvider,
  AutoFetchInterval,
  AutoFetchScope,
  BlameLineEntry,
  CiCheckStatus,
  ClosedTabRecord,
  CommitAiEngine,
  CommitAiSettings,
  CommitOptions,
  CommitPrefixRule,
  CompareChangedFile,
  CompareCommitItem,
  CompareMode,
  CompareSummaryResult,
  ConflictFileVersions,
  ExternalToolId,
  ExternalToolInfo,
  FileHistoryEntry,
  GitHostAccount,
  GitHostProvider,
  GitIdentityProfile,
  GitOperationKind,
  HostPullRequest,
  InteractiveRebaseAction,
  InteractiveRebasePlanItem,
  InteractiveRebasePreflight,
  McpServerConfig,
  PersistedAppState,
  PersistedTabEntry,
  ProjectWorkspace,
  RecentRepoEntry,
  ReflogEntry,
  RepoUiState,
  RowDensity,
  TabGroup,
  TabGroupColorKey,
  TerminalDataEvent,
  TerminalExitEvent,
  TerminalPromptEvent,
  TerminalSessionInfo,
  TerminalShellOption,
  UpdateCheckResult,
  WindowBoundsState,
  WorkspaceRepoEntry,
} from '../../electron/types';

export const DEFAULT_WEB_COMMIT_AI: CommitAiSettings = {
  preferredEngine: 'auto',
  activeApiModelId: null,
  apiModels: [],
  activeMcpServerId: null,
  mcpServers: [],
  defaultCommitStyle: 'conventional',
  extraSkillRules: '',
  fallbackToLocalSkill: true,
  defaultSignoff: false,
  defaultGpgSign: false,
};

const WEB_STATE_KEY = 'jejakgit_web_persisted_state_v1';

type RepoChangedPayload = { repoPath: string; reason?: string };
const webRepoChangedListeners = new Set<(payload: RepoChangedPayload) => void>();
let webSseSource: EventSource | null = null;
let webSseRepoPath: string | null = null;

function closeWebSse() {
  if (webSseSource) {
    try {
      webSseSource.close();
    } catch {
      // ignore
    }
    webSseSource = null;
  }
  webSseRepoPath = null;
}

export const isDesktop: boolean =
  typeof window !== 'undefined' && Boolean(window.jejakGitApi);

function createWebDefaultState(): PersistedAppState {
  const recentRepos: RecentRepoEntry[] = [];

  return {
    schemaVersion: 10,
    lastOpenRepoPath: null,
    openTabs: [],
    tabGroups: [],
    activeTabId: null,
    workspaces: [],
    activeWorkspaceId: null,
    closedRepoPaths: [],
    closedTabRecords: [],
    recentRepos,
    identityProfiles: [],
    externalTools: {},
    windowBounds: { width: 1400, height: 880, isMaximized: false },
    layout: {
      leftSidebarWidth: 230,
      rightInspectorWidth: 336,
      bottomInspectorHeight: 290,
      changesLeftWidth: 360,
      logDrawerOpen: false,
      logDrawerHeight: 180,
      terminalDrawerOpen: false,
      terminalDrawerHeight: 240,
      commitInfoHeight: 280,
      commitInfoCollapsed: false,
    },
    preferences: {
      confirmDestructiveActions: true,
      fetchOnRepoOpen: false,
      defaultBranchName: 'main',
      themePreset: 'slate-indigo',
      layoutMode: 'focused-bottom-split',
      inspectorPosition: 'bottom',
      refsDrawerOpen: true,
      rowDensity: 'comfortable',
      diffFontSize: 12,
      welcomeBackgroundPath: null,
      welcomeBackgroundDim: 65,
      welcomeBackgroundBlur: 4,
      autoFetchInterval: 'off',
      autoFetchScope: 'pinned-active',
      notifyOnRemoteAhead: true,
      updateFeedUrl: '',
      workspaceSidebarOpen: true,
    },
    commitAi: { ...DEFAULT_WEB_COMMIT_AI, mcpServers: [] },
    hostAccounts: [],
    repoStates: {},
    recentPaletteCommands: [],
  };
}

function readWebState(): PersistedAppState {
  try {
    const raw = localStorage.getItem(WEB_STATE_KEY);
    if (!raw) return createWebDefaultState();
    const parsed = JSON.parse(raw) as Partial<PersistedAppState> & { schemaVersion?: number };
    const base = createWebDefaultState();
    const merged: PersistedAppState = {
      ...base,
      ...parsed,
      schemaVersion: 10,
      layout: parsed.layout ? { ...base.layout, ...parsed.layout } : base.layout,
      preferences: parsed.preferences
        ? { ...base.preferences, ...parsed.preferences }
        : base.preferences,
      commitAi: parsed.commitAi
        ? { ...base.commitAi, ...parsed.commitAi }
        : base.commitAi,
      workspaces: Array.isArray(parsed.workspaces) ? parsed.workspaces : base.workspaces,
      activeWorkspaceId: parsed.activeWorkspaceId ?? base.activeWorkspaceId,
      tabGroups: Array.isArray(parsed.tabGroups) ? parsed.tabGroups : base.tabGroups,
      openTabs: Array.isArray(parsed.openTabs)
        ? parsed.openTabs.map((t) => ({ ...t, groupId: t.groupId ?? null }))
        : base.openTabs,
      closedRepoPaths: Array.isArray(parsed.closedRepoPaths)
        ? parsed.closedRepoPaths.slice(0, 15)
        : base.closedRepoPaths,
      closedTabRecords: Array.isArray(parsed.closedTabRecords)
        ? parsed.closedTabRecords.slice(0, 15)
        : Array.isArray(parsed.closedRepoPaths)
        ? parsed.closedRepoPaths.slice(0, 15).map((p) => ({ path: p, groupId: null }))
        : base.closedTabRecords,
      activeTabId: parsed.activeTabId ?? base.activeTabId,
    };
    if ((parsed.schemaVersion ?? 1) < 2 && merged.openTabs.length === 0 && merged.lastOpenRepoPath) {
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `tab-${Date.now()}`;
      merged.openTabs = [
        { id, type: 'repo', repoPath: merged.lastOpenRepoPath, pinned: false, groupId: null },
      ];
      merged.activeTabId = id;
    }
    return merged;
  } catch {
    return createWebDefaultState();
  }
}

function writeWebState(state: PersistedAppState) {
  try {
    localStorage.setItem(WEB_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function unwrapIpc<T>(res: IpcResult<T>): T {
  if (!res.ok) {
    throw new Error(res.stderr?.trim() || res.error || 'IPC operation failed');
  }
  return res.data;
}

export const platformAdapter = {
  isDesktop,

  async getState(): Promise<PersistedAppState> {
    if (isDesktop && window.jejakGitApi) {
      return unwrapIpc(await window.jejakGitApi.getState());
    }
    return readWebState();
  },

  async patchState(patch: Partial<PersistedAppState>): Promise<PersistedAppState> {
    if (isDesktop && window.jejakGitApi) {
      return unwrapIpc(await window.jejakGitApi.patchState(patch));
    }
    const cur = readWebState();
    const next: PersistedAppState = {
      ...cur,
      ...patch,
      layout: patch.layout ? { ...cur.layout, ...patch.layout } : cur.layout,
      preferences: patch.preferences
        ? { ...cur.preferences, ...patch.preferences }
        : cur.preferences,
      commitAi: patch.commitAi
        ? { ...cur.commitAi, ...patch.commitAi }
        : cur.commitAi,
    };
    writeWebState(next);
    return next;
  },

  async updateRepoUiState(
    repoPath: string,
    patch: Partial<RepoUiState>
  ): Promise<PersistedAppState> {
    if (isDesktop && window.jejakGitApi) {
      return unwrapIpc(await window.jejakGitApi.updateRepoUiState(repoPath, patch));
    }
    const cur = readWebState();
    const prevRepo = cur.repoStates[repoPath] ?? {
      lastSelectedCommitSha: null,
      filterQuery: '',
      filterScope: 'all' as const,
      hideMerges: false,
      diffViewMode: 'unified' as const,
      expandedSections: {
        local: true,
        remote: true,
        tags: true,
        stashes: true,
        prs: false,
        submodules: false,
      },
      expandedRemotes: {},
      rightPanelTab: 'commit' as const,
    };
    const next: PersistedAppState = {
      ...cur,
      repoStates: {
        ...cur.repoStates,
        [repoPath]: { ...prevRepo, ...patch },
      },
    };
    writeWebState(next);
    return next;
  },

  async recordRecentRepo(entry: RecentRepoEntry): Promise<PersistedAppState> {
    if (isDesktop && window.jejakGitApi) {
      return unwrapIpc(await window.jejakGitApi.recordRecentRepo(entry));
    }
    const cur = readWebState();
    const filtered = cur.recentRepos.filter(
      (r) => r.path.toLowerCase() !== entry.path.toLowerCase()
    );
    const next: PersistedAppState = {
      ...cur,
      lastOpenRepoPath: entry.path,
      recentRepos: [entry, ...filtered].slice(0, 20),
    };
    writeWebState(next);
    return next;
  },

  async removeRecentRepo(repoPath: string): Promise<PersistedAppState> {
    if (isDesktop && window.jejakGitApi) {
      return unwrapIpc(await window.jejakGitApi.removeRecentRepo(repoPath));
    }
    const cur = readWebState();
    const next: PersistedAppState = {
      ...cur,
      lastOpenRepoPath:
        cur.lastOpenRepoPath?.toLowerCase() === repoPath.toLowerCase()
          ? null
          : cur.lastOpenRepoPath,
      recentRepos: cur.recentRepos.filter(
        (r) => r.path.toLowerCase() !== repoPath.toLowerCase()
      ),
    };
    writeWebState(next);
    return next;
  },

  async copyText(text: string): Promise<void> {
    if (isDesktop && window.jejakGitApi) {
      unwrapIpc(await window.jejakGitApi.copyText(text));
      return;
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
  },

  async openExternal(url: string): Promise<void> {
    if (isDesktop && window.jejakGitApi) {
      unwrapIpc(await window.jejakGitApi.openExternal(url));
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  },

  async watchRepo(repoPath: string): Promise<{ watching: boolean; fallbackPolling: boolean }> {
    if (isDesktop && window.jejakGitApi) {
      return unwrapIpc(await window.jejakGitApi.watchRepo(repoPath));
    }
    if (typeof EventSource === 'undefined') {
      return { watching: false, fallbackPolling: true };
    }
    if (webSseSource && webSseRepoPath === repoPath && webSseSource.readyState !== EventSource.CLOSED) {
      return { watching: true, fallbackPolling: false };
    }
    closeWebSse();
    webSseRepoPath = repoPath;
    return await new Promise<{ watching: boolean; fallbackPolling: boolean }>((resolve) => {
      let settled = false;
      const finish = (result: { watching: boolean; fallbackPolling: boolean }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve(result);
      };

      const source = new EventSource(`/api/events?repo=${encodeURIComponent(repoPath)}`);
      webSseSource = source;

      const timeout = setTimeout(() => {
        finish({ watching: source.readyState === EventSource.OPEN, fallbackPolling: source.readyState !== EventSource.OPEN });
      }, 1800);

      source.addEventListener('ready', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data || '{}');
          finish({
            watching: Boolean(parsed.watching),
            fallbackPolling: parsed.fallbackPolling !== false ? !parsed.watching : false,
          });
        } catch {
          finish({ watching: true, fallbackPolling: false });
        }
      });

      source.addEventListener('repoChanged', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data || '{}');
          if (parsed && typeof parsed.repoPath === 'string') {
            for (const listener of webRepoChangedListeners) {
              listener({ repoPath: parsed.repoPath, reason: parsed.reason });
            }
          }
        } catch {
          // ignore malformed SSE payload
        }
      });

      source.onerror = () => {
        if (!settled) {
          closeWebSse();
          finish({ watching: false, fallbackPolling: true });
        }
      };
    });
  },

  async unwatchRepo(repoPath: string): Promise<void> {
    if (isDesktop && window.jejakGitApi) {
      unwrapIpc(await window.jejakGitApi.unwatchRepo(repoPath));
      return;
    }
    if (webSseRepoPath && webSseRepoPath.toLowerCase() === repoPath.toLowerCase()) {
      closeWebSse();
    }
  },

  onRepoChanged(
    cb: (payload: { repoPath: string; reason?: string }) => void
  ): () => void {
    if (isDesktop && window.jejakGitApi?.onRepoChanged) {
      return window.jejakGitApi.onRepoChanged((raw) => {
        if (typeof raw === 'string') cb({ repoPath: raw, reason: 'git' });
        else if (raw && typeof raw.repoPath === 'string') cb(raw);
      });
    }
    webRepoChangedListeners.add(cb);
    return () => {
      webRepoChangedListeners.delete(cb);
    };
  },

  onWindowFocus(cb: () => void): () => void {
    if (isDesktop && window.jejakGitApi?.onWindowFocus) {
      return window.jejakGitApi.onWindowFocus(cb);
    }
    return () => {};
  },

  onOpenRepo(cb: (repoPath: string) => void): () => void {
    if (isDesktop && window.jejakGitApi?.onOpenRepo) {
      return window.jejakGitApi.onOpenRepo(cb);
    }
    return () => {};
  },

  async openDataFolder(): Promise<string | null> {
    if (isDesktop && window.jejakGitApi?.openDataFolder) {
      return unwrapIpc(await window.jejakGitApi.openDataFolder());
    }
    return null;
  },

  async showItemInFolder(targetPath: string): Promise<void> {
    if (isDesktop && window.jejakGitApi) {
      unwrapIpc(await window.jejakGitApi.showItemInFolder(targetPath));
      return;
    }
    await this.copyText(targetPath);
  },

  async listTerminalShells(): Promise<TerminalShellOption[]> {
    if (isDesktop && window.jejakGitApi) {
      return unwrapIpc(await window.jejakGitApi.listTerminalShells());
    }
    return [];
  },

  async createTerminalSession(opts?: {
    cwd?: string;
    shellId?: string;
  }): Promise<TerminalSessionInfo> {
    if (isDesktop && window.jejakGitApi) {
      return unwrapIpc(await window.jejakGitApi.createTerminalSession(opts));
    }
    throw new Error('Integrated terminal is available in the JejakGit desktop app.');
  },

  async executeTerminalCommand(
    sessionId: string,
    command: string
  ): Promise<{ ok: boolean; busy: boolean }> {
    if (isDesktop && window.jejakGitApi) {
      return unwrapIpc(await window.jejakGitApi.executeTerminalCommand(sessionId, command));
    }
    return { ok: false, busy: false };
  },

  async writeTerminalInput(sessionId: string, data: string): Promise<boolean> {
    if (isDesktop && window.jejakGitApi) {
      return unwrapIpc(await window.jejakGitApi.writeTerminalInput(sessionId, data));
    }
    return false;
  },

  async interruptTerminalSession(sessionId: string): Promise<TerminalSessionInfo | null> {
    if (isDesktop && window.jejakGitApi) {
      return unwrapIpc(await window.jejakGitApi.interruptTerminalSession(sessionId));
    }
    return null;
  },

  async closeTerminalSession(sessionId: string): Promise<boolean> {
    if (isDesktop && window.jejakGitApi) {
      return unwrapIpc(await window.jejakGitApi.closeTerminalSession(sessionId));
    }
    return false;
  },

  onTerminalData(cb: (payload: TerminalDataEvent) => void): () => void {
    if (isDesktop && window.jejakGitApi?.onTerminalData) {
      return window.jejakGitApi.onTerminalData(cb);
    }
    return () => {};
  },

  onTerminalPrompt(cb: (payload: TerminalPromptEvent) => void): () => void {
    if (isDesktop && window.jejakGitApi?.onTerminalPrompt) {
      return window.jejakGitApi.onTerminalPrompt(cb);
    }
    return () => {};
  },

  onTerminalExit(cb: (payload: TerminalExitEvent) => void): () => void {
    if (isDesktop && window.jejakGitApi?.onTerminalExit) {
      return window.jejakGitApi.onTerminalExit(cb);
    }
    return () => {};
  },
};
