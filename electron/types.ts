export interface WindowBoundsState {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized: boolean;
}

export type TabGroupColorKey =
  | 'purple'
  | 'cyan'
  | 'blue'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'indigo'
  | 'teal';

export interface TabGroup {
  id: string;
  name: string;
  color: TabGroupColorKey;
  collapsed: boolean;
  createdAt: string;
  identityProfileId?: string | null;
}

export interface GitIdentityProfile {
  id: string;
  name: string;
  gitUserName: string;
  gitUserEmail: string;
  sshKeyPath?: string;
  defaultSignCommits?: boolean;
  color: TabGroupColorKey;
}

export type ExternalToolId =
  | 'vscode'
  | 'android-studio'
  | 'terminal'
  | 'powershell'
  | 'git-bash'
  | 'explorer';

export interface ExternalToolInfo {
  id: ExternalToolId;
  name: string;
  detectedPath: string | null;
  customPath?: string;
  available: boolean;
}

export interface ClosedTabRecord {
  path: string;
  groupId: string | null;
}

export interface PersistedTabEntry {
  id: string;
  type: 'repo' | 'welcome';
  repoPath: string | null;
  pinned?: boolean;
  groupId: string | null;
}

export interface CommitPrefixRule {
  enabled: boolean;
  pattern: string;
  defaultPrefix: string;
  blockOnMismatch: boolean;
}

export interface RepoUiState {
  lastSelectedCommitSha: string | null;
  filterQuery?: string;
  historyFilterQuery?: string;
  refFilterQuery?: string;
  historyBranchFilter?: string | null;
  historyGraphMode?: 'compact' | 'graph';
  filterScope: 'all' | 'current';
  hideMerges: boolean;
  diffViewMode: 'unified' | 'split';
  expandedSections: {
    local: boolean;
    remote: boolean;
    tags: boolean;
    stashes: boolean;
    prs?: boolean;
    submodules?: boolean;
  };
  expandedRemotes?: Record<string, boolean>;
  rightPanelTab: 'working' | 'commit';
  graphScrollTop?: number;
  commitDraftSummary?: string;
  commitDraftDescription?: string;
  commitAmend?: boolean;
  commitPrefix?: CommitPrefixRule;
}

export interface RecentRepoEntry {
  path: string;
  name: string;
  lastBranch?: string;
  lastOpenedAt: string;
  pinned?: boolean;
}

export type ApiModelProvider = 'openai-compatible' | 'gemini' | 'anthropic';

export type CommitAiEngine = 'auto' | 'api-model' | 'mcp' | 'local';

export interface ApiModelConfig {
  id: string;
  name: string;
  provider: ApiModelProvider;
  enabled: boolean;
  baseUrl: string;
  apiKey?: string;
  modelId: string;
  temperature?: number;
  maxTokens?: number;
  customHeaders?: Record<string, string>;
  lastTestedAt?: string;
  lastStatus?: 'ok' | 'error' | 'untested';
  lastError?: string | null;
}

export interface McpServerConfig {
  id: string;
  name: string;
  enabled: boolean;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
  url?: string;
  headers?: Record<string, string>;
  selectedToolName?: string;
  lastTestedAt?: string;
  lastStatus?: 'ok' | 'error' | 'untested';
  lastError?: string | null;
}

export interface CommitAiSettings {
  preferredEngine?: CommitAiEngine;
  activeApiModelId?: string | null;
  apiModels?: ApiModelConfig[];
  activeMcpServerId: string | null;
  mcpServers: McpServerConfig[];
  defaultCommitStyle: 'conventional' | 'concise' | 'detailed';
  extraSkillRules: string;
  fallbackToLocalSkill: boolean;
  defaultSignoff: boolean;
  defaultGpgSign: boolean;
}

export interface CommitOptions {
  amend?: boolean;
  signoff?: boolean;
  gpgSign?: boolean;
  noVerify?: boolean;
  allowEmpty?: boolean;
  authorOverride?: string;
}

export type GitOperationKind = 'merge' | 'rebase' | 'cherry-pick' | 'revert' | 'bisect';

export interface ActiveGitOperation {
  kind: GitOperationKind;
  label: string;
  step?: number;
  total?: number;
  incomingLabel?: string;
}

export interface ConflictFileVersions {
  filePath: string;
  xy: string;
  isDeleteConflict: boolean;
  isBinary: boolean;
  lineEnding: '\r\n' | '\n';
  base: string | null;
  ours: string | null;
  theirs: string | null;
  workingText: string;
  workingExists: boolean;
}

export interface ReflogEntry {
  sha: string;
  shortSha: string;
  selector: string;
  rawAction: string;
  actionKind: 'commit' | 'amend' | 'reset' | 'checkout' | 'rebase' | 'merge' | 'pull' | 'branch' | 'other';
  message: string;
  author: string;
  authoredAt: string;
  relativeTime: string;
}

export interface FileHistoryEntry {
  sha: string;
  shortSha: string;
  authorName: string;
  authorEmail: string;
  authoredAt: string;
  relativeTime: string;
  subject: string;
  status: string;
  filePath: string;
  previousPath?: string;
}

export interface BlameLineEntry {
  lineNumber: number;
  sha: string;
  shortSha: string;
  author: string;
  authorMail: string;
  authorTime: number;
  relativeTime: string;
  summary: string;
  previousSha?: string;
  previousFilename?: string;
  content: string;
}

export type CompareMode = 'three-dot' | 'two-dot';

export interface CompareCommitItem {
  sha: string;
  shortSha: string;
  subject: string;
  authorName: string;
  authoredAt: string;
  relativeTime: string;
}

export interface CompareChangedFile {
  status: string;
  path: string;
  oldPath?: string;
  additions: number;
  deletions: number;
  isBinary?: boolean;
}

export interface CompareSummaryResult {
  baseRef: string;
  targetRef: string;
  mode: CompareMode;
  ahead: number;
  behind: number;
  commits: CompareCommitItem[];
  files: CompareChangedFile[];
  totalAdditions: number;
  totalDeletions: number;
}

export type InteractiveRebaseAction = 'pick' | 'reword' | 'squash' | 'fixup' | 'drop';

export interface InteractiveRebasePlanItem {
  sha: string;
  shortSha: string;
  subject: string;
  body: string;
  authorName: string;
  relativeTime: string;
  action: InteractiveRebaseAction;
  newMessage?: string;
  isPushed?: boolean;
}

export interface InteractiveRebasePreflight {
  baseCommitSha: string;
  baseShortSha: string;
  currentBranch: string;
  isDetached: boolean;
  isDirty: boolean;
  isAncestor: boolean;
  hasMergeCommits: boolean;
  includesPushedCommits: boolean;
  commits: InteractiveRebasePlanItem[];
}

export type RowDensity = 'compact' | 'comfortable' | 'spacious';
export type AutoFetchInterval = 'off' | '5m' | '10m' | '30m';
export type AutoFetchScope = 'pinned-active' | 'all';
export type GitHostProvider = 'github' | 'gitlab' | 'gitea' | 'bitbucket';
export type CiCheckStatus = 'success' | 'failure' | 'pending' | 'unknown';

export interface GitHostAccount {
  id: string;
  provider: GitHostProvider;
  name: string;
  baseUrl: string;
  encryptedToken?: string;
  tokenPreview?: string;
  username?: string;
  lastStatus?: 'ok' | 'error' | 'untested';
  lastError?: string | null;
}

export interface HostPullRequest {
  id: string;
  number: number;
  title: string;
  author: string;
  sourceBranch: string;
  targetBranch: string;
  status: 'open' | 'draft' | 'approved';
  ciStatus?: CiCheckStatus;
  url: string;
  headSha?: string;
}

export interface UpdateCheckResult {
  available: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseNotes?: string;
  downloadUrl?: string;
  sha256?: string;
  assetName?: string;
  publishedAt?: string;
}

export interface WorkspaceRepoEntry {
  id: string;
  path: string;
  label: string;
  color?: TabGroupColorKey;
}

export interface ProjectWorkspace {
  id: string;
  name: string;
  color: TabGroupColorKey;
  rootPath?: string | null;
  identityProfileId?: string | null;
  repos: WorkspaceRepoEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface TerminalShellOption {
  id: string;
  name: string;
  executable: string;
  available: boolean;
}

export interface TerminalSessionInfo {
  sessionId: string;
  shellId: string;
  shellName: string;
  cwd: string;
  busy: boolean;
}

export interface TerminalDataEvent {
  sessionId: string;
  data: string;
}

export interface TerminalPromptEvent {
  sessionId: string;
  exitCode: number;
  cwd: string;
}

export interface TerminalExitEvent {
  sessionId: string;
  code: number;
}

export interface PersistedAppState {
  schemaVersion: 10;
  lastOpenRepoPath: string | null;
  openTabs: PersistedTabEntry[];
  tabGroups: TabGroup[];
  activeTabId: string | null;
  workspaces?: ProjectWorkspace[];
  activeWorkspaceId?: string | null;
  closedRepoPaths: string[];
  closedTabRecords?: ClosedTabRecord[];
  recentRepos: RecentRepoEntry[];
  identityProfiles?: GitIdentityProfile[];
  externalTools?: Record<string, string>;
  hostAccounts?: GitHostAccount[];
  windowBounds: WindowBoundsState;
  layout: {
    leftSidebarWidth: number;
    rightInspectorWidth: number;
    bottomInspectorHeight?: number;
    changesLeftWidth?: number;
    logDrawerOpen: boolean;
    logDrawerHeight: number;
    terminalDrawerOpen?: boolean;
    terminalDrawerHeight?: number;
    commitInfoHeight: number;
    commitInfoCollapsed: boolean;
  };
  preferences: {
    confirmDestructiveActions: boolean;
    fetchOnRepoOpen: boolean;
    defaultBranchName: string;
    themePreset?: 'slate-indigo' | 'obsidian-emerald' | 'warm-graphite-amber';
    layoutMode?: 'focused-bottom-split' | 'floating-bento';
    inspectorPosition?: 'bottom' | 'right';
    refsDrawerOpen?: boolean;
    rowDensity?: RowDensity;
    diffFontSize?: number;
    welcomeBackgroundPath?: string | null;
    welcomeBackgroundDim?: number;
    welcomeBackgroundBlur?: number;
    autoFetchInterval?: AutoFetchInterval;
    autoFetchScope?: AutoFetchScope;
    notifyOnRemoteAhead?: boolean;
    updateFeedUrl?: string;
    workspaceSidebarOpen?: boolean;
  };
  commitAi: CommitAiSettings;
  repoStates: Record<string, RepoUiState>;
  recentPaletteCommands: string[];
}

export type IpcResult<T> =
  | {
      ok: true;
      data: T;
      command?: string;
      stdout?: string;
      durationMs?: number;
    }
  | {
      ok: false;
      error: string;
      stderr?: string;
      command?: string;
      durationMs?: number;
    };

export interface JejakGitDesktopApi {
  platform: string;
  getState: () => Promise<IpcResult<PersistedAppState>>;
  patchState: (patch: Partial<PersistedAppState>) => Promise<IpcResult<PersistedAppState>>;
  updateRepoUiState: (repoPath: string, patch: Partial<RepoUiState>) => Promise<IpcResult<PersistedAppState>>;
  recordRecentRepo: (entry: RecentRepoEntry) => Promise<IpcResult<PersistedAppState>>;
  removeRecentRepo: (repoPath: string) => Promise<IpcResult<PersistedAppState>>;
  openDirectoryDialog: () => Promise<IpcResult<string | null>>;
  listDirectory: (dir?: string) => Promise<IpcResult<unknown>>;
  openRepo: (repoPath: string) => Promise<IpcResult<{ root: string }>>;
  initRepo: (repoPath: string, branch?: string) => Promise<IpcResult<{ root: string }>>;
  cloneRepo: (url: string, repoPath: string) => Promise<IpcResult<{ root: string }>>;
  scanWorkspaceRepos: (rootDir: string, maxDepth?: number) => Promise<IpcResult<Array<{ path: string; name: string; branch: string | null }>>>;
  getRepoState: (repoPath: string, limit?: number) => Promise<IpcResult<unknown>>;
  getRepoSummary: (repoPath: string) => Promise<IpcResult<{ repo: string; name: string; branch: string | null; isDetached: boolean; dirtyCount: number; ahead: number; behind: number }>>;
  getStatus: (repoPath: string) => Promise<IpcResult<{ conflicts: unknown[]; staged: unknown[]; unstaged: unknown[]; dirtyCount: number; operation?: ActiveGitOperation | null }>>;
  getIgnoredFiles: (repoPath: string) => Promise<IpcResult<string[]>>;
  watchRepo: (repoPath: string) => Promise<IpcResult<{ watching: boolean; fallbackPolling: boolean }>>;
  unwatchRepo: (repoPath: string) => Promise<IpcResult<null>>;
  onRepoChanged?: (cb: (payload: string | { repoPath: string; reason?: string }) => void) => () => void;
  onWindowFocus?: (cb: () => void) => () => void;
  onOpenRepo?: (cb: (repoPath: string) => void) => () => void;
  getCommitDetails: (repoPath: string, sha: string) => Promise<IpcResult<unknown>>;
  getCommitPatch: (repoPath: string, sha: string) => Promise<IpcResult<{ patch: string }>>;
  getFileDiff: (repoPath: string, opts: { file: string; sha?: string; staged?: boolean }) => Promise<IpcResult<{ diff: string }>>;
  stageFiles: (repoPath: string, files: string[]) => Promise<IpcResult<null>>;
  unstageFiles: (repoPath: string, files: string[]) => Promise<IpcResult<null>>;
  discardFile: (repoPath: string, file: string, isUntracked?: boolean) => Promise<IpcResult<null>>;
  discardAllUnstaged: (repoPath: string) => Promise<IpcResult<null>>;
  resolveConflict: (repoPath: string, file: string, strategy?: 'ours' | 'theirs' | 'stage') => Promise<IpcResult<null>>;
  getConflictVersions: (repoPath: string, filePath: string) => Promise<IpcResult<ConflictFileVersions>>;
  saveConflictResolution: (
    repoPath: string,
    filePath: string,
    opts: { content?: string; markResolved?: boolean; deleteFile?: boolean; lineEnding?: '\r\n' | '\n' }
  ) => Promise<IpcResult<null>>;
  runOperationAction: (
    repoPath: string,
    kind: GitOperationKind,
    action: 'continue' | 'skip' | 'abort'
  ) => Promise<IpcResult<string>>;
  getReflog: (repoPath: string, limit?: number) => Promise<IpcResult<ReflogEntry[]>>;
  getFileHistory: (repoPath: string, filePath: string, limit?: number) => Promise<IpcResult<FileHistoryEntry[]>>;
  getFileAtRevision: (repoPath: string, rev: string, filePath: string) => Promise<IpcResult<{ content: string; isBinary: boolean }>>;
  restoreFileRevision: (repoPath: string, rev: string, filePath: string) => Promise<IpcResult<null>>;
  getFileBlame: (repoPath: string, filePath: string, rev?: string) => Promise<IpcResult<BlameLineEntry[]>>;
  compareRefs: (repoPath: string, baseRef: string, targetRef: string, mode?: CompareMode) => Promise<IpcResult<CompareSummaryResult>>;
  getCompareFileDiff: (repoPath: string, baseRef: string, targetRef: string, filePath: string, mode?: CompareMode) => Promise<IpcResult<{ diff: string }>>;
  prepareInteractiveRebase: (repoPath: string, baseSha: string) => Promise<IpcResult<InteractiveRebasePreflight>>;
  executeInteractiveRebase: (
    repoPath: string,
    baseSha: string,
    plan: Array<{ sha: string; action: InteractiveRebaseAction; newMessage?: string }>
  ) => Promise<IpcResult<{ hasConflicts: boolean; output: string }>>;
  getCommitRemotes: (
    repoPath: string,
    commitHash: string
  ) => Promise<IpcResult<{ pushedToRemote: boolean; remoteBranches: string[]; remotes: string[] }>>;
  rewordCommit: (
    repoPath: string,
    input: { commitHash: string; newMessage: string; preserveMerges?: boolean; createBackupRef?: boolean }
  ) => Promise<IpcResult<{ backupRef: string | null; previousHead: string; newHead: string }>>;
  restoreBackupRef: (
    repoPath: string,
    backupRef: string,
    deleteAfter?: boolean
  ) => Promise<IpcResult<{ restoredTo: string }>>;
  deleteBackupRef: (repoPath: string, backupRef: string) => Promise<IpcResult<null>>;
  createCommit: (
    repoPath: string,
    summary: string,
    description?: string,
    amendOrOptions?: boolean | CommitOptions
  ) => Promise<IpcResult<null>>;
  getCommitGenerationContext: (repoPath: string) => Promise<IpcResult<unknown>>;
  discoverMcpTools: (
    config: McpServerConfig
  ) => Promise<IpcResult<Array<{ name: string; description?: string }>>>;
  generateCommitWithMcp: (
    config: McpServerConfig,
    payload: unknown
  ) => Promise<IpcResult<{ message: string; toolName: string; durationMs?: number }>>;
  testApiModel: (
    config: ApiModelConfig
  ) => Promise<IpcResult<{ models: string[]; latencyMs: number }>>;
  generateCommitWithApiModel: (
    config: ApiModelConfig,
    payload: unknown
  ) => Promise<
    IpcResult<{
      message: string;
      modelId: string;
      provider: ApiModelProvider;
      durationMs?: number;
    }>
  >;
  createBranch: (repoPath: string, name: string, startPoint?: string, checkout?: boolean) => Promise<IpcResult<null>>;
  deleteBranch: (repoPath: string, name: string, force?: boolean) => Promise<IpcResult<null>>;
  renameBranch: (repoPath: string, oldName: string, newName: string) => Promise<IpcResult<null>>;
  deleteRemoteBranch: (repoPath: string, ref: string) => Promise<IpcResult<null>>;
  checkoutRef: (repoPath: string, ref: string, isRemote?: boolean) => Promise<IpcResult<null>>;
  createTag: (repoPath: string, name: string, target?: string, message?: string) => Promise<IpcResult<null>>;
  deleteTag: (repoPath: string, name: string) => Promise<IpcResult<null>>;
  pushTag: (repoPath: string, name: string, remote?: string) => Promise<IpcResult<null>>;
  applyStash: (repoPath: string, ref: string, pop?: boolean) => Promise<IpcResult<null>>;
  dropStash: (repoPath: string, ref: string) => Promise<IpcResult<null>>;
  showStash: (repoPath: string, ref: string) => Promise<IpcResult<{ diff: string }>>;
  applyStashPatch: (repoPath: string, patch: string) => Promise<IpcResult<null>>;
  mergeRef: (repoPath: string, ref: string) => Promise<IpcResult<string>>;
  rebaseRef: (repoPath: string, ref: string) => Promise<IpcResult<string>>;
  cherryPick: (repoPath: string, sha: string) => Promise<IpcResult<null>>;
  revertCommit: (repoPath: string, sha: string) => Promise<IpcResult<null>>;
  resetCommit: (repoPath: string, sha: string, mode: 'soft' | 'mixed' | 'hard') => Promise<IpcResult<null>>;
  checkUndoCommit: (repoPath: string) => Promise<IpcResult<{
    canUndo: boolean;
    reason?: string;
    sha?: string;
    subject?: string;
    pushedToRemote: boolean;
    remoteRefs: string[];
  }>>;
  applyHunk: (repoPath: string, patch: string, action: 'stage' | 'unstage' | 'discard') => Promise<IpcResult<null>>;
  fetchRemote: (repoPath: string, remote: string, prune?: boolean, branch?: string) => Promise<IpcResult<string>>;
  pullBranch: (repoPath: string, remote: string, branch: string) => Promise<IpcResult<string>>;
  pushBranch: (repoPath: string, branch: string, setUpstream?: boolean, remote?: string) => Promise<IpcResult<string>>;
  addRemote: (repoPath: string, name: string, url: string) => Promise<IpcResult<null>>;
  setRemoteUrl: (repoPath: string, name: string, url: string) => Promise<IpcResult<null>>;
  removeRemote: (repoPath: string, name: string) => Promise<IpcResult<null>>;
  deleteRemoteTag: (repoPath: string, name: string, remote?: string) => Promise<IpcResult<null>>;
  stashBranch: (repoPath: string, name: string, ref: string) => Promise<IpcResult<null>>;
  clearStashes: (repoPath: string, refListOnly?: never) => Promise<IpcResult<null>>;
  updateSubmodule: (repoPath: string, smPath?: string) => Promise<IpcResult<string>>;
  syncSubmodule: (repoPath: string, smPath?: string) => Promise<IpcResult<string>>;
  listWorktrees: (repoPath: string) => Promise<IpcResult<Array<{
    path: string;
    head: string;
    branch: string;
    isMain: boolean;
    isBare?: boolean;
    prunable?: boolean;
  }>>>;
  addWorktree: (repoPath: string, targetPath: string, branch: string, createBranch?: boolean) => Promise<IpcResult<string>>;
  removeWorktree: (repoPath: string, targetPath: string, force?: boolean) => Promise<IpcResult<string>>;
  runAction: (repoPath: string, action: string, opts?: { message?: string; includeUntracked?: boolean }) => Promise<IpcResult<{ output: string }>>;
  copyText: (text: string) => Promise<IpcResult<null>>;
  openExternal: (url: string) => Promise<IpcResult<null>>;
  showItemInFolder: (targetPath: string) => Promise<IpcResult<null>>;
  openDataFolder: () => Promise<IpcResult<string>>;
  addGitignoreRule: (repoPath: string, rule: string) => Promise<IpcResult<{ added: boolean; rule: string }>>;
  removeGitignoreRule: (repoPath: string, rule: string) => Promise<IpcResult<{ removed: boolean; rule: string }>>;
  getRepoIdentity: (repoPath: string) => Promise<IpcResult<{ localName: string; localEmail: string; effectiveName: string; effectiveEmail: string }>>;
  setRepoLocalIdentity: (repoPath: string, userName: string, userEmail: string) => Promise<IpcResult<null>>;
  detectExternalTools: (customOverrides?: Record<string, string>) => Promise<IpcResult<ExternalToolInfo[]>>;
  openExternalTool: (toolId: ExternalToolId, targetPath: string, customOverrides?: Record<string, string>) => Promise<IpcResult<null>>;
  pickWelcomeBackground: () => Promise<IpcResult<string | null>>;
  showNotification: (title: string, body: string, tabId?: string) => Promise<IpcResult<null>>;
  onNotificationActivateTab?: (cb: (tabId: string) => void) => () => void;
  saveHostAccountToken: (account: GitHostAccount, plainToken?: string) => Promise<IpcResult<GitHostAccount>>;
  testHostAccount: (account: GitHostAccount, plainToken?: string) => Promise<IpcResult<{ username: string }>>;
  fetchHostPullRequests: (remoteUrl: string, accounts: GitHostAccount[]) => Promise<IpcResult<{ matchedAccountId: string | null; hostWebUrl: string | null; pullRequests: HostPullRequest[]; commitChecksBySha: Record<string, CiCheckStatus> }>>;
  autoConnectHostAccounts: () => Promise<IpcResult<GitHostAccount[]>>;
  listHostRepos: (accounts: GitHostAccount[]) => Promise<IpcResult<Array<{
    id: string;
    name: string;
    fullName: string;
    cloneUrl: string;
    isPrivate: boolean;
    defaultBranch: string;
    provider: GitHostProvider;
    accountName: string;
  }>>>;
  createHostPullRequest: (
    remoteUrl: string,
    accounts: GitHostAccount[],
    input: { title: string; body?: string; sourceBranch: string; targetBranch: string; draft?: boolean }
  ) => Promise<IpcResult<HostPullRequest>>;
  checkForUpdates: (feedUrl: string) => Promise<IpcResult<UpdateCheckResult>>;
  downloadAndVerifyUpdate: (downloadUrl: string, expectedSha256?: string, assetName?: string) => Promise<IpcResult<{ filePath: string; sha256: string }>>;
  launchInstallerAndQuit: (installerPath: string) => Promise<IpcResult<null>>;
  listSshKeys: () => Promise<IpcResult<Array<{ name: string; path: string }>>>;
  pickSshKeyFile: () => Promise<IpcResult<string | null>>;
  listTerminalShells: () => Promise<IpcResult<TerminalShellOption[]>>;
  createTerminalSession: (opts?: { cwd?: string; shellId?: string }) => Promise<IpcResult<TerminalSessionInfo>>;
  executeTerminalCommand: (sessionId: string, command: string) => Promise<IpcResult<{ ok: boolean; busy: boolean }>>;
  writeTerminalInput: (sessionId: string, data: string) => Promise<IpcResult<boolean>>;
  interruptTerminalSession: (sessionId: string) => Promise<IpcResult<TerminalSessionInfo | null>>;
  closeTerminalSession: (sessionId: string) => Promise<IpcResult<boolean>>;
  onTerminalData?: (cb: (payload: TerminalDataEvent) => void) => () => void;
  onTerminalPrompt?: (cb: (payload: TerminalPromptEvent) => void) => () => void;
  onTerminalExit?: (cb: (payload: TerminalExitEvent) => void) => () => void;
}
