import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type {
  ApiModelConfig,
  ApiModelProvider,
  ClosedTabRecord,
  CommitAiEngine,
  CommitAiSettings,
  GitHostAccount,
  GitIdentityProfile,
  McpServerConfig,
  PersistedAppState,
  PersistedTabEntry,
  ProjectWorkspace,
  RecentRepoEntry,
  RepoUiState,
  TabGroup,
  TabGroupColorKey,
  WorkspaceRepoEntry,
} from './types';

export const DEFAULT_COMMIT_AI_SETTINGS: CommitAiSettings = {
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

const VALID_GROUP_COLORS = new Set<TabGroupColorKey>([
  'purple',
  'cyan',
  'blue',
  'emerald',
  'amber',
  'rose',
  'indigo',
  'teal',
]);

export const DEFAULT_REPO_UI_STATE: RepoUiState = {
  lastSelectedCommitSha: null,
  filterQuery: '',
  historyFilterQuery: '',
  refFilterQuery: '',
  historyBranchFilter: null,
  historyGraphMode: 'compact',
  filterScope: 'all',
  hideMerges: false,
  diffViewMode: 'unified',
  expandedSections: {
    local: true,
    remote: true,
    tags: true,
    stashes: true,
    prs: false,
    submodules: false,
  },
  expandedRemotes: {},
  rightPanelTab: 'commit',
  graphScrollTop: 0,
  commitDraftSummary: '',
  commitDraftDescription: '',
  commitAmend: false,
};

export function createDefaultState(): PersistedAppState {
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
    recentRepos: [],
    identityProfiles: [],
    externalTools: {},
    hostAccounts: [],
    windowBounds: {
      width: 1400,
      height: 880,
      isMaximized: false,
    },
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
    commitAi: { ...DEFAULT_COMMIT_AI_SETTINGS, mcpServers: [] },
    repoStates: {},
    recentPaletteCommands: [],
  };
}

function clamp(n: number, min: number, max: number): number {
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
}

export function migrateState(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = { ...(raw as Record<string, unknown>) };
  const version = Number(obj.schemaVersion ?? 1);

  if (version < 2) {
    const existingTabs = Array.isArray(obj.openTabs) ? obj.openTabs : null;
    if (!existingTabs || existingTabs.length === 0) {
      if (typeof obj.lastOpenRepoPath === 'string' && obj.lastOpenRepoPath.trim()) {
        const id = crypto.randomUUID();
        obj.openTabs = [
          {
            id,
            type: 'repo',
            repoPath: path.normalize(obj.lastOpenRepoPath),
            pinned: false,
          },
        ];
        obj.activeTabId = id;
      } else {
        obj.openTabs = [];
        obj.activeTabId = null;
      }
    }
    if (!Array.isArray(obj.closedRepoPaths)) {
      obj.closedRepoPaths = [];
    }
    obj.schemaVersion = 2;
  }

  if (version < 3) {
    if (!Array.isArray(obj.tabGroups)) {
      obj.tabGroups = [];
    }
    if (Array.isArray(obj.openTabs)) {
      obj.openTabs = obj.openTabs.map((t) =>
        t && typeof t === 'object'
          ? { ...(t as Record<string, unknown>), groupId: (t as Record<string, unknown>).groupId ?? null }
          : t
      );
    }
    if (!Array.isArray(obj.closedTabRecords) && Array.isArray(obj.closedRepoPaths)) {
      obj.closedTabRecords = obj.closedRepoPaths
        .filter((p): p is string => typeof p === 'string' && Boolean(p.trim()))
        .slice(0, 15)
        .map((p) => ({ path: p, groupId: null }));
    }
    obj.schemaVersion = 3;
  }

  if (version < 4) {
    if (!obj.commitAi || typeof obj.commitAi !== 'object') {
      obj.commitAi = { ...DEFAULT_COMMIT_AI_SETTINGS, mcpServers: [] };
    }
    obj.schemaVersion = 4;
  }

  if (version < 5) {
    obj.schemaVersion = 5;
  }

  if (version < 6) {
    if (!Array.isArray(obj.identityProfiles)) obj.identityProfiles = [];
    if (!obj.externalTools || typeof obj.externalTools !== 'object') obj.externalTools = {};
    obj.schemaVersion = 6;
  }

  if (version < 7) {
    if (!Array.isArray(obj.hostAccounts)) obj.hostAccounts = [];
    obj.schemaVersion = 7;
  }

  if (version < 8) {
    obj.schemaVersion = 8;
  }
  if (version < 9) {
    if (!Array.isArray(obj.workspaces)) obj.workspaces = [];
    if (typeof obj.activeWorkspaceId !== 'string') obj.activeWorkspaceId = null;
    const prefs = (obj.preferences as Record<string, unknown>) || {};
    if (typeof prefs.workspaceSidebarOpen !== 'boolean') {
      prefs.workspaceSidebarOpen = true;
    }
    obj.preferences = prefs;
    obj.schemaVersion = 9;
  }

  if (version < 10) {
    const lay = (obj.layout as Record<string, unknown>) || {};
    if (typeof lay.terminalDrawerOpen !== 'boolean') lay.terminalDrawerOpen = false;
    if (typeof lay.terminalDrawerHeight !== 'number') lay.terminalDrawerHeight = 240;
    obj.layout = lay;
    obj.schemaVersion = 10;
  }

  return obj;
}

export function normalizeState(raw: unknown): PersistedAppState {
  const base = createDefaultState();
  const obj = migrateState(raw);
  if (!obj) return base;

  const wb = (obj.windowBounds as Record<string, unknown>) || {};
  base.windowBounds = {
    width: clamp(Number(wb.width ?? 1400), 900, 3840),
    height: clamp(Number(wb.height ?? 880), 600, 2160),
    x: typeof wb.x === 'number' && Number.isFinite(wb.x) ? wb.x : undefined,
    y: typeof wb.y === 'number' && Number.isFinite(wb.y) ? wb.y : undefined,
    isMaximized: Boolean(wb.isMaximized),
  };

  const lay = (obj.layout as Record<string, unknown>) || {};
  base.layout = {
    leftSidebarWidth: clamp(Number(lay.leftSidebarWidth ?? 230), 190, 380),
    rightInspectorWidth: clamp(Number(lay.rightInspectorWidth ?? 336), 280, 480),
    bottomInspectorHeight: clamp(Number(lay.bottomInspectorHeight ?? 290), 170, 560),
    changesLeftWidth: clamp(Number(lay.changesLeftWidth ?? 360), 280, 540),
    logDrawerOpen: Boolean(lay.logDrawerOpen),
    logDrawerHeight: clamp(Number(lay.logDrawerHeight ?? 180), 120, 420),
    terminalDrawerOpen: Boolean(lay.terminalDrawerOpen),
    terminalDrawerHeight: clamp(Number(lay.terminalDrawerHeight ?? 240), 140, 520),
    commitInfoHeight: clamp(Number(lay.commitInfoHeight ?? 280), 120, 560),
    commitInfoCollapsed: Boolean(lay.commitInfoCollapsed),
  };

  const prefs = (obj.preferences as Record<string, unknown>) || {};
  base.preferences = {
    confirmDestructiveActions: prefs.confirmDestructiveActions !== false,
    fetchOnRepoOpen: Boolean(prefs.fetchOnRepoOpen),
    defaultBranchName:
      typeof prefs.defaultBranchName === 'string' && prefs.defaultBranchName.trim()
        ? prefs.defaultBranchName.trim()
        : 'main',
    themePreset:
      prefs.themePreset === 'warm-graphite-amber'
        ? 'warm-graphite-amber'
        : prefs.themePreset === 'obsidian-emerald'
        ? 'obsidian-emerald'
        : 'slate-indigo',
    layoutMode:
      prefs.layoutMode === 'floating-bento' ? 'floating-bento' : 'focused-bottom-split',
    inspectorPosition: prefs.inspectorPosition === 'right' ? 'right' : 'bottom',
    refsDrawerOpen: prefs.refsDrawerOpen !== false,
    rowDensity:
      prefs.rowDensity === 'compact' || prefs.rowDensity === 'spacious'
        ? prefs.rowDensity
        : 'comfortable',
    diffFontSize: clamp(Number(prefs.diffFontSize ?? 12), 11, 15),
    welcomeBackgroundPath:
      typeof prefs.welcomeBackgroundPath === 'string' && prefs.welcomeBackgroundPath.trim()
        ? prefs.welcomeBackgroundPath.trim()
        : null,
    welcomeBackgroundDim: clamp(Number(prefs.welcomeBackgroundDim ?? 65), 0, 95),
    welcomeBackgroundBlur: clamp(Number(prefs.welcomeBackgroundBlur ?? 4), 0, 20),
    autoFetchInterval:
      prefs.autoFetchInterval === '5m' ||
      prefs.autoFetchInterval === '10m' ||
      prefs.autoFetchInterval === '30m'
        ? prefs.autoFetchInterval
        : 'off',
    autoFetchScope: prefs.autoFetchScope === 'all' ? 'all' : 'pinned-active',
    notifyOnRemoteAhead: prefs.notifyOnRemoteAhead !== false,
    updateFeedUrl: typeof prefs.updateFeedUrl === 'string' ? prefs.updateFeedUrl.trim() : '',
    workspaceSidebarOpen: prefs.workspaceSidebarOpen !== false,
  };

  base.lastOpenRepoPath =
    typeof obj.lastOpenRepoPath === 'string' && obj.lastOpenRepoPath.trim()
      ? path.normalize(obj.lastOpenRepoPath)
      : null;

  if (Array.isArray(obj.tabGroups)) {
    const seenGroupIds = new Set<string>();
    const groups: TabGroup[] = [];
    for (const item of obj.tabGroups) {
      if (!item || typeof item !== 'object') continue;
      const g = item as Record<string, unknown>;
      const id = typeof g.id === 'string' && g.id.trim() ? g.id.trim() : '';
      if (!id || seenGroupIds.has(id)) continue;
      seenGroupIds.add(id);
      const rawName = typeof g.name === 'string' ? g.name.trim().slice(0, 32) : '';
      const rawColor = typeof g.color === 'string' ? (g.color as TabGroupColorKey) : 'purple';
      groups.push({
        id,
        name: rawName || 'Group',
        color: VALID_GROUP_COLORS.has(rawColor) ? rawColor : 'purple',
        collapsed: Boolean(g.collapsed),
        createdAt: typeof g.createdAt === 'string' ? g.createdAt : new Date().toISOString(),
        identityProfileId:
          typeof g.identityProfileId === 'string' && g.identityProfileId.trim()
            ? g.identityProfileId.trim()
            : null,
      });
    }
    base.tabGroups = groups;
  }

  const validGroupIds = new Set(base.tabGroups.map((g) => g.id));

  if (Array.isArray(obj.openTabs)) {
    const seenRepoKeys = new Set<string>();
    const rawTabs: PersistedTabEntry[] = [];
    for (const item of obj.openTabs) {
      if (!item || typeof item !== 'object') continue;
      const t = item as Record<string, unknown>;
      const id = typeof t.id === 'string' && t.id.trim() ? t.id.trim() : crypto.randomUUID();
      const pinned = Boolean(t.pinned);
      const candidateGroupId =
        !pinned && typeof t.groupId === 'string' && validGroupIds.has(t.groupId) ? t.groupId : null;
      const type = t.type === 'welcome' ? 'welcome' : 'repo';
      if (type === 'repo') {
        if (typeof t.repoPath !== 'string' || !t.repoPath.trim()) continue;
        const norm = path.normalize(t.repoPath);
        const key = norm.toLowerCase();
        if (seenRepoKeys.has(key)) continue;
        seenRepoKeys.add(key);
        rawTabs.push({ id, type: 'repo', repoPath: norm, pinned, groupId: candidateGroupId });
      } else {
        rawTabs.push({ id, type: 'welcome', repoPath: null, pinned, groupId: candidateGroupId });
      }
    }
    // Enforce pinned first, then contiguous grouped tab ordering, and prune empty groups
    const pinnedTabs = rawTabs.filter((t) => t.pinned).map((t) => ({ ...t, groupId: null }));
    const unpinnedTabs = rawTabs.filter((t) => !t.pinned);
    const orderedUnpinned: PersistedTabEntry[] = [];
    const emittedGroups = new Set<string>();
    for (const t of unpinnedTabs) {
      if (!t.groupId) {
        orderedUnpinned.push(t);
      } else if (!emittedGroups.has(t.groupId)) {
        emittedGroups.add(t.groupId);
        for (const member of unpinnedTabs) {
          if (member.groupId === t.groupId) orderedUnpinned.push(member);
        }
      }
    }
    base.openTabs = [...pinnedTabs, ...orderedUnpinned];
    const populatedGroups = new Set(
      base.openTabs.map((t) => t.groupId).filter((gid): gid is string => Boolean(gid))
    );
    base.tabGroups = base.tabGroups.filter((g) => populatedGroups.has(g.id));
  }

  base.activeTabId =
    typeof obj.activeTabId === 'string' && base.openTabs.some((t) => t.id === obj.activeTabId)
      ? obj.activeTabId
      : base.openTabs[0]?.id ?? null;

  if (Array.isArray(obj.closedTabRecords)) {
    const seenRec = new Set<string>();
    const records: ClosedTabRecord[] = [];
    for (const item of obj.closedTabRecords) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      if (typeof r.path !== 'string' || !r.path.trim()) continue;
      const norm = path.normalize(r.path);
      const key = norm.toLowerCase();
      if (seenRec.has(key)) continue;
      seenRec.add(key);
      const gid = typeof r.groupId === 'string' && validGroupIds.has(r.groupId) ? r.groupId : null;
      records.push({ path: norm, groupId: gid });
      if (records.length >= 15) break;
    }
    base.closedTabRecords = records;
  }

  if (Array.isArray(obj.closedRepoPaths)) {
    const seenClosed = new Set<string>();
    const closed: string[] = [];
    for (const p of obj.closedRepoPaths) {
      if (typeof p !== 'string' || !p.trim()) continue;
      const norm = path.normalize(p);
      const key = norm.toLowerCase();
      if (seenClosed.has(key)) continue;
      seenClosed.add(key);
      closed.push(norm);
      if (closed.length >= 15) break;
    }
    base.closedRepoPaths = closed;
    if ((!base.closedTabRecords || base.closedTabRecords.length === 0) && closed.length > 0) {
      base.closedTabRecords = closed.map((p) => ({ path: p, groupId: null }));
    }
  }

  if (Array.isArray(obj.recentRepos)) {
    const seen = new Set<string>();
    const list: RecentRepoEntry[] = [];
    for (const item of obj.recentRepos) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      if (typeof r.path !== 'string' || !r.path.trim()) continue;
      const norm = path.normalize(r.path);
      const key = norm.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        path: norm,
        name: typeof r.name === 'string' && r.name ? r.name : path.basename(norm),
        lastBranch: typeof r.lastBranch === 'string' ? r.lastBranch : undefined,
        lastOpenedAt:
          typeof r.lastOpenedAt === 'string' ? r.lastOpenedAt : new Date().toISOString(),
        pinned: Boolean(r.pinned),
      });
      if (list.length >= 20) break;
    }
    base.recentRepos = list;
  }

  if (obj.repoStates && typeof obj.repoStates === 'object') {
    for (const [k, v] of Object.entries(obj.repoStates as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const rs = v as Record<string, unknown>;
      const exp = (rs.expandedSections as Record<string, unknown>) || {};
      const legacyFilter = typeof rs.filterQuery === 'string' ? rs.filterQuery : '';
      const historyFilterQuery =
        typeof rs.historyFilterQuery === 'string' ? rs.historyFilterQuery : legacyFilter;
      base.repoStates[path.normalize(k)] = {
        lastSelectedCommitSha:
          typeof rs.lastSelectedCommitSha === 'string' ? rs.lastSelectedCommitSha : null,
        filterQuery: historyFilterQuery,
        historyFilterQuery,
        refFilterQuery: typeof rs.refFilterQuery === 'string' ? rs.refFilterQuery : '',
        historyBranchFilter:
          typeof rs.historyBranchFilter === 'string' && rs.historyBranchFilter.trim()
            ? rs.historyBranchFilter
            : null,
        historyGraphMode: rs.historyGraphMode === 'graph' ? 'graph' : 'compact',
        filterScope: rs.filterScope === 'current' ? 'current' : 'all',
        hideMerges: Boolean(rs.hideMerges),
        diffViewMode: rs.diffViewMode === 'split' ? 'split' : 'unified',
        expandedSections: {
          local: exp.local !== false,
          remote: exp.remote !== false,
          tags: exp.tags !== false,
          stashes: exp.stashes !== false,
          prs: Boolean(exp.prs),
          submodules: Boolean(exp.submodules),
        },
        expandedRemotes:
          rs.expandedRemotes && typeof rs.expandedRemotes === 'object'
            ? Object.fromEntries(
                Object.entries(rs.expandedRemotes as Record<string, unknown>).map(([rk, rv]) => [
                  rk,
                  rv !== false,
                ])
              )
            : {},
        rightPanelTab: rs.rightPanelTab === 'working' ? 'working' : 'commit',
        graphScrollTop:
          typeof rs.graphScrollTop === 'number' && Number.isFinite(rs.graphScrollTop)
            ? Math.max(0, rs.graphScrollTop)
            : 0,
        commitDraftSummary:
          typeof rs.commitDraftSummary === 'string' ? rs.commitDraftSummary : '',
        commitDraftDescription:
          typeof rs.commitDraftDescription === 'string' ? rs.commitDraftDescription : '',
        commitAmend: Boolean(rs.commitAmend),
        commitPrefix:
          rs.commitPrefix && typeof rs.commitPrefix === 'object'
            ? {
                enabled: Boolean((rs.commitPrefix as Record<string, unknown>).enabled),
                pattern:
                  typeof (rs.commitPrefix as Record<string, unknown>).pattern === 'string'
                    ? String((rs.commitPrefix as Record<string, unknown>).pattern)
                    : '^(feat|fix|chore|docs|refactor|test)(\\(.+\\))?:',
                defaultPrefix:
                  typeof (rs.commitPrefix as Record<string, unknown>).defaultPrefix === 'string'
                    ? String((rs.commitPrefix as Record<string, unknown>).defaultPrefix)
                    : 'feat: ',
                blockOnMismatch: Boolean(
                  (rs.commitPrefix as Record<string, unknown>).blockOnMismatch
                ),
              }
            : undefined,
      };
    }
  }

  const rawAi = (obj.commitAi as Record<string, unknown>) || {};
  const serversRaw = Array.isArray(rawAi.mcpServers) ? rawAi.mcpServers : [];
  const seenSrvIds = new Set<string>();
  const mcpServers: McpServerConfig[] = [];
  for (const item of serversRaw) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const id = typeof s.id === 'string' && s.id.trim() ? s.id.trim() : crypto.randomUUID();
    if (seenSrvIds.has(id)) continue;
    seenSrvIds.add(id);
    const transport = s.transport === 'http' ? 'http' : 'stdio';
    mcpServers.push({
      id,
      name: typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 48) : 'MCP Server',
      enabled: s.enabled !== false,
      transport,
      command: typeof s.command === 'string' ? s.command : undefined,
      args: Array.isArray(s.args)
        ? s.args.filter((a): a is string => typeof a === 'string')
        : undefined,
      env:
        s.env && typeof s.env === 'object'
          ? Object.fromEntries(
              Object.entries(s.env as Record<string, unknown>).filter(
                ([, val]) => typeof val === 'string'
              ) as Array<[string, string]>
            )
          : undefined,
      cwd: typeof s.cwd === 'string' ? s.cwd : undefined,
      url: typeof s.url === 'string' ? s.url : undefined,
      headers:
        s.headers && typeof s.headers === 'object'
          ? Object.fromEntries(
              Object.entries(s.headers as Record<string, unknown>).filter(
                ([, val]) => typeof val === 'string'
              ) as Array<[string, string]>
            )
          : undefined,
      selectedToolName: typeof s.selectedToolName === 'string' ? s.selectedToolName : undefined,
      lastTestedAt: typeof s.lastTestedAt === 'string' ? s.lastTestedAt : undefined,
      lastStatus:
        s.lastStatus === 'ok' || s.lastStatus === 'error' ? s.lastStatus : 'untested',
      lastError: typeof s.lastError === 'string' ? s.lastError : null,
    });
  }
  const activeSrv =
    typeof rawAi.activeMcpServerId === 'string' &&
    mcpServers.some((m) => m.id === rawAi.activeMcpServerId)
      ? rawAi.activeMcpServerId
      : null;

  const modelsRaw = Array.isArray(rawAi.apiModels) ? rawAi.apiModels : [];
  const seenModelIds = new Set<string>();
  const apiModels: ApiModelConfig[] = [];
  for (const item of modelsRaw) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    const id = typeof m.id === 'string' && m.id.trim() ? m.id.trim() : crypto.randomUUID();
    if (seenModelIds.has(id)) continue;
    seenModelIds.add(id);
    const provider: ApiModelProvider =
      m.provider === 'gemini' || m.provider === 'anthropic' ? m.provider : 'openai-compatible';
    apiModels.push({
      id,
      name: typeof m.name === 'string' && m.name.trim() ? m.name.trim().slice(0, 48) : 'API Model',
      provider,
      enabled: m.enabled !== false,
      baseUrl: typeof m.baseUrl === 'string' ? m.baseUrl.trim() : '',
      apiKey: typeof m.apiKey === 'string' ? m.apiKey : undefined,
      modelId: typeof m.modelId === 'string' ? m.modelId.trim() : '',
      temperature:
        typeof m.temperature === 'number' && Number.isFinite(m.temperature)
          ? Math.max(0, Math.min(2, m.temperature))
          : undefined,
      maxTokens:
        typeof m.maxTokens === 'number' && Number.isFinite(m.maxTokens)
          ? Math.max(64, Math.min(16384, Math.round(m.maxTokens)))
          : undefined,
      customHeaders:
        m.customHeaders && typeof m.customHeaders === 'object'
          ? Object.fromEntries(
              Object.entries(m.customHeaders as Record<string, unknown>).filter(
                ([, val]) => typeof val === 'string'
              ) as Array<[string, string]>
            )
          : undefined,
      lastTestedAt: typeof m.lastTestedAt === 'string' ? m.lastTestedAt : undefined,
      lastStatus:
        m.lastStatus === 'ok' || m.lastStatus === 'error' ? m.lastStatus : 'untested',
      lastError: typeof m.lastError === 'string' ? m.lastError : null,
    });
  }
  const activeModelId =
    typeof rawAi.activeApiModelId === 'string' &&
    apiModels.some((m) => m.id === rawAi.activeApiModelId)
      ? rawAi.activeApiModelId
      : null;

  const preferredEngine: CommitAiEngine =
    rawAi.preferredEngine === 'api-model' ||
    rawAi.preferredEngine === 'mcp' ||
    rawAi.preferredEngine === 'local'
      ? rawAi.preferredEngine
      : 'auto';

  base.commitAi = {
    preferredEngine,
    activeApiModelId: activeModelId,
    apiModels,
    activeMcpServerId: activeSrv,
    mcpServers,
    defaultCommitStyle:
      rawAi.defaultCommitStyle === 'concise' || rawAi.defaultCommitStyle === 'detailed'
        ? rawAi.defaultCommitStyle
        : 'conventional',
    extraSkillRules: typeof rawAi.extraSkillRules === 'string' ? rawAi.extraSkillRules : '',
    fallbackToLocalSkill: rawAi.fallbackToLocalSkill !== false,
    defaultSignoff: Boolean(rawAi.defaultSignoff),
    defaultGpgSign: Boolean(rawAi.defaultGpgSign),
  };

  if (Array.isArray(obj.recentPaletteCommands)) {
    base.recentPaletteCommands = obj.recentPaletteCommands
      .filter((x): x is string => typeof x === 'string')
      .slice(0, 8);
  }

  if (Array.isArray(obj.identityProfiles)) {
    const seenProfIds = new Set<string>();
    const profiles: GitIdentityProfile[] = [];
    for (const item of obj.identityProfiles) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      const id = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : crypto.randomUUID();
      if (seenProfIds.has(id)) continue;
      seenProfIds.add(id);
      const rawColor = typeof p.color === 'string' ? (p.color as TabGroupColorKey) : 'emerald';
      profiles.push({
        id,
        name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 32) : 'Profile',
        gitUserName: typeof p.gitUserName === 'string' ? p.gitUserName.trim() : '',
        gitUserEmail: typeof p.gitUserEmail === 'string' ? p.gitUserEmail.trim() : '',
        sshKeyPath: typeof p.sshKeyPath === 'string' && p.sshKeyPath.trim() ? p.sshKeyPath.trim() : undefined,
        defaultSignCommits: Boolean(p.defaultSignCommits),
        color: VALID_GROUP_COLORS.has(rawColor) ? rawColor : 'emerald',
      });
    }
    base.identityProfiles = profiles;
  }

  if (obj.externalTools && typeof obj.externalTools === 'object') {
    const cleanTools: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj.externalTools as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        cleanTools[k] = v.trim();
      }
    }
    base.externalTools = cleanTools;
  }

  if (Array.isArray(obj.hostAccounts)) {
    const seenHostIds = new Set<string>();
    const accounts: GitHostAccount[] = [];
    for (const item of obj.hostAccounts) {
      if (!item || typeof item !== 'object') continue;
      const a = item as Record<string, unknown>;
      const id = typeof a.id === 'string' && a.id.trim() ? a.id.trim() : crypto.randomUUID();
      if (seenHostIds.has(id)) continue;
      seenHostIds.add(id);
      const provider =
        a.provider === 'gitlab' || a.provider === 'gitea' || a.provider === 'bitbucket'
          ? a.provider
          : 'github';
      accounts.push({
        id,
        provider,
        name: typeof a.name === 'string' && a.name.trim() ? a.name.trim() : provider,
        baseUrl: typeof a.baseUrl === 'string' ? a.baseUrl.trim() : '',
        encryptedToken: typeof a.encryptedToken === 'string' ? a.encryptedToken : undefined,
        tokenPreview: typeof a.tokenPreview === 'string' ? a.tokenPreview : undefined,
        username: typeof a.username === 'string' ? a.username : undefined,
        lastStatus:
          a.lastStatus === 'ok' || a.lastStatus === 'error' ? a.lastStatus : 'untested',
        lastError: typeof a.lastError === 'string' ? a.lastError : null,
      });
    }
    base.hostAccounts = accounts;
  }

  if (Array.isArray(obj.workspaces)) {
    const seenWsIds = new Set<string>();
    const workspaces: ProjectWorkspace[] = [];
    for (const item of obj.workspaces) {
      if (!item || typeof item !== 'object') continue;
      const w = item as Record<string, unknown>;
      const id = typeof w.id === 'string' && w.id.trim() ? w.id.trim() : crypto.randomUUID();
      if (seenWsIds.has(id)) continue;
      seenWsIds.add(id);
      const rawColor = typeof w.color === 'string' ? (w.color as TabGroupColorKey) : 'indigo';
      const reposRaw = Array.isArray(w.repos) ? w.repos : [];
      const seenRepoPaths = new Set<string>();
      const repos: WorkspaceRepoEntry[] = [];
      for (const rItem of reposRaw) {
        if (!rItem || typeof rItem !== 'object') continue;
        const r = rItem as Record<string, unknown>;
        const rawPath = typeof r.path === 'string' && r.path.trim() ? path.normalize(r.path.trim()) : '';
        if (!rawPath) continue;
        const pathKey = process.platform === 'win32' ? rawPath.toLowerCase() : rawPath;
        if (seenRepoPaths.has(pathKey)) continue;
        seenRepoPaths.add(pathKey);
        const rColor = typeof r.color === 'string' ? (r.color as TabGroupColorKey) : undefined;
        repos.push({
          id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : crypto.randomUUID(),
          path: rawPath,
          label:
            typeof r.label === 'string' && r.label.trim()
              ? r.label.trim().slice(0, 40)
              : path.basename(rawPath) || rawPath,
          color: rColor && VALID_GROUP_COLORS.has(rColor) ? rColor : undefined,
        });
      }
      workspaces.push({
        id,
        name:
          typeof w.name === 'string' && w.name.trim()
            ? w.name.trim().slice(0, 40)
            : 'Workspace',
        color: VALID_GROUP_COLORS.has(rawColor) ? rawColor : 'indigo',
        rootPath:
          typeof w.rootPath === 'string' && w.rootPath.trim()
            ? path.normalize(w.rootPath.trim())
            : null,
        identityProfileId:
          typeof w.identityProfileId === 'string' && w.identityProfileId.trim()
            ? w.identityProfileId.trim()
            : null,
        repos,
        createdAt: typeof w.createdAt === 'string' ? w.createdAt : new Date().toISOString(),
        updatedAt: typeof w.updatedAt === 'string' ? w.updatedAt : new Date().toISOString(),
      });
    }
    base.workspaces = workspaces;
  }

  const validWsIds = new Set((base.workspaces || []).map((w) => w.id));
  base.activeWorkspaceId =
    typeof obj.activeWorkspaceId === 'string' && validWsIds.has(obj.activeWorkspaceId)
      ? obj.activeWorkspaceId
      : (base.workspaces && base.workspaces[0]?.id) || null;

  return base;
}

export class DiskStateStore {
  private readonly filePath: string;
  private state: PersistedAppState;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private writing = false;
  private pendingWrite = false;

  constructor(filePath: string) {
    this.filePath = filePath;
    this.state = this.loadSync();
  }

  private loadSync(): PersistedAppState {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      return normalizeState(JSON.parse(raw));
    } catch {
      return createDefaultState();
    }
  }

  public getState(): PersistedAppState {
    return this.state;
  }

  public patchState(patch: Partial<PersistedAppState>): PersistedAppState {
    this.state = normalizeState({
      ...this.state,
      ...patch,
      windowBounds: patch.windowBounds
        ? { ...this.state.windowBounds, ...patch.windowBounds }
        : this.state.windowBounds,
      layout: patch.layout
        ? { ...this.state.layout, ...patch.layout }
        : this.state.layout,
      preferences: patch.preferences
        ? { ...this.state.preferences, ...patch.preferences }
        : this.state.preferences,
      commitAi: patch.commitAi
        ? { ...this.state.commitAi, ...patch.commitAi }
        : this.state.commitAi,
    });
    this.scheduleFlush();
    return this.state;
  }

  public updateRepoUiState(repoPath: string, patch: Partial<RepoUiState>): PersistedAppState {
    const key = path.normalize(repoPath);
    const current = this.state.repoStates[key] ?? { ...DEFAULT_REPO_UI_STATE };
    const resolvedHistoryQuery =
      typeof patch.historyFilterQuery === 'string'
        ? patch.historyFilterQuery
        : typeof patch.filterQuery === 'string'
        ? patch.filterQuery
        : current.historyFilterQuery ?? '';
    const nextRepoState: RepoUiState = {
      ...current,
      ...patch,
      filterQuery: resolvedHistoryQuery,
      historyFilterQuery: resolvedHistoryQuery,
      expandedSections: patch.expandedSections
        ? { ...current.expandedSections, ...patch.expandedSections }
        : current.expandedSections,
    };
    this.state = {
      ...this.state,
      repoStates: {
        ...this.state.repoStates,
        [key]: nextRepoState,
      },
    };
    this.scheduleFlush();
    return this.state;
  }

  public recordRecentRepo(entry: RecentRepoEntry): PersistedAppState {
    const norm = path.normalize(entry.path);
    const existing = this.state.recentRepos.find(
      (r) => r.path.toLowerCase() === norm.toLowerCase()
    );
    const merged: RecentRepoEntry = {
      path: norm,
      name: entry.name || path.basename(norm),
      lastBranch: entry.lastBranch ?? existing?.lastBranch,
      lastOpenedAt: entry.lastOpenedAt || new Date().toISOString(),
      pinned: entry.pinned ?? existing?.pinned ?? false,
    };
    const others = this.state.recentRepos.filter(
      (r) => r.path.toLowerCase() !== norm.toLowerCase()
    );
    const nextList = [merged, ...others].slice(0, 20);
    this.state = {
      ...this.state,
      lastOpenRepoPath: norm,
      recentRepos: nextList,
    };
    this.scheduleFlush();
    return this.state;
  }

  public removeRecentRepo(repoPath: string): PersistedAppState {
    const norm = path.normalize(repoPath).toLowerCase();
    const nextList = this.state.recentRepos.filter((r) => r.path.toLowerCase() !== norm);
    const clearedLast =
      this.state.lastOpenRepoPath && this.state.lastOpenRepoPath.toLowerCase() === norm
        ? null
        : this.state.lastOpenRepoPath;
    this.state = {
      ...this.state,
      lastOpenRepoPath: clearedLast,
      recentRepos: nextList,
    };
    this.scheduleFlush();
    return this.state;
  }

  private scheduleFlush() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flush();
    }, 150);
  }

  public async flush(): Promise<void> {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.writing) {
      this.pendingWrite = true;
      return;
    }
    this.writing = true;
    try {
      const dir = path.dirname(this.filePath);
      await fsp.mkdir(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp.${process.pid}`;
      const json = JSON.stringify(this.state, null, 2);
      await fsp.writeFile(tmpPath, json, 'utf8');
      await fsp.rename(tmpPath, this.filePath);
    } finally {
      this.writing = false;
      if (this.pendingWrite) {
        this.pendingWrite = false;
        await this.flush();
      }
    }
  }

  public flushSync(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp.${process.pid}`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // ignore flush errors on shutdown
    }
  }
}
