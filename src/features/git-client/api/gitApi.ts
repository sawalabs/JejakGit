import {
  isDesktop,
  unwrapIpc,
  type ActiveGitOperation,
  type ApiModelConfig,
  type ApiModelProvider,
  type BlameLineEntry,
  type CommitAiSettings,
  type CommitOptions,
  type CompareMode,
  type CompareSummaryResult,
  type ConflictFileVersions,
  type FileHistoryEntry,
  type GitOperationKind,
  type InteractiveRebaseAction,
  type InteractiveRebasePreflight,
  type McpServerConfig,
  type ReflogEntry,
} from '../../../services/platformAdapter';
import {
  cleanGeneratedCommitOutput,
  COMMIT_SKILL,
  generateCommitFromSkillLocal,
  type CommitGenerationContext,
  type CommitStyleMode,
} from '../../../skills/commitSkill';
import type {
  BranchRef,
  ChangedFile,
  CommitDetails,
  CommitItem,
  LocalBranchMeta,
  RemoteBranchMeta,
  RemoteInfo,
  SubmoduleItem,
  TagMeta,
  WorkingFile,
} from '../types';
import { getLaneColor } from '../utils/graphLayout';
import { getInitials } from '../utils/buildFileTree';

export interface FsEntry {
  name: string;
  path: string;
  isGitRepo: boolean;
}

export interface FsListing {
  current: string;
  parent: string | null;
  currentIsRepo: boolean;
  drives: string[];
  folders: FsEntry[];
}

export interface RealStashItem {
  ref: string;
  message: string;
  date: string;
}

export interface RealRepoPayload {
  repo: string;
  name: string;
  headBranch: string;
  isDetached: boolean;
  ahead: number;
  behind: number;
  commits: CommitItem[];
  workingFiles: WorkingFile[];
  dirtyCount: number;
  conflictCount: number;
  localBranches: LocalBranchMeta[];
  remoteBranches: RemoteBranchMeta[];
  tags: TagMeta[];
  localBranchNames: string[];
  remoteBranchNames: string[];
  tagNames: string[];
  remotes: RemoteInfo[];
  stashes: RealStashItem[];
  submodules: SubmoduleItem[];
  operation?: ActiveGitOperation | null;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data as T;
}

interface BackendStatusEntry {
  status: string;
  path: string;
  oldPath?: string;
  isBinary?: boolean;
  additions?: number;
  deletions?: number;
}

interface BackendStatusPayload {
  conflicts?: BackendStatusEntry[];
  staged: BackendStatusEntry[];
  unstaged: BackendStatusEntry[];
  dirtyCount?: number;
  operation?: ActiveGitOperation | null;
}

interface BackendStateResponse {
  repo: string;
  name: string;
  status: BackendStatusPayload;
  refs: {
    headBranch: string;
    isDetached?: boolean;
    localBranches: Array<{
      name: string;
      sha: string;
      isCurrent: boolean;
      upstream?: string | null;
      ahead?: number;
      behind?: number;
      relativeDate?: string;
    }>;
    remoteBranches: Array<{ name: string; sha: string; relativeDate?: string }>;
    tags: Array<{ name: string; sha: string; relativeDate?: string }>;
    stashes?: RealStashItem[];
  };
  remotes?: Array<{ name: string; url: string }>;
  submodules?: SubmoduleItem[];
  graph: {
    commits: Array<{
      sha: string;
      shortSha: string;
      parents: string[];
      author: string;
      email: string;
      relativeDate: string;
      timestamp: number;
      refs: string[];
      subject: string;
      lane?: number;
    }>;
  };
}

function mapRawRef(
  raw: string,
  sha: string,
  laneColor: string,
  localBranchSet: Set<string>,
  remoteBranchSet: Set<string>
): BranchRef {
  if (raw.startsWith('HEAD -> ')) {
    return {
      id: `ref:${sha}:${raw}`,
      name: raw.slice(8),
      type: 'head',
      color: laneColor,
      targetCommitSha: sha,
      isCurrent: true,
      isUpstreamSynced: true,
    };
  }
  if (raw.startsWith('tag: ')) {
    return {
      id: `ref:${sha}:${raw}`,
      name: raw.slice(5),
      type: 'tag',
      color: '#EAB308',
      targetCommitSha: sha,
    };
  }
  if (remoteBranchSet.has(raw) || (!localBranchSet.has(raw) && raw.includes('/'))) {
    return {
      id: `ref:${sha}:${raw}`,
      name: raw,
      type: 'remote',
      color: '#0EA5E9',
      targetCommitSha: sha,
    };
  }
  return {
    id: `ref:${sha}:${raw}`,
    name: raw,
    type: 'local',
    color: laneColor,
    targetCommitSha: sha,
  };
}

export async function fetchServerHealth(): Promise<{
  ok: boolean;
  defaultRepo: string;
  isValidRepo?: boolean;
}> {
  if (isDesktop) {
    return { ok: true, defaultRepo: '', isValidRepo: false };
  }
  return requestJson<{ ok: boolean; defaultRepo: string; isValidRepo?: boolean }>('/api/health');
}

export interface RepoSummaryPayload {
  repo: string;
  name: string;
  branch: string | null;
  isDetached: boolean;
  dirtyCount: number;
  ahead: number;
  behind: number;
}

export function normalizeRepoPathKey(rawPath: string): string {
  let s = String(rawPath || '').trim().replace(/\//g, '\\');
  if (s.length > 3) {
    s = s.replace(/[\\]+$/, '');
  }
  return s.toLowerCase();
}

const TAB_ACCENT_COLORS = [
  '#10B981',
  '#38BDF8',
  '#14B8A6',
  '#F59E0B',
  '#EC4899',
  '#0EA5E9',
  '#6366F1',
  '#F97316',
];

export function deterministicTabColor(seed: string): string {
  const key = normalizeRepoPathKey(seed);
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) >>> 0;
  }
  return TAB_ACCENT_COLORS[h % TAB_ACCENT_COLORS.length];
}

export async function fetchRealRepoSummary(repoPath: string): Promise<RepoSummaryPayload> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.getRepoSummary(repoPath));
  }
  const qs = `?repo=${encodeURIComponent(repoPath)}`;
  return requestJson<RepoSummaryPayload>(`/api/repo/summary${qs}`);
}

function mapStatusToWorkingFiles(status: BackendStatusPayload): {
  workingFiles: WorkingFile[];
  dirtyCount: number;
  conflictCount: number;
  operation: ActiveGitOperation | null;
} {
  const conflicts = status.conflicts ?? [];
  const workingFiles: WorkingFile[] = [
    ...conflicts.map((f) => ({
      path: f.path,
      oldPath: f.oldPath,
      status: f.status || 'UU',
      staged: false,
      isConflict: true,
      isBinary: f.isBinary,
      additions: f.additions ?? 0,
      deletions: f.deletions ?? 0,
    })),
    ...status.staged.map((f) => ({
      path: f.path,
      oldPath: f.oldPath,
      status: f.status,
      staged: true,
      isBinary: f.isBinary,
      additions: f.additions ?? 0,
      deletions: f.deletions ?? 0,
    })),
    ...status.unstaged.map((f) => ({
      path: f.path,
      oldPath: f.oldPath,
      status: f.status,
      staged: false,
      isBinary: f.isBinary,
      additions: f.additions ?? 0,
      deletions: f.deletions ?? 0,
    })),
  ];
  const uniquePaths = new Set(workingFiles.map((f) => f.path));
  const dirtyCount = typeof status.dirtyCount === 'number' ? status.dirtyCount : uniquePaths.size;
  return {
    workingFiles,
    dirtyCount,
    conflictCount: conflicts.length,
    operation: status.operation ?? null,
  };
}

export async function fetchRealWorkingStatus(repoPath: string): Promise<{
  workingFiles: WorkingFile[];
  dirtyCount: number;
  conflictCount: number;
  operation: ActiveGitOperation | null;
}> {
  let status: BackendStatusPayload;
  if (isDesktop && window.jejakGitApi) {
    status = unwrapIpc(await window.jejakGitApi.getStatus(repoPath)) as BackendStatusPayload;
  } else {
    status = await requestJson<BackendStatusPayload>(
      `/api/status?repo=${encodeURIComponent(repoPath)}`
    );
  }
  return mapStatusToWorkingFiles(status);
}

export async function fetchRealRepoState(repoPath?: string, limit = 400): Promise<RealRepoPayload> {
  let data: BackendStateResponse;
  if (isDesktop && window.jejakGitApi) {
    if (!repoPath) throw new Error('Repository path is required');
    data = unwrapIpc(await window.jejakGitApi.getRepoState(repoPath, limit)) as BackendStateResponse;
  } else {
    const qs = repoPath ? `?repo=${encodeURIComponent(repoPath)}&limit=${limit}` : `?limit=${limit}`;
    data = await requestJson<BackendStateResponse>(`/api/repo/state${qs}`);
  }

  const localBranchSet = new Set(data.refs.localBranches.map((b) => b.name));
  const remoteBranchSet = new Set(data.refs.remoteBranches.map((r) => r.name));

  const commits: CommitItem[] = data.graph.commits.map((c) => {
    const color = getLaneColor(c.lane ?? 0);
    const iso = c.timestamp ? new Date(c.timestamp * 1000).toISOString() : new Date().toISOString();
    return {
      sha: c.sha,
      shortSha: c.shortSha,
      parents: c.parents,
      title: c.subject,
      authorName: c.author,
      authorInitials: getInitials(c.author),
      authorEmail: c.email,
      authoredAt: iso,
      relativeTime: c.relativeDate,
      committerName: c.author,
      committerInitials: getInitials(c.author),
      committedAt: iso,
      refs: c.refs
        .filter((r) => r !== 'HEAD' && r !== 'refs/stash')
        .map((r) => mapRawRef(r, c.sha, color, localBranchSet, remoteBranchSet)),
      files: [],
    };
  });

  const mappedStatus = mapStatusToWorkingFiles(data.status);

  const localBranches: LocalBranchMeta[] = data.refs.localBranches.map((b) => ({
    name: b.name,
    sha: b.sha,
    isCurrent: b.isCurrent,
    upstream: b.upstream ?? null,
    ahead: b.ahead ?? 0,
    behind: b.behind ?? 0,
    relativeDate: b.relativeDate ?? '',
  }));

  const currentLocal = localBranches.find((b) => b.isCurrent);

  return {
    repo: data.repo,
    name: data.name,
    headBranch: data.refs.headBranch,
    isDetached: Boolean(data.refs.isDetached),
    ahead: currentLocal?.ahead ?? 0,
    behind: currentLocal?.behind ?? 0,
    commits,
    workingFiles: mappedStatus.workingFiles,
    dirtyCount: mappedStatus.dirtyCount,
    conflictCount: mappedStatus.conflictCount,
    localBranches,
    remoteBranches: data.refs.remoteBranches.map((r) => ({
      name: r.name,
      sha: r.sha,
      relativeDate: r.relativeDate ?? '',
    })),
    tags: data.refs.tags.map((t) => ({
      name: t.name,
      sha: t.sha,
      relativeDate: t.relativeDate ?? '',
    })),
    localBranchNames: data.refs.localBranches.map((b) => b.name),
    remoteBranchNames: data.refs.remoteBranches.map((b) => b.name),
    tagNames: data.refs.tags.map((t) => t.name),
    remotes: data.remotes ?? [],
    stashes: data.refs.stashes ?? [],
    submodules: data.submodules ?? [],
    operation: mappedStatus.operation,
  };
}

const commitDetailsCache = new Map<string, CommitDetails>();

export function invalidateCommitDetailsCache(repoPath?: string) {
  if (!repoPath) {
    commitDetailsCache.clear();
    return;
  }
  const prefix = `${repoPath}:`;
  for (const key of commitDetailsCache.keys()) {
    if (key.startsWith(prefix)) commitDetailsCache.delete(key);
  }
}

export async function fetchConflictVersions(
  repoPath: string,
  filePath: string
): Promise<ConflictFileVersions> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.getConflictVersions(repoPath, filePath));
  }
  return requestJson<ConflictFileVersions>(
    `/api/conflict/versions?repo=${encodeURIComponent(repoPath)}&file=${encodeURIComponent(filePath)}`
  );
}

export async function saveConflictResolutionClient(
  repoPath: string,
  filePath: string,
  opts: { content?: string; markResolved?: boolean; deleteFile?: boolean; lineEnding?: '\r\n' | '\n' }
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.saveConflictResolution(repoPath, filePath, opts));
    return;
  }
  await requestJson('/api/conflict/save', {
    method: 'POST',
    body: JSON.stringify({ repo: repoPath, file: filePath, opts }),
  });
}

export async function runGitOperationAction(
  repoPath: string,
  kind: GitOperationKind,
  action: 'continue' | 'skip' | 'abort'
): Promise<string> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.runOperationAction(repoPath, kind, action));
  }
  const res = await requestJson<{ output?: string }>('/api/operation/action', {
    method: 'POST',
    body: JSON.stringify({ repo: repoPath, kind, action }),
  });
  return res.output || '';
}

export async function fetchReflog(repoPath: string, limit = 200): Promise<ReflogEntry[]> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.getReflog(repoPath, limit));
  }
  const res = await requestJson<{ entries?: ReflogEntry[] }>(
    `/api/reflog?repo=${encodeURIComponent(repoPath)}&limit=${limit}`
  );
  return Array.isArray(res.entries) ? res.entries : [];
}

export async function fetchFileHistory(
  repoPath: string,
  filePath: string,
  limit = 150
): Promise<FileHistoryEntry[]> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.getFileHistory(repoPath, filePath, limit));
  }
  const res = await requestJson<{ entries?: FileHistoryEntry[] }>(
    `/api/file/history?repo=${encodeURIComponent(repoPath)}&file=${encodeURIComponent(filePath)}&limit=${limit}`
  );
  return Array.isArray(res.entries) ? res.entries : [];
}

export async function fetchFileAtRevision(
  repoPath: string,
  rev: string,
  filePath: string
): Promise<{ content: string; isBinary: boolean }> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.getFileAtRevision(repoPath, rev, filePath));
  }
  return requestJson<{ content: string; isBinary: boolean }>(
    `/api/file/show?repo=${encodeURIComponent(repoPath)}&rev=${encodeURIComponent(rev)}&file=${encodeURIComponent(filePath)}`
  );
}

export async function restoreFileRevisionClient(
  repoPath: string,
  rev: string,
  filePath: string
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.restoreFileRevision(repoPath, rev, filePath));
    return;
  }
  await requestJson('/api/file/restore', {
    method: 'POST',
    body: JSON.stringify({ repo: repoPath, rev, file: filePath }),
  });
}

export async function fetchFileBlame(
  repoPath: string,
  filePath: string,
  rev = 'HEAD'
): Promise<BlameLineEntry[]> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.getFileBlame(repoPath, filePath, rev));
  }
  const res = await requestJson<{ entries?: BlameLineEntry[] }>(
    `/api/file/blame?repo=${encodeURIComponent(repoPath)}&file=${encodeURIComponent(filePath)}&rev=${encodeURIComponent(rev)}`
  );
  return Array.isArray(res.entries) ? res.entries : [];
}

export async function fetchCompareRefs(
  repoPath: string,
  baseRef: string,
  targetRef: string,
  mode: CompareMode = 'three-dot'
): Promise<CompareSummaryResult> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.compareRefs(repoPath, baseRef, targetRef, mode));
  }
  return requestJson<CompareSummaryResult>(
    `/api/compare?repo=${encodeURIComponent(repoPath)}&base=${encodeURIComponent(baseRef)}&target=${encodeURIComponent(targetRef)}&mode=${mode}`
  );
}

export async function fetchCompareFileDiff(
  repoPath: string,
  baseRef: string,
  targetRef: string,
  filePath: string,
  mode: CompareMode = 'three-dot'
): Promise<string> {
  if (isDesktop && window.jejakGitApi) {
    const res = unwrapIpc(
      await window.jejakGitApi.getCompareFileDiff(repoPath, baseRef, targetRef, filePath, mode)
    );
    return res.diff;
  }
  const res = await requestJson<{ diff?: string }>(
    `/api/compare/diff?repo=${encodeURIComponent(repoPath)}&base=${encodeURIComponent(baseRef)}&target=${encodeURIComponent(targetRef)}&file=${encodeURIComponent(filePath)}&mode=${mode}`
  );
  return res.diff ?? '';
}

export async function prepareInteractiveRebaseClient(
  repoPath: string,
  baseSha: string
): Promise<InteractiveRebasePreflight> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.prepareInteractiveRebase(repoPath, baseSha));
  }
  return requestJson<InteractiveRebasePreflight>(
    `/api/rebase/prepare?repo=${encodeURIComponent(repoPath)}&base=${encodeURIComponent(baseSha)}`
  );
}

export async function executeInteractiveRebaseClient(
  repoPath: string,
  baseSha: string,
  plan: Array<{ sha: string; action: InteractiveRebaseAction; newMessage?: string; subject?: string }>
): Promise<{ hasConflicts: boolean; output: string }> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.executeInteractiveRebase(repoPath, baseSha, plan));
  }
  return requestJson<{ hasConflicts: boolean; output: string }>('/api/rebase/execute', {
    method: 'POST',
    body: JSON.stringify({ repo: repoPath, baseSha, plan }),
  });
}

export interface CommitRemotesResult {
  pushedToRemote: boolean;
  remoteBranches: string[];
  remotes: string[];
}

export async function getCommitRemotesClient(
  repoPath: string,
  commitHash: string
): Promise<CommitRemotesResult> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.getCommitRemotes(repoPath, commitHash));
  }
  return requestJson<CommitRemotesResult>(
    `/api/git/commit-remotes?repo=${encodeURIComponent(repoPath)}&commitHash=${encodeURIComponent(commitHash)}`
  );
}

export async function rewordCommitClient(
  repoPath: string,
  input: { commitHash: string; newMessage: string; preserveMerges?: boolean; createBackupRef?: boolean }
): Promise<{ backupRef: string | null; previousHead: string; newHead: string }> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.rewordCommit(repoPath, input));
  }
  return requestJson<{ backupRef: string | null; previousHead: string; newHead: string }>(
    '/api/git/reword',
    {
      method: 'POST',
      body: JSON.stringify({ repo: repoPath, ...input }),
    }
  );
}

export async function restoreBackupRefClient(
  repoPath: string,
  backupRef: string,
  deleteAfter = false
): Promise<{ restoredTo: string }> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.restoreBackupRef(repoPath, backupRef, deleteAfter));
  }
  return requestJson<{ restoredTo: string }>('/api/git/restore-backup', {
    method: 'POST',
    body: JSON.stringify({ repo: repoPath, backupRef, deleteAfter }),
  });
}

export async function deleteBackupRefClient(repoPath: string, backupRef: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.deleteBackupRef(repoPath, backupRef));
    return;
  }
  await requestJson('/api/git/delete-backup', {
    method: 'POST',
    body: JSON.stringify({ repo: repoPath, backupRef }),
  });
}

export async function addGitignoreRuleClient(
  repoPath: string,
  pattern: string
): Promise<{ added: boolean; rule: string }> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.addGitignoreRule(repoPath, pattern));
  }
  return requestJson<{ added: boolean; rule: string }>('/api/gitignore/add', {
    method: 'POST',
    body: JSON.stringify({ repo: repoPath, pattern }),
  });
}

export async function removeGitignoreRuleClient(
  repoPath: string,
  pattern: string
): Promise<{ removed: boolean; rule: string }> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.removeGitignoreRule(repoPath, pattern));
  }
  return requestJson<{ removed: boolean; rule: string }>('/api/gitignore/remove', {
    method: 'POST',
    body: JSON.stringify({ repo: repoPath, pattern }),
  });
}

export async function fetchRepoIdentity(
  repoPath: string
): Promise<{
  localName: string | null;
  localEmail: string | null;
  effectiveName: string | null;
  effectiveEmail: string | null;
}> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.getRepoIdentity(repoPath));
  }
  return requestJson(`/api/repo/identity?repo=${encodeURIComponent(repoPath)}`);
}

export async function setRepoLocalIdentityClient(
  repoPath: string,
  name: string,
  email: string
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.setRepoLocalIdentity(repoPath, name, email));
    return;
  }
  await requestJson<{ ok?: boolean }>('/api/repo/identity', {
    method: 'POST',
    body: JSON.stringify({ repo: repoPath, name, email }),
  });
}

export async function detectExternalToolsClient(
  overrides?: Partial<Record<import('../types').ExternalToolId, string>>
): Promise<import('../types').ExternalToolInfo[]> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.detectExternalTools(overrides));
  }
  const query = overrides ? `?overrides=${encodeURIComponent(JSON.stringify(overrides))}` : '';
  const res = await requestJson<{ tools: import('../types').ExternalToolInfo[] }>(`/api/tools/detect${query}`);
  return res.tools ?? [];
}

export async function openExternalToolClient(
  toolId: import('../types').ExternalToolId,
  targetPath: string,
  overrides?: Partial<Record<import('../types').ExternalToolId, string>>
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.openExternalTool(toolId, targetPath, overrides));
    return;
  }
  await requestJson<{ ok?: boolean }>('/api/tools/open', {
    method: 'POST',
    body: JSON.stringify({ toolId, targetPath, overrides }),
  });
}

export async function saveHostAccountTokenClient(
  account: import('../../../services/platformAdapter').GitHostAccount,
  plainToken?: string
): Promise<import('../../../services/platformAdapter').GitHostAccount> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.saveHostAccountToken(account, plainToken));
  }
  const trimmed = String(plainToken || '').trim();
  if (!trimmed) return account;
  const preview =
    trimmed.length <= 8
      ? '•'.repeat(trimmed.length)
      : `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
  return {
    ...account,
    encryptedToken: `b64:${btoa(trimmed)}`,
    tokenPreview: preview,
  };
}

export async function testHostAccountClient(
  account: import('../../../services/platformAdapter').GitHostAccount,
  plainToken?: string
): Promise<{ username: string }> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.testHostAccount(account, plainToken));
  }
  return requestJson<{ username: string }>('/api/host/test', {
    method: 'POST',
    body: JSON.stringify({ account, plainToken }),
  });
}

export async function fetchHostPullRequestsClient(
  remoteUrl: string,
  accounts: import('../../../services/platformAdapter').GitHostAccount[]
): Promise<{
  matchedAccountId: string | null;
  hostWebUrl: string | null;
  pullRequests: import('../../../services/platformAdapter').HostPullRequest[];
  commitChecksBySha: Record<string, import('../../../services/platformAdapter').CiCheckStatus>;
}> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.fetchHostPullRequests(remoteUrl, accounts));
  }
  return requestJson('/api/host/prs', {
    method: 'POST',
    body: JSON.stringify({ remoteUrl, accounts }),
  });
}

export interface HostRepoItem {
  id: string;
  name: string;
  fullName: string;
  cloneUrl: string;
  isPrivate: boolean;
  defaultBranch: string;
  provider: import('../../../services/platformAdapter').GitHostProvider;
  accountName: string;
}

export async function autoConnectHostAccountsClient(): Promise<
  import('../../../services/platformAdapter').GitHostAccount[]
> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.autoConnectHostAccounts());
  }
  const res = await requestJson<{
    accounts: import('../../../services/platformAdapter').GitHostAccount[];
  }>('/api/host/auto-connect', {
    method: 'POST',
    body: '{}',
  });
  return res.accounts || [];
}

export async function listHostReposClient(
  accounts: import('../../../services/platformAdapter').GitHostAccount[]
): Promise<HostRepoItem[]> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.listHostRepos(accounts));
  }
  const res = await requestJson<{ repos: HostRepoItem[] }>('/api/host/repos', {
    method: 'POST',
    body: JSON.stringify({ accounts }),
  });
  return res.repos || [];
}

export async function createHostPullRequestClient(
  remoteUrl: string,
  accounts: import('../../../services/platformAdapter').GitHostAccount[],
  input: {
    title: string;
    body?: string;
    sourceBranch: string;
    targetBranch: string;
    draft?: boolean;
  }
): Promise<import('../../../services/platformAdapter').HostPullRequest> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.createHostPullRequest(remoteUrl, accounts, input));
  }
  const res = await requestJson<{
    pr: import('../../../services/platformAdapter').HostPullRequest;
  }>('/api/host/create-pr', {
    method: 'POST',
    body: JSON.stringify({ remoteUrl, accounts, input }),
  });
  return res.pr;
}

export async function checkForUpdatesClient(
  feedUrl: string
): Promise<import('../../../services/platformAdapter').UpdateCheckResult> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.checkForUpdates(feedUrl));
  }
  return requestJson(`/api/updater/check?feedUrl=${encodeURIComponent(feedUrl)}`);
}

export async function listSshKeysClient(): Promise<Array<{ name: string; path: string }>> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.listSshKeys());
  }
  try {
    const res = await requestJson<{ keys?: Array<{ name: string; path: string }> }>('/api/ssh/keys');
    return res.keys ?? [];
  } catch {
    return [];
  }
}

export async function pickSshKeyFileClient(): Promise<string | null> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.pickSshKeyFile());
  }
  throw new Error('Native file dialog is available in Desktop mode; select from ~/.ssh dropdown or paste path');
}

export async function fetchRealCommitDetails(
  repo: string,
  sha: string
): Promise<CommitDetails> {
  const cacheKey = `${repo}:${sha}`;
  const cached = commitDetailsCache.get(cacheKey);
  if (cached) return cached;

  const data =
    isDesktop && window.jejakGitApi
      ? (unwrapIpc(await window.jejakGitApi.getCommitDetails(repo, sha)) as {
          sha: string;
          shortSha: string;
          treeSha?: string;
          parents?: string[];
          author?: string;
          email?: string;
          authoredAt?: string;
          date?: string;
          committer?: string;
          committerEmail?: string;
          committedAt?: string;
          signatureStatus?: string;
          subject?: string;
          body?: string;
          files: Array<{ status: string; path: string; additions?: number; deletions?: number }>;
          totalAdditions?: number;
          totalDeletions?: number;
          containingBranches?: string[];
          containingTags?: string[];
        })
      : await requestJson<{
          sha: string;
          shortSha: string;
          treeSha?: string;
          parents?: string[];
          author?: string;
          email?: string;
          authoredAt?: string;
          date?: string;
          committer?: string;
          committerEmail?: string;
          committedAt?: string;
          signatureStatus?: string;
          subject?: string;
          body?: string;
          files: Array<{ status: string; path: string; additions?: number; deletions?: number }>;
          totalAdditions?: number;
          totalDeletions?: number;
          containingBranches?: string[];
          containingTags?: string[];
        }>(`/api/commit?repo=${encodeURIComponent(repo)}&sha=${encodeURIComponent(sha)}`);

  const statusMap: Record<string, ChangedFile['status']> = {
    M: 'modified',
    A: 'added',
    D: 'deleted',
    R: 'renamed',
  };

  const mappedFiles: ChangedFile[] = (data.files || []).map((f) => ({
    path: f.path,
    status: statusMap[f.status[0]] || 'modified',
    additions: f.additions ?? 0,
    deletions: f.deletions ?? 0,
  }));

  const totalAdd =
    data.totalAdditions ?? mappedFiles.reduce((s, f) => s + f.additions, 0);
  const totalDel =
    data.totalDeletions ?? mappedFiles.reduce((s, f) => s + f.deletions, 0);

  const result: CommitDetails = {
    sha: data.sha || sha,
    shortSha: data.shortSha || sha.slice(0, 7),
    treeSha: data.treeSha || '',
    parents: data.parents || [],
    author: data.author || '',
    email: data.email || '',
    authoredAt: data.authoredAt || data.date || '',
    committer: data.committer || data.author || '',
    committerEmail: data.committerEmail || data.email || '',
    committedAt: data.committedAt || data.authoredAt || data.date || '',
    signatureStatus: data.signatureStatus || 'N',
    subject: data.subject || '',
    body: data.body || '',
    files: mappedFiles,
    totalAdditions: totalAdd,
    totalDeletions: totalDel,
    containingBranches: data.containingBranches || [],
    containingTags: data.containingTags || [],
  };

  commitDetailsCache.set(cacheKey, result);
  return result;
}

export async function fetchRealCommitFiles(
  repo: string,
  sha: string
): Promise<{ body: string; files: ChangedFile[]; details: CommitDetails }> {
  const details = await fetchRealCommitDetails(repo, sha);
  return {
    body: details.body,
    files: details.files,
    details,
  };
}

export async function fetchRealDiff(
  repo: string,
  file: string,
  sha?: string,
  staged?: boolean
): Promise<string> {
  if (isDesktop && window.jejakGitApi) {
    const res = unwrapIpc(await window.jejakGitApi.getFileDiff(repo, { file, sha, staged }));
    return res.diff;
  }
  const params = new URLSearchParams({ repo, file });
  if (sha) params.set('sha', sha);
  if (staged) params.set('staged', 'true');
  const res = await requestJson<{ diff: string }>(`/api/diff?${params.toString()}`);
  return res.diff;
}

export async function openRealRepo(path: string): Promise<{ root: string }> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.openRepo(path));
  }
  return requestJson<{ root: string }>('/api/repo/open', {
    method: 'POST',
    body: JSON.stringify({ path }),
  });
}

export async function initRealRepo(path: string, branch = 'main'): Promise<{ root: string }> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.initRepo(path, branch));
  }
  return requestJson<{ root: string }>('/api/repo/init', {
    method: 'POST',
    body: JSON.stringify({ path, branch }),
  });
}

export async function cloneRealRepo(url: string, path: string): Promise<{ root: string }> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.cloneRepo(url, path));
  }
  return requestJson<{ root: string }>('/api/repo/clone', {
    method: 'POST',
    body: JSON.stringify({ url, path }),
  });
}

export interface ScannedWorkspaceRepo {
  path: string;
  name: string;
  branch: string | null;
}

export async function scanWorkspaceReposClient(
  rootDir: string,
  maxDepth = 2
): Promise<ScannedWorkspaceRepo[]> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.scanWorkspaceRepos(rootDir, maxDepth));
  }
  const res = await requestJson<{ repos: ScannedWorkspaceRepo[] }>('/api/workspace/scan', {
    method: 'POST',
    body: JSON.stringify({ rootDir, maxDepth }),
  });
  return res.repos || [];
}

export async function listDirectory(dir?: string): Promise<FsListing> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.listDirectory(dir)) as FsListing;
  }
  const qs = dir ? `?dir=${encodeURIComponent(dir)}` : '';
  return requestJson<FsListing>(`/api/fs/list${qs}`);
}

export async function pickNativeFolder(): Promise<string | null> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.openDirectoryDialog());
  }
  const res = await requestJson<{ path: string | null }>('/api/fs/browse', {
    method: 'POST',
    body: '{}',
  });
  return res.path;
}

export type GitRemoteAction =
  | 'fetch'
  | 'fetch-origin'
  | 'fetch-all'
  | 'fetch-prune'
  | 'fetch-tags'
  | 'pull'
  | 'pull-rebase'
  | 'pull-ff'
  | 'push'
  | 'push-upstream'
  | 'push-tags'
  | 'push-force-lease'
  | 'stash'
  | 'pop';

export async function runRealGitAction(
  repo: string,
  action: GitRemoteAction,
  opts?: { message?: string; includeUntracked?: boolean }
): Promise<{ command?: string; output?: string; durationMs?: number }> {
  if (isDesktop && window.jejakGitApi) {
    const res = await window.jejakGitApi.runAction(repo, action, opts);
    const data = unwrapIpc(res);
    return { command: res.command, output: data.output, durationMs: res.durationMs };
  }
  return requestJson<{ command?: string; output?: string; durationMs?: number }>('/api/git/action', {
    method: 'POST',
    body: JSON.stringify({ repo, action, ...opts }),
  });
}

export async function applyRealStash(repo: string, ref: string, pop = false): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.applyStash(repo, ref, pop));
    return;
  }
  await requestJson('/api/stash/apply', {
    method: 'POST',
    body: JSON.stringify({ repo, ref, pop }),
  });
}

export async function dropRealStash(repo: string, ref: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.dropStash(repo, ref));
    return;
  }
  await requestJson('/api/stash/drop', {
    method: 'POST',
    body: JSON.stringify({ repo, ref }),
  });
}

export async function showRealStash(repo: string, ref: string): Promise<string> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.showStash(repo, ref)).diff;
  }
  const res = await requestJson<{ diff: string }>(
    `/api/stash/show?repo=${encodeURIComponent(repo)}&ref=${encodeURIComponent(ref)}`
  );
  return res.diff;
}

export async function applyStashPatchClient(repo: string, patch: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.applyStashPatch(repo, patch));
    return;
  }
  await requestJson('/api/stash/apply-patch', {
    method: 'POST',
    body: JSON.stringify({ repo, patch }),
  });
}

export async function applyRealHunk(
  repo: string,
  patch: string,
  action: 'stage' | 'unstage' | 'discard'
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.applyHunk(repo, patch, action));
    return;
  }
  await requestJson('/api/diff/apply-hunk', {
    method: 'POST',
    body: JSON.stringify({ repo, patch, action }),
  });
}

export async function discardRealFile(
  repo: string,
  file: string,
  isUntracked = false
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.discardFile(repo, file, isUntracked));
    return;
  }
  await requestJson('/api/discard', {
    method: 'POST',
    body: JSON.stringify({ repo, file, isUntracked }),
  });
}

export async function discardAllRealUnstaged(repo: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.discardAllUnstaged(repo));
    return;
  }
  await requestJson('/api/discard-all', {
    method: 'POST',
    body: JSON.stringify({ repo }),
  });
}

export async function fetchRealIgnoredFiles(repo: string): Promise<string[]> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.getIgnoredFiles(repo));
  }
  const res = await requestJson<{ files: string[] }>(
    `/api/ignored?repo=${encodeURIComponent(repo)}`
  );
  return res.files ?? [];
}

export async function resolveRealConflict(
  repo: string,
  file: string,
  strategy: 'ours' | 'theirs' | 'stage' = 'stage'
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.resolveConflict(repo, file, strategy));
    return;
  }
  await requestJson('/api/conflict/resolve', {
    method: 'POST',
    body: JSON.stringify({ repo, file, strategy }),
  });
}

export async function createRealBranch(
  repo: string,
  name: string,
  startPoint = 'HEAD',
  checkout = true
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.createBranch(repo, name, startPoint, checkout));
    return;
  }
  await requestJson('/api/branch', {
    method: 'POST',
    body: JSON.stringify({ repo, name, startPoint, checkout }),
  });
}

export async function deleteRealBranch(repo: string, name: string, force = false): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.deleteBranch(repo, name, force));
    return;
  }
  await requestJson('/api/branch/delete', {
    method: 'POST',
    body: JSON.stringify({ repo, name, force }),
  });
}

export async function renameRealBranch(
  repo: string,
  oldName: string,
  newName: string
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.renameBranch(repo, oldName, newName));
    return;
  }
  await requestJson('/api/branch/rename', {
    method: 'POST',
    body: JSON.stringify({ repo, oldName, newName }),
  });
}

export async function deleteRealRemoteBranch(repo: string, ref: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.deleteRemoteBranch(repo, ref));
    return;
  }
  await requestJson('/api/branch/delete-remote', {
    method: 'POST',
    body: JSON.stringify({ repo, ref }),
  });
}

export async function createRealTag(
  repo: string,
  name: string,
  target = 'HEAD',
  message = ''
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.createTag(repo, name, target, message));
    return;
  }
  await requestJson('/api/tag', {
    method: 'POST',
    body: JSON.stringify({ repo, name, target, message }),
  });
}

export async function deleteRealTag(repo: string, name: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.deleteTag(repo, name));
    return;
  }
  await requestJson('/api/tag/delete', {
    method: 'POST',
    body: JSON.stringify({ repo, name }),
  });
}

export async function pushRealTag(repo: string, name: string, remote = 'origin'): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.pushTag(repo, name, remote));
    return;
  }
  await requestJson('/api/tag/push', {
    method: 'POST',
    body: JSON.stringify({ repo, name, remote }),
  });
}

export async function mergeRealRef(repo: string, ref: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.mergeRef(repo, ref));
    return;
  }
  await requestJson('/api/merge', {
    method: 'POST',
    body: JSON.stringify({ repo, ref }),
  });
}

export async function rebaseRealRef(repo: string, ref: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.rebaseRef(repo, ref));
    return;
  }
  await requestJson('/api/rebase', {
    method: 'POST',
    body: JSON.stringify({ repo, ref }),
  });
}

export async function cherryPickRealCommit(repo: string, sha: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.cherryPick(repo, sha));
    return;
  }
  await requestJson('/api/cherry-pick', {
    method: 'POST',
    body: JSON.stringify({ repo, sha }),
  });
}

export async function revertRealCommit(repo: string, sha: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.revertCommit(repo, sha));
    return;
  }
  await requestJson('/api/revert', {
    method: 'POST',
    body: JSON.stringify({ repo, sha }),
  });
}

export interface UndoCommitCheckResult {
  canUndo: boolean;
  reason?: string;
  sha?: string;
  subject?: string;
  pushedToRemote: boolean;
  remoteRefs: string[];
}

export async function checkUndoRealCommit(repo: string): Promise<UndoCommitCheckResult> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.checkUndoCommit(repo));
  }
  return requestJson<UndoCommitCheckResult>(
    `/api/git/check-undo?repo=${encodeURIComponent(repo)}`
  );
}

export async function resetRealCommit(
  repo: string,
  sha: string,
  mode: 'soft' | 'mixed' | 'hard'
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.resetCommit(repo, sha, mode));
    return;
  }
  await requestJson('/api/reset', {
    method: 'POST',
    body: JSON.stringify({ repo, sha, mode }),
  });
}

export async function fetchRealCommitPatch(repo: string, sha: string): Promise<string> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.getCommitPatch(repo, sha)).patch;
  }
  const res = await requestJson<{ patch: string }>(
    `/api/commit/patch?repo=${encodeURIComponent(repo)}&sha=${encodeURIComponent(sha)}`
  );
  return res.patch;
}

export async function checkoutRealRef(
  repo: string,
  ref: string,
  isRemote = false
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.checkoutRef(repo, ref, isRemote));
    return;
  }
  await requestJson('/api/checkout', {
    method: 'POST',
    body: JSON.stringify({ repo, ref, isRemote }),
  });
}

export async function stageRealFiles(repo: string, files: string[]): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.stageFiles(repo, files));
    return;
  }
  await requestJson('/api/stage', {
    method: 'POST',
    body: JSON.stringify({ repo, files }),
  });
}

export async function unstageRealFiles(repo: string, files: string[]): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.unstageFiles(repo, files));
    return;
  }
  await requestJson('/api/unstage', {
    method: 'POST',
    body: JSON.stringify({ repo, files }),
  });
}

export async function createRealCommit(
  repo: string,
  summary: string,
  description = '',
  amendOrOptions: boolean | CommitOptions = false
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.createCommit(repo, summary, description, amendOrOptions));
    return;
  }
  const opts: CommitOptions =
    typeof amendOrOptions === 'boolean' ? { amend: amendOrOptions } : amendOrOptions || {};
  await requestJson('/api/commit', {
    method: 'POST',
    body: JSON.stringify({
      repo,
      summary,
      description,
      amend: Boolean(opts.amend),
      options: opts,
    }),
  });
}

export async function fetchCommitGenerationContext(
  repo: string
): Promise<CommitGenerationContext> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(
      await window.jejakGitApi.getCommitGenerationContext(repo)
    ) as CommitGenerationContext;
  }
  return requestJson<CommitGenerationContext>(
    `/api/commit/context?repo=${encodeURIComponent(repo)}`
  );
}

export async function discoverMcpToolsClient(
  config: McpServerConfig
): Promise<Array<{ name: string; description?: string }>> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.discoverMcpTools(config));
  }
  throw new Error(
    'MCP server tool discovery runs in the JejakGit Desktop app process.'
  );
}

export async function testApiModelClient(
  config: ApiModelConfig
): Promise<{ models: string[]; latencyMs: number }> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.testApiModel(config));
  }
  const res = await requestJson<{ models: string[]; latencyMs: number }>('/api/ai/test', {
    method: 'POST',
    body: JSON.stringify({ config }),
  });
  return {
    models: Array.isArray(res.models) ? res.models : [],
    latencyMs: typeof res.latencyMs === 'number' ? res.latencyMs : 0,
  };
}

export async function generateCommitMessageWithSkill(
  repo: string,
  aiSettings: CommitAiSettings,
  styleOverride?: CommitStyleMode
): Promise<{
  message: string;
  sourceLabel: string;
  viaMcp: boolean;
  viaApiModel?: boolean;
  contextSource: CommitGenerationContext['source'];
  fallbackNotice?: string;
}> {
  const context = await fetchCommitGenerationContext(repo);
  const styleMode = styleOverride ?? aiSettings.defaultCommitStyle;
  const preferredEngine = aiSettings.preferredEngine ?? 'auto';

  const activeModel = aiSettings.activeApiModelId
    ? (aiSettings.apiModels || []).find(
        (m) => m.id === aiSettings.activeApiModelId && m.enabled
      )
    : null;

  const activeServer = aiSettings.activeMcpServerId
    ? aiSettings.mcpServers.find((s) => s.id === aiSettings.activeMcpServerId && s.enabled)
    : null;

  const tryApiModel = async (model: ApiModelConfig) => {
    const payload = {
      context,
      styleMode,
      extraSkillRules: aiSettings.extraSkillRules,
      skillPrompt: COMMIT_SKILL.prompt,
    };
    const res =
      isDesktop && window.jejakGitApi
        ? unwrapIpc(await window.jejakGitApi.generateCommitWithApiModel(model, payload))
        : await requestJson<{
            message: string;
            modelId: string;
            provider: ApiModelProvider;
            durationMs?: number;
          }>('/api/ai/generate', {
            method: 'POST',
            body: JSON.stringify({ config: model, payload }),
          });
    const cleaned = cleanGeneratedCommitOutput(res.message);
    return {
      message: cleaned || res.message,
      sourceLabel: `Model: ${model.name}`,
      viaMcp: false,
      viaApiModel: true,
      contextSource: context.source,
    };
  };

  const tryMcpServer = async (server: McpServerConfig) => {
    if (!isDesktop || !window.jejakGitApi) {
      throw new Error('MCP execution is only available in desktop app mode.');
    }
    const mcpRes = unwrapIpc(
      await window.jejakGitApi.generateCommitWithMcp(server, {
        context,
        styleMode,
        extraSkillRules: aiSettings.extraSkillRules,
      })
    );
    return {
      message: mcpRes.message,
      sourceLabel: `MCP: ${server.name}`,
      viaMcp: true,
      viaApiModel: false,
      contextSource: context.source,
    };
  };

  const buildLocalResult = (fallbackNotice?: string) => ({
    message: generateCommitFromSkillLocal(context, styleMode, aiSettings.extraSkillRules),
    sourceLabel: 'Built-in Commit Skill',
    viaMcp: false,
    viaApiModel: false,
    contextSource: context.source,
    ...(fallbackNotice ? { fallbackNotice } : {}),
  });

  if (preferredEngine === 'local') {
    return buildLocalResult();
  }

  const notices: string[] = [];

  if (preferredEngine === 'api-model' || preferredEngine === 'auto') {
    if (activeModel) {
      try {
        return await tryApiModel(activeModel);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'API model failed';
        if (preferredEngine === 'api-model') {
          if (!aiSettings.fallbackToLocalSkill) throw err;
          return buildLocalResult(`${activeModel.name} failed (${errMsg}); used Built-in Skill`);
        }
        notices.push(`${activeModel.name} failed (${errMsg})`);
      }
    } else if (preferredEngine === 'api-model' && !aiSettings.fallbackToLocalSkill) {
      throw new Error('No active API Model selected in Settings -> AI & MCP Commit.');
    }
  }

  if (preferredEngine === 'mcp' || preferredEngine === 'auto') {
    if (activeServer && isDesktop && window.jejakGitApi) {
      try {
        const res = await tryMcpServer(activeServer);
        return notices.length > 0
          ? { ...res, fallbackNotice: `${notices.join('; ')}; used MCP` }
          : res;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'MCP failed';
        if (!aiSettings.fallbackToLocalSkill) throw err;
        notices.push(`${activeServer.name} failed (${errMsg})`);
      }
    } else if (preferredEngine === 'mcp' && !aiSettings.fallbackToLocalSkill) {
      throw new Error(
        activeServer
          ? 'MCP execution is only available in desktop app mode.'
          : 'No active MCP server selected in Settings -> AI & MCP Commit.'
      );
    }
  }

  return buildLocalResult(
    notices.length > 0 ? `${notices.join('; ')}; used Built-in Skill` : undefined
  );
}

export async function fetchRealRemote(
  repo: string,
  remote: string,
  prune = false,
  branch?: string
): Promise<string> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.fetchRemote(repo, remote, prune, branch));
  }
  const res = await requestJson<{ output?: string }>('/api/remote/fetch', {
    method: 'POST',
    body: JSON.stringify({ repo, remote, prune, branch }),
  });
  return res.output || '';
}

export async function pullRealBranch(
  repo: string,
  remote: string,
  branch: string
): Promise<string> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.pullBranch(repo, remote, branch));
  }
  const res = await requestJson<{ output?: string }>('/api/branch/pull', {
    method: 'POST',
    body: JSON.stringify({ repo, remote, branch }),
  });
  return res.output || '';
}

export async function pushRealBranch(
  repo: string,
  branch: string,
  setUpstream = false,
  remote = 'origin'
): Promise<string> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.pushBranch(repo, branch, setUpstream, remote));
  }
  const res = await requestJson<{ output?: string }>('/api/branch/push', {
    method: 'POST',
    body: JSON.stringify({ repo, branch, setUpstream, remote }),
  });
  return res.output || '';
}

export async function addRealRemote(repo: string, name: string, url: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.addRemote(repo, name, url));
    return;
  }
  await requestJson('/api/remote/add', {
    method: 'POST',
    body: JSON.stringify({ repo, name, url }),
  });
}

export async function setRealRemoteUrl(repo: string, name: string, url: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.setRemoteUrl(repo, name, url));
    return;
  }
  await requestJson('/api/remote/set-url', {
    method: 'POST',
    body: JSON.stringify({ repo, name, url }),
  });
}

export async function removeRealRemote(repo: string, name: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.removeRemote(repo, name));
    return;
  }
  await requestJson('/api/remote/remove', {
    method: 'POST',
    body: JSON.stringify({ repo, name }),
  });
}

export async function deleteRealRemoteTag(
  repo: string,
  name: string,
  remote = 'origin'
): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.deleteRemoteTag(repo, name, remote));
    return;
  }
  await requestJson('/api/tag/delete-remote', {
    method: 'POST',
    body: JSON.stringify({ repo, name, remote }),
  });
}

export async function stashBranchReal(repo: string, name: string, ref: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.stashBranch(repo, name, ref));
    return;
  }
  await requestJson('/api/stash/branch', {
    method: 'POST',
    body: JSON.stringify({ repo, name, ref }),
  });
}

export async function clearRealStashes(repo: string): Promise<void> {
  if (isDesktop && window.jejakGitApi) {
    unwrapIpc(await window.jejakGitApi.clearStashes(repo));
    return;
  }
  await requestJson('/api/stash/clear', {
    method: 'POST',
    body: JSON.stringify({ repo }),
  });
}

export async function updateRealSubmodule(repo: string, smPath?: string): Promise<string> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.updateSubmodule(repo, smPath));
  }
  const res = await requestJson<{ output?: string }>('/api/submodule/update', {
    method: 'POST',
    body: JSON.stringify({ repo, path: smPath }),
  });
  return res.output || '';
}

export async function syncRealSubmodule(repo: string, smPath?: string): Promise<string> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.syncSubmodule(repo, smPath));
  }
  const res = await requestJson<{ output?: string }>('/api/submodule/sync', {
    method: 'POST',
    body: JSON.stringify({ repo, path: smPath }),
  });
  return res.output || '';
}

export interface WorktreeItem {
  path: string;
  head: string;
  branch: string;
  isMain: boolean;
  isBare?: boolean;
  prunable?: boolean;
}

export async function listWorktreesClient(repo: string): Promise<WorktreeItem[]> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.listWorktrees(repo));
  }
  const res = await requestJson<{ worktrees: WorktreeItem[] }>(
    `/api/worktrees?repo=${encodeURIComponent(repo)}`
  );
  return res.worktrees || [];
}

export async function addWorktreeClient(
  repo: string,
  targetPath: string,
  branch: string,
  createBranch = false
): Promise<string> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.addWorktree(repo, targetPath, branch, createBranch));
  }
  const res = await requestJson<{ output?: string }>('/api/worktrees/add', {
    method: 'POST',
    body: JSON.stringify({ repo, targetPath, branch, createBranch }),
  });
  return res.output || '';
}

export async function removeWorktreeClient(
  repo: string,
  targetPath: string,
  force = false
): Promise<string> {
  if (isDesktop && window.jejakGitApi) {
    return unwrapIpc(await window.jejakGitApi.removeWorktree(repo, targetPath, force));
  }
  const res = await requestJson<{ output?: string }>('/api/worktrees/remove', {
    method: 'POST',
    body: JSON.stringify({ repo, targetPath, force }),
  });
  return res.output || '';
}

export function toBrowseableRemoteUrl(rawUrl?: string): string | null {
  const s = String(rawUrl || '').trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) {
    return s.replace(/\.git\/?$/i, '');
  }
  // git@github.com:org/repo.git -> https://github.com/org/repo
  const scp = s.match(/^[A-Za-z0-9._-]+@([A-Za-z0-9.-]+):(.+)$/);
  if (scp) {
    const host = scp[1];
    const repoPath = scp[2].replace(/^\/+/, '').replace(/\.git\/?$/i, '');
    return `https://${host}/${repoPath}`;
  }
  // ssh://git@github.com[:22]/org/repo.git -> https://github.com/org/repo
  if (/^ssh:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      const repoPath = u.pathname.replace(/^\/+/, '').replace(/\.git\/?$/i, '');
      return `https://${u.hostname}/${repoPath}`;
    } catch {
      return null;
    }
  }
  return null;
}
