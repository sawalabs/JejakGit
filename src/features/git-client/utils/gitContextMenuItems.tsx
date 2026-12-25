import {
  CheckCircle2,
  GitBranch,
  Tag,
  Cloud,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  GitPullRequestArrow,
  RotateCcw,
  RefreshCw,
  CloudDownload,
  ArrowDown,
  ArrowUp,
  Copy,
  FileCode2,
  Pencil,
  Trash2,
  Eye,
  AlertTriangle,
  Filter,
  Globe,
  ExternalLink,
  Plus,
  Archive,
  Box,
  FolderOpen,
  ChevronsDownUp,
  ChevronsUpDown,
  X,
  Pin,
  PinOff,
  FolderGit2,
  RotateCw,
  FolderPlus,
  Layers,
  Unlink,
  Download,
  History,
  GitCompare,
  Ban,
  UserCheck,
  Terminal,
} from 'lucide-react';
import type { ContextMenuEntry } from '../components/ContextMenu';
import type { ContextMenuPayload, SidebarSectionKey } from '../hooks/useContextMenu';
import type {
  BranchRef,
  CommitItem,
  ExternalToolId,
  ExternalToolInfo,
  GitIdentityProfile,
  RemoteInfo,
  TabGroup,
} from '../types';
import { toBrowseableRemoteUrl } from '../api/gitApi';
import { TAB_GROUP_COLORS } from './tabGroupHelpers';

export type GitModalRequest =
  | { kind: 'createBranch'; targetRef: string; targetLabel: string }
  | { kind: 'createTag'; targetRef: string; targetLabel: string }
  | { kind: 'renameBranch'; oldName: string }
  | { kind: 'deleteBranch'; branchName: string }
  | { kind: 'deleteRemoteBranch'; remoteRef: string }
  | { kind: 'deleteTag'; tagName: string; defaultRemote?: string }
  | { kind: 'checkoutDetached'; sha: string; label: string; isTag?: boolean }
  | { kind: 'resetHard'; sha: string; shortSha: string; branchName: string }
  | { kind: 'revert'; commit: CommitItem }
  | { kind: 'cherryPick'; commit: CommitItem }
  | { kind: 'merge'; refName: string }
  | { kind: 'rebase'; refName: string }
  | { kind: 'addRemote' }
  | { kind: 'editRemoteUrl'; remoteName: string; currentUrl: string }
  | { kind: 'removeRemote'; remoteName: string }
  | { kind: 'stashMessage' }
  | { kind: 'stashBranch'; stashRef: string }
  | { kind: 'dropStash'; stashRef: string; message: string }
  | { kind: 'clearStashes'; count: number }
  | { kind: 'discardAllUnstaged'; count: number };

export type GroupBatchAction =
  | 'refresh'
  | 'fetch'
  | 'fetch-all'
  | 'fetch-prune'
  | 'fetch-tags'
  | 'pull'
  | 'pull-ff'
  | 'pull-rebase';

export type ContextImmediateAction =
  | { kind: 'checkout'; ref: string; isRemote?: boolean }
  | { kind: 'reset'; sha: string; mode: 'soft' | 'mixed' }
  | { kind: 'pull' }
  | { kind: 'pullBranch'; remote: string; branch: string }
  | { kind: 'push' }
  | { kind: 'pushBranch'; branch: string; setUpstream?: boolean; remote?: string }
  | { kind: 'pushTag'; name: string; remote?: string }
  | { kind: 'pushAllTags' }
  | { kind: 'fetchTags' }
  | { kind: 'refresh' }
  | { kind: 'fetch'; prune?: boolean }
  | { kind: 'fetchRemote'; remote: string; prune?: boolean; branch?: string }
  | { kind: 'filterRef'; refName: string | null }
  | { kind: 'openExternal'; url: string }
  | { kind: 'applyStash'; ref: string; pop: boolean }
  | { kind: 'previewStash'; ref: string }
  | { kind: 'stashQuick' }
  | { kind: 'popLatestStash' }
  | { kind: 'openSubmoduleRepo'; smPath: string }
  | { kind: 'openSubmoduleNewTab'; smPath: string }
  | { kind: 'openSubmoduleExplorer'; smPath: string }
  | { kind: 'updateSubmodule'; smPath?: string }
  | { kind: 'syncSubmodule'; smPath?: string }
  | { kind: 'toggleSection'; section: SidebarSectionKey; open: boolean }
  | { kind: 'expandAllSections'; open: boolean }
  | { kind: 'clearSidebarFilter' }
  | { kind: 'tabNew' }
  | { kind: 'tabPin'; tabId: string; pinned: boolean }
  | { kind: 'tabRefresh'; tabId: string }
  | { kind: 'tabFetch'; tabId: string }
  | { kind: 'tabShowInExplorer'; repoPath: string }
  | { kind: 'tabClose'; tabId: string }
  | { kind: 'tabCloseOthers'; tabId: string }
  | { kind: 'tabCloseRight'; tabId: string }
  | { kind: 'tabCloseAllUnpinned' }
  | { kind: 'tabReopenClosed' }
  | { kind: 'tabAddToGroup'; tabId: string; groupId: string }
  | { kind: 'tabRemoveFromGroup'; tabId: string }
  | { kind: 'tabCreateGroupFromTab'; tabId: string }
  | { kind: 'tabNewGroupWithTab' }
  | { kind: 'groupToggleCollapse'; groupId: string }
  | { kind: 'groupFocus'; groupId: string }
  | { kind: 'groupNewTab'; groupId: string }
  | { kind: 'groupEdit'; groupId: string }
  | { kind: 'groupBatchAction'; groupId: string; action: GroupBatchAction }
  | { kind: 'groupUngroup'; groupId: string }
  | { kind: 'groupCloseAll'; groupId: string }
  | { kind: 'groupsCollapseAll'; collapsed: boolean }
  | { kind: 'stageAll' }
  | { kind: 'jumpToHead' }
  | { kind: 'showInFullGraph'; sha: string }
  | { kind: 'openFileHistory'; filePath: string; tab: 'history' | 'blame'; rev?: string }
  | { kind: 'openCompare'; baseRef: string; targetRef: string }
  | { kind: 'setCompareBase'; refName: string }
  | { kind: 'openRewordCommit'; commit: CommitItem }
  | { kind: 'openInteractiveRebase'; baseSha: string }
  | { kind: 'addGitignore'; pattern: string }
  | { kind: 'groupAssignIdentity'; groupId: string; profileId: string | null }
  | { kind: 'openExternalTool'; toolId: ExternalToolId; targetPath: string }
  | { kind: 'openSubmoduleTool'; toolId: ExternalToolId; smPath: string };

export interface ContextMenuBuilderDeps {
  headBranch: string;
  headSha: string | null;
  hasRepo: boolean;
  isMock: boolean;
  hasRemotes: boolean;
  remotes: RemoteInfo[];
  localUpstreamByBranch?: Record<string, string | null>;
  activeFilterQuery?: string;
  isHistoryFiltered?: boolean;
  stashCount?: number;
  submoduleCount?: number;
  tabGroups?: TabGroup[];
  identityProfiles?: GitIdentityProfile[];
  externalTools?: ExternalToolInfo[];
  compareBaseRef?: string | null;
  onCopy: (text: string, label: string) => void;
  onCopyPatch: (commit: CommitItem) => void;
  onInspectCommit: (sha: string) => void;
  onOpenModal: (modal: GitModalRequest) => void;
  onImmediateAction: (action: ContextImmediateAction) => void;
}

export function buildGitContextMenuItems(
  payload: ContextMenuPayload | null,
  deps: ContextMenuBuilderDeps
): ContextMenuEntry[] {
  if (!payload) return [];

  const isDetached = !deps.headBranch || deps.headBranch.startsWith('HEAD');
  const currentBranchLabel = isDetached ? 'HEAD' : deps.headBranch;
  const defaultRemote = deps.remotes[0]?.name || 'origin';

  if (payload.type === 'commit') {
    const c = payload.commit;
    const isHead =
      deps.headSha === c.sha || c.refs.some((r) => r.type === 'head' || r.isCurrent);

    return [
      {
        kind: 'header',
        id: 'hdr-commit',
        icon: <GitCommitHorizontal size={13} />,
        badge: c.shortSha,
        label: c.title,
      },
      ...(deps.isHistoryFiltered
        ? [
            {
              kind: 'item' as const,
              id: 'commit-show-in-full-graph',
              label: 'Show in full graph',
              icon: <Eye size={14} />,
              onClick: () => deps.onImmediateAction({ kind: 'showInFullGraph', sha: c.sha }),
            },
            { kind: 'divider' as const, id: 'div-c-reveal' },
          ]
        : []),
      {
        kind: 'item',
        id: 'commit-checkout',
        label: 'Checkout this commit',
        icon: <CheckCircle2 size={14} />,
        onClick: () =>
          deps.onOpenModal({ kind: 'checkoutDetached', sha: c.sha, label: c.shortSha }),
      },
      {
        kind: 'item',
        id: 'commit-branch',
        label: 'Create branch here...',
        icon: <GitBranch size={14} />,
        onClick: () =>
          deps.onOpenModal({ kind: 'createBranch', targetRef: c.sha, targetLabel: c.shortSha }),
      },
      {
        kind: 'item',
        id: 'commit-tag',
        label: 'Create tag here...',
        icon: <Tag size={14} />,
        onClick: () =>
          deps.onOpenModal({ kind: 'createTag', targetRef: c.sha, targetLabel: c.shortSha }),
      },
      { kind: 'divider', id: 'div-c1' },
      {
        kind: 'item',
        id: 'commit-cherry-pick',
        label: 'Cherry-pick commit',
        icon: <GitPullRequestArrow size={14} />,
        disabled: isHead,
        disabledReason: 'Commit is already current HEAD',
        onClick: () => deps.onOpenModal({ kind: 'cherryPick', commit: c }),
      },
      {
        kind: 'item',
        id: 'commit-revert',
        label: 'Revert commit',
        icon: <RotateCcw size={14} />,
        onClick: () => deps.onOpenModal({ kind: 'revert', commit: c }),
      },
      {
        kind: 'item',
        id: 'commit-reset',
        label: `Reset ${currentBranchLabel} to this commit`,
        icon: <AlertTriangle size={14} />,
        disabled: isDetached,
        disabledReason: 'Cannot reset when HEAD is detached',
        submenu: [
          {
            kind: 'item',
            id: 'reset-soft',
            label: 'Soft — keep all changes staged',
            onClick: () => deps.onImmediateAction({ kind: 'reset', sha: c.sha, mode: 'soft' }),
          },
          {
            kind: 'item',
            id: 'reset-mixed',
            label: 'Mixed — keep changes unstaged',
            onClick: () => deps.onImmediateAction({ kind: 'reset', sha: c.sha, mode: 'mixed' }),
          },
          {
            kind: 'item',
            id: 'reset-hard',
            label: 'Hard — discard all uncommitted changes',
            destructive: true,
            icon: <Trash2 size={14} />,
            onClick: () =>
              deps.onOpenModal({
                kind: 'resetHard',
                sha: c.sha,
                shortSha: c.shortSha,
                branchName: currentBranchLabel,
              }),
          },
        ],
      },
      {
        kind: 'item',
        id: 'commit-rebase',
        label: `Rebase ${currentBranchLabel} onto this commit`,
        icon: <GitMerge size={14} />,
        disabled: isDetached || isHead,
        disabledReason: isDetached
          ? 'Cannot rebase while HEAD is detached'
          : 'Already at this commit',
        onClick: () => deps.onOpenModal({ kind: 'rebase', refName: c.shortSha }),
      },
      {
        kind: 'item',
        id: 'commit-reword',
        label: 'Edit Commit Message...',
        icon: <Pencil size={14} />,
        disabled: isDetached || deps.isMock,
        disabledReason: isDetached
          ? 'Cannot reword commit while HEAD is detached'
          : 'Requires a real repository',
        onClick: () => deps.onImmediateAction({ kind: 'openRewordCommit', commit: c }),
      },
      {
        kind: 'item',
        id: 'commit-interactive-rebase',
        label: 'Interactive Rebase from here...',
        icon: <GitPullRequestArrow size={14} />,
        disabled: isDetached || isHead || deps.isMock,
        disabledReason: isDetached
          ? 'Cannot interactive rebase while HEAD is detached'
          : isHead
          ? 'Select an ancestor commit below HEAD'
          : 'Requires a real repository',
        onClick: () => deps.onImmediateAction({ kind: 'openInteractiveRebase', baseSha: c.sha }),
      },
      { kind: 'divider', id: 'div-c-cmp' },
      {
        kind: 'item',
        id: 'commit-cmp-head',
        label: 'Compare with HEAD',
        icon: <GitCompare size={14} />,
        disabled: isHead || deps.isMock,
        onClick: () =>
          deps.onImmediateAction({ kind: 'openCompare', baseRef: c.sha, targetRef: 'HEAD' }),
      },
      {
        kind: 'item',
        id: 'commit-cmp-select',
        label:
          deps.compareBaseRef && deps.compareBaseRef !== c.shortSha && deps.compareBaseRef !== c.sha
            ? `Compare with ${deps.compareBaseRef}`
            : 'Select for compare',
        icon: <GitCompare size={14} />,
        disabled: deps.isMock,
        onClick: () => {
          if (
            deps.compareBaseRef &&
            deps.compareBaseRef !== c.shortSha &&
            deps.compareBaseRef !== c.sha
          ) {
            deps.onImmediateAction({
              kind: 'openCompare',
              baseRef: deps.compareBaseRef,
              targetRef: c.sha,
            });
          } else {
            deps.onImmediateAction({ kind: 'setCompareBase', refName: c.shortSha });
          }
        },
      },
      { kind: 'divider', id: 'div-c2' },
      {
        kind: 'item',
        id: 'commit-inspect',
        label: 'Inspect commit details',
        icon: <Eye size={14} />,
        onClick: () => deps.onInspectCommit(c.sha),
      },
      {
        kind: 'item',
        id: 'commit-copy',
        label: 'Copy',
        icon: <Copy size={14} />,
        submenu: [
          {
            kind: 'item',
            id: 'copy-full-sha',
            label: 'Copy full SHA',
            onClick: () => deps.onCopy(c.sha, `Copied ${c.sha}`),
          },
          {
            kind: 'item',
            id: 'copy-short-sha',
            label: 'Copy short SHA',
            onClick: () => deps.onCopy(c.shortSha, `Copied ${c.shortSha}`),
          },
          {
            kind: 'item',
            id: 'copy-msg',
            label: 'Copy commit message',
            onClick: () =>
              deps.onCopy(
                c.body ? `${c.title}\n\n${c.body}` : c.title,
                'Copied commit message'
              ),
          },
          {
            kind: 'item',
            id: 'copy-patch',
            label: 'Copy patch (git show)',
            icon: <FileCode2 size={14} />,
            onClick: () => deps.onCopyPatch(c),
          },
        ],
      },
    ];
  }

  if (payload.type === 'localBranch') {
    const b: BranchRef = payload.branchRef;
    const isCurrent = Boolean(b.isCurrent || b.type === 'head' || b.name === deps.headBranch);
    const upstream =
      payload.upstream !== undefined
        ? payload.upstream
        : deps.localUpstreamByBranch?.[b.name] ?? null;
    const isFilteredToBranch =
      (deps.activeFilterQuery || '').trim().toLowerCase() === b.name.toLowerCase();

    return [
      {
        kind: 'header',
        id: 'hdr-local',
        icon: <GitBranch size={13} color="#38BDF8" />,
        badge: isCurrent ? 'HEAD' : undefined,
        label: b.name,
      },
      {
        kind: 'item',
        id: 'lb-checkout',
        label: `Checkout ${b.name}`,
        icon: <CheckCircle2 size={14} />,
        disabled: isCurrent,
        disabledReason: `${b.name} is already checked out`,
        onClick: () => deps.onImmediateAction({ kind: 'checkout', ref: b.name }),
      },
      {
        kind: 'item',
        id: 'lb-branch-from',
        label: `Create branch from ${b.name}...`,
        icon: <GitBranch size={14} />,
        onClick: () =>
          deps.onOpenModal({ kind: 'createBranch', targetRef: b.name, targetLabel: b.name }),
      },
      {
        kind: 'item',
        id: 'lb-jump',
        label: 'Jump to commit in graph',
        icon: <Eye size={14} />,
        onClick: () => deps.onInspectCommit(b.targetCommitSha),
      },
      {
        kind: 'item',
        id: 'lb-filter',
        label: isFilteredToBranch ? 'Clear branch filter' : 'Filter history to this branch',
        icon: <Filter size={14} />,
        onClick: () =>
          deps.onImmediateAction({
            kind: 'filterRef',
            refName: isFilteredToBranch ? null : b.name,
          }),
      },
      {
        kind: 'item',
        id: 'lb-cmp-cur',
        label: `Compare with ${currentBranchLabel}`,
        icon: <GitCompare size={14} />,
        disabled: isCurrent || deps.isMock,
        onClick: () =>
          deps.onImmediateAction({
            kind: 'openCompare',
            baseRef: b.name,
            targetRef: currentBranchLabel,
          }),
      },
      {
        kind: 'item',
        id: 'lb-cmp-base',
        label:
          deps.compareBaseRef && deps.compareBaseRef !== b.name
            ? `Compare with ${deps.compareBaseRef}`
            : 'Select as compare base',
        icon: <GitCompare size={14} />,
        disabled: deps.isMock,
        onClick: () => {
          if (deps.compareBaseRef && deps.compareBaseRef !== b.name) {
            deps.onImmediateAction({
              kind: 'openCompare',
              baseRef: deps.compareBaseRef,
              targetRef: b.name,
            });
          } else {
            deps.onImmediateAction({ kind: 'setCompareBase', refName: b.name });
          }
        },
      },
      { kind: 'divider', id: 'div-lb1' },
      {
        kind: 'item',
        id: 'lb-merge',
        label: `Merge ${b.name} into ${currentBranchLabel}`,
        icon: <GitMerge size={14} />,
        disabled: isCurrent || isDetached,
        disabledReason: isDetached
          ? 'Checkout a local branch before merging'
          : 'Cannot merge a branch into itself',
        onClick: () => deps.onOpenModal({ kind: 'merge', refName: b.name }),
      },
      {
        kind: 'item',
        id: 'lb-rebase',
        label: `Rebase ${currentBranchLabel} onto ${b.name}`,
        icon: <GitPullRequestArrow size={14} />,
        disabled: isCurrent || isDetached,
        disabledReason: isDetached
          ? 'Checkout a local branch before rebasing'
          : 'Cannot rebase a branch onto itself',
        onClick: () => deps.onOpenModal({ kind: 'rebase', refName: b.name }),
      },
      { kind: 'divider', id: 'div-lb2' },
      {
        kind: 'item',
        id: 'lb-pull',
        label: upstream ? `Pull (${upstream})` : `Pull ${b.name}`,
        icon: <ArrowDown size={14} />,
        disabled: (!deps.hasRemotes && !deps.isMock) || (!upstream && !deps.isMock),
        disabledReason: !deps.hasRemotes
          ? 'No remote configured for this repository'
          : 'No upstream tracking branch configured',
        onClick: () => {
          if (isCurrent) {
            deps.onImmediateAction({ kind: 'pull' });
          } else if (upstream && upstream.includes('/')) {
            const [remote, ...rest] = upstream.split('/');
            deps.onImmediateAction({ kind: 'pullBranch', remote, branch: rest.join('/') });
          } else {
            deps.onImmediateAction({ kind: 'pull' });
          }
        },
      },
      {
        kind: 'item',
        id: 'lb-push',
        label: upstream ? `Push ${b.name}` : `Push & set upstream (-u)`,
        icon: <ArrowUp size={14} />,
        disabled: !deps.hasRemotes && !deps.isMock,
        disabledReason: 'No remote configured for this repository',
        onClick: () => {
          if (isCurrent && upstream) {
            deps.onImmediateAction({ kind: 'push' });
          } else {
            const remote = upstream && upstream.includes('/') ? upstream.split('/')[0] : defaultRemote;
            deps.onImmediateAction({
              kind: 'pushBranch',
              branch: b.name,
              setUpstream: !upstream,
              remote,
            });
          }
        },
      },
      { kind: 'divider', id: 'div-lb3' },
      {
        kind: 'item',
        id: 'lb-rename',
        label: `Rename ${b.name}...`,
        icon: <Pencil size={14} />,
        onClick: () => deps.onOpenModal({ kind: 'renameBranch', oldName: b.name }),
      },
      {
        kind: 'item',
        id: 'lb-delete',
        label: `Delete ${b.name}`,
        icon: <Trash2 size={14} />,
        destructive: true,
        disabled: isCurrent,
        disabledReason: 'Cannot delete the currently checked-out branch',
        onClick: () => deps.onOpenModal({ kind: 'deleteBranch', branchName: b.name }),
      },
      { kind: 'divider', id: 'div-lb4' },
      {
        kind: 'item',
        id: 'lb-copy',
        label: 'Copy branch name',
        icon: <Copy size={14} />,
        onClick: () => deps.onCopy(b.name, `Copied branch "${b.name}"`),
      },
      {
        kind: 'item',
        id: 'lb-copy-sha',
        label: 'Copy target commit SHA',
        icon: <Copy size={14} />,
        disabled: !b.targetCommitSha,
        disabledReason: 'Target commit SHA unavailable',
        onClick: () => deps.onCopy(b.targetCommitSha, `Copied ${b.targetCommitSha.slice(0, 7)}`),
      },
    ];
  }

  if (payload.type === 'remoteFolder') {
    const browseUrl = toBrowseableRemoteUrl(payload.remoteUrl);
    return [
      {
        kind: 'header',
        id: 'hdr-rf',
        icon: <Globe size={13} color="#0EA5E9" />,
        badge: 'remote',
        label: payload.remoteUrl ? `${payload.remoteName} (${payload.remoteUrl})` : payload.remoteName,
      },
      {
        kind: 'item',
        id: 'rf-fetch',
        label: `Fetch from ${payload.remoteName}`,
        icon: <CloudDownload size={14} />,
        onClick: () =>
          deps.onImmediateAction({ kind: 'fetchRemote', remote: payload.remoteName, prune: false }),
      },
      {
        kind: 'item',
        id: 'rf-fetch-prune',
        label: `Fetch & prune ${payload.remoteName} (--prune)`,
        icon: <RefreshCw size={14} />,
        onClick: () =>
          deps.onImmediateAction({ kind: 'fetchRemote', remote: payload.remoteName, prune: true }),
      },
      { kind: 'divider', id: 'div-rf1' },
      {
        kind: 'item',
        id: 'rf-edit-url',
        label: 'Edit remote URL...',
        icon: <Pencil size={14} />,
        onClick: () =>
          deps.onOpenModal({
            kind: 'editRemoteUrl',
            remoteName: payload.remoteName,
            currentUrl: payload.remoteUrl || '',
          }),
      },
      {
        kind: 'item',
        id: 'rf-copy-url',
        label: 'Copy remote URL',
        icon: <Copy size={14} />,
        disabled: !payload.remoteUrl,
        disabledReason: 'Remote URL is not configured',
        onClick: () =>
          payload.remoteUrl &&
          deps.onCopy(payload.remoteUrl, `Copied URL for ${payload.remoteName}`),
      },
      {
        kind: 'item',
        id: 'rf-open-browser',
        label: 'Open remote in browser',
        icon: <ExternalLink size={14} />,
        disabled: !browseUrl,
        disabledReason: 'Remote URL is local or cannot be opened in a browser',
        onClick: () =>
          browseUrl && deps.onImmediateAction({ kind: 'openExternal', url: browseUrl }),
      },
      { kind: 'divider', id: 'div-rf2' },
      {
        kind: 'item',
        id: 'rf-remove',
        label: `Remove remote ${payload.remoteName}`,
        icon: <Trash2 size={14} />,
        destructive: true,
        onClick: () =>
          deps.onOpenModal({ kind: 'removeRemote', remoteName: payload.remoteName }),
      },
    ];
  }

  if (payload.type === 'remoteBranch') {
    const b = payload.branchRef;
    const slashIdx = b.name.indexOf('/');
    const remoteName = slashIdx > 0 ? b.name.slice(0, slashIdx) : defaultRemote;
    const remoteBranchShort = slashIdx > 0 ? b.name.slice(slashIdx + 1) : b.name;

    return [
      {
        kind: 'header',
        id: 'hdr-remote',
        icon: <Cloud size={13} color="#0EA5E9" />,
        label: b.name,
      },
      {
        kind: 'item',
        id: 'rb-checkout',
        label: `Checkout & track ${remoteBranchShort}`,
        icon: <CheckCircle2 size={14} />,
        onClick: () =>
          deps.onImmediateAction({ kind: 'checkout', ref: b.name, isRemote: true }),
      },
      {
        kind: 'item',
        id: 'rb-jump',
        label: 'Jump to commit in graph',
        icon: <Eye size={14} />,
        onClick: () => deps.onInspectCommit(b.targetCommitSha),
      },
      {
        kind: 'item',
        id: 'rb-cmp-cur',
        label: `Compare with ${currentBranchLabel}`,
        icon: <GitCompare size={14} />,
        disabled: deps.isMock,
        onClick: () =>
          deps.onImmediateAction({
            kind: 'openCompare',
            baseRef: b.name,
            targetRef: currentBranchLabel,
          }),
      },
      { kind: 'divider', id: 'div-rb0' },
      {
        kind: 'item',
        id: 'rb-fetch',
        label: `Fetch ${b.name}`,
        icon: <CloudDownload size={14} />,
        onClick: () =>
          deps.onImmediateAction({
            kind: 'fetchRemote',
            remote: remoteName,
            branch: remoteBranchShort,
          }),
      },
      {
        kind: 'item',
        id: 'rb-merge',
        label: `Merge ${b.name} into ${currentBranchLabel}`,
        icon: <GitMerge size={14} />,
        disabled: isDetached,
        disabledReason: 'Checkout a local branch before merging',
        onClick: () => deps.onOpenModal({ kind: 'merge', refName: b.name }),
      },
      {
        kind: 'item',
        id: 'rb-rebase',
        label: `Rebase ${currentBranchLabel} onto ${b.name}`,
        icon: <GitPullRequestArrow size={14} />,
        disabled: isDetached,
        disabledReason: 'Checkout a local branch before rebasing',
        onClick: () => deps.onOpenModal({ kind: 'rebase', refName: b.name }),
      },
      {
        kind: 'item',
        id: 'rb-pull',
        label: `Pull from ${b.name}`,
        icon: <ArrowDown size={14} />,
        onClick: () =>
          deps.onImmediateAction({
            kind: 'pullBranch',
            remote: remoteName,
            branch: remoteBranchShort,
          }),
      },
      { kind: 'divider', id: 'div-rb1' },
      {
        kind: 'item',
        id: 'rb-delete',
        label: 'Delete remote branch',
        icon: <Trash2 size={14} />,
        destructive: true,
        onClick: () => deps.onOpenModal({ kind: 'deleteRemoteBranch', remoteRef: b.name }),
      },
      {
        kind: 'item',
        id: 'rb-copy',
        label: 'Copy branch name',
        icon: <Copy size={14} />,
        onClick: () => deps.onCopy(b.name, `Copied "${b.name}"`),
      },
    ];
  }

  if (payload.type === 'tag') {
    const t = payload.branchRef;
    const multiRemotes = deps.remotes.length > 1;
    return [
      {
        kind: 'header',
        id: 'hdr-tag',
        icon: <Tag size={13} color="#EAB308" />,
        label: t.name,
      },
      {
        kind: 'item',
        id: 'tag-jump',
        label: 'Jump to tagged commit',
        icon: <Eye size={14} />,
        onClick: () => deps.onInspectCommit(t.targetCommitSha),
      },
      {
        kind: 'item',
        id: 'tag-cmp-cur',
        label: `Compare with ${currentBranchLabel}`,
        icon: <GitCompare size={14} />,
        disabled: deps.isMock,
        onClick: () =>
          deps.onImmediateAction({
            kind: 'openCompare',
            baseRef: t.name,
            targetRef: currentBranchLabel,
          }),
      },
      {
        kind: 'item',
        id: 'tag-checkout',
        label: 'Checkout tag (detached HEAD)',
        icon: <CheckCircle2 size={14} />,
        onClick: () =>
          deps.onOpenModal({
            kind: 'checkoutDetached',
            sha: t.name,
            label: t.name,
            isTag: true,
          }),
      },
      {
        kind: 'item',
        id: 'tag-branch',
        label: 'Create branch from tag...',
        icon: <GitBranch size={14} />,
        onClick: () =>
          deps.onOpenModal({ kind: 'createBranch', targetRef: t.name, targetLabel: t.name }),
      },
      { kind: 'divider', id: 'div-tag0' },
      multiRemotes
        ? {
            kind: 'item',
            id: 'tag-push-multi',
            label: 'Push tag to remote',
            icon: <ArrowUp size={14} />,
            submenu: deps.remotes.map((r) => ({
              kind: 'item',
              id: `tag-push-${r.name}`,
              label: r.name,
              onClick: () =>
                deps.onImmediateAction({ kind: 'pushTag', name: t.name, remote: r.name }),
            })),
          }
        : {
            kind: 'item',
            id: 'tag-push',
            label: `Push tag to ${defaultRemote}`,
            icon: <ArrowUp size={14} />,
            disabled: !deps.hasRemotes && !deps.isMock,
            disabledReason: 'No remote configured for this repository',
            onClick: () =>
              deps.onImmediateAction({ kind: 'pushTag', name: t.name, remote: defaultRemote }),
          },
      {
        kind: 'item',
        id: 'tag-delete',
        label: 'Delete tag',
        icon: <Trash2 size={14} />,
        destructive: true,
        onClick: () =>
          deps.onOpenModal({
            kind: 'deleteTag',
            tagName: t.name,
            defaultRemote: deps.hasRemotes ? defaultRemote : undefined,
          }),
      },
      { kind: 'divider', id: 'div-tag1' },
      {
        kind: 'item',
        id: 'tag-copy',
        label: 'Copy tag name',
        icon: <Copy size={14} />,
        onClick: () => deps.onCopy(t.name, `Copied tag "${t.name}"`),
      },
      {
        kind: 'item',
        id: 'tag-copy-sha',
        label: 'Copy tag commit SHA',
        icon: <Copy size={14} />,
        disabled: !t.targetCommitSha,
        disabledReason: 'Commit SHA unavailable',
        onClick: () => deps.onCopy(t.targetCommitSha, `Copied ${t.targetCommitSha.slice(0, 7)}`),
      },
    ];
  }

  if (payload.type === 'stash') {
    const s = payload.stash;
    return [
      {
        kind: 'header',
        id: 'hdr-stash',
        icon: <Archive size={13} color="var(--accent-teal)" />,
        badge: s.ref,
        label: s.message,
      },
      {
        kind: 'item',
        id: 'stash-apply',
        label: 'Apply stash',
        icon: <CheckCircle2 size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'applyStash', ref: s.ref, pop: false }),
      },
      {
        kind: 'item',
        id: 'stash-pop',
        label: 'Pop stash',
        icon: <ArrowUp size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'applyStash', ref: s.ref, pop: true }),
      },
      {
        kind: 'item',
        id: 'stash-preview',
        label: 'Preview stash diff',
        icon: <Eye size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'previewStash', ref: s.ref }),
      },
      {
        kind: 'item',
        id: 'stash-branch',
        label: 'Create branch from stash...',
        icon: <GitBranch size={14} />,
        onClick: () => deps.onOpenModal({ kind: 'stashBranch', stashRef: s.ref }),
      },
      { kind: 'divider', id: 'div-st1' },
      {
        kind: 'item',
        id: 'stash-drop',
        label: 'Drop stash',
        icon: <Trash2 size={14} />,
        destructive: true,
        onClick: () =>
          deps.onOpenModal({ kind: 'dropStash', stashRef: s.ref, message: s.message }),
      },
      { kind: 'divider', id: 'div-st2' },
      {
        kind: 'item',
        id: 'stash-copy-ref',
        label: `Copy stash ref (${s.ref})`,
        icon: <Copy size={14} />,
        onClick: () => deps.onCopy(s.ref, `Copied "${s.ref}"`),
      },
      {
        kind: 'item',
        id: 'stash-copy-msg',
        label: 'Copy stash message',
        icon: <Copy size={14} />,
        onClick: () => deps.onCopy(s.message, 'Copied stash message'),
      },
    ];
  }

  if (payload.type === 'pullRequest') {
    const pr = payload.pr;
    const validUrl = pr.url && /^https?:\/\//i.test(pr.url) ? pr.url : null;
    return [
      {
        kind: 'header',
        id: 'hdr-pr',
        icon: <GitPullRequest size={13} color="var(--accent-text)" />,
        badge: `#${pr.number}`,
        label: pr.title,
      },
      {
        kind: 'item',
        id: 'pr-open',
        label: 'Open PR in browser',
        icon: <ExternalLink size={14} />,
        disabled: !validUrl,
        disabledReason: 'Requires GitHub/GitLab API integration',
        onClick: () =>
          validUrl && deps.onImmediateAction({ kind: 'openExternal', url: validUrl }),
      },
      {
        kind: 'item',
        id: 'pr-checkout',
        label: `Checkout PR branch (${pr.sourceBranch})`,
        icon: <GitBranch size={14} />,
        disabled: true,
        disabledReason: 'Requires GitHub/GitLab API integration',
      },
      { kind: 'divider', id: 'div-pr1' },
      {
        kind: 'item',
        id: 'pr-copy-url',
        label: 'Copy PR URL',
        icon: <Copy size={14} />,
        disabled: !validUrl,
        disabledReason: 'Requires GitHub/GitLab API integration',
        onClick: () => validUrl && deps.onCopy(validUrl, `Copied PR #${pr.number} URL`),
      },
      {
        kind: 'item',
        id: 'pr-copy-num',
        label: `Copy PR number (#${pr.number})`,
        icon: <Copy size={14} />,
        onClick: () => deps.onCopy(`#${pr.number}`, `Copied #${pr.number}`),
      },
    ];
  }

  if (payload.type === 'submodule') {
    const sm = payload.submodule;
    const isUninitialized = sm.status === 'uninitialized';
    return [
      {
        kind: 'header',
        id: 'hdr-sm',
        icon: <Box size={13} color="#F97316" />,
        badge: sm.sha,
        label: sm.path,
      },
      {
        kind: 'item',
        id: 'sm-open-repo',
        label: 'Open submodule in JejakGit',
        icon: <FolderOpen size={14} />,
        disabled: isUninitialized,
        disabledReason: 'Initialize submodule before opening as repository',
        onClick: () => deps.onImmediateAction({ kind: 'openSubmoduleRepo', smPath: sm.path }),
      },
      {
        kind: 'item',
        id: 'sm-open-new-tab',
        label: 'Open submodule in New Tab',
        icon: <Plus size={14} />,
        disabled: isUninitialized,
        disabledReason: 'Initialize submodule before opening in a new tab',
        onClick: () => deps.onImmediateAction({ kind: 'openSubmoduleNewTab', smPath: sm.path }),
      },
      {
        kind: 'item',
        id: 'sm-explorer',
        label: 'Open in File Explorer',
        icon: <ExternalLink size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'openSubmoduleExplorer', smPath: sm.path }),
      },
      ...(deps.externalTools && deps.externalTools.some((tool) => tool.available)
        ? [
            {
              kind: 'item' as const,
              id: 'sm-open-tools',
              label: 'Open in...',
              icon: <Terminal size={14} />,
              submenu: deps.externalTools
                .filter((tool) => tool.available)
                .map((tool) => ({
                  kind: 'item' as const,
                  id: `sm-tool-${tool.id}`,
                  label: tool.name,
                  icon: <ExternalLink size={13} />,
                  onClick: () =>
                    deps.onImmediateAction({
                      kind: 'openSubmoduleTool',
                      toolId: tool.id,
                      smPath: sm.path,
                    }),
                })),
            },
          ]
        : []),
      {
        kind: 'item',
        id: 'sm-update',
        label: 'Update & init submodule',
        icon: <CloudDownload size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'updateSubmodule', smPath: sm.path }),
      },
      {
        kind: 'item',
        id: 'sm-sync',
        label: 'Sync submodule URL',
        icon: <RefreshCw size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'syncSubmodule', smPath: sm.path }),
      },
      { kind: 'divider', id: 'div-sm1' },
      {
        kind: 'item',
        id: 'sm-copy-path',
        label: 'Copy submodule path',
        icon: <Copy size={14} />,
        onClick: () => deps.onCopy(sm.path, `Copied "${sm.path}"`),
      },
      {
        kind: 'item',
        id: 'sm-copy-url',
        label: 'Copy submodule URL',
        icon: <Copy size={14} />,
        disabled: !sm.url,
        disabledReason: 'Submodule URL unavailable',
        onClick: () => sm.url && deps.onCopy(sm.url, 'Copied submodule URL'),
      },
    ];
  }

  if (payload.type === 'sectionHeader') {
    const toggleItem: ContextMenuEntry = {
      kind: 'item',
      id: `sec-toggle-${payload.section}`,
      label: payload.isOpen ? 'Collapse section' : 'Expand section',
      icon: payload.isOpen ? <ChevronsDownUp size={14} /> : <ChevronsUpDown size={14} />,
      onClick: () =>
        deps.onImmediateAction({
          kind: 'toggleSection',
          section: payload.section,
          open: !payload.isOpen,
        }),
    };

    switch (payload.section) {
      case 'local':
        return [
          {
            kind: 'item',
            id: 'sec-local-branch',
            label: 'Create branch at HEAD...',
            icon: <GitBranch size={14} />,
            onClick: () =>
              deps.onOpenModal({
                kind: 'createBranch',
                targetRef: deps.headSha || 'HEAD',
                targetLabel: 'HEAD',
              }),
          },
          toggleItem,
        ];
      case 'remote':
        return [
          {
            kind: 'item',
            id: 'sec-remote-fetch-all',
            label: 'Fetch all remotes',
            icon: <CloudDownload size={14} />,
            disabled: !deps.hasRemotes && !deps.isMock,
            disabledReason: 'No remotes configured',
            onClick: () => deps.onImmediateAction({ kind: 'fetch', prune: false }),
          },
          {
            kind: 'item',
            id: 'sec-remote-fetch-prune',
            label: 'Fetch all & prune',
            icon: <RefreshCw size={14} />,
            disabled: !deps.hasRemotes && !deps.isMock,
            disabledReason: 'No remotes configured',
            onClick: () => deps.onImmediateAction({ kind: 'fetch', prune: true }),
          },
          {
            kind: 'item',
            id: 'sec-remote-add',
            label: 'Add remote...',
            icon: <Plus size={14} />,
            onClick: () => deps.onOpenModal({ kind: 'addRemote' }),
          },
          { kind: 'divider', id: 'div-sec-rem' },
          toggleItem,
        ];
      case 'tags':
        return [
          {
            kind: 'item',
            id: 'sec-tags-create',
            label: 'Create tag at HEAD...',
            icon: <Tag size={14} />,
            onClick: () =>
              deps.onOpenModal({
                kind: 'createTag',
                targetRef: deps.headSha || 'HEAD',
                targetLabel: 'HEAD',
              }),
          },
          {
            kind: 'item',
            id: 'sec-tags-fetch',
            label: 'Fetch tags',
            icon: <CloudDownload size={14} />,
            disabled: !deps.hasRemotes && !deps.isMock,
            disabledReason: 'No remotes configured',
            onClick: () => deps.onImmediateAction({ kind: 'fetchTags' }),
          },
          {
            kind: 'item',
            id: 'sec-tags-push',
            label: 'Push all tags',
            icon: <ArrowUp size={14} />,
            disabled: !deps.hasRemotes && !deps.isMock,
            disabledReason: 'No remotes configured',
            onClick: () => deps.onImmediateAction({ kind: 'pushAllTags' }),
          },
          { kind: 'divider', id: 'div-sec-tags' },
          toggleItem,
        ];
      case 'stashes':
        return [
          {
            kind: 'item',
            id: 'sec-stash-all',
            label: 'Stash all changes',
            icon: <Archive size={14} />,
            onClick: () => deps.onImmediateAction({ kind: 'stashQuick' }),
          },
          {
            kind: 'item',
            id: 'sec-stash-msg',
            label: 'Stash with message...',
            icon: <Pencil size={14} />,
            onClick: () => deps.onOpenModal({ kind: 'stashMessage' }),
          },
          {
            kind: 'item',
            id: 'sec-stash-pop',
            label: 'Pop latest stash',
            icon: <ArrowUp size={14} />,
            disabled: (deps.stashCount ?? 0) === 0,
            disabledReason: 'No stashes available',
            onClick: () => deps.onImmediateAction({ kind: 'popLatestStash' }),
          },
          { kind: 'divider', id: 'div-sec-st' },
          {
            kind: 'item',
            id: 'sec-stash-clear',
            label: 'Drop all stashes',
            icon: <Trash2 size={14} />,
            destructive: true,
            disabled: (deps.stashCount ?? 0) === 0,
            disabledReason: 'No stashes to drop',
            onClick: () =>
              deps.onOpenModal({ kind: 'clearStashes', count: deps.stashCount ?? 0 }),
          },
          toggleItem,
        ];
      case 'submodules':
        return [
          {
            kind: 'item',
            id: 'sec-sm-update-all',
            label: 'Update all submodules (--init --recursive)',
            icon: <CloudDownload size={14} />,
            disabled: (deps.submoduleCount ?? 0) === 0,
            disabledReason: 'No submodules in repository',
            onClick: () => deps.onImmediateAction({ kind: 'updateSubmodule' }),
          },
          {
            kind: 'item',
            id: 'sec-sm-sync-all',
            label: 'Sync all submodules',
            icon: <RefreshCw size={14} />,
            disabled: (deps.submoduleCount ?? 0) === 0,
            disabledReason: 'No submodules in repository',
            onClick: () => deps.onImmediateAction({ kind: 'syncSubmodule' }),
          },
          { kind: 'divider', id: 'div-sec-sm' },
          toggleItem,
        ];
      default:
        return [toggleItem];
    }
  }

  if (payload.type === 'sidebarCanvas') {
    const hasFilter = Boolean((deps.activeFilterQuery || '').trim());
    return [
      {
        kind: 'item',
        id: 'sb-refresh',
        label: 'Refresh all refs',
        icon: <RefreshCw size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'refresh' }),
      },
      {
        kind: 'item',
        id: 'sb-fetch',
        label: 'Fetch all',
        icon: <CloudDownload size={14} />,
        disabled: !deps.hasRepo || (!deps.hasRemotes && !deps.isMock),
        disabledReason: !deps.hasRepo ? 'Open a repository first' : 'No remotes configured',
        onClick: () => deps.onImmediateAction({ kind: 'fetch', prune: true }),
      },
      { kind: 'divider', id: 'div-sb1' },
      {
        kind: 'item',
        id: 'sb-expand-all',
        label: 'Expand all sections',
        icon: <ChevronsUpDown size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'expandAllSections', open: true }),
      },
      {
        kind: 'item',
        id: 'sb-collapse-all',
        label: 'Collapse all sections',
        icon: <ChevronsDownUp size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'expandAllSections', open: false }),
      },
      { kind: 'divider', id: 'div-sb2' },
      {
        kind: 'item',
        id: 'sb-clear-filter',
        label: 'Clear ref filter',
        icon: <X size={14} />,
        disabled: !hasFilter,
        disabledReason: 'Ref filter is already empty',
        onClick: () => deps.onImmediateAction({ kind: 'clearSidebarFilter' }),
      },
    ];
  }

  if (payload.type === 'tab') {
    const t = payload.tab;
    const isWelcome = t.type === 'welcome';
    const isPinned = Boolean(t.pinned);
    const allGroups = deps.tabGroups ?? [];
    const currentGroup = t.groupId ? allGroups.find((g) => g.id === t.groupId) : null;
    const targetGroups = allGroups.filter((g) => g.id !== t.groupId);

    const groupSubmenuItems: ContextMenuEntry[] = [
      ...targetGroups.map((g) => {
        const tok = TAB_GROUP_COLORS[g.color] ?? TAB_GROUP_COLORS.purple;
        return {
          kind: 'item' as const,
          id: `tab-grp-${g.id}`,
          label: g.name,
          icon: (
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: tok.accent,
                display: 'inline-block',
              }}
            />
          ),
          onClick: () =>
            deps.onImmediateAction({ kind: 'tabAddToGroup', tabId: t.id, groupId: g.id }),
        };
      }),
      ...(targetGroups.length > 0 ? [{ kind: 'divider' as const, id: 'div-tab-grp-new' }] : []),
      {
        kind: 'item',
        id: 'tab-grp-create-new',
        label: '+ New group...',
        icon: <FolderPlus size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'tabCreateGroupFromTab', tabId: t.id }),
      },
    ];

    return [
      {
        kind: 'header',
        id: 'hdr-tab',
        icon: <FolderGit2 size={13} color={t.colorTag || 'var(--accent-primary)'} />,
        badge: isPinned ? 'Pinned' : currentGroup ? currentGroup.name : undefined,
        label: t.repoPath ? `${t.title} — ${t.repoPath}` : t.title,
      },
      {
        kind: 'item',
        id: 'tab-new',
        label: 'New Tab',
        icon: <Plus size={14} />,
        shortcut: 'Ctrl+T',
        onClick: () => deps.onImmediateAction({ kind: 'tabNew' }),
      },
      {
        kind: 'item',
        id: 'tab-pin',
        label: isPinned ? 'Unpin Tab' : 'Pin Tab',
        icon: isPinned ? <PinOff size={14} /> : <Pin size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'tabPin', tabId: t.id, pinned: !isPinned }),
      },
      ...(currentGroup
        ? [
            {
              kind: 'item' as const,
              id: 'tab-move-group',
              label: 'Move to group',
              icon: <Layers size={14} />,
              submenu: groupSubmenuItems,
            },
            {
              kind: 'item' as const,
              id: 'tab-remove-group',
              label: `Remove from "${currentGroup.name}"`,
              icon: <Unlink size={14} />,
              onClick: () => deps.onImmediateAction({ kind: 'tabRemoveFromGroup', tabId: t.id }),
            },
          ]
        : [
            {
              kind: 'item' as const,
              id: 'tab-add-group',
              label: 'Add tab to group',
              icon: <Layers size={14} />,
              submenu: groupSubmenuItems,
            },
          ]),
      { kind: 'divider', id: 'div-tab-1' },
      {
        kind: 'item',
        id: 'tab-refresh',
        label: 'Refresh Tab',
        icon: <RefreshCw size={14} />,
        disabled: isWelcome,
        disabledReason: 'Open a repository in this tab first',
        onClick: () => deps.onImmediateAction({ kind: 'tabRefresh', tabId: t.id }),
      },
      {
        kind: 'item',
        id: 'tab-fetch',
        label: 'Fetch Tab',
        icon: <CloudDownload size={14} />,
        disabled: isWelcome || (!t.isMock && !t.repoPath),
        disabledReason: 'Open a repository in this tab first',
        onClick: () => deps.onImmediateAction({ kind: 'tabFetch', tabId: t.id }),
      },
      {
        kind: 'item',
        id: 'tab-explorer',
        label: 'Open in File Explorer',
        icon: <FolderOpen size={14} />,
        disabled: isWelcome || !t.repoPath,
        disabledReason: 'No local folder for this tab',
        onClick: () =>
          t.repoPath && deps.onImmediateAction({ kind: 'tabShowInExplorer', repoPath: t.repoPath }),
      },
      ...(t.repoPath && deps.externalTools && deps.externalTools.some((tl) => tl.available)
        ? [
            {
              kind: 'item' as const,
              id: 'tab-open-tools',
              label: 'Open in...',
              icon: <Terminal size={14} />,
              submenu: deps.externalTools
                .filter((tl) => tl.available)
                .map((tl) => ({
                  kind: 'item' as const,
                  id: `tab-tool-${tl.id}`,
                  label: tl.name,
                  icon: <ExternalLink size={13} />,
                  onClick: () =>
                    deps.onImmediateAction({
                      kind: 'openExternalTool',
                      toolId: tl.id,
                      targetPath: t.repoPath!,
                    }),
                })),
            },
          ]
        : []),
      {
        kind: 'item',
        id: 'tab-copy-path',
        label: 'Copy Repository Path',
        icon: <Copy size={14} />,
        disabled: isWelcome || !t.repoPath,
        disabledReason: 'No local folder path for this tab',
        onClick: () =>
          t.repoPath && deps.onCopy(t.repoPath, `Copied "${t.repoPath}"`),
      },
      { kind: 'divider', id: 'div-tab-2' },
      {
        kind: 'item',
        id: 'tab-close',
        label: 'Close Tab',
        icon: <X size={14} />,
        shortcut: 'Ctrl+W',
        disabled: isPinned,
        disabledReason: 'Unpin tab before closing',
        onClick: () => deps.onImmediateAction({ kind: 'tabClose', tabId: t.id }),
      },
      {
        kind: 'item',
        id: 'tab-close-others',
        label: 'Close Other Tabs',
        disabled: !payload.hasOtherUnpinned,
        disabledReason: 'No other unpinned tabs to close',
        onClick: () => deps.onImmediateAction({ kind: 'tabCloseOthers', tabId: t.id }),
      },
      {
        kind: 'item',
        id: 'tab-close-right',
        label: 'Close Tabs to the Right',
        disabled: !payload.hasRightUnpinned,
        disabledReason: 'No unpinned tabs to the right',
        onClick: () => deps.onImmediateAction({ kind: 'tabCloseRight', tabId: t.id }),
      },
      {
        kind: 'item',
        id: 'tab-close-all',
        label: 'Close All Unpinned Tabs',
        destructive: true,
        disabled: payload.totalTabs === 1 && (isPinned || isWelcome),
        onClick: () => deps.onImmediateAction({ kind: 'tabCloseAllUnpinned' }),
      },
    ];
  }

  if (payload.type === 'tabGroup') {
    const { group, memberTabs, totalGroups } = payload;
    const tok = TAB_GROUP_COLORS[group.color] ?? TAB_GROUP_COLORS.purple;
    const repoMembers = memberTabs.filter((m) => m.type === 'repo');
    return [
      {
        kind: 'header',
        id: 'hdr-tab-group',
        icon: (
          <span
            style={{
              width: 9,
              height: 9,
              borderRadius: '50%',
              background: tok.accent,
              display: 'inline-block',
            }}
          />
        ),
        badge: `${repoMembers.length} repo${repoMembers.length === 1 ? '' : 's'}`,
        label: group.name,
      },
      {
        kind: 'item',
        id: 'grp-toggle-collapse',
        label: group.collapsed ? 'Expand group' : 'Collapse group',
        icon: group.collapsed ? <ChevronsUpDown size={14} /> : <ChevronsDownUp size={14} />,
        onClick: () =>
          deps.onImmediateAction({ kind: 'groupToggleCollapse', groupId: group.id }),
      },
      {
        kind: 'item',
        id: 'grp-focus',
        label: 'Expand only this group',
        icon: <Eye size={14} />,
        disabled: totalGroups <= 1,
        disabledReason: 'Only one group is open',
        onClick: () => deps.onImmediateAction({ kind: 'groupFocus', groupId: group.id }),
      },
      {
        kind: 'item',
        id: 'grp-new-tab',
        label: 'New tab in group',
        icon: <Plus size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'groupNewTab', groupId: group.id }),
      },
      { kind: 'divider', id: 'div-grp-1' },
      {
        kind: 'item',
        id: 'grp-edit',
        label: 'Rename / change color...',
        icon: <Pencil size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'groupEdit', groupId: group.id }),
      },
      {
        kind: 'item',
        id: 'grp-identity',
        label: 'Assign Git Identity',
        icon: <UserCheck size={14} />,
        submenu: [
          {
            kind: 'item',
            id: 'grp-id-none',
            label: 'None (Use Repo / Global)',
            icon: !group.identityProfileId ? <CheckCircle2 size={13} color="#10B981" /> : undefined,
            onClick: () =>
              deps.onImmediateAction({
                kind: 'groupAssignIdentity',
                groupId: group.id,
                profileId: null,
              }),
          },
          ...((deps.identityProfiles ?? []).length > 0
            ? [{ kind: 'divider' as const, id: 'div-grp-id' }]
            : []),
          ...(deps.identityProfiles ?? []).map((prof) => ({
            kind: 'item' as const,
            id: `grp-id-${prof.id}`,
            label: `${prof.name} (${prof.gitUserEmail})`,
            icon:
              group.identityProfileId === prof.id ? (
                <CheckCircle2 size={13} color="#10B981" />
              ) : (
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: (TAB_GROUP_COLORS[prof.color] ?? TAB_GROUP_COLORS.emerald).accent,
                    display: 'inline-block',
                  }}
                />
              ),
            onClick: () =>
              deps.onImmediateAction({
                kind: 'groupAssignIdentity',
                groupId: group.id,
                profileId: prof.id,
              }),
          })),
        ],
      },
      { kind: 'divider', id: 'div-grp-2' },
      {
        kind: 'item',
        id: 'grp-batch-refresh',
        label: 'Refresh all in group',
        icon: <RefreshCw size={14} />,
        disabled: repoMembers.length === 0,
        disabledReason: 'No repositories inside this group',
        onClick: () =>
          deps.onImmediateAction({
            kind: 'groupBatchAction',
            groupId: group.id,
            action: 'refresh',
          }),
      },
      {
        kind: 'item',
        id: 'grp-batch-fetch',
        label: 'Fetch all in group',
        icon: <CloudDownload size={14} />,
        disabled: repoMembers.length === 0,
        disabledReason: 'No repositories inside this group',
        onClick: () =>
          deps.onImmediateAction({
            kind: 'groupBatchAction',
            groupId: group.id,
            action: 'fetch-all',
          }),
        submenu: [
          {
            kind: 'item',
            id: 'grp-batch-fetch-all',
            label: 'Fetch all (--all)',
            onClick: () =>
              deps.onImmediateAction({
                kind: 'groupBatchAction',
                groupId: group.id,
                action: 'fetch-all',
              }),
          },
          {
            kind: 'item',
            id: 'grp-batch-fetch-prune',
            label: 'Fetch & prune (--prune)',
            onClick: () =>
              deps.onImmediateAction({
                kind: 'groupBatchAction',
                groupId: group.id,
                action: 'fetch-prune',
              }),
          },
          {
            kind: 'item',
            id: 'grp-batch-fetch-tags',
            label: 'Fetch tags (--tags)',
            onClick: () =>
              deps.onImmediateAction({
                kind: 'groupBatchAction',
                groupId: group.id,
                action: 'fetch-tags',
              }),
          },
        ],
      },
      {
        kind: 'item',
        id: 'grp-batch-pull',
        label: 'Pull all in group',
        icon: <Download size={14} />,
        disabled: repoMembers.length === 0,
        disabledReason: 'No repositories inside this group',
        onClick: () =>
          deps.onImmediateAction({
            kind: 'groupBatchAction',
            groupId: group.id,
            action: 'pull',
          }),
        submenu: [
          {
            kind: 'item',
            id: 'grp-batch-pull-default',
            label: 'Pull (fast-forward / merge)',
            onClick: () =>
              deps.onImmediateAction({
                kind: 'groupBatchAction',
                groupId: group.id,
                action: 'pull',
              }),
          },
          {
            kind: 'item',
            id: 'grp-batch-pull-ff',
            label: 'Pull fast-forward only (--ff-only)',
            onClick: () =>
              deps.onImmediateAction({
                kind: 'groupBatchAction',
                groupId: group.id,
                action: 'pull-ff',
              }),
          },
          {
            kind: 'item',
            id: 'grp-batch-pull-rebase',
            label: 'Pull with rebase (--rebase)',
            onClick: () =>
              deps.onImmediateAction({
                kind: 'groupBatchAction',
                groupId: group.id,
                action: 'pull-rebase',
              }),
          },
        ],
      },
      { kind: 'divider', id: 'div-grp-3' },
      {
        kind: 'item',
        id: 'grp-ungroup',
        label: 'Ungroup tabs',
        icon: <Unlink size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'groupUngroup', groupId: group.id }),
      },
      {
        kind: 'item',
        id: 'grp-close-all',
        label: 'Close all tabs in group',
        icon: <Trash2 size={14} />,
        destructive: true,
        onClick: () => deps.onImmediateAction({ kind: 'groupCloseAll', groupId: group.id }),
      },
    ];
  }

  if (payload.type === 'tabBarCanvas') {
    return [
      {
        kind: 'item',
        id: 'tb-new',
        label: 'New Tab',
        icon: <Plus size={14} />,
        shortcut: 'Ctrl+T',
        onClick: () => deps.onImmediateAction({ kind: 'tabNew' }),
      },
      {
        kind: 'item',
        id: 'tb-new-group',
        label: 'New group with new tab...',
        icon: <FolderPlus size={14} />,
        onClick: () => deps.onImmediateAction({ kind: 'tabNewGroupWithTab' }),
      },
      ...(payload.hasGroups
        ? [
            { kind: 'divider' as const, id: 'div-tb-groups' },
            {
              kind: 'item' as const,
              id: 'tb-expand-all',
              label: 'Expand all groups',
              icon: <ChevronsUpDown size={14} />,
              disabled: !payload.hasCollapsedGroups,
              onClick: () =>
                deps.onImmediateAction({ kind: 'groupsCollapseAll', collapsed: false }),
            },
            {
              kind: 'item' as const,
              id: 'tb-collapse-all',
              label: 'Collapse all groups',
              icon: <ChevronsDownUp size={14} />,
              disabled: !payload.hasExpandedGroups,
              onClick: () =>
                deps.onImmediateAction({ kind: 'groupsCollapseAll', collapsed: true }),
            },
          ]
        : []),
      { kind: 'divider', id: 'div-tb-reopen' },
      {
        kind: 'item',
        id: 'tb-reopen',
        label: 'Reopen Closed Tab',
        icon: <RotateCw size={14} />,
        shortcut: 'Ctrl+Shift+T',
        disabled: !payload.canReopenClosed,
        disabledReason: 'No recently closed repository tabs',
        onClick: () => deps.onImmediateAction({ kind: 'tabReopenClosed' }),
      },
      { kind: 'divider', id: 'div-tb-1' },
      {
        kind: 'item',
        id: 'tb-close-all',
        label: 'Close All Unpinned Tabs',
        icon: <X size={14} />,
        destructive: true,
        disabled: !payload.hasUnpinned,
        disabledReason: 'No unpinned tabs to close',
        onClick: () => deps.onImmediateAction({ kind: 'tabCloseAllUnpinned' }),
      },
    ];
  }

  if (payload.type === 'wip') {
    return [
      {
        kind: 'header',
        id: 'hdr-wip',
        icon: <FileCode2 size={13} />,
        badge: '// WIP',
        label: `${payload.dirtyCount} uncommitted`,
      },
      {
        kind: 'item',
        id: 'wip-stage-all',
        label: 'Stage all',
        icon: <Plus size={14} />,
        disabled: deps.isMock || !deps.hasRepo || payload.unstagedCount === 0,
        disabledReason: deps.isMock
          ? 'Unavailable in demo workspace'
          : payload.unstagedCount === 0
          ? 'No unstaged files to stage'
          : undefined,
        onClick: () => deps.onImmediateAction({ kind: 'stageAll' }),
      },
      {
        kind: 'item',
        id: 'wip-stash',
        label: 'Stash changes...',
        icon: <Archive size={14} />,
        disabled: deps.isMock || !deps.hasRepo || payload.dirtyCount === 0,
        disabledReason: deps.isMock ? 'Unavailable in demo workspace' : undefined,
        onClick: () => deps.onOpenModal({ kind: 'stashMessage' }),
      },
      {
        kind: 'item',
        id: 'wip-discard-all',
        label: 'Discard all unstaged',
        icon: <Trash2 size={14} />,
        destructive: true,
        disabled: deps.isMock || !deps.hasRepo || payload.unstagedCount === 0,
        disabledReason: deps.isMock
          ? 'Unavailable in demo workspace'
          : payload.unstagedCount === 0
          ? 'No unstaged files to discard'
          : undefined,
        onClick: () =>
          deps.onOpenModal({ kind: 'discardAllUnstaged', count: payload.unstagedCount }),
      },
      { kind: 'divider', id: 'div-wip-1' },
      {
        kind: 'item',
        id: 'wip-jump-head',
        label: 'Jump to HEAD',
        icon: <GitCommitHorizontal size={14} />,
        disabled: !deps.headSha,
        disabledReason: 'No HEAD commit yet',
        onClick: () => deps.onImmediateAction({ kind: 'jumpToHead' }),
      },
    ];
  }

  // Empty center graph canvas menu
  if (payload.type === 'file') {
    const normalizedPath = payload.filePath.replace(/\\/g, '/');
    const lastSlash = normalizedPath.lastIndexOf('/');
    const baseName = lastSlash >= 0 ? normalizedPath.slice(lastSlash + 1) : normalizedPath;
    const dotIdx = baseName.lastIndexOf('.');
    const ext = dotIdx > 0 ? baseName.slice(dotIdx) : null;
    const folder = lastSlash > 0 ? normalizedPath.slice(0, lastSlash) : null;

    const ignoreChildren: ContextMenuEntry[] = payload.isWorking
      ? [
          {
            kind: 'item',
            id: 'file-ignore-exact',
            label: `Ignore exact file (${normalizedPath})`,
            onClick: () =>
              deps.onImmediateAction({ kind: 'addGitignore', pattern: normalizedPath }),
          },
          ...(ext
            ? [
                {
                  kind: 'item' as const,
                  id: 'file-ignore-ext',
                  label: `Ignore extension (*${ext})`,
                  onClick: () =>
                    deps.onImmediateAction({ kind: 'addGitignore', pattern: `*${ext}` }),
                },
              ]
            : []),
          ...(folder
            ? [
                {
                  kind: 'item' as const,
                  id: 'file-ignore-folder',
                  label: `Ignore folder (${folder}/)`,
                  onClick: () =>
                    deps.onImmediateAction({ kind: 'addGitignore', pattern: `${folder}/` }),
                },
              ]
            : []),
        ]
      : [];

    return [
      {
        kind: 'header',
        id: 'hdr-file',
        icon: <FileCode2 size={13} color="#34D399" />,
        label: payload.filePath,
      },
      {
        kind: 'item',
        id: 'file-history',
        label: 'File History',
        icon: <History size={14} />,
        disabled: deps.isMock,
        onClick: () =>
          deps.onImmediateAction({
            kind: 'openFileHistory',
            filePath: payload.filePath,
            tab: 'history',
            rev: payload.rev,
          }),
      },
      {
        kind: 'item',
        id: 'file-blame',
        label: 'Blame File',
        icon: <Eye size={14} />,
        disabled: deps.isMock,
        onClick: () =>
          deps.onImmediateAction({
            kind: 'openFileHistory',
            filePath: payload.filePath,
            tab: 'blame',
            rev: payload.rev || 'HEAD',
          }),
      },
      ...(ignoreChildren.length > 0
        ? [
            { kind: 'divider' as const, id: 'div-file-ignore' },
            {
              kind: 'item' as const,
              id: 'file-ignore-menu',
              label: 'Ignore (.gitignore)',
              icon: <Ban size={14} />,
              disabled: deps.isMock,
              submenu: ignoreChildren,
            },
          ]
        : []),
      { kind: 'divider', id: 'div-file-1' },
      {
        kind: 'item',
        id: 'file-copy-path',
        label: 'Copy File Path',
        icon: <Copy size={14} />,
        onClick: () => deps.onCopy(payload.filePath, `Copied ${payload.filePath}`),
      },
    ];
  }

  return [
    {
      kind: 'item',
      id: 'canvas-refresh',
      label: 'Refresh',
      icon: <RefreshCw size={14} />,
      onClick: () => deps.onImmediateAction({ kind: 'refresh' }),
    },
    {
      kind: 'item',
      id: 'canvas-fetch',
      label: 'Fetch all',
      icon: <CloudDownload size={14} />,
      disabled: !deps.hasRepo,
      disabledReason: 'Open a repository first',
      onClick: () => deps.onImmediateAction({ kind: 'fetch', prune: true }),
    },
    {
      kind: 'item',
      id: 'canvas-branch',
      label: 'Create branch at HEAD...',
      icon: <GitBranch size={14} />,
      disabled: !deps.hasRepo,
      disabledReason: 'Open a repository first',
      onClick: () =>
        deps.onOpenModal({
          kind: 'createBranch',
          targetRef: deps.headSha || 'HEAD',
          targetLabel: 'HEAD',
        }),
    },
  ];
}
