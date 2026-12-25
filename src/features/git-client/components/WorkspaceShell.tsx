import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Button, Input, Modal } from '../../../components/ui';
import { MOCK_PULL_REQUESTS } from '../mockData';
import type {
  BranchRef,
  CommitDetails,
  CommitItem,
  GitLogEntry,
  ProjectWorkspace,
  TabGroup,
  WorkingFile,
  WorkspaceTab,
} from '../types';
import {
  addRealRemote,
  addGitignoreRuleClient,
  addWorktreeClient,
  applyRealHunk,
  applyRealStash,
  applyStashPatchClient,
  checkForUpdatesClient,
  checkUndoRealCommit,
  checkoutRealRef,
  cherryPickRealCommit,
  clearRealStashes,
  createRealBranch,
  createRealCommit,
  createRealTag,
  deleteBackupRefClient,
  deleteRealBranch,
  deleteRealRemoteBranch,
  deleteRealRemoteTag,
  deleteRealTag,
  detectExternalToolsClient,
  discardAllRealUnstaged,
  discardRealFile,
  dropRealStash,
  fetchHostPullRequestsClient,
  fetchRealCommitDetails,
  fetchRealCommitPatch,
  fetchRealDiff,
  fetchRealIgnoredFiles,
  fetchRealRemote,
  fetchRepoIdentity,
  generateCommitMessageWithSkill,
  listWorktreesClient,
  mergeRealRef,
  normalizeRepoPathKey,
  openExternalToolClient,
  openRealRepo,
  pullRealBranch,
  pushRealBranch,
  pushRealTag,
  rebaseRealRef,
  removeGitignoreRuleClient,
  removeRealRemote,
  removeWorktreeClient,
  renameRealBranch,
  resetRealCommit,
  resolveRealConflict,
  restoreBackupRefClient,
  revertRealCommit,
  runGitOperationAction,
  runRealGitAction,
  setRealRemoteUrl,
  setRepoLocalIdentityClient,
  showRealStash,
  stageRealFiles,
  stashBranchReal,
  syncRealSubmodule,
  unstageRealFiles,
  updateRealSubmodule,
  type GitRemoteAction,
  type UndoCommitCheckResult,
  type WorktreeItem,
} from '../api/gitApi';
import {
  DEFAULT_WEB_COMMIT_AI,
  platformAdapter,
  type CiCheckStatus,
  type CommitAiSettings,
  type CommitOptions,
  type CommitPrefixRule,
  type ExternalToolId,
  type ExternalToolInfo,
  type GitHostAccount,
  type GitIdentityProfile,
  type GitOperationKind,
  type HostPullRequest,
  type PersistedAppState,
  type UpdateCheckResult,
} from '../../../services/platformAdapter';
import {
  parseCommitMessageText,
  type CommitStyleMode,
} from '../../../skills/commitSkill';
import {
  DEFAULT_EXPANDED_SECTIONS,
  useWorkspaceTabs,
} from '../hooks/useWorkspaceTabs';
import { useWorkspaces } from '../hooks/useWorkspaces';
import { WorkspaceSidebar } from './WorkspaceSidebar';
import {
  WorkspaceManagerModal,
  type WorkspaceDraftRepo,
} from './WorkspaceManagerModal';
import { TabBar } from './TabBar';
import type { TabGroupEditorTarget } from './TabGroupEditorPopover';
import { TAB_GROUP_COLORS } from '../utils/tabGroupHelpers';
import { ActionToolbar, type ToolbarOverlay } from './ActionToolbar';
import { ActivityRail, type WorkspaceViewMode } from './ActivityRail';
import { BottomCommitInspector } from './BottomCommitInspector';
import { ChangesWorkspace } from './ChangesWorkspace';
import { WelcomeView } from './WelcomeView';
import { MissingRepoRecovery } from './MissingRepoRecovery';
import { LeftSidebar } from './LeftSidebar';
import { CommitHistoryPanel, type HistoryFilters } from './CommitHistoryPanel';
import { CommitInspectorPanel } from './CommitInspectorPanel';
import { RepoManagerModal } from './RepoManagerModal';
import { RepoSwitcherDropdown } from './RepoSwitcherDropdown';
import { BranchSwitcherPopover } from './BranchSwitcherPopover';
import { StashCreatePopover, StashManagerPopover } from './StashManagerPopover';
import { StatusBar, type StatusIndicator } from './StatusBar';
import { ContextMenu } from './ContextMenu';
import { GitActionModal } from './GitActionModal';
import { DiffViewer } from './DiffViewer';
import { CommandPalette, type CommandPaletteMode, type PaletteCommand } from './CommandPalette';
import { DetachedHeadBanner } from './DetachedHeadBanner';
import { OperationBanner } from './OperationBanner';
import { ConflictResolverModal } from './ConflictResolverModal';
import { ReflogPanel } from './ReflogPanel';
import { FileHistoryModal } from './FileHistoryModal';
import { CompareView } from './CompareView';
import { InteractiveRebaseModal } from './InteractiveRebaseModal';
import { RewordCommitModal } from './RewordCommitModal';
import { CreatePullRequestModal } from './CreatePullRequestModal';
import { GitLogDrawer } from './GitLogDrawer';
import { IntegratedTerminalDrawer } from './IntegratedTerminalDrawer';
import { AdvanceCommitModal } from './AdvanceCommitModal';
import { SettingsModal, type SettingsTab } from './SettingsModal';
import { useContextMenu } from '../hooks/useContextMenu';
import { buildGitContextMenuItems, type GitModalRequest } from '../utils/gitContextMenuItems';

interface ToastItem {
  id: number;
  text: string;
  isError?: boolean;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
}

export const WorkspaceShell: React.FC = () => {
  const isMac = useMemo(
    () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || ''),
    []
  );
  const isWindows = useMemo(
    () => typeof navigator !== 'undefined' && /Win/i.test(navigator.platform || navigator.userAgent || ''),
    []
  );

  // Global App Layout & Recent History
  const [recentRepos, setRecentRepos] = useState<string[]>([]);
  const [recentCmdIds, setRecentCmdIds] = useState<string[]>([]);
  const [leftWidth, setLeftWidth] = useState<number>(230);
  const [rightWidth, setRightWidth] = useState<number>(336);
  const [bottomInspectorHeight, setBottomInspectorHeight] = useState<number>(290);
  const [bottomInspectorCollapsed, setBottomInspectorCollapsed] = useState<boolean>(false);
  const [changesLeftWidth, setChangesLeftWidth] = useState<number>(360);
  const [workspaceView, setWorkspaceView] = useState<WorkspaceViewMode>('history');
  const [draggingSide, setDraggingSide] = useState<'left' | 'right' | 'bottom' | null>(null);
  const [commitInfoHeight, setCommitInfoHeight] = useState<number>(280);
  const [commitInfoCollapsed, setCommitInfoCollapsed] = useState<boolean>(false);
  const [logOpen, setLogOpen] = useState<boolean>(false);
  const [terminalOpen, setTerminalOpen] = useState<boolean>(false);
  const [terminalHeight, setTerminalHeight] = useState<number>(240);
  const [logScope, setLogScope] = useState<'current' | 'all'>('current');
  const [gitLogs, setGitLogs] = useState<GitLogEntry[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [statusIndicator, setStatusIndicator] = useState<StatusIndicator>({
    kind: 'idle',
    message: 'No repository open',
  });

  const notify = useCallback(
    (
      text: string,
      isError = false,
      action?: { label: string; onClick: () => void | Promise<void> }
    ) => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [
        ...prev,
        { id, text, isError, actionLabel: action?.label, onAction: action?.onClick },
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, action ? 6000 : 3500);
    },
    []
  );

  const [identityProfiles, setIdentityProfiles] = useState<GitIdentityProfile[]>([]);
  const [externalToolsOverrides, setExternalToolsOverrides] = useState<
    Partial<Record<ExternalToolId, string>>
  >({});
  const [detectedExternalTools, setDetectedExternalTools] = useState<ExternalToolInfo[]>([]);
  const [repoIdentity, setRepoIdentity] = useState<{
    localName: string | null;
    localEmail: string | null;
    effectiveName: string | null;
    effectiveEmail: string | null;
  } | null>(null);
  const [hostAccounts, setHostAccounts] = useState<GitHostAccount[]>([]);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab | undefined>(undefined);
  const [hostPrState, setHostPrState] = useState<{
    matchedAccountId: string | null;
    hostWebUrl: string | null;
    pullRequests: HostPullRequest[];
    commitChecksBySha: Record<string, CiCheckStatus>;
  }>({ matchedAccountId: null, hostWebUrl: null, pullRequests: [], commitChecksBySha: {} });
  const [commitLimit, setCommitLimit] = useState<number>(400);
  const [loadingMoreCommits, setLoadingMoreCommits] = useState<boolean>(false);
  const [updateStatus, setUpdateStatus] = useState<UpdateCheckResult | null>(null);
  const [updateChecking, setUpdateChecking] = useState<boolean>(false);
  const [updateModalOpen, setUpdateModalOpen] = useState<boolean>(false);
  const [updateDownloading, setUpdateDownloading] = useState<boolean>(false);
  const [updateDownloadedPath, setUpdateDownloadedPath] = useState<string | null>(null);
  const prevBehindByTabRef = useRef<Record<string, number>>({});

  const appendLogRef = useRef<
    ((
      command: string,
      status: 'ok' | 'fail',
      durationMs: number,
      output?: string,
      tabId?: string,
      logRepoName?: string
    ) => void) | null
  >(null);

  // Multi-Tab Workspace Engine
  const {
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
  } = useWorkspaceTabs({
    onHydratedLayout: (persisted) => {
      setLeftWidth(persisted.layout.leftSidebarWidth);
      setRightWidth(persisted.layout.rightInspectorWidth);
      setBottomInspectorHeight(persisted.layout.bottomInspectorHeight ?? 290);
      setChangesLeftWidth(persisted.layout.changesLeftWidth ?? 360);
      setLogOpen(persisted.layout.logDrawerOpen);
      setTerminalOpen(Boolean(persisted.layout.terminalDrawerOpen));
      setTerminalHeight(persisted.layout.terminalDrawerHeight ?? 240);
      setCommitInfoHeight(persisted.layout.commitInfoHeight ?? 280);
      setCommitInfoCollapsed(Boolean(persisted.layout.commitInfoCollapsed));
      setRecentCmdIds(persisted.recentPaletteCommands || []);
      if (persisted.commitAi) setCommitAi(persisted.commitAi);
      if (persisted.preferences) setPreferences(persisted.preferences);
      if (Array.isArray(persisted.identityProfiles)) setIdentityProfiles(persisted.identityProfiles);
      if (persisted.externalTools) setExternalToolsOverrides(persisted.externalTools);
      if (Array.isArray(persisted.hostAccounts)) setHostAccounts(persisted.hostAccounts);
      if (persisted.repoStates) {
        const prefixMap: Record<string, CommitPrefixRule> = {};
        for (const [rp, rs] of Object.entries(persisted.repoStates)) {
          if (rs?.commitPrefix) {
            prefixMap[normalizeRepoPathKey(rp)] = rs.commitPrefix;
          }
        }
        setCommitPrefixByRepo(prefixMap);
      }
    },
    onRepoRecordRecent: setRecentRepos,
    onToast: notify,
    onGitLog: (cmd, status, durationMs, output, tabId, logRepoName) =>
      appendLogRef.current?.(cmd, status, durationMs, output, tabId, logRepoName),
  });

  const {
    workspaces,
    activeWorkspace,
    batchBusy: workspaceBatchBusy,
    summaryByRepoPath: workspaceSummaryByPath,
    createWorkspace,
    updateWorkspace,
    deleteWorkspace,
    selectWorkspace,
    switchToSpace,
    openAllWorkspaceTabs,
    runWorkspaceBatchAction,
  } = useWorkspaces({
    tabs,
    activeTabId,
    runtimeByTabId,
    openRepoInTab,
    ensureWorkspaceTabGroup,
    loadTabFull,
    loadTabSummary,
    setTabBusy,
    onToast: notify,
    onGitLog: (cmd, status, durationMs, output, tabId, logRepoName) =>
      appendLogRef.current?.(cmd, status, durationMs, output, tabId, logRepoName),
  });

  const [workspaceModal, setWorkspaceModal] = useState<{
    open: boolean;
    editing: ProjectWorkspace | null;
    initialRepos?: WorkspaceDraftRepo[];
    initialName?: string;
  }>({ open: false, editing: null });

  // Derived active tab workspace state
  const isWelcomeTab = activeTab.type === 'welcome';
  const isMissingRepoError = activeTab.type === 'repo' && Boolean(activeRuntime.error);
  const hasRepo = activeTab.type === 'repo' && !activeRuntime.error;
  const isMock = Boolean(activeTab.isMock || activeRuntime.isMock);
  const repoPath = activeTab.repoPath ?? undefined;
  const repoName = activeRuntime.repoName || activeTab.title;
  const headBranch = activeRuntime.badges.branch || 'main';
  const isDetached = Boolean(activeRuntime.badges.isDetached);
  const ahead = activeRuntime.badges.ahead;
  const behind = activeRuntime.badges.behind;
  const commits = activeRuntime.commits;
  const workingFiles = activeRuntime.workingFiles;
  const conflictCount = useMemo(
    () => workingFiles.filter((f) => f.isConflict).length,
    [workingFiles]
  );
  const unstagedCount = useMemo(
    () => workingFiles.filter((f) => !f.staged && !f.isConflict).length,
    [workingFiles]
  );
  const stagedCount = useMemo(
    () => workingFiles.filter((f) => f.staged && !f.isConflict).length,
    [workingFiles]
  );
  const dirtyCount = useMemo(
    () =>
      typeof activeRuntime.badges.dirtyCount === 'number'
        ? activeRuntime.badges.dirtyCount
        : new Set(workingFiles.map((f) => f.path)).size,
    [activeRuntime.badges.dirtyCount, workingFiles]
  );
  const localBranches = activeRuntime.localBranches;
  const remoteBranches = activeRuntime.remoteBranches;
  const tagsMeta = activeRuntime.tags;
  const stashes = activeRuntime.stashes;
  const remotes = activeRuntime.remotes;
  const submodules = activeRuntime.submodules;
  const hasRemotes = remotes.length > 0;
  const selectedSha = activeRuntime.selectedCommitSha || '';
  const inspectorTab: 'commit' | 'wip' =
    activeRuntime.rightPanelTab === 'working' ? 'wip' : 'commit';
  const amendChecked = activeRuntime.commitAmend;
  const diffMode = activeRuntime.diffViewMode;
  const expandedSections = activeRuntime.expandedSections || DEFAULT_EXPANDED_SECTIONS;
  const expandedRemotes = activeRuntime.expandedRemotes || {};

  const filters: HistoryFilters = useMemo(
    () => ({
      query: activeRuntime.historyFilterQuery,
      branchFilter: activeRuntime.historyBranchFilter,
      currentBranchOnly: activeRuntime.filterScope === 'current',
      hideMerges: activeRuntime.hideMerges,
      author: activeRuntime.filterAuthor,
      dateRange: activeRuntime.filterDateRange,
    }),
    [
      activeRuntime.historyFilterQuery,
      activeRuntime.historyBranchFilter,
      activeRuntime.filterScope,
      activeRuntime.hideMerges,
      activeRuntime.filterAuthor,
      activeRuntime.filterDateRange,
    ]
  );

  const isHistoryFiltered = Boolean(
    filters.query.trim() ||
      filters.branchFilter ||
      filters.currentBranchOnly ||
      filters.hideMerges ||
      filters.author !== 'all' ||
      filters.dateRange !== 'all'
  );

  // Per-view transient UI state
  const [pulseSha, setPulseSha] = useState<string | null>(null);
  const [commitDetails, setCommitDetails] = useState<CommitDetails | null>(null);
  const [commitDetailsLoading, setCommitDetailsLoading] = useState<boolean>(false);
  const [commitDetailsError, setCommitDetailsError] = useState<string | null>(null);
  const [repoRefreshNonce, setRepoRefreshNonce] = useState<number>(0);

  const [diffModal, setDiffModal] = useState<{
    title: string;
    diffText: string;
    workingFileState?: 'unstaged' | 'staged' | null;
    filePath?: string;
    stashRef?: string;
  } | null>(null);

  const historyFilterRef = useRef<HTMLInputElement | null>(null);
  const sidebarFilterRef = useRef<HTMLInputElement | null>(null);

  // Single Active Overlay & Anchor Refs
  const [activeOverlay, setActiveOverlay] = useState<ToolbarOverlay>('none');
  const repoAnchorRef = useRef<HTMLButtonElement | null>(null);
  const branchLeftAnchorRef = useRef<HTMLButtonElement | null>(null);
  const branchCenterAnchorRef = useRef<HTMLButtonElement | null>(null);
  const stashAnchorRef = useRef<HTMLDivElement | null>(null);
  const popAnchorRef = useRef<HTMLDivElement | null>(null);

  // Modals & Diagnostics
  const [repoModalInitialTab, setRepoModalInitialTab] = useState<'open' | 'init' | 'clone'>('open');
  const [showRepoModal, setShowRepoModal] = useState<boolean>(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState<boolean>(false);
  const [showPalette, setShowPalette] = useState<boolean>(false);
  const [paletteMode, setPaletteMode] = useState<CommandPaletteMode>('commands');
  const [showAdvanceCommit, setShowAdvanceCommit] = useState<boolean>(false);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [conflictModalFile, setConflictModalFile] = useState<string | null>(null);
  const [operationBusy, setOperationBusy] = useState<boolean>(false);
  const [abortOpConfirm, setAbortOpConfirm] = useState<GitOperationKind | null>(null);
  const [reflogRefreshToken, setReflogRefreshToken] = useState<number>(0);
  const [aiSourceBadge, setAiSourceBadge] = useState<string | null>(null);
  const [commitAi, setCommitAi] = useState<CommitAiSettings>(() => ({
    ...DEFAULT_WEB_COMMIT_AI,
    mcpServers: [],
  }));
  const [preferences, setPreferences] = useState<PersistedAppState['preferences']>({
    confirmDestructiveActions: true,
    fetchOnRepoOpen: false,
    defaultBranchName: 'main',
    themePreset: 'slate-indigo',
    layoutMode: 'focused-bottom-split',
    inspectorPosition: 'bottom',
    refsDrawerOpen: true,
  });

  const handleLoadWorkingDiff = useCallback(
    async (wf: WorkingFile) => {
      if (!repoPath) return '';
      return fetchRealDiff(repoPath, wf.path, undefined, wf.staged);
    },
    [repoPath]
  );

  const handleOpenConflictResolver = useCallback((filePath: string) => {
    setConflictModalFile(filePath);
  }, []);

  const [fileHistoryModal, setFileHistoryModal] = useState<{
    filePath: string;
    tab: 'history' | 'blame';
    rev?: string;
  } | null>(null);
  const [compareModal, setCompareModal] = useState<{
    baseRef: string;
    targetRef: string;
  } | null>(null);
  const [compareBaseRef, setCompareBaseRef] = useState<string | null>(null);
  const [interactiveRebaseBaseSha, setInteractiveRebaseBaseSha] = useState<string | null>(null);
  const [rewordTargetCommit, setRewordTargetCommit] = useState<CommitItem | null>(null);
  const [rewordBackupNotice, setRewordBackupNotice] = useState<{
    tabId: string;
    repoPath: string;
    backupRef: string;
    shortSha: string;
  } | null>(null);
  const [restoreBackupBusy, setRestoreBackupBusy] = useState(false);
  const [commitPrefixByRepo, setCommitPrefixByRepo] = useState<Record<string, CommitPrefixRule>>({});
  const [worktrees, setWorktrees] = useState<WorktreeItem[]>([]);
  const [addWorktreeOpen, setAddWorktreeOpen] = useState(false);
  const [wtPath, setWtPath] = useState('');
  const [wtBranch, setWtBranch] = useState('');
  const [wtCreateBranch, setWtCreateBranch] = useState(true);
  const [wtBusy, setWtBusy] = useState(false);
  const [wtError, setWtError] = useState<string | null>(null);
  const [removeWorktreeTarget, setRemoveWorktreeTarget] = useState<WorktreeItem | null>(null);
  const [wtRemoveBusy, setWtRemoveBusy] = useState(false);
  const [createPrOpen, setCreatePrOpen] = useState(false);

  // Apply theme & bento layout attributes to :root immediately
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = preferences.themePreset || 'slate-indigo';
    root.dataset.layout = preferences.layoutMode || 'focused-bottom-split';
  }, [preferences.themePreset, preferences.layoutMode]);
  const [gitModal, setGitModal] = useState<GitModalRequest | null>(null);
  const [dirtyCheckoutGuard, setDirtyCheckoutGuard] = useState<{
    tabId: string;
    repoPath: string;
    targetRef: string;
    isRemote: boolean;
    error: string;
  } | null>(null);
  const [forcePushConfirm, setForcePushConfirm] = useState<boolean>(false);
  const [discardTarget, setDiscardTarget] = useState<WorkingFile | null>(null);
  const [busyCloseConfirmTab, setBusyCloseConfirmTab] = useState<WorkspaceTab | null>(null);
  const [closeGroupConfirm, setCloseGroupConfirm] = useState<{
    group: TabGroup;
    members: WorkspaceTab[];
  } | null>(null);
  const [groupEditorTarget, setGroupEditorTarget] = useState<TabGroupEditorTarget | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [undoRemoteConfirm, setUndoRemoteConfirm] = useState<{
    tabId: string;
    repoPath: string;
    info: UndoCommitCheckResult;
  } | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);

  const [activeSidebarKey, setActiveSidebarKey] = useState<string | null>(null);
  const [contextActiveSidebarKey, setContextActiveSidebarKey] = useState<string | null>(null);
  const [contextActiveTabId, setContextActiveTabId] = useState<string | null>(null);
  const [contextActiveGroupId, setContextActiveGroupId] = useState<string | null>(null);
  const contextMenu = useContextMenu();

  const requestCloseGroup = useCallback(
    (groupId: string) => {
      const grp = tabGroups.find((g) => g.id === groupId);
      const members = tabs.filter((t) => !t.pinned && t.groupId === groupId);
      if (!grp || members.length === 0) return;
      const needsConfirm =
        members.length > 1 ||
        members.some((m) => {
          const rt = runtimeByTabId[m.id];
          return Boolean(rt?.badges.isBusy || (rt?.badges.dirtyCount ?? 0) > 0);
        });
      if (needsConfirm) {
        setCloseGroupConfirm({ group: grp, members });
        return;
      }
      closeGroupTabs(groupId);
    },
    [tabGroups, tabs, runtimeByTabId, closeGroupTabs]
  );

  // Sync bottom status bar when active tab or its state changes
  useEffect(() => {
    if (isWelcomeTab) {
      setStatusIndicator({ kind: 'idle', message: 'No repository open' });
    } else if (activeRuntime.error) {
      setStatusIndicator({ kind: 'error', message: activeRuntime.error });
    } else if (activeRuntime.badges.isBusy) {
      setStatusIndicator({ kind: 'pending', message: `Updating ${repoName}...` });
    } else if (hasRepo) {
      setStatusIndicator({ kind: 'ready', message: `${repoName} • ${headBranch}` });
    }
  }, [isWelcomeTab, activeRuntime.error, activeRuntime.badges.isBusy, hasRepo, repoName, headBranch]);

  // Disable native browser/Electron right-click menus everywhere outside custom menus
  useEffect(() => {
    const suppressNativeContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    window.addEventListener('contextmenu', suppressNativeContextMenu);
    return () => window.removeEventListener('contextmenu', suppressNativeContextMenu);
  }, []);

  const setOverlaySafe = useCallback(
    (overlay: ToolbarOverlay) => {
      if (overlay !== 'context') {
        contextMenu.closeMenu();
        setContextActiveSidebarKey(null);
        setContextActiveTabId(null);
        setContextActiveGroupId(null);
      }
      setActiveOverlay(overlay);
    },
    [contextMenu]
  );

  const handleFileContextMenu = useCallback(
    (e: React.MouseEvent, filePath: string, rev?: string) => {
      setOverlaySafe('context');
      contextMenu.openMenu(e, { type: 'file', filePath, rev, isWorking: !rev });
    },
    [contextMenu, setOverlaySafe]
  );

  const appendLog = useCallback(
    (
      command: string,
      status: 'ok' | 'fail',
      durationMs: number,
      output = '',
      tabId = activeTabId,
      logRepoName = repoName
    ) => {
      const now = new Date().toLocaleTimeString('en-US', { hour12: false });
      setGitLogs((prev) =>
        [
          {
            id: `${Date.now()}-${Math.random()}`,
            timestamp: now,
            command,
            durationMs,
            status,
            output,
            tabId,
            repoName: logRepoName || undefined,
          },
          ...prev,
        ].slice(0, 100)
      );
    },
    [activeTabId, repoName]
  );
  appendLogRef.current = appendLog;

  const trackedRunForTab = useCallback(
    async <T,>(
      targetTabId: string,
      targetRepoName: string,
      commandLabel: string,
      fn: () => Promise<T>
    ): Promise<T> => {
      const started = performance.now();
      setTabBusy(targetTabId, true);
      try {
        const res = await fn();
        appendLog(
          commandLabel,
          'ok',
          Math.round(performance.now() - started),
          '',
          targetTabId,
          targetRepoName
        );
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Command failed';
        appendLog(
          commandLabel,
          'fail',
          Math.round(performance.now() - started),
          msg,
          targetTabId,
          targetRepoName
        );
        throw err;
      } finally {
        setTabBusy(targetTabId, false);
      }
    },
    [appendLog, setTabBusy]
  );

  const trackedRun = useCallback(
    async <T,>(commandLabel: string, fn: () => Promise<T>): Promise<T> =>
      trackedRunForTab(activeTabId, repoName, commandLabel, fn),
    [trackedRunForTab, activeTabId, repoName]
  );

  const removeRecentRepo = useCallback((target: string) => {
    void platformAdapter.removeRecentRepo(target).then((persisted) => {
      setRecentRepos(persisted.recentRepos.map((r) => r.path));
    });
  }, []);

  const handleCtrlClickCompare = useCallback(
    (targetRef: string) => {
      if (isMock) return;
      if (!compareBaseRef) {
        setCompareBaseRef(targetRef);
        notify(`Compare base: ${targetRef} — Ctrl+Click another commit or branch`);
      } else if (compareBaseRef === targetRef) {
        setCompareBaseRef(null);
      } else {
        setCompareModal({ baseRef: compareBaseRef, targetRef });
        setCompareBaseRef(null);
      }
    },
    [compareBaseRef, isMock, notify]
  );

  useEffect(() => {
    if (!repoPath || isMock) {
      setWorktrees([]);
      return;
    }
    let cancelled = false;
    listWorktreesClient(repoPath)
      .then((list) => {
        if (!cancelled) setWorktrees(list);
      })
      .catch(() => {
        if (!cancelled) setWorktrees([]);
      });
    return () => {
      cancelled = true;
    };
  }, [repoPath, isMock, repoRefreshNonce]);

  const activeCommitPrefixRule =
    repoPath && !isMock ? commitPrefixByRepo[normalizeRepoPathKey(repoPath)] ?? null : null;

  const handleUpdateCommitPrefixRule = useCallback(
    (rule: CommitPrefixRule) => {
      if (!repoPath || isMock) return;
      const key = normalizeRepoPathKey(repoPath);
      setCommitPrefixByRepo((prev) => ({ ...prev, [key]: rule }));
      void platformAdapter.updateRepoUiState(repoPath, { commitPrefix: rule });
    },
    [isMock, repoPath]
  );

  const handleUpdateCommitAi = useCallback((next: CommitAiSettings) => {
    setCommitAi(next);
    void platformAdapter.patchState({ commitAi: next });
  }, []);

  const handleUpdatePreferences = useCallback((next: PersistedAppState['preferences']) => {
    setPreferences(next);
    void platformAdapter.patchState({ preferences: next });
  }, []);

  const handleUpdateIdentityProfiles = useCallback((next: GitIdentityProfile[]) => {
    setIdentityProfiles(next);
    void platformAdapter.patchState({ identityProfiles: next });
  }, []);

  const handleUpdateExternalTools = useCallback(
    (next: Partial<Record<ExternalToolId, string>>) => {
      setExternalToolsOverrides(next);
      void platformAdapter.patchState({ externalTools: next });
    },
    []
  );

  const handleUpdateHostAccounts = useCallback((next: GitHostAccount[]) => {
    setHostAccounts(next);
    void platformAdapter.patchState({ hostAccounts: next });
  }, []);

  const handleCheckForUpdates = useCallback(
    async (feedUrl: string) => {
      const url = feedUrl.trim();
      if (!url) return;
      setUpdateChecking(true);
      try {
        const res = await checkForUpdatesClient(url);
        setUpdateStatus(res);
        if (res.available) {
          notify(`Update available: v${res.latestVersion}`);
        } else {
          notify(`JejakGit is up to date (v${res.currentVersion})`);
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Update check failed', true);
      } finally {
        setUpdateChecking(false);
      }
    },
    [notify]
  );

  // Non-blocking startup update check
  useEffect(() => {
    const feed = (preferences.updateFeedUrl || '').trim();
    if (!feed) return;
    checkForUpdatesClient(feed)
      .then((res) => setUpdateStatus(res))
      .catch(() => {});
  }, [preferences.updateFeedUrl]);

  // Apply diff font size CSS variable
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.style.setProperty(
      '--diff-font-size',
      `${preferences.diffFontSize ?? 12}px`
    );
  }, [preferences.diffFontSize]);

  // Activate tab when user clicks desktop notification
  useEffect(() => {
    const unsub = window.jejakGitApi?.onNotificationActivateTab?.((tabId) => {
      activateTab(tabId);
    });
    return () => {
      unsub?.();
    };
  }, [activateTab]);

  // Fetch PRs & CI checks when repo origin or hostAccounts change
  useEffect(() => {
    const originUrl = remotes.find((r) => r.name === 'origin')?.url || remotes[0]?.url || '';
    if (!hasRepo || isMock || !originUrl || hostAccounts.length === 0) {
      setHostPrState({ matchedAccountId: null, hostWebUrl: null, pullRequests: [], commitChecksBySha: {} });
      return;
    }
    let cancelled = false;
    fetchHostPullRequestsClient(originUrl, hostAccounts)
      .then((res) => {
        if (!cancelled) setHostPrState(res);
      })
      .catch(() => {
        if (!cancelled) {
          setHostPrState({ matchedAccountId: null, hostWebUrl: null, pullRequests: [], commitChecksBySha: {} });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [hasRepo, isMock, repoPath, remotes, hostAccounts]);

  // Quiet sequential background auto-fetch
  useEffect(() => {
    const interval = preferences.autoFetchInterval ?? 'off';
    if (interval === 'off') return;
    const ms = interval === '5m' ? 5 * 60_000 : interval === '10m' ? 10 * 60_000 : 30 * 60_000;
    let disposed = false;

    const tick = async () => {
      const scope = preferences.autoFetchScope ?? 'pinned-active';
      const candidates = tabs.filter((t) => {
        if (t.type !== 'repo' || t.isMock || !t.repoPath) return false;
        if (scope === 'pinned-active' && !t.pinned && t.id !== activeTabId) return false;
        const rt = runtimeByTabId[t.id];
        if (rt?.badges.isBusy) return false;
        return true;
      });

      for (const tab of candidates) {
        if (disposed || !tab.repoPath) break;
        const prevBehind = prevBehindByTabRef.current[tab.id] ?? runtimeByTabId[tab.id]?.badges.behind ?? 0;
        try {
          await runRealGitAction(tab.repoPath, 'fetch');
          await loadTabFull(tab.id, tab.repoPath);
          const nextBehind = runtimeByTabId[tab.id]?.badges.behind ?? prevBehind;
          prevBehindByTabRef.current[tab.id] = nextBehind;
          if (
            preferences.notifyOnRemoteAhead !== false &&
            nextBehind > prevBehind &&
            window.jejakGitApi?.showNotification
          ) {
            const delta = nextBehind - prevBehind;
            void window.jejakGitApi.showNotification(
              `JejakGit — ${tab.title}`,
              `${delta} new commit${delta === 1 ? '' : 's'} available on remote`,
              tab.id
            );
          }
        } catch {
          // Quiet background fetch: fail silently on offline/transient errors
        }
      }
    };

    const timer = window.setInterval(() => void tick(), ms);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [
    preferences.autoFetchInterval,
    preferences.autoFetchScope,
    preferences.notifyOnRemoteAhead,
    tabs,
    activeTabId,
    runtimeByTabId,
    loadTabFull,
  ]);

  useEffect(() => {
    let cancelled = false;
    detectExternalToolsClient(externalToolsOverrides)
      .then((list) => {
        if (!cancelled) setDetectedExternalTools(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [externalToolsOverrides]);

  useEffect(() => {
    if (!hasRepo || isMock || !repoPath) {
      setRepoIdentity(null);
      return;
    }
    let cancelled = false;
    fetchRepoIdentity(repoPath)
      .then((idInfo) => {
        if (!cancelled) setRepoIdentity(idInfo);
      })
      .catch(() => {
        if (!cancelled) setRepoIdentity(null);
      });
    return () => {
      cancelled = true;
    };
  }, [hasRepo, isMock, repoPath]);

  const activeGroupIdentityProfile = useMemo(() => {
    if (!activeTab.groupId) return null;
    const grp = tabGroups.find((g) => g.id === activeTab.groupId);
    if (!grp?.identityProfileId) return null;
    return identityProfiles.find((p) => p.id === grp.identityProfileId) ?? null;
  }, [activeTab.groupId, tabGroups, identityProfiles]);

  const identityStatus = useMemo(() => {
    if (!hasRepo || isMock) return undefined;
    const effectiveName = repoIdentity?.effectiveName ?? null;
    const effectiveEmail = repoIdentity?.effectiveEmail ?? null;
    const assignedProfile = activeGroupIdentityProfile;
    const isMismatch = Boolean(
      assignedProfile &&
        (!effectiveEmail ||
          effectiveEmail.trim().toLowerCase() !==
            assignedProfile.gitUserEmail.trim().toLowerCase())
    );
    return {
      effectiveName,
      effectiveEmail,
      assignedProfile,
      isMismatch,
    };
  }, [hasRepo, isMock, repoIdentity, activeGroupIdentityProfile]);

  const handleSwitchLocalIdentity = useCallback(
    async (profile: GitIdentityProfile) => {
      if (!repoPath || isMock) return;
      await trackedRunForTab(
        activeTabId,
        repoName,
        `git config user.email "${profile.gitUserEmail}"`,
        () => setRepoLocalIdentityClient(repoPath, profile.gitUserName, profile.gitUserEmail)
      );
      const updated = await fetchRepoIdentity(repoPath);
      setRepoIdentity(updated);
      notify(`Switched local Git identity to ${profile.name} <${profile.gitUserEmail}>`);
    },
    [activeTabId, isMock, notify, repoName, repoPath, trackedRunForTab]
  );

  const handleOpenExternalTool = useCallback(
    async (toolId: ExternalToolId, targetPath?: string) => {
      const target = targetPath || repoPath;
      if (!target) return;
      try {
        await openExternalToolClient(toolId, target, externalToolsOverrides);
      } catch (err) {
        notify(err instanceof Error ? err.message : `Failed to open ${toolId}`, true);
      }
    },
    [externalToolsOverrides, notify, repoPath]
  );

  useEffect(() => {
    setAiSourceBadge(null);
  }, [activeTabId]);

  const handleGenerateAiCommit = useCallback(
    async (styleMode: CommitStyleMode) => {
      if (!repoPath || isMock) {
        if (isMock) {
          updateTabRuntime(activeTabId, (cur) => ({
            ...cur,
            commitDraftSummary: 'feat(demo): update sample workspace changes',
            commitDraftDescription: '- Apply demo changes via Built-in Commit Skill',
          }));
          setAiSourceBadge('Built-in Commit Skill');
          notify('Generated via Built-in Commit Skill (demo)');
        }
        return;
      }
      const tId = activeTabId;
      const tPath = repoPath;
      const res = await trackedRunForTab(
        tId,
        repoName,
        `ai commit skill (${styleMode})`,
        () => generateCommitMessageWithSkill(tPath, commitAi, styleMode)
      );
      const parsed = parseCommitMessageText(res.message);
      updateTabRuntime(tId, (cur) => ({
        ...cur,
        commitDraftSummary: parsed.summary,
        commitDraftDescription: parsed.description,
      }));
      setAiSourceBadge(res.sourceLabel);
      if (res.fallbackNotice) {
        notify(res.fallbackNotice, true);
      } else {
        notify(`Generated via ${res.sourceLabel} (${res.contextSource})`);
      }
    },
    [repoPath, isMock, activeTabId, repoName, commitAi, trackedRunForTab, updateTabRuntime, notify]
  );

  const handleExecuteCommit = useCallback(
    async (
      summary: string,
      description: string,
      amendOrOptions: boolean | CommitOptions,
      alsoPush: boolean
    ) => {
      if (!repoPath) return;
      const tId = activeTabId;
      const tPath = repoPath;
      const opts: CommitOptions =
        typeof amendOrOptions === 'boolean'
          ? { amend: amendOrOptions }
          : amendOrOptions || {};
      const flagStr = [
        opts.amend ? '--amend' : '',
        opts.signoff ? '-s' : '',
        opts.gpgSign ? '-S' : '',
        opts.noVerify ? '--no-verify' : '',
        opts.allowEmpty ? '--allow-empty' : '',
      ]
        .filter(Boolean)
        .join(' ');
      await trackedRunForTab(
        tId,
        repoName,
        `git commit${flagStr ? ` ${flagStr}` : ''} -m "${summary}"`,
        () => createRealCommit(tPath, summary, description, opts)
      );
      if (alsoPush) {
        await trackedRunForTab(tId, repoName, 'git push', () =>
          runRealGitAction(tPath, 'push')
        );
      }
      setAiSourceBadge(null);
      await loadTabFull(tId, tPath);
      notify(alsoPush ? 'Committed & pushed' : 'Commit created');
    },
    [repoPath, activeTabId, repoName, trackedRunForTab, loadTabFull, notify]
  );

  const recordRecentCommand = useCallback((cmdId: string) => {
    setRecentCmdIds((prev) => {
      const next = [cmdId, ...prev.filter((id) => id !== cmdId)].slice(0, 5);
      void platformAdapter.patchState({ recentPaletteCommands: next });
      return next;
    });
  }, []);

  // Persist global layout changes
  useEffect(() => {
    if (!hydrated || draggingSide !== null) return;
    void platformAdapter.patchState({
      layout: {
        leftSidebarWidth: leftWidth,
        rightInspectorWidth: rightWidth,
        bottomInspectorHeight,
        changesLeftWidth,
        logDrawerOpen: logOpen,
        logDrawerHeight: 180,
        terminalDrawerOpen: terminalOpen,
        terminalDrawerHeight: terminalHeight,
        commitInfoHeight,
        commitInfoCollapsed,
      },
    });
  }, [
    hydrated,
    leftWidth,
    rightWidth,
    bottomInspectorHeight,
    changesLeftWidth,
    logOpen,
    terminalOpen,
    terminalHeight,
    commitInfoHeight,
    commitInfoCollapsed,
    draggingSide,
  ]);

  // Persist per-repo UI state automatically (debounced 300ms) for active repo tab
  useEffect(() => {
    if (!hydrated || isMock || !repoPath || activeTab.type !== 'repo') return;
    const timer = setTimeout(() => {
      void platformAdapter.updateRepoUiState(repoPath, {
        lastSelectedCommitSha: selectedSha || null,
        filterQuery: activeRuntime.historyFilterQuery,
        historyFilterQuery: activeRuntime.historyFilterQuery,
        refFilterQuery: activeRuntime.refFilterQuery,
        historyBranchFilter: activeRuntime.historyBranchFilter,
        historyGraphMode: activeRuntime.historyGraphMode,
        filterScope: activeRuntime.filterScope,
        hideMerges: activeRuntime.hideMerges,
        diffViewMode: activeRuntime.diffViewMode,
        expandedSections: activeRuntime.expandedSections,
        expandedRemotes: activeRuntime.expandedRemotes,
        rightPanelTab: activeRuntime.rightPanelTab,
        graphScrollTop: activeRuntime.graphScrollTop,
        commitDraftSummary: activeRuntime.commitDraftSummary,
        commitDraftDescription: activeRuntime.commitDraftDescription,
        commitAmend: activeRuntime.commitAmend,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [
    hydrated,
    isMock,
    repoPath,
    activeTab.type,
    selectedSha,
    activeRuntime.historyFilterQuery,
    activeRuntime.refFilterQuery,
    activeRuntime.historyBranchFilter,
    activeRuntime.historyGraphMode,
    activeRuntime.filterScope,
    activeRuntime.hideMerges,
    activeRuntime.diffViewMode,
    activeRuntime.expandedSections,
    activeRuntime.expandedRemotes,
    activeRuntime.rightPanelTab,
    activeRuntime.graphScrollTop,
    activeRuntime.commitDraftSummary,
    activeRuntime.commitDraftDescription,
    activeRuntime.commitAmend,
  ]);

  const setActiveFilters = useCallback(
    (updater: HistoryFilters | ((prev: HistoryFilters) => HistoryFilters)) => {
      updateTabRuntime(activeTabId, (cur) => {
        const prevFilters: HistoryFilters = {
          query: cur.historyFilterQuery,
          branchFilter: cur.historyBranchFilter,
          currentBranchOnly: cur.filterScope === 'current',
          hideMerges: cur.hideMerges,
          author: cur.filterAuthor,
          dateRange: cur.filterDateRange,
        };
        const next = typeof updater === 'function' ? updater(prevFilters) : updater;
        return {
          ...cur,
          historyFilterQuery: next.query,
          historyBranchFilter: next.branchFilter,
          filterScope: next.currentBranchOnly ? 'current' : 'all',
          hideMerges: next.hideMerges,
          filterAuthor: next.author,
          filterDateRange: next.dateRange,
        };
      });
    },
    [activeTabId, updateTabRuntime]
  );

  const setSelectedSha = useCallback(
    (sha: string) => {
      updateTabRuntime(activeTabId, (cur) => ({ ...cur, selectedCommitSha: sha }));
    },
    [activeTabId, updateTabRuntime]
  );

  const setInspectorTab = useCallback(
    (tab: 'commit' | 'wip') => {
      updateTabRuntime(activeTabId, (cur) => ({
        ...cur,
        rightPanelTab: tab === 'wip' ? 'working' : 'commit',
      }));
    },
    [activeTabId, updateTabRuntime]
  );

  const loadRealRepo = useCallback(
    async (targetPath?: string, targetTabId = activeTabId) => {
      const pathToLoad = targetPath || repoPath;
      if (!pathToLoad) return;
      await loadTabFull(targetTabId, pathToLoad);
      setRepoRefreshNonce((n) => n + 1);
    },
    [activeTabId, repoPath, loadTabFull]
  );

  // Lazy-fetch full commit metadata + changed files when selected commit changes
  useEffect(() => {
    if (!hasRepo || isMock || !repoPath || !selectedSha) {
      setCommitDetails(null);
      setCommitDetailsLoading(false);
      setCommitDetailsError(null);
      return;
    }

    const reqTabId = activeTabId;
    const reqRepoPath = repoPath;
    const reqSha = selectedSha;
    let cancelled = false;
    setCommitDetailsLoading(true);
    setCommitDetailsError(null);

    fetchRealCommitDetails(reqRepoPath, reqSha)
      .then((details) => {
        if (cancelled) return;
        setCommitDetails(details);
        setCommitDetailsLoading(false);
        updateTabRuntime(reqTabId, (cur) => ({
          ...cur,
          commits: cur.commits.map((c) => {
            if (c.sha !== reqSha) return c;
            const nextFiles =
              c.files.length === 0
                ? details.files
                : c.files.map((f) => {
                    const matched = details.files.find((df) => df.path === f.path);
                    return matched
                      ? { ...f, additions: matched.additions, deletions: matched.deletions }
                      : f;
                  });
            return {
              ...c,
              body: c.body ?? details.body,
              files: nextFiles,
            };
          }),
        }));
      })
      .catch((err) => {
        if (cancelled) return;
        setCommitDetailsLoading(false);
        setCommitDetailsError(
          err instanceof Error ? err.message : 'Failed to load full commit metadata'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [hasRepo, isMock, repoPath, selectedSha, repoRefreshNonce, activeTabId, updateTabRuntime]);

  // Derived sidebar refs & HEAD
  const { localRefs, remoteRefs, tagRefs } = useMemo(() => {
    const localMap = new Map<string, BranchRef>();
    const remoteMap = new Map<string, BranchRef>();
    const tagMap = new Map<string, BranchRef>();

    for (const c of commits) {
      for (const r of c.refs) {
        if (r.type === 'local' || r.type === 'head') {
          if (!localMap.has(r.name)) localMap.set(r.name, r);
        } else if (r.type === 'remote') {
          if (!remoteMap.has(r.name)) remoteMap.set(r.name, r);
        } else if (r.type === 'tag') {
          if (!tagMap.has(r.name)) tagMap.set(r.name, r);
        }
      }
    }

    for (const lb of localBranches) {
      if (!localMap.has(lb.name)) {
        localMap.set(lb.name, {
          id: `lb:${lb.name}`,
          name: lb.name,
          type: lb.isCurrent ? 'head' : 'local',
          color: lb.isCurrent ? '#22C55E' : '#38BDF8',
          targetCommitSha: lb.sha,
          isCurrent: lb.isCurrent,
        });
      }
    }

    for (const rb of remoteBranches) {
      if (!remoteMap.has(rb.name)) {
        remoteMap.set(rb.name, {
          id: `rb:${rb.name}`,
          name: rb.name,
          type: 'remote',
          color: '#0EA5E9',
          targetCommitSha: rb.sha,
        });
      }
    }

    for (const tg of tagsMeta) {
      if (!tagMap.has(tg.name)) {
        tagMap.set(tg.name, {
          id: `tg:${tg.name}`,
          name: tg.name,
          type: 'tag',
          color: '#EAB308',
          targetCommitSha: tg.sha,
        });
      }
    }

    return {
      localRefs: Array.from(localMap.values()),
      remoteRefs: Array.from(remoteMap.values()),
      tagRefs: Array.from(tagMap.values()),
    };
  }, [commits, localBranches, remoteBranches, tagsMeta]);

  const headSha = useMemo(() => {
    const headCommit = commits.find((c) =>
      c.refs.some((r) => r.type === 'head' || r.isCurrent || r.name === headBranch)
    );
    return headCommit?.sha ?? commits[0]?.sha ?? null;
  }, [commits, headBranch]);

  const allAuthors = useMemo(
    () => Array.from(new Set(commits.map((c) => c.authorName))).sort((a, b) => a.localeCompare(b)),
    [commits]
  );

  const headAncestors = useMemo(() => {
    if (!filters.currentBranchOnly || !headSha) return null;
    const bySha = new Map(commits.map((c) => [c.sha, c]));
    const visited = new Set<string>();
    const stack = [headSha];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      const item = bySha.get(cur);
      if (item) {
        for (const p of item.parents) stack.push(p);
      }
    }
    return visited;
  }, [filters.currentBranchOnly, headSha, commits]);

  const branchFilterAncestors = useMemo(() => {
    const bf = filters.branchFilter?.trim();
    if (!bf) return null;
    const bfLower = bf.toLowerCase();
    const targetCommit = commits.find((c) =>
      c.refs.some((r) => r.name.toLowerCase() === bfLower)
    );
    if (!targetCommit) return null;
    const bySha = new Map(commits.map((c) => [c.sha, c]));
    const visited = new Set<string>();
    const stack = [targetCommit.sha];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      const item = bySha.get(cur);
      if (item) {
        for (const p of item.parents) stack.push(p);
      }
    }
    return visited;
  }, [filters.branchFilter, commits]);

  const filteredCommits = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    const bfLower = filters.branchFilter?.trim().toLowerCase() ?? '';
    const now = Date.now();
    const cutoffMs =
      filters.dateRange === 'today'
        ? 24 * 3600 * 1000
        : filters.dateRange === '7d'
        ? 7 * 24 * 3600 * 1000
        : filters.dateRange === '30d'
        ? 30 * 24 * 3600 * 1000
        : null;

    return commits.filter((c) => {
      if (headAncestors && !headAncestors.has(c.sha)) return false;
      if (filters.branchFilter) {
        if (branchFilterAncestors) {
          if (!branchFilterAncestors.has(c.sha)) return false;
        } else if (!c.refs.some((r) => r.name.toLowerCase() === bfLower)) {
          return false;
        }
      }
      if (filters.hideMerges && c.parents.length > 1) return false;
      if (filters.author !== 'all' && c.authorName !== filters.author) return false;
      if (cutoffMs !== null) {
        const ts = new Date(c.authoredAt).getTime();
        if (!Number.isNaN(ts) && now - ts > cutoffMs) return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.shortSha.toLowerCase().includes(q) ||
        c.sha.toLowerCase().includes(q) ||
        c.authorName.toLowerCase().includes(q) ||
        c.refs.some((r) => r.name.toLowerCase().includes(q))
      );
    });
  }, [commits, filters, headAncestors, branchFilterAncestors]);

  const selectedCommit = useMemo(
    () => commits.find((c) => c.sha === selectedSha) ?? filteredCommits[0] ?? null,
    [commits, filteredCommits, selectedSha]
  );

  // Resize panes
  useEffect(() => {
    if (!draggingSide) return;
    const onMove = (e: MouseEvent) => {
      if (draggingSide === 'left') {
        setLeftWidth(Math.min(380, Math.max(190, e.clientX - 48)));
      } else if (draggingSide === 'right') {
        setRightWidth(Math.min(480, Math.max(280, window.innerWidth - e.clientX)));
      } else {
        const footerOffset =
          24 + (logOpen ? 180 : 0) + (terminalOpen ? terminalHeight : 0);
        const nextBottom = window.innerHeight - footerOffset - e.clientY;
        setBottomInspectorHeight(Math.min(540, Math.max(170, nextBottom)));
      }
    };
    const onUp = () => setDraggingSide(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingSide, logOpen, terminalOpen, terminalHeight]);

  const jumpToCommit = useCallback(
    (sha: string) => {
      const resolved =
        commits.find((c) => c.sha === sha || c.sha.startsWith(sha))?.sha ?? sha;
      setWorkspaceView('history');
      updateTabRuntime(activeTabId, (cur) => ({
        ...cur,
        selectedCommitSha: resolved,
        rightPanelTab: 'commit',
      }));
      setPulseSha(resolved);
      setTimeout(() => setPulseSha(null), 950);
    },
    [commits, activeTabId, updateTabRuntime]
  );

  const requestCloseTab = useCallback(
    (tabId: string) => {
      const tab = tabs.find((t) => t.id === tabId);
      if (!tab || tab.pinned) return;
      const rt = runtimeByTabId[tabId];
      if (rt?.badges.isBusy) {
        setBusyCloseConfirmTab(tab);
        return;
      }
      closeTab(tabId);
    },
    [tabs, runtimeByTabId, closeTab]
  );

  const handleCheckoutWithGuard = useCallback(
    async (ref: string, isRemote = false) => {
      const targetTabId = activeTabId;
      const targetPath = repoPath;
      const targetName = repoName;

      if (isMock || !targetPath) {
        const localName = isRemote && ref.includes('/') ? ref.split('/').slice(1).join('/') : ref;
        updateTabRuntime(targetTabId, (cur) => ({
          ...cur,
          badges: { ...cur.badges, branch: localName, isDetached: false },
          localBranches: cur.localBranches.map((b) => ({
            ...b,
            isCurrent: b.name === localName,
          })),
          commits: cur.commits.map((c) => ({
            ...c,
            refs: c.refs.map((r) =>
              r.type === 'head' || r.type === 'local'
                ? {
                    ...r,
                    type: r.name === localName ? ('head' as const) : ('local' as const),
                    isCurrent: r.name === localName,
                  }
                : r
            ),
          })),
        }));
        appendLog(`git checkout ${ref}`, 'ok', 5, '', targetTabId, targetName);
        notify(`Switched to branch "${localName}"`);
        return;
      }

      try {
        await trackedRunForTab(
          targetTabId,
          targetName,
          `git checkout ${isRemote ? '--track ' : ''}${ref}`,
          () => checkoutRealRef(targetPath, ref, isRemote)
        );
        await loadTabFull(targetTabId, targetPath);
        notify(`Switched to branch "${ref}"`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Checkout failed';
        if (workingFiles.length > 0 || /would be overwritten|local changes|Please commit/i.test(msg)) {
          setDirtyCheckoutGuard({
            tabId: targetTabId,
            repoPath: targetPath,
            targetRef: ref,
            isRemote,
            error: msg,
          });
        } else {
          notify(msg, true);
        }
      }
    },
    [
      activeTabId,
      repoPath,
      repoName,
      isMock,
      workingFiles.length,
      updateTabRuntime,
      appendLog,
      notify,
      trackedRunForTab,
      loadTabFull,
    ]
  );

  const executeSoftUndo = useCallback(
    async (targetTabId: string, targetRepoPath: string, subject?: string) => {
      setUndoBusy(true);
      try {
        await trackedRun('git reset --soft HEAD~1', () =>
          resetRealCommit(targetRepoPath, 'HEAD~1', 'soft')
        );
        await loadRealRepo(targetTabId, targetRepoPath);
        notify(
          subject
            ? `Undid "${subject}" — changes moved to Staged`
            : 'Undid last commit — changes moved to Staged'
        );
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Undo commit failed', true);
      } finally {
        setUndoBusy(false);
        setUndoRemoteConfirm(null);
      }
    },
    [loadRealRepo, notify, trackedRun]
  );

  const handleQuickUndo = useCallback(async () => {
    if (!hasRepo || isMock || !repoPath) return;
    setBusyAction('undo');
    try {
      const check = await checkUndoRealCommit(repoPath);
      if (!check.canUndo) {
        notify(check.reason || 'Nothing to undo', true);
        return;
      }
      if (check.pushedToRemote) {
        setUndoRemoteConfirm({ tabId: activeTabId, repoPath, info: check });
        return;
      }
      await executeSoftUndo(activeTabId, repoPath, check.subject);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to check undo state', true);
    } finally {
      setBusyAction(null);
    }
  }, [activeTabId, executeSoftUndo, hasRepo, isMock, notify, repoPath]);

  const handleRemoteAction = useCallback(
    async (
      action: GitRemoteAction,
      opts?: { message?: string; includeUntracked?: boolean },
      explicitTabId?: string
    ) => {
      const targetTabId = explicitTabId || activeTabId;
      const targetTab = tabs.find((t) => t.id === targetTabId);
      const targetRt = runtimeByTabId[targetTabId];
      if (!targetTab || targetTab.type !== 'repo') return;

      if (targetTab.isMock || !targetTab.repoPath) {
        appendLog(`git ${action}`, 'ok', 8, '', targetTabId, targetTab.title);
        notify(`Executed ${action} (demo)`);
        return;
      }

      const targetPath = targetTab.repoPath;
      const targetName = targetRt?.repoName || targetTab.title;

      setBusyAction(action);
      try {
        const res = await trackedRunForTab(targetTabId, targetName, `git ${action}`, () =>
          runRealGitAction(targetPath, action, opts)
        );
        if (res.output?.trim()) {
          appendLog(
            res.command || `git ${action}`,
            'ok',
            res.durationMs ?? 0,
            res.output.trim(),
            targetTabId,
            targetName
          );
        }
        await loadTabFull(targetTabId, targetPath);
        if (action === 'push' && hostPrState.hostWebUrl) {
          const branch = targetRt?.badges.branch;
          const hasOpenPr = branch
            ? hostPrState.pullRequests.some((pr) => pr.sourceBranch === branch)
            : true;
          if (branch && !hasOpenPr) {
            notify(`${res.command || action} completed`, false, {
              label: 'Create PR',
              onClick: () => {
                if (hostPrState.matchedAccountId) {
                  setCreatePrOpen(true);
                } else {
                  const prUrl = hostPrState.hostWebUrl?.includes('bitbucket')
                    ? `${hostPrState.hostWebUrl}/pull-requests/new?source=${encodeURIComponent(branch)}`
                    : `${hostPrState.hostWebUrl}/compare/${encodeURIComponent(branch)}?expand=1`;
                  void platformAdapter.openExternal(prUrl);
                }
              },
            });
          } else {
            notify(`${res.command || action} completed`);
          }
        } else {
          notify(`${res.command || action} completed`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : `${action} failed`;
        notify(msg, true);
      } finally {
        setBusyAction(null);
      }
    },
    [activeTabId, tabs, runtimeByTabId, appendLog, notify, trackedRunForTab, loadTabFull]
  );

  const handleRefresh = useCallback(
    async (explicitTabId?: string) => {
      const targetTabId = explicitTabId || activeTabId;
      const targetTab = tabs.find((t) => t.id === targetTabId);
      if (!targetTab || targetTab.type !== 'repo') return;

      if (targetTab.isMock || !targetTab.repoPath) {
        appendLog('refresh workspace', 'ok', 2, '', targetTabId, targetTab.title);
        notify('Repository refreshed');
        return;
      }

      try {
        await trackedRunForTab(targetTabId, targetTab.title, 'refresh status & graph', () =>
          loadTabFull(targetTabId, targetTab.repoPath!)
        );
        setRepoRefreshNonce((n) => n + 1);
        notify('Repository refreshed');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Refresh failed', true);
      }
    },
    [activeTabId, tabs, appendLog, notify, trackedRunForTab, loadTabFull]
  );

  const copyToClipboard = useCallback(
    async (text: string, label: string) => {
      try {
        await platformAdapter.copyText(text);
        notify(label);
      } catch {
        notify('Clipboard access failed', true);
      }
    },
    [notify]
  );

  const handleCopyPatch = useCallback(
    async (commit: CommitItem) => {
      if (!isMock && repoPath) {
        try {
          const patch = await trackedRun(`git show ${commit.shortSha}`, () =>
            fetchRealCommitPatch(repoPath, commit.sha)
          );
          await copyToClipboard(patch, `Copied patch for ${commit.shortSha}`);
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Failed to export patch', true);
        }
      } else {
        const mockPatch = commit.files
          .map((f) => f.diffSnippet || `--- a/${f.path}\n+++ b/${f.path}`)
          .join('\n\n');
        await copyToClipboard(
          `commit ${commit.sha}\n\n${commit.title}\n\n${mockPatch}`,
          `Copied patch for ${commit.shortSha}`
        );
      }
    },
    [isMock, repoPath, trackedRun, copyToClipboard, notify]
  );

  const handleExecuteModal = useCallback(
    async (
      modal: GitModalRequest,
      params: {
        name?: string;
        message?: string;
        url?: string;
        checkoutAfter?: boolean;
        force?: boolean;
        alsoDeleteRemote?: boolean;
        includeUntracked?: boolean;
      }
    ) => {
      const targetTabId = activeTabId;
      const targetPath = repoPath;
      const targetName = repoName;

      if (isMock || !targetPath) {
        if (modal.kind === 'createBranch' && params.name) {
          const resolvedTargetSha =
            modal.targetRef === 'HEAD'
              ? headSha || commits[0]?.sha || ''
              : commits.find(
                  (c) =>
                    c.sha === modal.targetRef || c.refs.some((r) => r.name === modal.targetRef)
                )?.sha ||
                headSha ||
                commits[0]?.sha ||
                '';
          const newRef: BranchRef = {
            id: `demo-b-${Date.now()}`,
            name: params.name,
            type: params.checkoutAfter ? 'head' : 'local',
            color: '#22C55E',
            targetCommitSha: resolvedTargetSha,
            isCurrent: Boolean(params.checkoutAfter),
          };
          updateTabRuntime(targetTabId, (cur) => ({
            ...cur,
            badges: params.checkoutAfter
              ? { ...cur.badges, branch: params.name!, isDetached: false }
              : cur.badges,
            commits: cur.commits.map((c) => ({
              ...c,
              refs: [
                ...c.refs.map((r) =>
                  params.checkoutAfter && r.type === 'head'
                    ? { ...r, type: 'local' as const, isCurrent: false }
                    : r
                ),
                ...(c.sha === resolvedTargetSha ? [newRef] : []),
              ],
            })),
            localBranches: [
              {
                name: params.name!,
                sha: resolvedTargetSha.slice(0, 7),
                isCurrent: Boolean(params.checkoutAfter),
                upstream: null,
                ahead: 0,
                behind: 0,
                relativeDate: 'just now',
              },
              ...cur.localBranches.map((b) =>
                params.checkoutAfter ? { ...b, isCurrent: false } : b
              ),
            ],
          }));
          appendLog(`git checkout -b ${params.name} ${modal.targetRef}`, 'ok', 6, '', targetTabId, targetName);
          notify(`Created branch "${params.name}"`);
        } else if (modal.kind === 'createTag' && params.name) {
          const newTag: BranchRef = {
            id: `demo-t-${Date.now()}`,
            name: params.name,
            type: 'tag',
            color: '#EAB308',
            targetCommitSha: modal.targetRef,
          };
          updateTabRuntime(targetTabId, (cur) => ({
            ...cur,
            commits: cur.commits.map((c) =>
              c.sha === modal.targetRef ? { ...c, refs: [...c.refs, newTag] } : c
            ),
          }));
          notify(`Created tag "${params.name}"`);
        } else if (modal.kind === 'renameBranch' && params.name) {
          updateTabRuntime(targetTabId, (cur) => ({
            ...cur,
            badges:
              cur.badges.branch === modal.oldName
                ? { ...cur.badges, branch: params.name! }
                : cur.badges,
            commits: cur.commits.map((c) => ({
              ...c,
              refs: c.refs.map((r) =>
                r.name === modal.oldName ? { ...r, name: params.name! } : r
              ),
            })),
            localBranches: cur.localBranches.map((b) =>
              b.name === modal.oldName ? { ...b, name: params.name! } : b
            ),
          }));
          notify(`Renamed "${modal.oldName}" to "${params.name}"`);
        } else if (modal.kind === 'deleteBranch') {
          updateTabRuntime(targetTabId, (cur) => ({
            ...cur,
            commits: cur.commits.map((c) => ({
              ...c,
              refs: c.refs.filter((r) => r.name !== modal.branchName),
            })),
            localBranches: cur.localBranches.filter((b) => b.name !== modal.branchName),
          }));
          notify(`Deleted branch "${modal.branchName}"`);
        } else if (modal.kind === 'deleteTag') {
          updateTabRuntime(targetTabId, (cur) => ({
            ...cur,
            commits: cur.commits.map((c) => ({
              ...c,
              refs: c.refs.filter((r) => r.name !== modal.tagName),
            })),
          }));
          notify(`Deleted tag "${modal.tagName}"`);
        } else if (modal.kind === 'checkoutDetached') {
          updateTabRuntime(targetTabId, (cur) => ({
            ...cur,
            badges: { ...cur.badges, branch: `HEAD (${modal.label})`, isDetached: true },
          }));
          notify(`Checked out ${modal.label} (detached HEAD)`);
        } else if (modal.kind === 'addRemote' && params.name && params.url) {
          updateTabRuntime(targetTabId, (cur) => ({
            ...cur,
            remotes: [...cur.remotes, { name: params.name!, url: params.url! }],
          }));
          notify(`Added remote "${params.name}" (demo)`);
        } else if (modal.kind === 'editRemoteUrl' && params.url) {
          updateTabRuntime(targetTabId, (cur) => ({
            ...cur,
            remotes: cur.remotes.map((r) =>
              r.name === modal.remoteName ? { ...r, url: params.url! } : r
            ),
          }));
          notify(`Updated URL for "${modal.remoteName}" (demo)`);
        } else if (modal.kind === 'removeRemote') {
          updateTabRuntime(targetTabId, (cur) => ({
            ...cur,
            remotes: cur.remotes.filter((r) => r.name !== modal.remoteName),
          }));
          notify(`Removed remote "${modal.remoteName}" (demo)`);
        } else if (modal.kind === 'stashMessage') {
          updateTabRuntime(targetTabId, (cur) => ({
            ...cur,
            stashes: [
              {
                ref: `stash@{${cur.stashes.length}}`,
                message: params.message || 'WIP from JejakGit',
                date: 'just now',
              },
              ...cur.stashes,
            ],
          }));
          notify('Created stash (demo)');
        } else if (modal.kind === 'dropStash') {
          updateTabRuntime(targetTabId, (cur) => ({
            ...cur,
            stashes: cur.stashes.filter((s) => s.ref !== modal.stashRef),
          }));
          notify(`Dropped ${modal.stashRef} (demo)`);
        } else if (modal.kind === 'clearStashes') {
          updateTabRuntime(targetTabId, (cur) => ({ ...cur, stashes: [] }));
          notify('Dropped all stashes (demo)');
        } else {
          notify(`Executed ${modal.kind} (demo)`);
        }
        return;
      }

      try {
        switch (modal.kind) {
          case 'createBranch':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git branch ${params.name} ${modal.targetRef}`,
              () =>
                createRealBranch(
                  targetPath,
                  params.name!,
                  modal.targetRef,
                  params.checkoutAfter !== false
                )
            );
            notify(`Created branch "${params.name}"`);
            break;
          case 'createTag':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git tag ${params.name} ${modal.targetRef}`,
              () => createRealTag(targetPath, params.name!, modal.targetRef, params.message || '')
            );
            notify(`Created tag "${params.name}"`);
            break;
          case 'renameBranch':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git branch -m ${modal.oldName} ${params.name}`,
              () => renameRealBranch(targetPath, modal.oldName, params.name!)
            );
            notify(`Renamed "${modal.oldName}" to "${params.name}"`);
            break;
          case 'deleteBranch':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git branch ${params.force ? '-D' : '-d'} ${modal.branchName}`,
              () => deleteRealBranch(targetPath, modal.branchName, Boolean(params.force))
            );
            notify(`Deleted branch "${modal.branchName}"`);
            break;
          case 'deleteRemoteBranch':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git push --delete ${modal.remoteRef}`,
              () => deleteRealRemoteBranch(targetPath, modal.remoteRef)
            );
            notify(`Deleted remote branch "${modal.remoteRef}"`);
            break;
          case 'deleteTag':
            await trackedRunForTab(targetTabId, targetName, `git tag -d ${modal.tagName}`, () =>
              deleteRealTag(targetPath, modal.tagName)
            );
            if (params.alsoDeleteRemote && modal.defaultRemote) {
              await trackedRunForTab(
                targetTabId,
                targetName,
                `git push ${modal.defaultRemote} --delete refs/tags/${modal.tagName}`,
                () => deleteRealRemoteTag(targetPath, modal.tagName, modal.defaultRemote)
              );
              notify(`Deleted tag "${modal.tagName}" locally & from ${modal.defaultRemote}`);
            } else {
              notify(`Deleted tag "${modal.tagName}"`);
            }
            break;
          case 'checkoutDetached':
            await trackedRunForTab(targetTabId, targetName, `git checkout ${modal.sha}`, () =>
              checkoutRealRef(targetPath, modal.sha, false)
            );
            notify(`Checked out ${modal.label} (detached HEAD)`);
            break;
          case 'resetHard':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git reset --hard ${modal.shortSha}`,
              () => resetRealCommit(targetPath, modal.sha, 'hard')
            );
            notify(`Hard reset ${modal.branchName} to ${modal.shortSha}`);
            break;
          case 'revert':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git revert ${modal.commit.shortSha}`,
              () => revertRealCommit(targetPath, modal.commit.sha)
            );
            notify(`Reverted ${modal.commit.shortSha}`);
            break;
          case 'cherryPick':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git cherry-pick ${modal.commit.shortSha}`,
              () => cherryPickRealCommit(targetPath, modal.commit.sha)
            );
            notify(`Cherry-picked ${modal.commit.shortSha}`);
            break;
          case 'merge':
            await trackedRunForTab(targetTabId, targetName, `git merge ${modal.refName}`, () =>
              mergeRealRef(targetPath, modal.refName)
            );
            notify(`Merged "${modal.refName}"`);
            break;
          case 'rebase':
            await trackedRunForTab(targetTabId, targetName, `git rebase ${modal.refName}`, () =>
              rebaseRealRef(targetPath, modal.refName)
            );
            notify(`Rebased onto "${modal.refName}"`);
            break;
          case 'addRemote':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git remote add ${params.name} ${params.url}`,
              () => addRealRemote(targetPath, params.name!, params.url!)
            );
            notify(`Added remote "${params.name}"`);
            break;
          case 'editRemoteUrl':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git remote set-url ${modal.remoteName} ${params.url}`,
              () => setRealRemoteUrl(targetPath, modal.remoteName, params.url!)
            );
            notify(`Updated URL for "${modal.remoteName}"`);
            break;
          case 'removeRemote':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git remote remove ${modal.remoteName}`,
              () => removeRealRemote(targetPath, modal.remoteName)
            );
            notify(`Removed remote "${modal.remoteName}"`);
            break;
          case 'stashMessage':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git stash push${params.includeUntracked ? ' -u' : ''} -m "${params.message || 'WIP'}"`,
              () =>
                runRealGitAction(targetPath, 'stash', {
                  message: params.message || 'WIP from JejakGit',
                  includeUntracked: Boolean(params.includeUntracked),
                })
            );
            notify('Stashed working directory changes');
            break;
          case 'stashBranch':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git stash branch ${params.name} ${modal.stashRef}`,
              () => stashBranchReal(targetPath, params.name!, modal.stashRef)
            );
            notify(`Created branch "${params.name}" from ${modal.stashRef}`);
            break;
          case 'dropStash':
            await trackedRunForTab(
              targetTabId,
              targetName,
              `git stash drop ${modal.stashRef}`,
              () => dropRealStash(targetPath, modal.stashRef)
            );
            notify(`Dropped ${modal.stashRef}`);
            break;
          case 'clearStashes':
            await trackedRunForTab(targetTabId, targetName, 'git stash clear', () =>
              clearRealStashes(targetPath)
            );
            notify('Dropped all stashes');
            break;
          case 'discardAllUnstaged':
            await trackedRunForTab(
              targetTabId,
              targetName,
              'discard all unstaged changes',
              () => discardAllRealUnstaged(targetPath)
            );
            notify('Discarded all unstaged changes');
            break;
        }
        await loadTabFull(targetTabId, targetPath);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Git operation failed';
        notify(msg, true);
        throw err;
      }
    },
    [
      activeTabId,
      repoPath,
      repoName,
      isMock,
      headSha,
      commits,
      updateTabRuntime,
      appendLog,
      notify,
      trackedRunForTab,
      loadTabFull,
    ]
  );

  // Command Palette Commands (including Multi-Tab commands)
  const paletteCommands: PaletteCommand[] = useMemo(() => {
    const mod = isMac ? '⌘' : 'Ctrl';
    const tabSwitchCommands: PaletteCommand[] = tabs.map((t, i) => ({
      id: `tab-jump-${t.id}`,
      category: 'Tabs',
      label: `Switch to Tab ${i + 1}: ${t.title}${
        runtimeByTabId[t.id]?.badges.branch ? ` (${runtimeByTabId[t.id].badges.branch})` : ''
      }`,
      shortcut: i < 8 ? `${mod}+${i + 1}` : undefined,
      run: () => activateTab(t.id),
    }));

    const openRepoKeys = new Set(
      tabs.map((t) => (t.repoPath ? normalizeRepoPathKey(t.repoPath) : '')).filter(Boolean)
    );
    const closedRecentRepoCommands: PaletteCommand[] = recentRepos
      .filter((rp) => !openRepoKeys.has(normalizeRepoPathKey(rp)))
      .slice(0, 12)
      .map((rp) => {
        const name = rp.split(/[/\\]/).filter(Boolean).pop() || rp;
        return {
          id: `repo-open-${rp}`,
          category: 'Repositories',
          label: `Open Repo: ${name} (${rp})`,
          quickOpen: true,
          run: () => {
            void openRepoInTab(rp, { mode: 'auto' });
          },
        };
      });

    const branchSwitchCommands: PaletteCommand[] = hasRepo
      ? localBranches
          .filter((b) => b.name !== headBranch)
          .slice(0, 40)
          .map((b) => ({
            id: `br-checkout-${b.name}`,
            category: 'Branches',
            label: `Checkout Branch: ${b.name}`,
            quickOpen: true,
            run: () => {
              void handleCheckoutWithGuard(b.name, false);
            },
          }))
      : [];

    const themeCommands: PaletteCommand[] = (
      [
        { id: 'slate-indigo', label: 'Slate Indigo' },
        { id: 'obsidian-emerald', label: 'Obsidian Emerald' },
        { id: 'warm-graphite-amber', label: 'Warm Graphite Amber' },
      ] as const
    ).map((t) => ({
      id: `theme-${t.id}`,
      category: 'Theme',
      label: `Theme: ${t.label}${(preferences.themePreset ?? 'slate-indigo') === t.id ? ' (active)' : ''}`,
      run: () => {
        handleUpdatePreferences({ ...preferences, themePreset: t.id });
        notify(`Theme switched to ${t.label}`);
      },
    }));

    const workspaceCommands: PaletteCommand[] = [
      ...(activeWorkspace
        ? activeWorkspace.repos.map((r, i) => ({
            id: `ws-space-${r.id}`,
            category: 'Workspaces' as const,
            label: `Switch Space (${activeWorkspace.name}): ${r.label}`,
            shortcut: i < 9 ? `${mod}+Alt+${i + 1}` : undefined,
            quickOpen: true,
            run: () => {
              void switchToSpace(r.path);
            },
          }))
        : []),
      ...(activeWorkspace && activeWorkspace.repos.length > 0
        ? [
            {
              id: `ws-pull-all-${activeWorkspace.id}`,
              category: 'Workspaces' as const,
              label: `Workspace: Pull All in ${activeWorkspace.name}`,
              run: () => {
                void runWorkspaceBatchAction(activeWorkspace.id, 'pull');
              },
            },
            {
              id: `ws-fetch-all-${activeWorkspace.id}`,
              category: 'Workspaces' as const,
              label: `Workspace: Fetch All in ${activeWorkspace.name}`,
              run: () => {
                void runWorkspaceBatchAction(activeWorkspace.id, 'fetch-prune');
              },
            },
            {
              id: `ws-open-all-${activeWorkspace.id}`,
              category: 'Workspaces' as const,
              label: `Workspace: Open All Spaces as Tabs (${activeWorkspace.name})`,
              run: () => {
                void openAllWorkspaceTabs(activeWorkspace.id);
              },
            },
          ]
        : []),
      ...workspaces
        .filter((w) => w.id !== activeWorkspace?.id)
        .map((w) => ({
          id: `ws-select-${w.id}`,
          category: 'Workspaces' as const,
          label: `Switch Workspace: ${w.name} (${w.repos.length} spaces)`,
          quickOpen: true,
          run: () => {
            selectWorkspace(w.id);
            if (!preferences.workspaceSidebarOpen) {
              handleUpdatePreferences({ ...preferences, workspaceSidebarOpen: true });
            }
          },
        })),
      {
        id: 'ws-create-new',
        category: 'Workspaces' as const,
        label: 'Workspace: Create New Multi-Stack Workspace...',
        run: () => setWorkspaceModal({ open: true, editing: null }),
      },
    ];

    return [
      ...workspaceCommands,
      {
        id: 'tab-new',
        category: 'Tabs',
        label: 'New Tab',
        shortcut: `${mod}+T`,
        run: () => openNewTab(),
      },
      {
        id: 'tab-close',
        category: 'Tabs',
        label: 'Close Active Tab',
        shortcut: `${mod}+W`,
        run: () => requestCloseTab(activeTab.id),
      },
      {
        id: 'tab-reopen',
        category: 'Tabs',
        label: 'Reopen Closed Tab',
        shortcut: `${mod}+Shift+T`,
        run: () => void reopenClosedTab(),
      },
      {
        id: 'tab-next',
        category: 'Tabs',
        label: 'Next Tab',
        shortcut: 'Ctrl+Tab',
        run: () => cycleTab(1),
      },
      {
        id: 'tab-prev',
        category: 'Tabs',
        label: 'Previous Tab',
        shortcut: 'Ctrl+Shift+Tab',
        run: () => cycleTab(-1),
      },
      {
        id: 'group-create',
        category: 'Tabs',
        label: 'Group: Create New Group',
        run: () => {
          const anchor =
            document.querySelector<HTMLElement>(`[data-tab-id="${activeTab.id}"]`) ??
            document.querySelector<HTMLElement>('.kl-tabbar-brand');
          setGroupEditorTarget({
            mode: 'create-from-tab',
            tabId: activeTab.id,
            tabTitle: activeTab.title,
            anchorEl: anchor,
          });
        },
      },
      ...(activeTab.groupId && tabGroups.some((g) => g.id === activeTab.groupId)
        ? [
            {
              id: 'group-rename-active',
              category: 'Tabs' as const,
              label: "Group: Rename / Recolor Current Tab's Group",
              run: () => {
                const grp = tabGroups.find((g) => g.id === activeTab.groupId);
                if (!grp) return;
                const anchor =
                  document.querySelector<HTMLElement>(`[data-group-id="${grp.id}"]`) ??
                  document.querySelector<HTMLElement>('.kl-tabbar-brand');
                setGroupEditorTarget({ mode: 'edit', group: grp, anchorEl: anchor });
              },
            },
          ]
        : []),
      ...(tabGroups.length > 0
        ? [
            {
              id: 'group-collapse-all',
              category: 'Tabs' as const,
              label: 'Group: Collapse All Groups',
              run: () => setAllGroupsCollapsed(true),
            },
            {
              id: 'group-expand-all',
              category: 'Tabs' as const,
              label: 'Group: Expand All Groups',
              run: () => setAllGroupsCollapsed(false),
            },
            ...tabGroups.map((g) => ({
              id: `group-focus-${g.id}`,
              category: 'Tabs' as const,
              label: `Group: Focus "${g.name}"`,
              run: () => focusGroup(g.id),
            })),
            ...tabGroups.map((g) => ({
              id: `group-fetch-${g.id}`,
              category: 'Tabs' as const,
              label: `Group: Fetch All in "${g.name}"`,
              run: () => void runGroupGitAction(g.id, 'fetch'),
            })),
          ]
        : []),
      ...tabSwitchCommands,
      ...closedRecentRepoCommands,
      {
        id: 'nav-open',
        category: 'Navigation',
        label: 'Open / Init / Clone Repository...',
        shortcut: `${mod}+O`,
        quickOpen: true,
        run: () => {
          setRepoModalInitialTab('open');
          setShowRepoModal(true);
        },
      },
      {
        id: 'pref-settings',
        category: 'Navigation',
        label: 'Preferences: Open Settings',
        shortcut: `${mod}+,`,
        run: () => {
          setSettingsInitialTab(undefined);
          setShowSettingsModal(true);
        },
      },
      ...(
        [
          { tab: 'appearance', label: 'Appearance & Theme' },
          { tab: 'ai', label: 'AI Commit' },
          { tab: 'tools', label: 'External Tools' },
          { tab: 'git', label: 'Git & Remotes' },
          { tab: 'profiles', label: 'Identity Profiles' },
          { tab: 'integrations', label: 'Host Integrations' },
          { tab: 'shortcuts', label: 'Keyboard Shortcuts' },
        ] as const
      ).map((s) => ({
        id: `pref-settings-${s.tab}`,
        category: 'Navigation' as const,
        label: `Settings: ${s.label}`,
        run: () => {
          setSettingsInitialTab(s.tab);
          setShowSettingsModal(true);
        },
      })),
      ...themeCommands,
      ...(hasRepo
        ? [
            {
              id: 'view-history',
              category: 'Navigation' as const,
              label: 'View: Switch to Commit History',
              run: () => setWorkspaceView('history'),
            },
            {
              id: 'view-changes',
              category: 'Navigation' as const,
              label: 'View: Switch to Working Changes',
              run: () => setWorkspaceView('changes'),
            },
            {
              id: 'view-reflog',
              category: 'Navigation' as const,
              label: 'View: Open Reflog Time Machine',
              run: () => setWorkspaceView('reflog'),
            },
            ...(conflictCount > 0
              ? [
                  {
                    id: 'git-resolve-conflicts',
                    category: 'Working Directory' as const,
                    label: 'Conflicts: Open 3-Way Merge Resolver',
                    run: () => {
                      const firstConflict = workingFiles.find((f) => f.isConflict);
                      if (firstConflict) setConflictModalFile(firstConflict.path);
                      else setWorkspaceView('changes');
                    },
                  },
                ]
              : []),
            {
              id: 'view-refs-drawer',
              category: 'Navigation' as const,
              label: 'View: Toggle Branches & Refs Drawer',
              run: () =>
                handleUpdatePreferences({
                  ...preferences,
                  refsDrawerOpen: preferences.refsDrawerOpen === false,
                }),
            },
            {
              id: 'commit-ai-gen',
              category: 'Working Directory' as const,
              label: 'Commit: Auto-Generate Message with AI Skill',
              shortcut: `${mod}+G`,
              run: () => {
                if (preferences.inspectorPosition === 'right') setInspectorTab('wip');
                else setWorkspaceView('changes');
                void handleGenerateAiCommit(commitAi.defaultCommitStyle);
              },
            },
            {
              id: 'commit-advance-open',
              category: 'Working Directory' as const,
              label: 'Commit: Open Advance Commit Dialog',
              run: () => {
                if (preferences.inspectorPosition === 'right') setInspectorTab('wip');
                else setWorkspaceView('changes');
                setShowAdvanceCommit(true);
              },
            },
            ...(!isMock && repoPath
              ? detectedExternalTools
                  .filter((t) => t.available)
                  .map((t) => ({
                    id: `ext-tool-${t.id}`,
                    category: 'Navigation' as const,
                    label: `Open Repository in ${t.name}`,
                    run: () => void handleOpenExternalTool(t.id, repoPath),
                  }))
              : []),
          ]
        : []),
      {
        id: 'nav-demo',
        category: 'Navigation',
        label: 'Load Demo Repository',
        run: () => openDemoTab(),
      },
      {
        id: 'nav-terminal',
        category: 'Navigation',
        label: 'Toggle Integrated Terminal',
        shortcut: `${mod}+\``,
        run: () => setTerminalOpen((v) => !v),
      },
      {
        id: 'nav-log',
        category: 'Navigation',
        label: 'Toggle Git Activity Log',
        run: () => setLogOpen((v) => !v),
      },
      {
        id: 'nav-diff-mode',
        category: 'Navigation',
        label: `Toggle Diff Layout (currently ${diffMode})`,
        run: () =>
          updateTabRuntime(activeTabId, (cur) => ({
            ...cur,
            diffViewMode: cur.diffViewMode === 'unified' ? 'split' : 'unified',
          })),
      },
      ...(hasRepo
        ? [
            {
              id: 'br-switch',
              category: 'Branches' as const,
              label: 'Switch / Checkout Branch...',
              shortcut: `${mod}+B`,
              run: () => setOverlaySafe('branch-center'),
            },
            {
              id: 'br-create',
              category: 'Branches' as const,
              label: 'Create Branch at HEAD...',
              run: () =>
                setGitModal({
                  kind: 'createBranch',
                  targetRef: headSha || 'HEAD',
                  targetLabel: 'HEAD',
                }),
            },
            ...branchSwitchCommands,
            {
              id: 'sync-refresh',
              category: 'Sync' as const,
              label: 'Refresh Repository',
              shortcut: 'F5',
              run: () => void handleRefresh(),
            },
            {
              id: 'sync-fetch',
              category: 'Sync' as const,
              label: 'Fetch & Prune All Remotes',
              run: () => void handleRemoteAction('fetch-prune'),
            },
            {
              id: 'sync-pull',
              category: 'Sync' as const,
              label: 'Pull Current Branch',
              run: () => void handleRemoteAction('pull'),
            },
            {
              id: 'sync-push',
              category: 'Sync' as const,
              label: 'Push Current Branch',
              run: () => void handleRemoteAction('push'),
            },
            {
              id: 'wd-stash',
              category: 'Working Directory' as const,
              label: 'Stash Changes',
              run: () => void handleRemoteAction('stash'),
            },
            {
              id: 'wd-pop',
              category: 'Working Directory' as const,
              label: 'Pop Latest Stash',
              run: () => void handleRemoteAction('pop'),
            },
            {
              id: 'wd-undo-commit',
              category: 'Working Directory' as const,
              label: 'Undo Last Commit (Soft Reset)',
              run: () => void handleQuickUndo(),
            },
            {
              id: 'wd-amend',
              category: 'Working Directory' as const,
              label: 'Toggle Amend Last Commit',
              run: () =>
                updateTabRuntime(activeTabId, (cur) => ({
                  ...cur,
                  rightPanelTab: 'working',
                  commitAmend: !cur.commitAmend,
                })),
            },
            ...(!isMock && repoPath
              ? [
                  {
                    id: 'wd-stage-all',
                    category: 'Working Directory' as const,
                    label: 'Stage All Changes',
                    shortcut: `${mod}+Shift+S`,
                    run: async () => {
                      await trackedRun('git add -A', () => stageRealFiles(repoPath, []));
                      await loadRealRepo(repoPath);
                      notify('Staged all changes');
                    },
                  },
                  {
                    id: 'wd-unstage-all',
                    category: 'Working Directory' as const,
                    label: 'Unstage All Changes',
                    run: async () => {
                      await trackedRun('git reset HEAD', () => unstageRealFiles(repoPath, []));
                      await loadRealRepo(repoPath);
                      notify('Unstaged all changes');
                    },
                  },
                ]
              : []),
            {
              id: 'nav-head',
              category: 'Navigation' as const,
              label: 'Jump to HEAD Commit',
              run: () => headSha && jumpToCommit(headSha),
            },
            {
              id: 'nav-search',
              category: 'Navigation' as const,
              label: 'Focus History Filter',
              shortcut: `${mod}+F`,
              run: () => historyFilterRef.current?.focus(),
            },
            ...(!isMock
              ? [
                  {
                    id: 'git-compare-refs',
                    category: 'Branches' as const,
                    label: 'Compare Branches / Commits...',
                    run: () =>
                      setCompareModal({
                        baseRef:
                          localBranches.find((b) => b.name !== headBranch)?.name ||
                          remoteBranches[0]?.name ||
                          'HEAD~1',
                        targetRef: isDetached ? 'HEAD' : headBranch,
                      }),
                  },
                ]
              : []),
          ]
        : []),
    ];
  }, [
    isMac,
    tabs,
    tabGroups,
    runtimeByTabId,
    activeTab.id,
    activeTab.title,
    activeTab.groupId,
    activeTabId,
    hasRepo,
    isMock,
    repoPath,
    diffMode,
    headSha,
    activateTab,
    openNewTab,
    requestCloseTab,
    reopenClosedTab,
    cycleTab,
    setAllGroupsCollapsed,
    focusGroup,
    runGroupGitAction,
    openDemoTab,
    updateTabRuntime,
    setOverlaySafe,
    handleRefresh,
    handleRemoteAction,
    trackedRun,
    loadRealRepo,
    notify,
    jumpToCommit,
    recentRepos,
    openRepoInTab,
    localBranches,
    headBranch,
    preferences,
    handleUpdatePreferences,
    handleCheckoutWithGuard,
    handleQuickUndo,
  ]);

  // Global keyboard shortcuts (including Tab shortcuts)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const activeTag = document.activeElement?.tagName;
      const inInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

      if ((mod && !e.shiftKey && e.key.toLowerCase() === 'k') || (mod && e.shiftKey && e.key.toLowerCase() === 'p')) {
        e.preventDefault();
        setOverlaySafe('none');
        setPaletteMode('commands');
        setShowPalette(true);
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setOverlaySafe('none');
        setPaletteMode('quick-open');
        setShowPalette(true);
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setOverlaySafe('none');
        setShowSettingsModal(true);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        void reopenClosedTab();
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setOverlaySafe('none');
        openNewTab();
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        setOverlaySafe('none');
        requestCloseTab(activeTabId);
      } else if (e.ctrlKey && e.key === 'Tab') {
        e.preventDefault();
        setOverlaySafe('none');
        cycleTab(e.shiftKey ? -1 : 1);
      } else if (mod && e.altKey && !e.shiftKey && e.key >= '1' && e.key <= '9' && activeWorkspace) {
        e.preventDefault();
        const spaceIdx = Number(e.key) - 1;
        const targetSpace = activeWorkspace.repos[spaceIdx];
        if (targetSpace) void switchToSpace(targetSpace.path);
      } else if (mod && e.altKey && !e.shiftKey && (e.key === '[' || e.key === ']') && activeWorkspace && activeWorkspace.repos.length > 0) {
        e.preventDefault();
        const curKey = repoPath ? normalizeRepoPathKey(repoPath) : '';
        const curIdx = activeWorkspace.repos.findIndex(
          (r) => normalizeRepoPathKey(r.path) === curKey
        );
        const delta = e.key === ']' ? 1 : -1;
        const nextIdx =
          curIdx === -1
            ? 0
            : (curIdx + delta + activeWorkspace.repos.length) % activeWorkspace.repos.length;
        void switchToSpace(activeWorkspace.repos[nextIdx].path);
      } else if (mod && !e.shiftKey && !e.altKey && e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        const num = Number(e.key);
        const target = num === 9 ? tabs[tabs.length - 1] : tabs[num - 1];
        if (target) activateTab(target.id);
      } else if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        setOverlaySafe('none');
        setRepoModalInitialTab('open');
        setShowRepoModal(true);
      } else if (mod && e.key.toLowerCase() === 'f' && hasRepo) {
        e.preventDefault();
        historyFilterRef.current?.focus();
      } else if (mod && e.key.toLowerCase() === 'b' && hasRepo) {
        e.preventDefault();
        setOverlaySafe(activeOverlay === 'branch-center' ? 'none' : 'branch-center');
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 's' && hasRepo && !isMock && repoPath) {
        e.preventDefault();
        trackedRun('git add -A', () => stageRealFiles(repoPath, []))
          .then(() => loadRealRepo(repoPath))
          .then(() => notify('Staged all files'))
          .catch((err) => notify(err.message, true));
      } else if (mod && e.key === '`') {
        e.preventDefault();
        setTerminalOpen((v) => !v);
      } else if (e.key === 'F5' && hasRepo) {
        e.preventDefault();
        void handleRefresh();
      } else if (e.key === 'Escape') {
        if (diffModal) setDiffModal(null);
        else if (showPalette) setShowPalette(false);
        else if (showRepoModal) setShowRepoModal(false);
        else if (showShortcutsModal) setShowShortcutsModal(false);
        else if (busyCloseConfirmTab) setBusyCloseConfirmTab(null);
        else if (activeOverlay !== 'none') setOverlaySafe('none');
        else if (document.activeElement === historyFilterRef.current) {
          setActiveFilters((f) => ({ ...f, query: '' }));
          (document.activeElement as HTMLElement)?.blur();
        }
      } else if (
        !inInput &&
        hasRepo &&
        activeOverlay === 'none' &&
        !showPalette &&
        !gitModal &&
        !diffModal &&
        filteredCommits.length > 0 &&
        (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'j' || e.key === 'k')
      ) {
        e.preventDefault();
        const idx = filteredCommits.findIndex((c) => c.sha === selectedSha);
        const forward = e.key === 'ArrowDown' || e.key === 'j';
        const nextIdx = forward
          ? Math.min(filteredCommits.length - 1, idx + 1)
          : Math.max(0, idx - 1);
        setSelectedSha(filteredCommits[nextIdx].sha);
        setInspectorTab('commit');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    hasRepo,
    isMock,
    repoPath,
    activeTabId,
    tabs,
    activeOverlay,
    diffModal,
    showPalette,
    showRepoModal,
    showShortcutsModal,
    busyCloseConfirmTab,
    gitModal,
    filteredCommits,
    selectedSha,
    setOverlaySafe,
    openNewTab,
    reopenClosedTab,
    requestCloseTab,
    cycleTab,
    activateTab,
    handleRefresh,
    trackedRun,
    loadRealRepo,
    notify,
    setActiveFilters,
    setSelectedSha,
    setInspectorTab,
  ]);

  const localUpstreamByBranch = useMemo(() => {
    const map: Record<string, string | null> = {};
    for (const lb of localBranches) map[lb.name] = lb.upstream;
    return map;
  }, [localBranches]);

  const contextMenuItems = useMemo(
    () =>
      buildGitContextMenuItems(contextMenu.payload, {
        headBranch,
        headSha,
        hasRepo,
        isMock,
        hasRemotes,
        remotes,
        localUpstreamByBranch,
        activeFilterQuery: filters.branchFilter ?? '',
        isHistoryFiltered,
        stashCount: stashes.length,
        submoduleCount: submodules.length,
        tabGroups,
        identityProfiles,
        externalTools: detectedExternalTools,
        compareBaseRef,
        onCopy: copyToClipboard,
        onCopyPatch: handleCopyPatch,
        onInspectCommit: (sha) => {
          if (sha) jumpToCommit(sha);
        },
        onOpenModal: setGitModal,
        onImmediateAction: async (action) => {
          const joinSubmodulePath = (base: string, rel: string) => {
            const sep = base.includes('\\') ? '\\' : '/';
            const cleanRel = rel.replace(/[\\/]+/g, sep).replace(/^[/\\]+/, '');
            return `${base.replace(/[/\\]+$/, '')}${sep}${cleanRel}`;
          };

          try {
            if (action.kind === 'checkout') {
              await handleCheckoutWithGuard(action.ref, action.isRemote);
            } else if (action.kind === 'reset') {
              if (!isMock && repoPath) {
                await trackedRun(`git reset --${action.mode} ${action.sha.slice(0, 7)}`, () =>
                  resetRealCommit(repoPath, action.sha, action.mode)
                );
                await loadRealRepo(repoPath);
                notify(`Reset (${action.mode}) to ${action.sha.slice(0, 7)}`);
              } else {
                notify(`Reset (${action.mode}) to ${action.sha.slice(0, 7)} (demo)`);
              }
            } else if (action.kind === 'pushTag') {
              const targetRemote = action.remote || remotes[0]?.name || 'origin';
              if (!isMock && repoPath) {
                await trackedRun(`git push ${targetRemote} refs/tags/${action.name}`, () =>
                  pushRealTag(repoPath, action.name, targetRemote)
                );
                await loadRealRepo(repoPath);
                notify(`Pushed tag ${action.name} to ${targetRemote}`);
              } else {
                notify(`Pushed tag ${action.name} to ${targetRemote} (demo)`);
              }
            } else if (action.kind === 'pushAllTags') {
              await handleRemoteAction('push-tags');
            } else if (action.kind === 'fetchTags') {
              await handleRemoteAction('fetch-tags');
            } else if (action.kind === 'refresh') {
              await handleRefresh();
            } else if (action.kind === 'fetch') {
              await handleRemoteAction(action.prune === false ? 'fetch-all' : 'fetch-prune');
            } else if (action.kind === 'fetchRemote') {
              if (!isMock && repoPath) {
                await trackedRun(
                  `git fetch ${action.prune ? '--prune ' : ''}${action.remote}${
                    action.branch ? ` ${action.branch}` : ''
                  }`,
                  () => fetchRealRemote(repoPath, action.remote, action.prune, action.branch)
                );
                await loadRealRepo(repoPath);
                notify(`Fetched ${action.remote}${action.branch ? `/${action.branch}` : ''}`);
              } else {
                notify(`Fetched ${action.remote} (demo)`);
              }
            } else if (action.kind === 'pull') {
              await handleRemoteAction('pull');
            } else if (action.kind === 'pullBranch') {
              if (!isMock && repoPath) {
                await trackedRun(`git pull ${action.remote} ${action.branch}`, () =>
                  pullRealBranch(repoPath, action.remote, action.branch)
                );
                await loadRealRepo(repoPath);
                notify(`Pulled ${action.remote}/${action.branch}`);
              } else {
                notify(`Pulled ${action.remote}/${action.branch} (demo)`);
              }
            } else if (action.kind === 'push') {
              await handleRemoteAction('push');
            } else if (action.kind === 'pushBranch') {
              const targetRemote = action.remote || remotes[0]?.name || 'origin';
              if (!isMock && repoPath) {
                await trackedRun(
                  `git push ${action.setUpstream ? '-u ' : ''}${targetRemote} ${action.branch}`,
                  () => pushRealBranch(repoPath, action.branch, action.setUpstream, targetRemote)
                );
                await loadRealRepo(repoPath);
                notify(`Pushed ${action.branch} to ${targetRemote}`);
              } else {
                notify(`Pushed ${action.branch} to ${targetRemote} (demo)`);
              }
            } else if (action.kind === 'filterRef') {
              setActiveFilters((f) => ({ ...f, branchFilter: action.refName ?? null }));
            } else if (action.kind === 'openExternal') {
              await platformAdapter.openExternal(action.url);
            } else if (action.kind === 'applyStash') {
              if (!isMock && repoPath) {
                await trackedRun(
                  `git stash ${action.pop ? 'pop' : 'apply'} ${action.ref}`,
                  () => applyRealStash(repoPath, action.ref, action.pop)
                );
                await loadRealRepo(repoPath);
                notify(`${action.pop ? 'Popped' : 'Applied'} ${action.ref}`);
              } else {
                if (action.pop) {
                  updateTabRuntime(activeTabId, (cur) => ({
                    ...cur,
                    stashes: cur.stashes.filter((s) => s.ref !== action.ref),
                  }));
                }
                notify(`${action.pop ? 'Popped' : 'Applied'} ${action.ref} (demo)`);
              }
            } else if (action.kind === 'previewStash') {
              if (!isMock && repoPath) {
                const diffText = await showRealStash(repoPath, action.ref);
                setDiffModal({
                  title: `Stash Preview: ${action.ref}`,
                  diffText,
                  workingFileState: null,
                  stashRef: action.ref,
                });
              } else {
                setDiffModal({
                  title: `Stash Preview: ${action.ref}`,
                  diffText: `--- a/README.md\n+++ b/README.md\n@@ -1,2 +1,3 @@\n # Demo\n+// Stashed change in ${action.ref}`,
                  workingFileState: null,
                });
              }
            } else if (action.kind === 'stashQuick') {
              await handleRemoteAction('stash', {
                message: 'WIP from JejakGit',
                includeUntracked: true,
              });
            } else if (action.kind === 'popLatestStash') {
              await handleRemoteAction('pop');
            } else if (action.kind === 'openSubmoduleRepo') {
              if (!isMock && repoPath) {
                const smFullPath = joinSubmodulePath(repoPath, action.smPath);
                const res = await openRealRepo(smFullPath);
                await openRepoInTab(res.root, { mode: 'replace-active' });
                notify(`Opened submodule ${action.smPath}`);
              } else {
                notify(`Submodule ${action.smPath} cannot be opened in demo mode`, true);
              }
            } else if (action.kind === 'openSubmoduleNewTab') {
              if (!isMock && repoPath) {
                const smFullPath = joinSubmodulePath(repoPath, action.smPath);
                const res = await openRealRepo(smFullPath);
                const parentGroupId = activeTab.pinned ? null : activeTab.groupId ?? null;
                await openRepoInTab(res.root, { mode: 'new-tab', groupId: parentGroupId });
                const grpName = parentGroupId
                  ? tabGroups.find((g) => g.id === parentGroupId)?.name
                  : null;
                notify(
                  grpName
                    ? `Opened submodule ${action.smPath} in group ${grpName}`
                    : `Opened submodule ${action.smPath} in new tab`
                );
              } else {
                notify(`Submodule ${action.smPath} cannot be opened in demo mode`, true);
              }
            } else if (action.kind === 'openSubmoduleExplorer') {
              if (!isMock && repoPath) {
                await platformAdapter.showItemInFolder(joinSubmodulePath(repoPath, action.smPath));
              } else {
                notify(`Submodule path: ${action.smPath}`);
              }
            } else if (action.kind === 'updateSubmodule') {
              if (!isMock && repoPath) {
                await trackedRun(
                  `git submodule update --init --recursive${
                    action.smPath ? ` -- ${action.smPath}` : ''
                  }`,
                  () => updateRealSubmodule(repoPath, action.smPath)
                );
                await loadRealRepo(repoPath);
                notify(
                  action.smPath ? `Updated submodule ${action.smPath}` : 'Updated all submodules'
                );
              } else {
                notify('Updated submodules (demo)');
              }
            } else if (action.kind === 'syncSubmodule') {
              if (!isMock && repoPath) {
                await trackedRun(
                  `git submodule sync${action.smPath ? ` -- ${action.smPath}` : ''}`,
                  () => syncRealSubmodule(repoPath, action.smPath)
                );
                await loadRealRepo(repoPath);
                notify(action.smPath ? `Synced submodule ${action.smPath}` : 'Synced all submodules');
              } else {
                notify('Synced submodules (demo)');
              }
            } else if (action.kind === 'toggleSection') {
              updateTabRuntime(activeTabId, (cur) => ({
                ...cur,
                expandedSections: { ...cur.expandedSections, [action.section]: action.open },
              }));
            } else if (action.kind === 'expandAllSections') {
              updateTabRuntime(activeTabId, (cur) => ({
                ...cur,
                expandedSections: {
                  local: action.open,
                  remote: action.open,
                  tags: action.open,
                  stashes: action.open,
                  prs: action.open,
                  submodules: action.open,
                },
              }));
            } else if (action.kind === 'clearSidebarFilter') {
              updateTabRuntime(activeTabId, (cur) => ({ ...cur, refFilterQuery: '' }));
            } else if (action.kind === 'tabNew') {
              openNewTab();
            } else if (action.kind === 'tabPin') {
              pinTab(action.tabId, action.pinned);
            } else if (action.kind === 'tabRefresh') {
              await handleRefresh(action.tabId);
            } else if (action.kind === 'tabFetch') {
              await handleRemoteAction('fetch-prune', undefined, action.tabId);
            } else if (action.kind === 'tabShowInExplorer') {
              await platformAdapter.showItemInFolder(action.repoPath);
            } else if (action.kind === 'tabClose') {
              requestCloseTab(action.tabId);
            } else if (action.kind === 'tabCloseOthers') {
              closeOtherTabs(action.tabId);
            } else if (action.kind === 'tabCloseRight') {
              closeTabsToRight(action.tabId);
            } else if (action.kind === 'tabCloseAllUnpinned') {
              closeAllUnpinnedTabs();
            } else if (action.kind === 'tabReopenClosed') {
              await reopenClosedTab();
            } else if (action.kind === 'tabAddToGroup') {
              addTabToGroup(action.tabId, action.groupId);
            } else if (action.kind === 'tabRemoveFromGroup') {
              removeTabFromGroup(action.tabId);
            } else if (action.kind === 'tabCreateGroupFromTab') {
              const t = tabs.find((x) => x.id === action.tabId);
              const anchor =
                document.querySelector<HTMLElement>(`[data-tab-id="${action.tabId}"]`) ??
                document.querySelector<HTMLElement>('.kl-tabbar-brand');
              setGroupEditorTarget({
                mode: 'create-from-tab',
                tabId: action.tabId,
                tabTitle: t?.title || 'Tab',
                anchorEl: anchor,
              });
            } else if (action.kind === 'tabNewGroupWithTab') {
              const anchor =
                document.querySelector<HTMLElement>('.kl-tab-new-btn') ??
                document.querySelector<HTMLElement>('.kl-tabbar-brand');
              setGroupEditorTarget({ mode: 'create-new', anchorEl: anchor });
            } else if (action.kind === 'groupToggleCollapse') {
              toggleGroupCollapsed(action.groupId);
            } else if (action.kind === 'groupFocus') {
              focusGroup(action.groupId);
            } else if (action.kind === 'groupNewTab') {
              openNewTab(action.groupId);
            } else if (action.kind === 'groupEdit') {
              const grp = tabGroups.find((g) => g.id === action.groupId);
              if (grp) {
                const anchor =
                  document.querySelector<HTMLElement>(`[data-group-id="${grp.id}"]`) ??
                  document.querySelector<HTMLElement>('.kl-tabbar-brand');
                setGroupEditorTarget({ mode: 'edit', group: grp, anchorEl: anchor });
              }
            } else if (action.kind === 'groupBatchAction') {
              void runGroupGitAction(action.groupId, action.action);
            } else if (action.kind === 'groupUngroup') {
              ungroupTabs(action.groupId);
            } else if (action.kind === 'groupCloseAll') {
              requestCloseGroup(action.groupId);
            } else if (action.kind === 'groupsCollapseAll') {
              setAllGroupsCollapsed(action.collapsed);
            } else if (action.kind === 'stageAll') {
              if (!isMock && repoPath) {
                const tId = activeTabId;
                const tPath = repoPath;
                await trackedRunForTab(tId, repoName, 'git add -A', () =>
                  stageRealFiles(tPath, [])
                );
                await refreshTabStatus(tId, tPath);
                notify('Staged all working directory changes');
              }
            } else if (action.kind === 'jumpToHead') {
              if (headSha) {
                jumpToCommit(headSha);
                setInspectorTab('commit');
              }
            } else if (action.kind === 'showInFullGraph') {
              setActiveFilters({
                query: '',
                branchFilter: null,
                currentBranchOnly: false,
                hideMerges: false,
                author: 'all',
                dateRange: 'all',
              });
              setInspectorTab('commit');
              jumpToCommit(action.sha);
            } else if (action.kind === 'openFileHistory') {
              setFileHistoryModal({
                filePath: action.filePath,
                tab: action.tab,
                rev: action.rev,
              });
            } else if (action.kind === 'openCompare') {
              setCompareModal({ baseRef: action.baseRef, targetRef: action.targetRef });
            } else if (action.kind === 'setCompareBase') {
              setCompareBaseRef(action.refName);
              notify(`Selected ${action.refName} as compare base`);
            } else if (action.kind === 'openRewordCommit') {
              setRewordTargetCommit(action.commit);
            } else if (action.kind === 'openInteractiveRebase') {
              setInteractiveRebaseBaseSha(action.baseSha);
            } else if (action.kind === 'addGitignore') {
              if (!isMock && repoPath) {
                const tId = activeTabId;
                const tPath = repoPath;
                const res = await trackedRunForTab(
                  tId,
                  repoName,
                  `gitignore add "${action.pattern}"`,
                  () => addGitignoreRuleClient(tPath, action.pattern)
                );
                await loadTabFull(tId, tPath);
                if (!res.added) {
                  notify(`"${action.pattern}" is already in .gitignore`);
                } else {
                  notify(`Added "${action.pattern}" to .gitignore`, false, {
                    label: 'Undo',
                    onClick: async () => {
                      await removeGitignoreRuleClient(tPath, action.pattern);
                      await loadTabFull(tId, tPath);
                      notify(`Removed "${action.pattern}" from .gitignore`);
                    },
                  });
                }
              }
            } else if (action.kind === 'groupAssignIdentity') {
              assignGroupIdentity(action.groupId, action.profileId);
              const prof = action.profileId
                ? identityProfiles.find((p) => p.id === action.profileId)
                : null;
              notify(
                prof
                  ? `Assigned identity "${prof.name}" to group`
                  : 'Cleared group Git identity'
              );
            } else if (action.kind === 'openExternalTool') {
              await handleOpenExternalTool(action.toolId, action.targetPath);
            } else if (action.kind === 'openSubmoduleTool') {
              if (repoPath) {
                const fullSmPath = joinSubmodulePath(repoPath, action.smPath);
                await handleOpenExternalTool(action.toolId, fullSmPath);
              }
            }
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Operation failed', true);
          }
        },
      }),
    [
      contextMenu.payload,
      headBranch,
      headSha,
      hasRepo,
      isMock,
      hasRemotes,
      remotes,
      localUpstreamByBranch,
      filters.branchFilter,
      isHistoryFiltered,
      stashes.length,
      submodules.length,
      compareBaseRef,
      repoPath,
      repoName,
      activeTabId,
      copyToClipboard,
      handleCopyPatch,
      jumpToCommit,
      setInspectorTab,
      handleCheckoutWithGuard,
      trackedRun,
      trackedRunForTab,
      loadRealRepo,
      refreshTabStatus,
      notify,
      handleRefresh,
      handleRemoteAction,
      setActiveFilters,
      updateTabRuntime,
      openRepoInTab,
      openNewTab,
      pinTab,
      requestCloseTab,
      closeOtherTabs,
      closeTabsToRight,
      closeAllUnpinnedTabs,
      reopenClosedTab,
      tabs,
      tabGroups,
      activeTab.pinned,
      activeTab.groupId,
      addTabToGroup,
      removeTabFromGroup,
      toggleGroupCollapsed,
      focusGroup,
      ungroupTabs,
      requestCloseGroup,
      setAllGroupsCollapsed,
      runGroupGitAction,
    ]
  );

  const contextActiveSha = useMemo(() => {
    if (!contextMenu.isOpen || !contextMenu.payload) return null;
    const p = contextMenu.payload;
    if (p.type === 'commit') return p.commit.sha;
    if (p.type === 'localBranch' || p.type === 'remoteBranch' || p.type === 'tag') {
      if (p.source === 'sidebar') return null;
      return p.commit?.sha ?? p.branchRef.targetCommitSha ?? null;
    }
    return null;
  }, [contextMenu.isOpen, contextMenu.payload]);

  const contextActiveWip = Boolean(
    contextMenu.isOpen && contextMenu.payload?.type === 'wip'
  );

  const branchPopoverAnchor =
    activeOverlay === 'branch-left'
      ? branchLeftAnchorRef.current
      : activeOverlay === 'branch-center'
      ? branchCenterAnchorRef.current
      : null;

  const openRepoPaths = useMemo(
    () => tabs.filter((t) => t.type === 'repo' && t.repoPath).map((t) => t.repoPath!),
    [tabs]
  );

  useEffect(() => {
    const label =
      activeTab?.type === 'repo' && repoName ? `${repoName} — JejakGit` : 'JejakGit — Git Client';
    document.title = label;
  }, [activeTab?.type, repoName]);

  const openRepoGroupByPath = useMemo(() => {
    const groupById = new Map(tabGroups.map((g) => [g.id, g]));
    const map: Record<string, { name: string; accent: string }> = {};
    for (const t of tabs) {
      if (t.type !== 'repo' || !t.repoPath || !t.groupId) continue;
      const grp = groupById.get(t.groupId);
      if (!grp) continue;
      const tok = TAB_GROUP_COLORS[grp.color] ?? TAB_GROUP_COLORS.emerald;
      map[normalizeRepoPathKey(t.repoPath)] = { name: grp.name, accent: tok.accent };
    }
    return map;
  }, [tabs, tabGroups]);

  return (
    <div className="kl-shell">
      {/* Top Multi-Repository Tab Bar */}
      <TabBar
        tabs={tabs}
        tabGroups={tabGroups}
        activeTabId={activeTabId}
        runtimeByTabId={runtimeByTabId}
        isDesktop={platformAdapter.isDesktop}
        isWindows={isWindows}
        isMac={isMac}
        contextActiveTabId={contextMenu.isOpen ? contextActiveTabId : null}
        contextActiveGroupId={contextMenu.isOpen ? contextActiveGroupId : null}
        groupEditorTarget={groupEditorTarget}
        onGroupEditorTargetChange={setGroupEditorTarget}
        onActivateTab={activateTab}
        onNewTab={(groupId) => openNewTab(groupId ?? null)}
        onCloseTab={requestCloseTab}
        onReorderTabs={reorderTabs}
        onReorderGroup={reorderGroup}
        onToggleGroupCollapsed={(gid) => toggleGroupCollapsed(gid)}
        onFocusGroup={focusGroup}
        onCreateGroup={(name, color, tabId) => {
          if (tabId) createGroupFromTab(tabId, name, color);
          else createNewGroupWithTab(name, color);
        }}
        onRenameRecolorGroup={(gid, name, color) => renameOrRecolorGroup(gid, { name, color })}
        onLiveRecolorGroup={(gid, color) => renameOrRecolorGroup(gid, { color })}
        onUngroupTabs={ungroupTabs}
        onRequestCloseGroup={requestCloseGroup}
        identityProfiles={identityProfiles}
        onAssignIdentity={(gid, pid) => {
          assignGroupIdentity(gid, pid);
          const prof = pid ? identityProfiles.find((p) => p.id === pid) : null;
          notify(prof ? `Assigned identity "${prof.name}" to group` : 'Cleared group Git identity');
        }}
        onNotify={(msg) => notify(msg)}
        onTabContextMenu={(e, tab) => {
          const idx = tabs.findIndex((t) => t.id === tab.id);
          const hasOtherUnpinned = tabs.some((t) => t.id !== tab.id && !t.pinned);
          const hasRightUnpinned = tabs.some((t, i) => i > idx && !t.pinned);
          setOverlaySafe('context');
          setContextActiveTabId(tab.id);
          setContextActiveGroupId(null);
          contextMenu.openMenu(e, {
            type: 'tab',
            tab,
            tabIndex: idx,
            totalTabs: tabs.length,
            hasOtherUnpinned,
            hasRightUnpinned,
          });
        }}
        onGroupContextMenu={(e, group, memberTabs) => {
          setOverlaySafe('context');
          setContextActiveTabId(null);
          setContextActiveGroupId(group.id);
          contextMenu.openMenu(e, {
            type: 'tabGroup',
            group,
            memberTabs,
            totalGroups: tabGroups.length,
          });
        }}
        onTabBarContextMenu={(e) => {
          setOverlaySafe('context');
          setContextActiveTabId(null);
          setContextActiveGroupId(null);
          contextMenu.openMenu(e, {
            type: 'tabBarCanvas',
            canReopenClosed: closedTabsStack.length > 0,
            hasUnpinned: tabs.some((t) => !t.pinned),
            hasGroups: tabGroups.length > 0,
            hasCollapsedGroups: tabGroups.some((g) => g.collapsed),
            hasExpandedGroups: tabGroups.some((g) => !g.collapsed),
          });
        }}
      />

      {/* 44px Context & Action Bar */}
      <ActionToolbar
        hasRepo={hasRepo}
        repoName={repoName}
        branchName={headBranch}
        isDetached={isDetached}
        ahead={ahead}
        behind={behind}
        stashCount={stashes.length}
        hasRemotes={hasRemotes}
        isMock={isMock}
        busyAction={busyAction}
        activeOverlay={activeOverlay}
        onSetOverlay={setOverlaySafe}
        repoAnchorRef={repoAnchorRef}
        branchLeftAnchorRef={branchLeftAnchorRef}
        branchCenterAnchorRef={branchCenterAnchorRef}
        stashAnchorRef={stashAnchorRef}
        popAnchorRef={popAnchorRef}
        onRefresh={() => void handleRefresh()}
        onUndoLastCommit={() => void handleQuickUndo()}
        onRemoteAction={(action) => void handleRemoteAction(action)}
        onForcePushLease={() => setForcePushConfirm(true)}
        onFocusFilter={() => historyFilterRef.current?.focus()}
        onOpenPalette={() => {
          setOverlaySafe('none');
          setPaletteMode('commands');
          setShowPalette(true);
        }}
        onOpenSettings={() => {
          setOverlaySafe('none');
          setShowSettingsModal(true);
        }}
        externalTools={detectedExternalTools}
        onOpenExternalTool={(toolId) => void handleOpenExternalTool(toolId)}
        isMac={isMac}
      />

      {/* Active Operation Banner (Merge / Rebase / Cherry-pick / Revert / Bisect) */}
      {hasRepo && !isMock && activeRuntime.operation && (
        <OperationBanner
          operation={activeRuntime.operation}
          conflictCount={conflictCount}
          busy={operationBusy}
          onViewConflicts={() => {
            const firstConflict = workingFiles.find((f) => f.isConflict);
            if (preferences.inspectorPosition !== 'right') {
              setWorkspaceView('changes');
            } else {
              setInspectorTab('wip');
            }
            if (firstConflict) setConflictModalFile(firstConflict.path);
          }}
          onContinue={async (kind) => {
            if (!repoPath) return;
            const tId = activeTabId;
            const tPath = repoPath;
            setOperationBusy(true);
            try {
              await trackedRunForTab(tId, repoName, `git ${kind} --continue`, () =>
                runGitOperationAction(tPath, kind, 'continue')
              );
              await loadTabFull(tId, tPath);
              setReflogRefreshToken((n) => n + 1);
              notify(`Continued ${kind}`);
            } catch (err) {
              await refreshTabStatus(tId, tPath);
              notify(err instanceof Error ? err.message : `Failed to continue ${kind}`, true);
            } finally {
              setOperationBusy(false);
            }
          }}
          onSkip={async (kind) => {
            if (!repoPath) return;
            const tId = activeTabId;
            const tPath = repoPath;
            setOperationBusy(true);
            try {
              await trackedRunForTab(tId, repoName, `git ${kind} --skip`, () =>
                runGitOperationAction(tPath, kind, 'skip')
              );
              await loadTabFull(tId, tPath);
              setReflogRefreshToken((n) => n + 1);
              notify(`Skipped ${kind} step`);
            } catch (err) {
              await refreshTabStatus(tId, tPath);
              notify(err instanceof Error ? err.message : `Failed to skip ${kind}`, true);
            } finally {
              setOperationBusy(false);
            }
          }}
          onAbort={(kind) => setAbortOpConfirm(kind)}
        />
      )}

      {/* Thin Post-Reword Backup Restore Bar */}
      {rewordBackupNotice && rewordBackupNotice.tabId === activeTabId && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--space-3)',
            padding: '6px 14px',
            background: 'var(--bg-elevated)',
            borderBottom: '1px solid var(--border-subtle)',
            fontSize: 12,
            color: 'var(--text-secondary)',
          }}
        >
          <span>
            Reworded <strong style={{ color: 'var(--text-primary)' }}>{rewordBackupNotice.shortSha}</strong>.
            Backup saved at{' '}
            <code style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>
              {rewordBackupNotice.backupRef}
            </code>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <Button
              size="xs"
              variant="secondary"
              className="whitespace-nowrap shrink-0"
              loading={restoreBackupBusy}
              onClick={async () => {
                const notice = rewordBackupNotice;
                if (!notice) return;
                setRestoreBackupBusy(true);
                try {
                  await restoreBackupRefClient(notice.repoPath, notice.backupRef, true);
                  await loadRealRepo(notice.repoPath);
                  setRewordBackupNotice(null);
                  notify(`Restored ${notice.shortSha} from backup`);
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Failed to restore backup', true);
                } finally {
                  setRestoreBackupBusy(false);
                }
              }}
            >
              Restore Backup
            </Button>
            <Button
              size="xs"
              variant="ghost"
              className="whitespace-nowrap shrink-0"
              disabled={restoreBackupBusy}
              onClick={() => {
                const notice = rewordBackupNotice;
                setRewordBackupNotice(null);
                if (notice) {
                  void deleteBackupRefClient(notice.repoPath, notice.backupRef);
                }
              }}
            >
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {/* Detached HEAD Strip */}
      {hasRepo && isDetached && (
        <DetachedHeadBanner
          headLabel={headBranch}
          onCreateBranchHere={() =>
            setGitModal({ kind: 'createBranch', targetRef: headSha || 'HEAD', targetLabel: 'HEAD' })
          }
          onSwitchBranch={() => setOverlaySafe('branch-center')}
        />
      )}

      {/* Main Content Area (48px Left Activity Rail + Active Mode View) */}
      <div className="kl-main-frame">
        <ActivityRail
          hasRepo={hasRepo}
          workspaceView={workspaceView}
          onWorkspaceViewChange={(view) => {
            setWorkspaceView(view);
            if (view === 'changes' && preferences.inspectorPosition === 'right') {
              setInspectorTab('wip');
            }
          }}
          workspaceSidebarOpen={preferences.workspaceSidebarOpen !== false}
          onToggleWorkspaceSidebar={() =>
            handleUpdatePreferences({
              ...preferences,
              workspaceSidebarOpen: preferences.workspaceSidebarOpen === false,
            })
          }
          workspaceRepoCount={activeWorkspace?.repos.length ?? 0}
          workspaceBusy={workspaceBatchBusy}
          refsDrawerOpen={preferences.refsDrawerOpen !== false}
          onToggleRefsDrawer={() =>
            handleUpdatePreferences({
              ...preferences,
              refsDrawerOpen: preferences.refsDrawerOpen === false,
            })
          }
          dirtyCount={dirtyCount}
          conflictCount={conflictCount}
          logOpen={logOpen}
          onToggleLog={() => setLogOpen((v) => !v)}
          terminalOpen={terminalOpen}
          onToggleTerminal={() => setTerminalOpen((v) => !v)}
          onOpenPalette={() => {
            setOverlaySafe('none');
            setPaletteMode('commands');
            setShowPalette(true);
          }}
          onOpenSettings={() => {
            setOverlaySafe('none');
            setShowSettingsModal(true);
          }}
          isMac={isMac}
        />

        <WorkspaceSidebar
          isOpen={preferences.workspaceSidebarOpen !== false}
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          activeRepoPath={repoPath ?? null}
          openRepoPaths={tabs
            .filter((t) => t.type === 'repo' && t.repoPath)
            .map((t) => t.repoPath!)}
          summaryByRepoPath={workspaceSummaryByPath}
          batchBusy={workspaceBatchBusy}
          onSelectWorkspace={(wsId) => selectWorkspace(wsId)}
          onSelectSpace={(spacePath) => void switchToSpace(spacePath)}
          onBatchAction={(wsId, action) => void runWorkspaceBatchAction(wsId, action)}
          onOpenAllTabs={(wsId) => void openAllWorkspaceTabs(wsId)}
          onCreateWorkspace={() => setWorkspaceModal({ open: true, editing: null })}
          onEditWorkspace={(ws) => setWorkspaceModal({ open: true, editing: ws })}
          onDeleteWorkspace={(wsId) => {
            deleteWorkspace(wsId);
            notify('Deleted workspace');
          }}
          canSaveOpenTabs={tabs.some((t) => t.type === 'repo' && t.repoPath)}
          onSaveOpenTabsAsWorkspace={() => {
            const openRepos = tabs
              .filter((t) => t.type === 'repo' && t.repoPath)
              .map((t) => ({
                id: t.id,
                path: t.repoPath!,
                label: t.title,
              }));
            setWorkspaceModal({
              open: true,
              editing: null,
              initialRepos: openRepos,
              initialName: 'My Workspace',
            });
          }}
          isMac={isMac}
        />

        <div className="kl-mode-stage">
          {isWelcomeTab ? (
            <WelcomeView
              recentRepos={recentRepos}
              workspaces={workspaces}
              onSelectWorkspace={(ws) => {
                selectWorkspace(ws.id);
                if (preferences.workspaceSidebarOpen === false) {
                  handleUpdatePreferences({ ...preferences, workspaceSidebarOpen: true });
                }
                if (ws.repos[0]) {
                  void switchToSpace(ws.repos[0].path, ws);
                }
              }}
              onCreateWorkspace={() => setWorkspaceModal({ open: true, editing: null })}
              onRemoveRecent={removeRecentRepo}
              onOpenedRepo={async (root) => {
                await openRepoInTab(root, { mode: 'auto' });
                notify(`Opened ${root}`);
              }}
              onLoadDemo={() => {
                openDemoTab();
                notify('Loaded demo repository');
              }}
              onPickerStatusChange={(s) =>
                setStatusIndicator({
                  kind: s.kind,
                  message: s.message || (s.kind === 'idle' ? 'No repository open' : ''),
                })
              }
              backgroundImage={preferences.welcomeBackgroundPath}
              backgroundDim={preferences.welcomeBackgroundDim}
              backgroundBlur={preferences.welcomeBackgroundBlur}
              isMac={isMac}
            />
          ) : isMissingRepoError ? (
            <MissingRepoRecovery
              repoPath={activeTab.repoPath}
              errorMessage={activeRuntime.error || 'Repository not found'}
              onLocateFolder={() => {
                setRepoModalInitialTab('open');
                setShowRepoModal(true);
              }}
              onRetry={() => {
                if (activeTab.repoPath) {
                  void loadTabFull(activeTab.id, activeTab.repoPath);
                }
              }}
              onCloseTab={() => closeTab(activeTab.id, true)}
            />
          ) : workspaceView === 'changes' ? (
            <ChangesWorkspace
              leftWidth={changesLeftWidth}
              onLeftWidthChange={setChangesLeftWidth}
              workingFiles={workingFiles}
              dirtyCount={dirtyCount}
              allCommits={commits}
              isRealRepo={!isMock}
              ahead={ahead}
              hasRemotes={hasRemotes}
              draftSummary={activeRuntime.commitDraftSummary}
              draftDescription={activeRuntime.commitDraftDescription}
              onDraftSummaryChange={(val) =>
                updateTabRuntime(activeTabId, (cur) => ({ ...cur, commitDraftSummary: val }))
              }
              onDraftDescriptionChange={(val) =>
                updateTabRuntime(activeTabId, (cur) => ({ ...cur, commitDraftDescription: val }))
              }
              amendChecked={amendChecked}
              onAmendChange={(checked) =>
                updateTabRuntime(activeTabId, (cur) => ({ ...cur, commitAmend: checked }))
              }
              commitPrefixRule={activeCommitPrefixRule}
              defaultCommitStyle={commitAi.defaultCommitStyle}
              aiSourceBadge={aiSourceBadge}
              identityStatus={identityStatus}
              onSwitchLocalIdentity={handleSwitchLocalIdentity}
              onGenerateAi={handleGenerateAiCommit}
              onOpenAdvanceCommit={() => setShowAdvanceCommit(true)}
              diffMode={diffMode}
              onDiffModeChange={(nextMode) =>
                updateTabRuntime(activeTabId, (cur) => ({ ...cur, diffViewMode: nextMode }))
              }
              onOpenDiffViewer={setDiffModal}
              onLoadWorkingDiff={handleLoadWorkingDiff}
              onHunkAction={
                !isMock && repoPath
                  ? async (filePath, workingFileState, patch, action) => {
                      const tId = activeTabId;
                      const tPath = repoPath;
                      await trackedRunForTab(tId, repoName, `git apply (${action} hunk)`, () =>
                        applyRealHunk(tPath, patch, action)
                      );
                      await loadTabFull(tId, tPath);
                      notify(`Hunk ${action}ed`);
                      return fetchRealDiff(tPath, filePath, undefined, workingFileState === 'staged');
                    }
                  : undefined
              }
              onStageFiles={async (files) => {
                if (!repoPath) return;
                const tId = activeTabId;
                const tPath = repoPath;
                await trackedRunForTab(
                  tId,
                  repoName,
                  files.length ? `git add ${files.join(' ')}` : 'git add -A',
                  () => stageRealFiles(tPath, files)
                );
                await loadTabFull(tId, tPath);
              }}
              onUnstageFiles={async (files) => {
                if (!repoPath) return;
                const tId = activeTabId;
                const tPath = repoPath;
                await trackedRunForTab(
                  tId,
                  repoName,
                  files.length ? `git reset HEAD ${files.join(' ')}` : 'git reset HEAD',
                  () => unstageRealFiles(tPath, files)
                );
                await loadTabFull(tId, tPath);
              }}
              onDiscardFile={(wf) => setDiscardTarget(wf)}
              onDiscardAllUnstaged={() =>
                setGitModal({ kind: 'discardAllUnstaged', count: unstagedCount })
              }
              onRefreshStatus={async () => {
                if (!repoPath) return;
                await refreshTabStatus(activeTabId, repoPath);
                notify('Working directory status refreshed');
              }}
              onCheckIgnoredFiles={async () => {
                if (!repoPath) return [];
                return fetchRealIgnoredFiles(repoPath);
              }}
              onResolveConflict={async (wf, strategy) => {
                if (!repoPath) return;
                const tId = activeTabId;
                const tPath = repoPath;
                await trackedRunForTab(tId, repoName, `resolve ${wf.path} (${strategy})`, () =>
                  resolveRealConflict(tPath, wf.path, strategy)
                );
                await refreshTabStatus(tId, tPath);
                notify(`Marked ${wf.path} resolved`);
              }}
              onOpenConflictResolver={handleOpenConflictResolver}
              onFileContextMenu={handleFileContextMenu}
              onCreateCommit={async (summary, desc, amend, alsoPush) => {
                await handleExecuteCommit(summary, desc, amend, alsoPush);
              }}
              onNotify={notify}
            />
          ) : workspaceView === 'reflog' ? (
            <ReflogPanel
              repoPath={repoPath || ''}
              currentBranch={isDetached ? 'HEAD' : headBranch}
              isRealRepo={!isMock}
              refreshToken={reflogRefreshToken}
              contextActiveSha={contextMenu.isOpen ? contextActiveSha : null}
              onInspectCommit={(sha) => {
                setWorkspaceView('history');
                jumpToCommit(sha);
              }}
              onOpenGitModal={setGitModal}
              onCopySha={(sha) => void copyToClipboard(sha, `Copied SHA ${sha.slice(0, 7)}`)}
              onContextMenu={(e, payload) => {
                setOverlaySafe('context');
                contextMenu.openMenu(e, payload);
              }}
            />
          ) : (
            <main className="kl-workspace">
              {preferences.refsDrawerOpen !== false && (
                <>
                  <LeftSidebar
                    width={leftWidth}
                    filterText={activeRuntime.refFilterQuery}
                    onFilterChange={(q) =>
                      updateTabRuntime(activeTabId, (cur) => ({ ...cur, refFilterQuery: q }))
                    }
                    filterInputRef={sidebarFilterRef}
                    activeBranchFilter={filters.branchFilter}
                    localRefs={localRefs}
                    localBranchesMeta={localBranches}
                    remoteRefs={remoteRefs}
                    remotes={remotes}
                    tagRefs={tagRefs}
                    stashes={stashes}
                    pullRequests={
                      isMock
                        ? MOCK_PULL_REQUESTS
                        : hostPrState.pullRequests.map((p) => ({
                            id: p.id,
                            number: p.number,
                            title: p.title,
                            author: p.author,
                            sourceBranch: p.sourceBranch,
                            targetBranch: p.targetBranch,
                            status: p.status,
                            ciStatus: p.ciStatus,
                            url: p.url,
                          }))
                    }
                    submodules={submodules}
                    hasHostIntegration={Boolean(hostPrState.matchedAccountId)}
                    onCreatePrClick={() => setCreatePrOpen(true)}
                    onOpenIntegrationsSettings={() => {
                      setSettingsInitialTab('integrations');
                      setShowSettingsModal(true);
                    }}
                    selectedCommitSha={selectedSha}
                    activeSidebarKey={activeSidebarKey}
                    contextActiveKey={contextMenu.isOpen ? contextActiveSidebarKey : null}
                    expandedSections={expandedSections}
                    expandedRemotes={expandedRemotes}
                    onToggleSection={(section, open) =>
                      updateTabRuntime(activeTabId, (cur) => ({
                        ...cur,
                        expandedSections: { ...cur.expandedSections, [section]: open },
                      }))
                    }
                    onToggleRemoteGroup={(remoteName, open) =>
                      updateTabRuntime(activeTabId, (cur) => ({
                        ...cur,
                        expandedRemotes: { ...cur.expandedRemotes, [remoteName]: open },
                      }))
                    }
                    onSelectRef={(r, itemKey) => {
                      setActiveSidebarKey(itemKey);
                      if (r.targetCommitSha) jumpToCommit(r.targetCommitSha);
                    }}
                    onCheckoutRef={(r) => void handleCheckoutWithGuard(r.name, r.type === 'remote')}
                    onToggleFilterRef={(refName) => {
                      setActiveFilters((f) => ({
                        ...f,
                        branchFilter:
                          f.branchFilter?.toLowerCase() === refName.toLowerCase() ? null : refName,
                      }));
                    }}
                    onPreviewStash={async (s) => {
                      if (!isMock && repoPath) {
                        try {
                          const diffText = await showRealStash(repoPath, s.ref);
                          setDiffModal({
                            title: `Stash Preview: ${s.ref}`,
                            diffText,
                            workingFileState: null,
                            stashRef: s.ref,
                          });
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Failed to load stash diff', true);
                        }
                      } else {
                        setDiffModal({
                          title: `Stash Preview: ${s.ref}`,
                          diffText: `--- a/README.md\n+++ b/README.md\n@@ -1,2 +1,3 @@\n # Demo\n+// Stashed change in ${s.ref}`,
                          workingFileState: null,
                        });
                      }
                    }}
                    onOpenSubmodule={async (sm) => {
                      if (!isMock && repoPath) {
                        const sep = repoPath.includes('\\') ? '\\' : '/';
                        const smFull = `${repoPath.replace(/[/\\]+$/, '')}${sep}${sm.path.replace(/[\\/]+/g, sep)}`;
                        if (sm.status === 'uninitialized') {
                          await platformAdapter.showItemInFolder(smFull);
                        } else {
                          try {
                            const res = await openRealRepo(smFull);
                            const parentGroupId = activeTab.pinned ? null : activeTab.groupId ?? null;
                            await openRepoInTab(res.root, { mode: 'new-tab', groupId: parentGroupId });
                            const grpName = parentGroupId
                              ? tabGroups.find((g) => g.id === parentGroupId)?.name
                              : null;
                            notify(
                              grpName
                                ? `Opened submodule ${sm.path} in group ${grpName}`
                                : `Opened submodule ${sm.path} in new tab`
                            );
                          } catch {
                            await platformAdapter.showItemInFolder(smFull);
                          }
                        }
                      } else {
                        notify(`Submodule ${sm.path} (demo)`);
                      }
                    }}
                    onOpenItemContextMenu={(e, payload, itemKey) => {
                      setOverlaySafe('context');
                      setContextActiveSidebarKey(itemKey);
                      contextMenu.openMenu(e, payload);
                    }}
                    onOpenItemContextMenuAt={(x, y, payload, itemKey) => {
                      setOverlaySafe('context');
                      setContextActiveSidebarKey(itemKey);
                      contextMenu.openMenuAt(x, y, payload);
                    }}
                    compareBaseRef={compareBaseRef}
                    onCtrlClickCompare={handleCtrlClickCompare}
                    worktrees={worktrees}
                    onOpenWorktree={async (wt) => {
                      if (!isMock) {
                        const res = await openRealRepo(wt.path);
                        await openRepoInTab(res.root, { mode: 'new-tab' });
                      }
                    }}
                    onRevealWorktree={async (wt) => {
                      await platformAdapter.showItemInFolder(wt.path);
                    }}
                    onAddWorktreeClick={() => {
                      setWtPath('');
                      setWtBranch('');
                      setWtCreateBranch(true);
                      setWtError(null);
                      setAddWorktreeOpen(true);
                    }}
                    onRemoveWorktree={(wt) => setRemoveWorktreeTarget(wt)}
                  />

                  <div
                    className={`kl-resizer${draggingSide === 'left' ? ' dragging' : ''}`}
                    onMouseDown={() => setDraggingSide('left')}
                    title="Drag to resize sidebar"
                  />
                </>
              )}

              <div className="kl-history-column">
                <CommitHistoryPanel
                  commits={filteredCommits}
                  allCommits={commits}
                  totalCommitsCount={commits.length}
                  allAuthors={allAuthors}
                  filters={filters}
                  onFiltersChange={setActiveFilters}
                  graphMode={activeRuntime.historyGraphMode}
                  onGraphModeChange={(mode) =>
                    updateTabRuntime(activeTabId, (cur) => ({ ...cur, historyGraphMode: mode }))
                  }
                  onRevealInFullGraph={(sha) => {
                    setActiveFilters({
                      query: '',
                      branchFilter: null,
                      currentBranchOnly: false,
                      hideMerges: false,
                      author: 'all',
                      dateRange: 'all',
                    });
                    setInspectorTab('commit');
                    jumpToCommit(sha);
                  }}
                  filterInputRef={historyFilterRef}
                  headSha={headSha}
                  selectedSha={selectedSha}
                  pulseSha={pulseSha}
                  contextActiveSha={contextActiveSha}
                  themePreset={preferences.themePreset}
                  dirtyCount={dirtyCount}
                  unstagedCount={unstagedCount}
                  stagedCount={stagedCount}
                  conflictCount={conflictCount}
                  wipSelected={
                    (preferences.inspectorPosition === 'right' && inspectorTab === 'wip') &&
                    dirtyCount > 0
                  }
                  contextActiveWip={contextActiveWip}
                  onSelectWip={() => {
                    if (preferences.inspectorPosition === 'right') {
                      setInspectorTab('wip');
                    } else {
                      setWorkspaceView('changes');
                    }
                  }}
                  onWipContextMenu={(e) => {
                    setOverlaySafe('context');
                    contextMenu.openMenu(e, {
                      type: 'wip',
                      dirtyCount,
                      unstagedCount,
                      stagedCount,
                      conflictCount,
                    });
                  }}
                  onSelectCommit={(sha) => {
                    setSelectedSha(sha);
                    setInspectorTab('commit');
                  }}
                  onCopySha={(sha, shortSha) => void copyToClipboard(sha, `Copied SHA ${shortSha}`)}
                  onJumpToHead={() => headSha && jumpToCommit(headSha)}
                  onCommitContextMenu={(e, commit) => {
                    setOverlaySafe('context');
                    contextMenu.openMenu(e, { type: 'commit', commit });
                  }}
                  onRefContextMenu={(e, branchRef, commit) => {
                    setOverlaySafe('context');
                    const targetType =
                      branchRef.type === 'tag'
                        ? 'tag'
                        : branchRef.type === 'remote'
                        ? 'remoteBranch'
                        : 'localBranch';
                    contextMenu.openMenu(e, { type: targetType, branchRef, commit });
                  }}
                  onCanvasContextMenu={(e) => {
                    setOverlaySafe('context');
                    contextMenu.openMenu(e, { type: 'canvas' });
                  }}
                  scrollKey={activeTabId}
                  compareBaseRef={compareBaseRef}
                  onCtrlClickCompare={handleCtrlClickCompare}
                  initialScrollTop={activeRuntime.graphScrollTop}
                  onScrollTopChange={(top) =>
                    updateTabRuntime(activeTabId, (cur) => ({ ...cur, graphScrollTop: top }))
                  }
                  rowHeight={
                    preferences.rowDensity === 'compact'
                      ? 28
                      : preferences.rowDensity === 'spacious'
                      ? 36
                      : 32
                  }
                  hasMoreCommits={!isMock && Boolean(repoPath) && commits.length >= commitLimit}
                  loadingMoreCommits={loadingMoreCommits}
                  onLoadMoreCommits={async () => {
                    if (!repoPath || loadingMoreCommits) return;
                    const nextLimit = commitLimit + 400;
                    setCommitLimit(nextLimit);
                    setLoadingMoreCommits(true);
                    try {
                      await loadTabFull(activeTabId, repoPath, undefined, nextLimit);
                    } finally {
                      setLoadingMoreCommits(false);
                    }
                  }}
                  onLoadAllCommits={async () => {
                    if (!repoPath || loadingMoreCommits) return;
                    const nextLimit = 5000;
                    setCommitLimit(nextLimit);
                    setLoadingMoreCommits(true);
                    try {
                      await loadTabFull(activeTabId, repoPath, undefined, nextLimit);
                    } finally {
                      setLoadingMoreCommits(false);
                    }
                  }}
                  commitChecksBySha={hostPrState.commitChecksBySha}
                  isMac={isMac}
                />

                {preferences.inspectorPosition !== 'right' && (
                  <>
                    {!bottomInspectorCollapsed && (
                      <div
                        className={`kl-h-resizer${draggingSide === 'bottom' ? ' dragging' : ''}`}
                        onMouseDown={() => setDraggingSide('bottom')}
                        title="Drag to resize bottom commit inspector"
                      />
                    )}
                    <BottomCommitInspector
                      height={bottomInspectorHeight}
                      collapsed={bottomInspectorCollapsed}
                      onToggleCollapse={() => setBottomInspectorCollapsed((v) => !v)}
                      commit={selectedCommit}
                      commitDetails={commitDetails}
                      commitDetailsLoading={commitDetailsLoading}
                      allCommits={commits}
                      diffMode={diffMode}
                      onDiffModeChange={(nextMode) =>
                        updateTabRuntime(activeTabId, (cur) => ({ ...cur, diffViewMode: nextMode }))
                      }
                      onJumpToParent={jumpToCommit}
                      onSelectBranch={(branchName) => {
                        const target = commits.find((c) => c.refs.some((r) => r.name === branchName));
                        if (target) jumpToCommit(target.sha);
                        else setActiveFilters((f) => ({ ...f, query: branchName }));
                      }}
                      onCreateBranchFromCommit={(commit) =>
                        setGitModal({
                          kind: 'createBranch',
                          targetRef: commit.sha,
                          targetLabel: commit.shortSha,
                        })
                      }
                      onCheckoutCommit={(commit) =>
                        setGitModal({
                          kind: 'checkoutDetached',
                          sha: commit.sha,
                          label: commit.shortSha,
                        })
                      }
                      onCopy={copyToClipboard}
                      onNotify={notify}
                      onOpenDiffViewer={setDiffModal}
                      onFileContextMenu={handleFileContextMenu}
                      onLoadFileDiff={async (commit, file) => {
                        if (!isMock && repoPath) return fetchRealDiff(repoPath, file.path, commit.sha);
                        return (
                          file.diffSnippet ||
                          `--- a/${file.path}\n+++ b/${file.path}\n@@ -12,4 +12,6 @@ // ${commit.shortSha}\n // context\n-const legacy = false;\n+const enabled = true;`
                        );
                      }}
                    />
                  </>
                )}
              </div>

              {preferences.inspectorPosition === 'right' && (
                <>
                  <div
                    className={`kl-resizer${draggingSide === 'right' ? ' dragging' : ''}`}
                    onMouseDown={() => setDraggingSide('right')}
                    title="Drag to resize inspector"
                  />

                  <CommitInspectorPanel
                    width={rightWidth}
                    commit={selectedCommit}
                    commitDetails={commitDetails}
                    commitDetailsLoading={commitDetailsLoading}
                    commitDetailsError={commitDetailsError}
                    commitInfoHeight={commitInfoHeight}
                    commitInfoCollapsed={commitInfoCollapsed}
                    onCommitInfoHeightChange={setCommitInfoHeight}
                    onCommitInfoCollapsedChange={setCommitInfoCollapsed}
                    allCommits={commits}
                    workingFiles={workingFiles}
                    dirtyCount={dirtyCount}
                    isRealRepo={!isMock}
                    ahead={ahead}
                    hasRemotes={hasRemotes}
                    draftSummary={activeRuntime.commitDraftSummary}
                    draftDescription={activeRuntime.commitDraftDescription}
                    onDraftSummaryChange={(val) =>
                      updateTabRuntime(activeTabId, (cur) => ({ ...cur, commitDraftSummary: val }))
                    }
                    onDraftDescriptionChange={(val) =>
                      updateTabRuntime(activeTabId, (cur) => ({
                        ...cur,
                        commitDraftDescription: val,
                      }))
                    }
                    amendChecked={amendChecked}
                    onAmendChange={(checked) =>
                      updateTabRuntime(activeTabId, (cur) => ({ ...cur, commitAmend: checked }))
                    }
                    commitPrefixRule={activeCommitPrefixRule}
                    defaultCommitStyle={commitAi.defaultCommitStyle}
                    aiSourceBadge={aiSourceBadge}
                    identityStatus={identityStatus}
                    onSwitchLocalIdentity={handleSwitchLocalIdentity}
                    onGenerateAi={handleGenerateAiCommit}
                    onOpenAdvanceCommit={() => setShowAdvanceCommit(true)}
                    inspectorTab={inspectorTab}
                    onInspectorTabChange={setInspectorTab}
                    onJumpToParent={jumpToCommit}
                    onSelectBranch={(branchName) => {
                      const target = commits.find((c) => c.refs.some((r) => r.name === branchName));
                      if (target) {
                        jumpToCommit(target.sha);
                      } else {
                        setActiveFilters((f) => ({ ...f, query: branchName }));
                      }
                    }}
                    onCreateBranchFromCommit={(commit) =>
                      setGitModal({
                        kind: 'createBranch',
                        targetRef: commit.sha,
                        targetLabel: commit.shortSha,
                      })
                    }
                    onCheckoutCommit={(commit) =>
                      setGitModal({
                        kind: 'checkoutDetached',
                        sha: commit.sha,
                        label: commit.shortSha,
                      })
                    }
                    onCopy={copyToClipboard}
                    onNotify={notify}
                    onOpenDiffViewer={setDiffModal}
                    onLoadFileDiff={async (commit, file) => {
                      if (!isMock && repoPath) return fetchRealDiff(repoPath, file.path, commit.sha);
                      return (
                        file.diffSnippet ||
                        `--- a/${file.path}\n+++ b/${file.path}\n@@ -12,4 +12,6 @@ // ${commit.shortSha}\n // context\n-const legacy = false;\n+const enabled = true;`
                      );
                    }}
                    onLoadWorkingDiff={handleLoadWorkingDiff}
                    onStageFiles={async (files) => {
                      if (!repoPath) return;
                      const tId = activeTabId;
                      const tPath = repoPath;
                      await trackedRunForTab(
                        tId,
                        repoName,
                        files.length ? `git add ${files.join(' ')}` : 'git add -A',
                        () => stageRealFiles(tPath, files)
                      );
                      await loadTabFull(tId, tPath);
                    }}
                    onUnstageFiles={async (files) => {
                      if (!repoPath) return;
                      const tId = activeTabId;
                      const tPath = repoPath;
                      await trackedRunForTab(
                        tId,
                        repoName,
                        files.length ? `git reset HEAD ${files.join(' ')}` : 'git reset HEAD',
                        () => unstageRealFiles(tPath, files)
                      );
                      await loadTabFull(tId, tPath);
                    }}
                    onDiscardFile={(wf) => setDiscardTarget(wf)}
                    onDiscardAllUnstaged={() =>
                      setGitModal({ kind: 'discardAllUnstaged', count: unstagedCount })
                    }
                    onRefreshStatus={async () => {
                      if (!repoPath) return;
                      await refreshTabStatus(activeTabId, repoPath);
                      notify('Working directory status refreshed');
                    }}
                    onCheckIgnoredFiles={async () => {
                      if (!repoPath) return [];
                      return fetchRealIgnoredFiles(repoPath);
                    }}
                    onResolveConflict={async (wf, strategy) => {
                      if (!repoPath) return;
                      const tId = activeTabId;
                      const tPath = repoPath;
                      await trackedRunForTab(tId, repoName, `resolve ${wf.path} (${strategy})`, () =>
                        resolveRealConflict(tPath, wf.path, strategy)
                      );
                      await refreshTabStatus(tId, tPath);
                      notify(`Marked ${wf.path} resolved`);
                    }}
                    onOpenConflictResolver={handleOpenConflictResolver}
                    onFileContextMenu={handleFileContextMenu}
                    onCreateCommit={async (summary, desc, amend, alsoPush) => {
                      await handleExecuteCommit(summary, desc, amend, alsoPush);
                    }}
                  />
                </>
              )}
            </main>
          )}
        </div>
      </div>

      {/* Integrated Terminal Drawer */}
      <IntegratedTerminalDrawer
        isOpen={terminalOpen}
        height={terminalHeight}
        onHeightChange={setTerminalHeight}
        repoPath={isMock ? null : repoPath}
        themePreset={preferences.themePreset}
        onClose={() => setTerminalOpen(false)}
      />

      {/* Scoped Git Activity Log Drawer */}
      <GitLogDrawer
        isOpen={logOpen}
        entries={gitLogs}
        activeTabId={activeTabId}
        scope={logScope}
        onScopeChange={setLogScope}
        onCopyAll={() =>
          copyToClipboard(
            gitLogs
              .map(
                (l) =>
                  `[${l.timestamp}]${l.repoName ? ` [${l.repoName}]` : ''} (${l.status.toUpperCase()}) ${l.command} (${l.durationMs}ms)\n${l.output}`
              )
              .join('\n'),
            'Copied Git activity log'
          )
        }
        onClear={() => setGitLogs([])}
        onClose={() => setLogOpen(false)}
      />

      {/* Bottom Status Bar */}
      <StatusBar
        hasRepo={hasRepo}
        repoName={repoName}
        branchName={headBranch}
        dirtyCount={dirtyCount}
        isMock={isMock}
        updateAvailableVersion={updateStatus?.available ? updateStatus.latestVersion : null}
        onOpenUpdateModal={() => setUpdateModalOpen(true)}
        indicator={statusIndicator}
        logOpen={logOpen}
        logCount={gitLogs.length}
        onToggleLog={() => setLogOpen((v) => !v)}
        terminalOpen={terminalOpen}
        onToggleTerminal={() => setTerminalOpen((v) => !v)}
        onShowShortcuts={() => setShowShortcutsModal(true)}
        isMac={isMac}
      />

      {/* Popovers */}
      <RepoSwitcherDropdown
        isOpen={activeOverlay === 'repo'}
        anchorEl={repoAnchorRef.current}
        onClose={() => setOverlaySafe('none')}
        currentRepoPath={repoPath}
        openRepoPaths={openRepoPaths}
        openRepoGroupByPath={openRepoGroupByPath}
        recentRepos={recentRepos}
        onSelectRecent={async (targetPath, inNewTab) => {
          try {
            const res = await openRealRepo(targetPath);
            await openRepoInTab(res.root, { mode: inNewTab ? 'new-tab' : 'auto' });
            notify(`Opened ${res.root}`);
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Failed to open repo', true);
          }
        }}
        onRemoveRecent={removeRecentRepo}
        onOpenRepoModal={(tab = 'open') => {
          setRepoModalInitialTab(tab);
          setShowRepoModal(true);
        }}
        onLoadDemo={() => {
          openDemoTab();
          notify('Loaded demo repository');
        }}
        externalTools={detectedExternalTools}
        onOpenExternalTool={(toolId, targetPath) => void handleOpenExternalTool(toolId, targetPath)}
        isMac={isMac}
      />

      <BranchSwitcherPopover
        isOpen={hasRepo && (activeOverlay === 'branch-left' || activeOverlay === 'branch-center')}
        anchorEl={branchPopoverAnchor}
        onClose={() => setOverlaySafe('none')}
        headBranch={headBranch}
        localBranches={localBranches}
        remoteBranches={remoteBranches}
        tags={tagsMeta}
        onCheckoutBranch={handleCheckoutWithGuard}
        onCreateBranch={async (name, startPoint, checkoutAfter) => {
          await handleExecuteModal(
            { kind: 'createBranch', targetRef: startPoint, targetLabel: startPoint },
            { name, checkoutAfter }
          );
        }}
        onMergeBranch={(name) => setGitModal({ kind: 'merge', refName: name })}
        onRenameBranch={(name) => setGitModal({ kind: 'renameBranch', oldName: name })}
        onDeleteBranch={(name) => setGitModal({ kind: 'deleteBranch', branchName: name })}
      />

      <StashCreatePopover
        isOpen={hasRepo && activeOverlay === 'stash'}
        anchorEl={stashAnchorRef.current}
        onClose={() => setOverlaySafe('none')}
        onQuickStash={async (message, includeUntracked) => {
          await handleRemoteAction('stash', { message, includeUntracked });
        }}
      />

      <StashManagerPopover
        isOpen={hasRepo && activeOverlay === 'pop'}
        anchorEl={popAnchorRef.current}
        onClose={() => setOverlaySafe('none')}
        stashes={stashes}
        onApplyStash={async (ref, pop) => {
          if (!repoPath) return;
          const tId = activeTabId;
          const tPath = repoPath;
          await trackedRunForTab(tId, repoName, `git stash ${pop ? 'pop' : 'apply'} ${ref}`, () =>
            applyRealStash(tPath, ref, pop)
          );
          await loadTabFull(tId, tPath);
          notify(`${pop ? 'Popped' : 'Applied'} ${ref}`);
        }}
        onPreviewStash={async (ref) => {
          if (!repoPath) return;
          const diffText = await showRealStash(repoPath, ref);
          setDiffModal({
            title: `Stash Preview: ${ref}`,
            diffText,
            workingFileState: null,
            stashRef: ref,
          });
        }}
        onDropStash={async (ref) => {
          if (!repoPath) return;
          const tId = activeTabId;
          const tPath = repoPath;
          await trackedRunForTab(tId, repoName, `git stash drop ${ref}`, () =>
            dropRealStash(tPath, ref)
          );
          await loadTabFull(tId, tPath);
          notify(`Dropped ${ref}`);
        }}
      />

      {/* Modals */}
      {showRepoModal && (
        <RepoManagerModal
          currentRepoPath={repoPath}
          initialTab={repoModalInitialTab}
          hostAccounts={hostAccounts}
          onClose={() => setShowRepoModal(false)}
          onOpenedRepo={async (root) => {
            await openRepoInTab(root, {
              mode: isMissingRepoError ? 'replace-active' : 'auto',
            });
            notify(`Opened ${root}`);
          }}
          onSwitchToMock={() => openDemoTab()}
          onNotify={notify}
        />
      )}

      <CommandPalette
        isOpen={showPalette}
        mode={paletteMode}
        commands={paletteCommands}
        recentCommandIds={recentCmdIds}
        onRecordRecent={recordRecentCommand}
        onClose={() => setShowPalette(false)}
      />

      <WorkspaceManagerModal
        isOpen={workspaceModal.open}
        editingWorkspace={workspaceModal.editing}
        initialRepos={workspaceModal.initialRepos}
        initialName={workspaceModal.initialName}
        openRepoPaths={tabs
          .filter((t) => t.type === 'repo' && t.repoPath)
          .map((t) => t.repoPath!)}
        recentRepos={recentRepos}
        identityProfiles={identityProfiles}
        onClose={() => setWorkspaceModal({ open: false, editing: null })}
        onSave={(data) => {
          if (data.id) {
            updateWorkspace(data.id, data);
            notify(`Updated workspace "${data.name}"`);
          } else {
            createWorkspace(data);
            if (preferences.workspaceSidebarOpen === false) {
              handleUpdatePreferences({ ...preferences, workspaceSidebarOpen: true });
            }
            notify(`Created workspace "${data.name}"`);
          }
        }}
        onDelete={(wsId) => {
          deleteWorkspace(wsId);
          notify('Deleted workspace');
        }}
      />

      {diffModal && (
        <DiffViewer
          title={diffModal.title}
          diffText={diffModal.diffText}
          mode={diffMode}
          onModeChange={(nextMode) =>
            updateTabRuntime(activeTabId, (cur) => ({ ...cur, diffViewMode: nextMode }))
          }
          workingFileState={diffModal.workingFileState}
          onHunkAction={
            !isMock && repoPath && diffModal.filePath
              ? async (patch, action) => {
                  try {
                    const tId = activeTabId;
                    const tPath = repoPath;
                    await trackedRunForTab(tId, repoName, `git apply (${action} hunk)`, () =>
                      applyRealHunk(tPath, patch, action)
                    );
                    await loadTabFull(tId, tPath);
                    const updated = await fetchRealDiff(
                      tPath,
                      diffModal.filePath!,
                      undefined,
                      diffModal.workingFileState === 'staged'
                    );
                    setDiffModal((prev) => (prev ? { ...prev, diffText: updated } : null));
                    notify(`Hunk ${action}ed`);
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Hunk apply failed', true);
                  }
                }
              : undefined
          }
          onApplyStashPatch={
            !isMock && repoPath && diffModal.stashRef
              ? async (patch) => {
                  try {
                    const tId = activeTabId;
                    const tPath = repoPath;
                    await trackedRunForTab(tId, repoName, 'git apply (stash patch)', () =>
                      applyStashPatchClient(tPath, patch)
                    );
                    await loadTabFull(tId, tPath);
                    notify(`Applied stash patch from ${diffModal.stashRef}`);
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Stash patch apply failed', true);
                  }
                }
              : undefined
          }
          onClose={() => setDiffModal(null)}
        />
      )}

      {/* Busy Tab Close Confirmation */}
      {busyCloseConfirmTab && (
        <div className="kl-modal-backdrop" onClick={() => setBusyCloseConfirmTab(null)}>
          <div className="kl-modal" style={{ width: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="kl-modal-hdr">
              <span>Git Operation Running</span>
              <button
                type="button"
                className="kl-icon-btn"
                onClick={() => setBusyCloseConfirmTab(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="kl-error-banner">
                <div className="kl-error-left">
                  <AlertTriangle size={16} color="#F59E0B" style={{ flexShrink: 0 }} />
                  <span>
                    A Git operation is still running in{' '}
                    <strong>{busyCloseConfirmTab.title}</strong>. Close this tab anyway?
                  </span>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="kl-btn-secondary"
                  onClick={() => setBusyCloseConfirmTab(null)}
                >
                  Keep Open
                </button>
                <button
                  type="button"
                  className="kl-btn-primary"
                  style={{ background: '#DC2626' }}
                  onClick={() => {
                    const target = busyCloseConfirmTab;
                    setBusyCloseConfirmTab(null);
                    closeTab(target.id, true);
                  }}
                >
                  Close Tab
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dirty Working Directory Checkout Guard */}
      {dirtyCheckoutGuard && (
        <div className="kl-modal-backdrop" onClick={() => setDirtyCheckoutGuard(null)}>
          <div className="kl-modal" style={{ width: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="kl-modal-hdr">
              <span>Uncommitted Changes Conflict</span>
              <button type="button" className="kl-icon-btn" onClick={() => setDirtyCheckoutGuard(null)}>
                <X size={15} />
              </button>
            </div>
            <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="kl-error-banner">
                <div className="kl-error-left">
                  <AlertTriangle size={16} color="#EF4444" style={{ flexShrink: 0 }} />
                  <span>{dirtyCheckoutGuard.error}</span>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="kl-btn-secondary" onClick={() => setDirtyCheckoutGuard(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="kl-btn-primary"
                  onClick={async () => {
                    const g = dirtyCheckoutGuard;
                    setDirtyCheckoutGuard(null);
                    try {
                      await trackedRunForTab(g.tabId, repoName, 'git stash push -u', () =>
                        runRealGitAction(g.repoPath, 'stash', {
                          message: `Auto-stash before checkout ${g.targetRef}`,
                          includeUntracked: true,
                        })
                      );
                      await trackedRunForTab(g.tabId, repoName, `git checkout ${g.targetRef}`, () =>
                        checkoutRealRef(g.repoPath, g.targetRef, g.isRemote)
                      );
                      await loadTabFull(g.tabId, g.repoPath);
                      notify(`Stashed changes & switched to ${g.targetRef}`);
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Stash & switch failed', true);
                    }
                  }}
                >
                  Stash changes &amp; switch
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <AdvanceCommitModal
        isOpen={showAdvanceCommit}
        repoName={repoName}
        branchName={headBranch}
        stagedCount={stagedCount}
        hasAnyWorkingChanges={dirtyCount > 0}
        lastCommitTitle={commits[0]?.title}
        lastCommitBody={commits[0]?.body}
        isAheadZeroAndHasRemote={ahead === 0 && hasRemotes}
        summary={activeRuntime.commitDraftSummary}
        description={activeRuntime.commitDraftDescription}
        amendChecked={amendChecked}
        defaultSignoff={commitAi.defaultSignoff}
        defaultGpgSign={commitAi.defaultGpgSign}
        onSummaryChange={(val) =>
          updateTabRuntime(activeTabId, (cur) => ({ ...cur, commitDraftSummary: val }))
        }
        onDescriptionChange={(val) =>
          updateTabRuntime(activeTabId, (cur) => ({ ...cur, commitDraftDescription: val }))
        }
        onAmendChange={(checked) =>
          updateTabRuntime(activeTabId, (cur) => ({ ...cur, commitAmend: checked }))
        }
        onGenerateAi={handleGenerateAiCommit}
        onClose={() => setShowAdvanceCommit(false)}
        onSubmitCommit={handleExecuteCommit}
      />

      <Modal
        isOpen={undoRemoteConfirm !== null}
        title="Undo Pushed Commit"
        icon={<AlertTriangle size={16} color="var(--accent-warning)" />}
        onClose={() => !undoBusy && setUndoRemoteConfirm(null)}
        maxWidth={440}
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={undoBusy}
              onClick={() => setUndoRemoteConfirm(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={undoBusy}
              onClick={() => {
                if (!undoRemoteConfirm) return;
                void executeSoftUndo(
                  undoRemoteConfirm.tabId,
                  undoRemoteConfirm.repoPath,
                  undoRemoteConfirm.info.subject
                );
              }}
            >
              Undo Anyway
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Commit{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            {undoRemoteConfirm?.info.sha ? `${undoRemoteConfirm.info.sha} ` : ''}
            {undoRemoteConfirm?.info.subject || 'HEAD'}
          </strong>{' '}
          is already on remote{' '}
          <code style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
            {undoRemoteConfirm?.info.remoteRefs.join(', ')}
          </code>
          .
        </p>
        <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
          Running <code>git reset --soft HEAD~1</code> will move its changes back to Staged locally,
          requiring a force push if you rewrite remote history.
        </p>
      </Modal>

      <Modal
        isOpen={addWorktreeOpen}
        title="Add Git Worktree"
        onClose={() => !wtBusy && setAddWorktreeOpen(false)}
        maxWidth={440}
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={wtBusy}
              onClick={() => setAddWorktreeOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="whitespace-nowrap shrink-0"
              loading={wtBusy}
              disabled={!wtPath.trim()}
              onClick={async () => {
                if (!repoPath || !wtPath.trim()) return;
                setWtBusy(true);
                setWtError(null);
                try {
                  await addWorktreeClient(repoPath, wtPath.trim(), wtBranch.trim(), wtCreateBranch);
                  setRepoRefreshNonce((n) => n + 1);
                  setAddWorktreeOpen(false);
                  notify(`Added worktree at ${wtPath.trim()}`);
                } catch (err) {
                  setWtError(err instanceof Error ? err.message : 'Failed to add worktree');
                } finally {
                  setWtBusy(false);
                }
              }}
            >
              Create Worktree
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <Input
            autoFocus
            size="sm"
            placeholder="Target directory path (e.g. ../my-feature-wt)"
            value={wtPath}
            disabled={wtBusy}
            onChange={(e) => setWtPath(e.target.value)}
          />
          <Input
            size="sm"
            placeholder="Branch name (e.g. feat/worktree-test)"
            value={wtBranch}
            disabled={wtBusy}
            onChange={(e) => setWtBranch(e.target.value)}
          />
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12.5,
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={wtCreateBranch}
              disabled={wtBusy}
              onChange={(e) => setWtCreateBranch(e.target.checked)}
            />
            <span>Create new branch (-b)</span>
          </label>
          {wtError && (
            <div
              style={{
                padding: 'var(--space-2) var(--space-3)',
                borderRadius: 'var(--radius-md)',
                background: 'var(--error-bg)',
                border: '1px solid var(--error-border)',
                color: 'var(--error-text)',
                fontSize: 12,
              }}
            >
              {wtError}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={removeWorktreeTarget !== null}
        title="Remove Git Worktree"
        icon={<AlertTriangle size={16} color="var(--accent-warning)" />}
        onClose={() => !wtRemoveBusy && setRemoveWorktreeTarget(null)}
        maxWidth={440}
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={wtRemoveBusy}
              onClick={() => setRemoveWorktreeTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              className="whitespace-nowrap shrink-0"
              loading={wtRemoveBusy}
              onClick={async () => {
                if (!repoPath || !removeWorktreeTarget) return;
                setWtRemoveBusy(true);
                try {
                  await removeWorktreeClient(repoPath, removeWorktreeTarget.path, false);
                  setRepoRefreshNonce((n) => n + 1);
                  setRemoveWorktreeTarget(null);
                  notify(`Removed worktree ${removeWorktreeTarget.path}`);
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Failed to remove worktree', true);
                } finally {
                  setWtRemoveBusy(false);
                }
              }}
            >
              Remove Worktree
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Remove worktree at{' '}
          <code style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
            {removeWorktreeTarget?.path}
          </code>{' '}
          ({removeWorktreeTarget?.branch})?
        </p>
      </Modal>

      <CreatePullRequestModal
        isOpen={createPrOpen}
        remoteUrl={remotes.find((r) => r.name === 'origin')?.url || remotes[0]?.url || ''}
        hostAccounts={hostAccounts}
        defaultSourceBranch={headBranch}
        defaultTargetBranch={
          localBranches.some((b) => b.name === 'main') && headBranch !== 'main'
            ? 'main'
            : localBranches.some((b) => b.name === 'master') && headBranch !== 'master'
            ? 'master'
            : 'main'
        }
        defaultTitle={commits[0]?.title || headBranch}
        branchOptions={localBranches.map((b) => b.name)}
        onClose={() => setCreatePrOpen(false)}
        onCreated={async (pr) => {
          const originUrl = remotes.find((r) => r.name === 'origin')?.url || remotes[0]?.url || '';
          if (originUrl) {
            try {
              const updated = await fetchHostPullRequestsClient(originUrl, hostAccounts);
              setHostPrState(updated);
            } catch {
              // ignore refresh error
            }
          }
          notify(`Created PR #${pr.number}: ${pr.title}`, false, {
            label: 'Open in Browser',
            onClick: () => void platformAdapter.openExternal(pr.url),
          });
        }}
      />

      <RewordCommitModal
        isOpen={rewordTargetCommit !== null}
        repoPath={repoPath || ''}
        commit={rewordTargetCommit}
        onClose={() => setRewordTargetCommit(null)}
        onSuccess={async (res) => {
          if (repoPath) {
            await loadRealRepo(repoPath);
          }
          if (res.backupRef && repoPath) {
            setRewordBackupNotice({
              tabId: activeTabId,
              repoPath,
              backupRef: res.backupRef,
              shortSha: res.shortSha,
            });
          }
          notify(`Reworded commit ${res.shortSha}`);
        }}
      />

      <SettingsModal
        isOpen={showSettingsModal}
        isMac={isMac}
        isDesktop={platformAdapter.isDesktop}
        initialTab={settingsInitialTab}
        commitAi={commitAi}
        preferences={preferences}
        identityProfiles={identityProfiles}
        externalToolsOverrides={externalToolsOverrides}
        hostAccounts={hostAccounts}
        repoPath={isMock ? undefined : repoPath}
        commitPrefixRule={activeCommitPrefixRule}
        onUpdateCommitPrefixRule={handleUpdateCommitPrefixRule}
        onUpdateCommitAi={handleUpdateCommitAi}
        onUpdatePreferences={handleUpdatePreferences}
        onUpdateIdentityProfiles={handleUpdateIdentityProfiles}
        onUpdateExternalTools={handleUpdateExternalTools}
        onUpdateHostAccounts={handleUpdateHostAccounts}
        onCheckForUpdates={handleCheckForUpdates}
        updateChecking={updateChecking}
        updateStatus={updateStatus}
        onNotify={notify}
        onClose={() => {
          setShowSettingsModal(false);
          setSettingsInitialTab(undefined);
        }}
      />

      {updateModalOpen && updateStatus?.available && (
        <div className="kl-modal-backdrop" onClick={() => !updateDownloading && setUpdateModalOpen(false)}>
          <div className="kl-modal" style={{ width: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="kl-modal-hdr">
              <span>JejakGit Update v{updateStatus.latestVersion}</span>
              <button
                type="button"
                className="kl-icon-btn"
                disabled={updateDownloading}
                onClick={() => setUpdateModalOpen(false)}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Current version: <code style={{ fontFamily: 'var(--font-mono)' }}>v{updateStatus.currentVersion}</code> → Latest:{' '}
                <code style={{ fontFamily: 'var(--font-mono)', color: '#34D399' }}>v{updateStatus.latestVersion}</code>
              </div>
              {updateStatus.releaseNotes && (
                <pre
                  style={{
                    margin: 0,
                    padding: 10,
                    maxHeight: 180,
                    overflowY: 'auto',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 6,
                    fontSize: 11.5,
                    whiteSpace: 'pre-wrap',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {updateStatus.releaseNotes}
                </pre>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="kl-btn-secondary"
                  disabled={updateDownloading}
                  onClick={() => setUpdateModalOpen(false)}
                >
                  Later
                </button>
                {platformAdapter.isDesktop && window.jejakGitApi && updateStatus.downloadUrl ? (
                  updateDownloadedPath ? (
                    <button
                      type="button"
                      className="kl-btn-primary"
                      onClick={() => void window.jejakGitApi!.launchInstallerAndQuit(updateDownloadedPath)}
                    >
                      Restart &amp; Update
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="kl-btn-primary"
                      disabled={updateDownloading}
                      onClick={async () => {
                        setUpdateDownloading(true);
                        try {
                          const res = await window.jejakGitApi!.downloadAndVerifyUpdate(
                            updateStatus.downloadUrl!,
                            updateStatus.sha256,
                            updateStatus.assetName
                          );
                          if (res.ok) {
                            setUpdateDownloadedPath(res.data.filePath);
                            notify('Update downloaded & SHA-256 verified');
                          } else {
                            notify(res.error || 'Download failed', true);
                          }
                        } finally {
                          setUpdateDownloading(false);
                        }
                      }}
                    >
                      {updateDownloading ? 'Downloading & Verifying...' : 'Download Update'}
                    </button>
                  )
                ) : (
                  updateStatus.downloadUrl && (
                    <button
                      type="button"
                      className="kl-btn-primary"
                      onClick={() => void platformAdapter.openExternal(updateStatus.downloadUrl!)}
                    >
                      Open Download
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Discard File Confirm Modal */}
      {discardTarget && (
        <div className="kl-modal-backdrop" onClick={() => setDiscardTarget(null)}>
          <div className="kl-modal" style={{ width: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="kl-modal-hdr">
              <span>Discard Changes</span>
              <button type="button" className="kl-icon-btn" onClick={() => setDiscardTarget(null)}>
                <X size={15} />
              </button>
            </div>
            <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="kl-error-banner">
                <div className="kl-error-left">
                  <AlertTriangle size={16} color="#EF4444" style={{ flexShrink: 0 }} />
                  <span>
                    {discardTarget.status === '?' || discardTarget.status === 'untracked'
                      ? `Permanently delete untracked file "${discardTarget.path}"?`
                      : `Discard all uncommitted changes in "${discardTarget.path}"?`}
                  </span>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="kl-btn-secondary" onClick={() => setDiscardTarget(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="kl-btn-primary"
                  style={{ background: '#DC2626' }}
                  onClick={async () => {
                    if (!repoPath) return;
                    const file = discardTarget;
                    const tId = activeTabId;
                    const tPath = repoPath;
                    const isUntracked =
                      file.status === '?' || file.status === 'untracked';
                    setDiscardTarget(null);
                    try {
                      await trackedRunForTab(tId, repoName, `discard ${file.path}`, () =>
                        discardRealFile(tPath, file.path, isUntracked)
                      );
                      await loadTabFull(tId, tPath);
                      notify(`Discarded ${file.path}`);
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Discard failed', true);
                    }
                  }}
                >
                  Discard
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Close Tab Group Confirmation Modal */}
      {closeGroupConfirm && (
        <div className="kl-modal-backdrop" onClick={() => setCloseGroupConfirm(null)}>
          <div className="kl-modal" style={{ width: 430 }} onClick={(e) => e.stopPropagation()}>
            <div className="kl-modal-hdr">
              <span>Close Group &ldquo;{closeGroupConfirm.group.name}&rdquo;</span>
              <button
                type="button"
                className="kl-icon-btn"
                onClick={() => setCloseGroupConfirm(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="kl-error-banner">
                <div className="kl-error-left">
                  <AlertTriangle size={16} color="#F59E0B" style={{ flexShrink: 0 }} />
                  <div>
                    Close all <strong>{closeGroupConfirm.members.length}</strong> tabs in{' '}
                    <strong>{closeGroupConfirm.group.name}</strong>?
                  </div>
                </div>
              </div>
              <div className="kl-ignored-list" style={{ maxHeight: 150 }}>
                {closeGroupConfirm.members.map((m) => {
                  const rt = runtimeByTabId[m.id];
                  const dirty = rt?.badges.dirtyCount ?? 0;
                  const busy = Boolean(rt?.badges.isBusy);
                  return (
                    <div
                      key={m.id}
                      className="kl-ignored-row"
                      style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}
                    >
                      <span>{m.title}</span>
                      <span style={{ fontSize: 10.5, color: busy ? 'var(--accent-text)' : dirty > 0 ? '#FBBF24' : '#64748B' }}>
                        {busy
                          ? 'running git op'
                          : dirty > 0
                          ? `${dirty} uncommitted`
                          : rt?.badges.branch || 'clean'}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="kl-btn-secondary"
                  onClick={() => setCloseGroupConfirm(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="kl-btn-primary"
                  style={{ background: '#DC2626' }}
                  onClick={() => {
                    const gid = closeGroupConfirm.group.id;
                    setCloseGroupConfirm(null);
                    closeGroupTabs(gid);
                  }}
                >
                  Close Group
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Force Push Confirm Modal */}
      {forcePushConfirm && (
        <div className="kl-modal-backdrop" onClick={() => setForcePushConfirm(false)}>
          <div className="kl-modal" style={{ width: 430 }} onClick={(e) => e.stopPropagation()}>
            <div className="kl-modal-hdr">
              <span>Confirm Force Push (--force-with-lease)</span>
              <button type="button" className="kl-icon-btn" onClick={() => setForcePushConfirm(false)}>
                <X size={15} />
              </button>
            </div>
            <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="kl-error-banner">
                <div className="kl-error-left">
                  <AlertTriangle size={16} color="#EF4444" style={{ flexShrink: 0 }} />
                  <span>
                    Force pushing <strong>{headBranch}</strong> rewrites remote history (protected by{' '}
                    <code>--force-with-lease</code>). Proceed?
                  </span>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="kl-btn-secondary" onClick={() => setForcePushConfirm(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="kl-btn-primary"
                  style={{ background: '#DC2626' }}
                  onClick={() => {
                    setForcePushConfirm(false);
                    void handleRemoteAction('push-force-lease');
                  }}
                >
                  Force Push
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Modal */}
      {showShortcutsModal && (
        <div className="kl-modal-backdrop" onClick={() => setShowShortcutsModal(false)}>
          <div className="kl-modal" style={{ width: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="kl-modal-hdr">
              <span>Keyboard Shortcuts</span>
              <kbd className="kl-kbd">Esc</kbd>
            </div>
            <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 9, fontSize: 12.5 }}>
              {[
                [isMac ? '⌘+T' : 'Ctrl+T', 'New Tab'],
                [isMac ? '⌘+W' : 'Ctrl+W', 'Close Active Tab'],
                [isMac ? '⌘⇧T' : 'Ctrl+Shift+T', 'Reopen Closed Tab'],
                ['Ctrl+Tab / Ctrl+Shift+Tab', 'Next / Previous Tab'],
                [isMac ? '⌘+1..9' : 'Ctrl+1..9', 'Switch to Tab 1–8 / Last'],
                [isMac ? '⌘+O' : 'Ctrl+O', 'Open / Init / Clone Repository'],
                [isMac ? '⌘+B' : 'Ctrl+B', 'Open Branch Switcher'],
                [isMac ? '⌘K / ⌘⇧P' : 'Ctrl+K / Ctrl+Shift+P', 'Open Command Palette'],
                [isMac ? '⌘P' : 'Ctrl+P', 'Quick Open (Tab, Repo, Branch)'],
                [isMac ? '⌘+F' : 'Ctrl+F', 'Focus History Filter'],
                [isMac ? '⌘+`' : 'Ctrl+`', 'Toggle Integrated Terminal'],
                [isMac ? '⌘⇧S' : 'Ctrl+Shift+S', 'Stage All Changes'],
                [isMac ? '⌘+Enter' : 'Ctrl+Enter', 'Commit Staged Changes'],
                ['j / k or ↑ / ↓', 'Navigate Commits'],
                ['F5', 'Refresh Repository'],
                ['Esc', 'Close Overlay / Modal'],
              ].map(([k, desc]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#9AA4B2' }}>{desc}</span>
                  <kbd className="kl-kbd">{k}</kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Toast Stack */}
      <div className="kl-toast-wrap">
        {toasts.map((t) => (
          <div key={t.id} className={`kl-toast${t.isError ? ' error' : ''}`} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span>{t.text}</span>
            {t.actionLabel && t.onAction && (
              <button
                type="button"
                className="kl-btn-secondary"
                style={{ padding: '1px 7px', fontSize: 11 }}
                onClick={() => {
                  const fn = t.onAction;
                  setToasts((prev) => prev.filter((x) => x.id !== t.id));
                  if (fn) void fn();
                }}
              >
                {t.actionLabel}
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Portal Context Menu */}
      <ContextMenu
        isOpen={contextMenu.isOpen && activeOverlay === 'context'}
        position={contextMenu.position}
        items={contextMenuItems}
        onClose={() => {
          contextMenu.closeMenu();
          setContextActiveSidebarKey(null);
          setContextActiveTabId(null);
          setActiveOverlay('none');
        }}
      />

      {/* 3-Way Merge Conflict Resolver Modal */}
      {conflictModalFile && repoPath && (
        <ConflictResolverModal
          isOpen={Boolean(conflictModalFile)}
          repoPath={repoPath}
          filePath={conflictModalFile}
          currentBranch={isDetached ? 'HEAD' : headBranch}
          incomingLabel={activeRuntime.operation?.incomingLabel ?? null}
          onResolved={async () => {
            await loadTabFull(activeTabId, repoPath);
            setReflogRefreshToken((n) => n + 1);
          }}
          onNotify={notify}
          onClose={() => setConflictModalFile(null)}
        />
      )}

      {/* Phase 2: File History & Inline Git Blame */}
      {fileHistoryModal && repoPath && (
        <FileHistoryModal
          isOpen={Boolean(fileHistoryModal)}
          repoPath={repoPath}
          filePath={fileHistoryModal.filePath}
          initialTab={fileHistoryModal.tab}
          initialRev={fileHistoryModal.rev || 'HEAD'}
          onInspectCommit={(sha) => {
            setWorkspaceView('history');
            jumpToCommit(sha);
          }}
          onRestored={async () => {
            await loadTabFull(activeTabId, repoPath);
          }}
          onNotify={notify}
          onClose={() => setFileHistoryModal(null)}
        />
      )}

      {/* Phase 2: Compare Branches / Commits */}
      {compareModal && repoPath && (
        <CompareView
          isOpen={Boolean(compareModal)}
          repoPath={repoPath}
          initialBaseRef={compareModal.baseRef}
          initialTargetRef={compareModal.targetRef}
          localBranches={localBranches}
          remoteBranches={remoteBranches}
          tags={tagsMeta}
          onInspectCommit={(sha) => {
            setWorkspaceView('history');
            jumpToCommit(sha);
          }}
          onOpenFileHistory={(fp, tab) => {
            setFileHistoryModal({ filePath: fp, tab, rev: compareModal.targetRef });
          }}
          onClose={() => setCompareModal(null)}
        />
      )}

      {/* Phase 2: Visual Interactive Rebase */}
      {interactiveRebaseBaseSha && repoPath && (
        <InteractiveRebaseModal
          isOpen={Boolean(interactiveRebaseBaseSha)}
          repoPath={repoPath}
          baseSha={interactiveRebaseBaseSha}
          onCompleted={async () => {
            await loadTabFull(activeTabId, repoPath);
            setReflogRefreshToken((n) => n + 1);
          }}
          onNotify={notify}
          onClose={() => setInteractiveRebaseBaseSha(null)}
        />
      )}

      {/* Abort Active Operation Confirmation Modal */}
      {abortOpConfirm && repoPath && (
        <div className="kl-modal-backdrop" onClick={() => setAbortOpConfirm(null)}>
          <div className="kl-modal" style={{ width: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="kl-modal-hdr">
              <span>
                {abortOpConfirm === 'bisect'
                  ? 'Reset Bisect Session'
                  : `Abort ${abortOpConfirm}`}
              </span>
              <button
                type="button"
                className="kl-icon-btn"
                onClick={() => setAbortOpConfirm(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="kl-error-banner">
                <div className="kl-error-left">
                  <AlertTriangle size={16} color="#EF4444" style={{ flexShrink: 0 }} />
                  <span>
                    {abortOpConfirm === 'bisect'
                      ? 'Reset bisect state and return HEAD to the original commit?'
                      : `Abort the in-progress ${abortOpConfirm} and discard merge/conflict state?`}
                  </span>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="kl-btn-secondary"
                  onClick={() => setAbortOpConfirm(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="kl-btn-danger"
                  onClick={async () => {
                    const kind = abortOpConfirm;
                    const tId = activeTabId;
                    const tPath = repoPath;
                    setAbortOpConfirm(null);
                    setOperationBusy(true);
                    try {
                      await trackedRunForTab(
                        tId,
                        repoName,
                        kind === 'bisect' ? 'git bisect reset' : `git ${kind} --abort`,
                        () => runGitOperationAction(tPath, kind, 'abort')
                      );
                      await loadTabFull(tId, tPath);
                      setReflogRefreshToken((n) => n + 1);
                      notify(kind === 'bisect' ? 'Bisect reset' : `Aborted ${kind}`);
                    } catch (err) {
                      notify(
                        err instanceof Error ? err.message : `Failed to abort ${kind}`,
                        true
                      );
                    } finally {
                      setOperationBusy(false);
                    }
                  }}
                >
                  {abortOpConfirm === 'bisect' ? 'Reset Bisect' : `Abort ${abortOpConfirm}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Context Action Modals */}
      <GitActionModal
        modal={gitModal}
        onClose={() => setGitModal(null)}
        onExecute={handleExecuteModal}
      />
    </div>
  );
};
