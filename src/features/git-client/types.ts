import type {
  ActiveGitOperation,
  BlameLineEntry,
  CompareChangedFile,
  CompareCommitItem,
  CompareMode,
  CompareSummaryResult,
  ConflictFileVersions,
  ExternalToolId,
  ExternalToolInfo,
  FileHistoryEntry,
  GitIdentityProfile,
  GitOperationKind,
  InteractiveRebaseAction,
  InteractiveRebasePlanItem,
  InteractiveRebasePreflight,
  ReflogEntry,
} from '../../../electron/types';

export type {
  ActiveGitOperation,
  BlameLineEntry,
  CompareChangedFile,
  CompareCommitItem,
  CompareMode,
  CompareSummaryResult,
  ConflictFileVersions,
  ExternalToolId,
  ExternalToolInfo,
  FileHistoryEntry,
  GitIdentityProfile,
  GitOperationKind,
  InteractiveRebaseAction,
  InteractiveRebasePlanItem,
  InteractiveRebasePreflight,
  ReflogEntry,
};

export type RefType = 'local' | 'remote' | 'tag' | 'head';

export interface BranchRef {
  id: string;
  name: string;
  type: RefType;
  color: string;
  targetCommitSha: string;
  isCurrent?: boolean;
  isUpstreamSynced?: boolean;
}

export interface ChangedFile {
  path: string;
  status: 'modified' | 'added' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
  diffSnippet?: string;
}

export interface CommitItem {
  sha: string;
  shortSha: string;
  parents: string[]; // 1 for normal, 2 for merge, 0 for root
  title: string;
  body?: string;
  authorName: string;
  authorInitials: string;
  authorEmail: string;
  authoredAt: string; // ISO string
  relativeTime: string;
  committerName: string;
  committerInitials: string;
  committedAt: string;
  refs: BranchRef[];
  files: ChangedFile[];
}

export interface GraphNodeLayout {
  commit: CommitItem;
  row: number;
  lane: number;
  color: string;
  x: number;
  y: number;
  hasOffscreenParent?: boolean;
}

export interface GraphEdgeLayout {
  fromSha: string;
  toSha: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: string;
  type: 'straight' | 'fork' | 'merge';
}

export interface PullRequestItem {
  id: string;
  number: number;
  title: string;
  author: string;
  sourceBranch: string;
  targetBranch: string;
  status: 'open' | 'draft' | 'approved';
  ciStatus?: 'success' | 'failure' | 'pending' | 'unknown';
  url?: string;
}

export interface IssueTrackerOption {
  id: string;
  name: string;
  connected?: boolean;
}

export interface SubmoduleItem {
  name: string;
  path: string;
  sha: string;
  url?: string;
  status?: 'clean' | 'modified' | 'uninitialized' | 'conflict';
}

export interface RemoteInfo {
  name: string;
  url: string;
}

export interface RepoTab {
  id: string;
  kind: 'repo' | 'boards' | 'timelines';
  label: string;
  repoPath?: string;
  isMock?: boolean;
}

export interface WorkingFile {
  path: string;
  oldPath?: string;
  status: string;
  staged: boolean;
  isConflict?: boolean;
  isBinary?: boolean;
  additions?: number;
  deletions?: number;
}

export interface LocalBranchMeta {
  name: string;
  sha: string;
  isCurrent: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
  relativeDate: string;
}

export interface RemoteBranchMeta {
  name: string;
  sha: string;
  relativeDate: string;
}

export interface TagMeta {
  name: string;
  sha: string;
  relativeDate: string;
}

export interface CommitDetails {
  sha: string;
  shortSha: string;
  treeSha: string;
  parents: string[];
  author: string;
  email: string;
  authoredAt: string;
  committer: string;
  committerEmail: string;
  committedAt: string;
  signatureStatus: string;
  subject: string;
  body: string;
  files: ChangedFile[];
  totalAdditions: number;
  totalDeletions: number;
  containingBranches: string[];
  containingTags: string[];
}

export interface GitLogEntry {
  id: string;
  timestamp: string;
  command: string;
  durationMs: number;
  status: 'ok' | 'fail';
  output: string;
  tabId?: string;
  repoName?: string;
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

export interface WorkspaceRepoSummary {
  branch: string | null;
  isDetached?: boolean;
  dirtyCount: number;
  ahead: number;
  behind: number;
  isBusy: boolean;
  hasError?: boolean;
  errorMessage?: string | null;
}

export interface WorkspaceTab {
  id: string;
  type: 'repo' | 'welcome';
  repoPath: string | null;
  title: string;
  pinned?: boolean;
  groupId: string | null;
  isMock?: boolean;
  colorTag?: string;
  lastActivatedAt: string;
}

export interface TabBadgeSnapshot {
  branch: string | null;
  isDetached?: boolean;
  dirtyCount: number;
  conflictCount?: number;
  ahead: number;
  behind: number;
  isBusy: boolean;
  hasError?: boolean;
  errorMessage?: string | null;
}

export interface TabExpandedSections {
  local: boolean;
  remote: boolean;
  tags: boolean;
  stashes: boolean;
  prs?: boolean;
  submodules?: boolean;
}

export interface TabRuntimeState {
  loaded: boolean;
  isMock?: boolean;
  repoName: string;
  commits: CommitItem[];
  workingFiles: WorkingFile[];
  localBranches: LocalBranchMeta[];
  remoteBranches: RemoteBranchMeta[];
  tags: TagMeta[];
  stashes: Array<{ ref: string; message: string; date: string }>;
  remotes: RemoteInfo[];
  submodules: SubmoduleItem[];
  operation?: ActiveGitOperation | null;
  badges: TabBadgeSnapshot;
  selectedCommitSha: string | null;
  selectedFilePath: string | null;
  historyFilterQuery: string;
  refFilterQuery: string;
  historyBranchFilter: string | null;
  historyGraphMode: 'compact' | 'graph';
  filterScope: 'all' | 'current';
  hideMerges: boolean;
  filterAuthor: string;
  filterDateRange: 'all' | 'today' | '7d' | '30d';
  diffViewMode: 'unified' | 'split';
  expandedSections: TabExpandedSections;
  expandedRemotes: Record<string, boolean>;
  rightPanelTab: 'working' | 'commit';
  graphScrollTop: number;
  commitDraftSummary: string;
  commitDraftDescription: string;
  commitAmend: boolean;
  error: string | null;
}
