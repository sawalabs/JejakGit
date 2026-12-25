import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  EyeOff,
  FileCode2,
  FileDiff,
  Folder,
  FolderOpen,
  FolderTree,
  GitBranch,
  GitMerge,
  GitCommitHorizontal,
  List,
  Loader2,
  Minus,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Tag,
  Terminal,
  X,
} from 'lucide-react';
import type { ChangedFile, CommitDetails, CommitItem, WorkingFile } from '../types';
import {
  buildFileTree,
  softAvatarGradient,
  type FileTreeNode,
} from '../utils/buildFileTree';
import { parseConventionalCommit } from '../utils/commitSubject';
import type { CommitStyleMode } from '../../../skills/commitSkill';
import type { CommitPrefixRule } from '../../../services/platformAdapter';
import { CommitTextbox } from './CommitTextbox';
import { QuickDiffPreview } from './QuickDiffPreview';

interface CommitInspectorPanelProps {
  width: number;
  commit: CommitItem | null;
  commitDetails: CommitDetails | null;
  commitDetailsLoading: boolean;
  commitDetailsError: string | null;
  commitInfoHeight: number;
  commitInfoCollapsed: boolean;
  onCommitInfoHeightChange: (h: number) => void;
  onCommitInfoCollapsedChange: (collapsed: boolean) => void;
  allCommits: CommitItem[];
  workingFiles: WorkingFile[];
  dirtyCount?: number;
  isRealRepo: boolean;
  ahead: number;
  hasRemotes: boolean;
  draftSummary?: string;
  draftDescription?: string;
  onDraftSummaryChange?: (val: string) => void;
  onDraftDescriptionChange?: (val: string) => void;
  amendChecked: boolean;
  onAmendChange: (checked: boolean) => void;
  commitPrefixRule?: CommitPrefixRule | null;
  defaultCommitStyle?: CommitStyleMode;
  aiSourceBadge?: string | null;
  onGenerateAi?: (styleMode: CommitStyleMode) => Promise<void>;
  onOpenAdvanceCommit?: () => void;
  inspectorTab: 'commit' | 'wip';
  onInspectorTabChange: (tab: 'commit' | 'wip') => void;
  onJumpToParent: (parentSha: string) => void;
  onSelectBranch: (branchName: string) => void;
  onCreateBranchFromCommit: (commit: CommitItem) => void;
  onCheckoutCommit: (commit: CommitItem) => void;
  onCopy: (text: string, label: string) => Promise<void> | void;
  onNotify: (msg: string, isError?: boolean) => void;
  onOpenDiffViewer: (opts: {
    title: string;
    diffText: string;
    workingFileState?: 'unstaged' | 'staged' | null;
    filePath?: string;
  }) => void;
  onLoadFileDiff: (commit: CommitItem, file: ChangedFile) => Promise<string>;
  onLoadWorkingDiff: (file: WorkingFile) => Promise<string>;
  onStageFiles?: (files: string[]) => Promise<void>;
  onUnstageFiles?: (files: string[]) => Promise<void>;
  onDiscardFile?: (file: WorkingFile) => void;
  onDiscardAllUnstaged?: () => void;
  onRefreshStatus?: () => Promise<void> | void;
  onCheckIgnoredFiles?: () => Promise<string[]>;
  onResolveConflict?: (
    file: WorkingFile,
    strategy: 'ours' | 'theirs' | 'stage'
  ) => Promise<void>;
  onOpenConflictResolver?: (filePath: string) => void;
  onFileContextMenu?: (e: React.MouseEvent, filePath: string, rev?: string) => void;
  identityStatus?: {
    effectiveName: string | null;
    effectiveEmail: string | null;
    assignedProfile: import('../types').GitIdentityProfile | null;
    isMismatch: boolean;
  };
  onSwitchLocalIdentity?: (profile: import('../types').GitIdentityProfile) => Promise<void>;
  onCreateCommit?: (
    summary: string,
    description: string,
    amend: boolean,
    alsoPush: boolean
  ) => Promise<void>;
}

function getWorkingBadge(wf: WorkingFile): { code: string; cls: string; label: string } {
  if (wf.isConflict) return { code: 'U', cls: 'deleted', label: 'Merge Conflict' };
  const s = (wf.status || '').toUpperCase();
  if (s === 'UNTRACKED' || s === '?') {
    return { code: '?', cls: 'added', label: 'Untracked' };
  }
  if (s === 'A') return { code: 'A', cls: 'added', label: 'Added' };
  if (s === 'D') return { code: 'D', cls: 'deleted', label: 'Deleted' };
  if (s === 'R' || s === 'C') return { code: 'R', cls: 'renamed', label: 'Renamed' };
  return { code: 'M', cls: 'modified', label: 'Modified' };
}

function workingKeyOf(wf: WorkingFile): string {
  return `${wf.isConflict ? 'c' : wf.staged ? 's' : 'u'}:${wf.path}`;
}

const STATUS_BADGE_MAP: Record<
  ChangedFile['status'],
  { code: string; cls: string; label: string }
> = {
  added: { code: 'A', cls: 'added', label: 'Added' },
  deleted: { code: 'D', cls: 'deleted', label: 'Deleted' },
  renamed: { code: 'R', cls: 'renamed', label: 'Renamed' },
  modified: { code: 'M', cls: 'modified', label: 'Modified' },
};

function formatAuthorDate(iso?: string, fallbackRelative?: string): string {
  if (!iso) return fallbackRelative || '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallbackRelative || iso;
  const datePart = d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${datePart} • ${timePart}`;
}

function truncateHash(sha: string, head = 10, tail = 4): string {
  if (!sha || sha.length <= head + tail + 3) return sha;
  return `${sha.slice(0, head)}...${sha.slice(-tail)}`;
}

export const CommitInspectorPanel: React.FC<CommitInspectorPanelProps> = ({
  width,
  commit,
  commitDetails,
  commitDetailsLoading,
  commitDetailsError,
  commitInfoHeight,
  commitInfoCollapsed,
  onCommitInfoHeightChange,
  onCommitInfoCollapsedChange,
  allCommits,
  workingFiles,
  dirtyCount,
  isRealRepo,
  ahead,
  hasRemotes,
  draftSummary,
  draftDescription,
  onDraftSummaryChange,
  onDraftDescriptionChange,
  amendChecked,
  onAmendChange,
  commitPrefixRule,
  defaultCommitStyle = 'conventional',
  aiSourceBadge,
  onGenerateAi,
  onOpenAdvanceCommit,
  inspectorTab,
  onInspectorTabChange,
  onJumpToParent,
  onSelectBranch,
  onCreateBranchFromCommit,
  onCheckoutCommit,
  onCopy,
  onNotify,
  onOpenDiffViewer,
  onLoadFileDiff,
  onLoadWorkingDiff,
  onStageFiles,
  onUnstageFiles,
  onDiscardFile,
  onDiscardAllUnstaged,
  onRefreshStatus,
  onCheckIgnoredFiles,
  onResolveConflict,
  onOpenConflictResolver,
  onFileContextMenu,
  identityStatus,
  onSwitchLocalIdentity,
  onCreateCommit,
}) => {
  const [viewMode, setViewMode] = useState<'path' | 'tree'>('tree');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [viewAllFiles, setViewAllFiles] = useState(false);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [showAllRefs, setShowAllRefs] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Overflow menu state
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const menuPopoverRef = useRef<HTMLDivElement | null>(null);

  // Quick Diff preview state + cache
  const [quickDiffText, setQuickDiffText] = useState<string>('');
  const [quickDiffLoading, setQuickDiffLoading] = useState(false);
  const [quickDiffError, setQuickDiffError] = useState<string | null>(null);
  const diffCacheRef = useRef<Map<string, string>>(new Map());
  const quickDiffReqSeqRef = useRef(0);
  const loadFileDiffRef = useRef(onLoadFileDiff);
  loadFileDiffRef.current = onLoadFileDiff;
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  // Working tree UI state
  const [selectedWorkingKey, setSelectedWorkingKey] = useState<string | null>(null);
  const [workingDiffText, setWorkingDiffText] = useState<string>('');
  const [workingDiffLoading, setWorkingDiffLoading] = useState(false);
  const [workingDiffError, setWorkingDiffError] = useState<string | null>(null);
  const loadWorkingDiffRef = useRef(onLoadWorkingDiff);
  loadWorkingDiffRef.current = onLoadWorkingDiff;
  const loadedWorkingKeyRef = useRef<string | null>(null);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [ignoredModalOpen, setIgnoredModalOpen] = useState(false);
  const [ignoredFiles, setIgnoredFiles] = useState<string[]>([]);
  const [ignoredLoading, setIgnoredLoading] = useState(false);
  const [ignoredError, setIgnoredError] = useState<string | null>(null);

  const files = commit?.files ?? [];

  // Auto-configure details collapse & auto-selected Quick Diff file when commit changes
  useEffect(() => {
    setShowAllRefs(false);
    setMenuOpen(false);
    setCollapsedFolders({});
    if (!commit) {
      setSelectedFilePath(null);
      setQuickDiffText('');
      return;
    }
    setDetailsOpen(commit.files.length <= 10);
    if (commit.files.length > 0 && commit.files.length <= 5) {
      setSelectedFilePath(commit.files[0].path);
    } else {
      setSelectedFilePath(null);
      setQuickDiffText('');
      setQuickDiffError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commit?.sha]);

  // If files arrive asynchronously after selecting a commit, auto-select first file when <= 5 files
  useEffect(() => {
    if (!commit || selectedFilePath) return;
    if (commit.files.length > 0 && commit.files.length <= 5) {
      setSelectedFilePath(commit.files[0].path);
    }
    setDetailsOpen(commit.files.length <= 10);
  }, [commit, files.length, selectedFilePath]);

  // Load diff for the selected file inside Quick Diff Preview
  const selectedFile = useMemo(
    () => files.find((f) => f.path === selectedFilePath) ?? null,
    [files, selectedFilePath]
  );

  useEffect(() => {
    if (inspectorTab !== 'commit' || !commit || !selectedFile || commitInfoCollapsed) {
      return;
    }
    const cacheKey = `${commit.sha}:${selectedFile.path}`;
    const cached = diffCacheRef.current.get(cacheKey);
    if (cached !== undefined) {
      setQuickDiffText((prev) => (prev === cached ? prev : cached));
      setQuickDiffLoading(false);
      setQuickDiffError(null);
      return;
    }

    const reqId = ++quickDiffReqSeqRef.current;
    let cancelled = false;
    setQuickDiffLoading(true);
    setQuickDiffError(null);
    loadFileDiffRef
      .current(commit, selectedFile)
      .then((text) => {
        if (cancelled || quickDiffReqSeqRef.current !== reqId) return;
        diffCacheRef.current.set(cacheKey, text);
        setQuickDiffText(text);
        setQuickDiffLoading(false);
      })
      .catch((err) => {
        if (cancelled || quickDiffReqSeqRef.current !== reqId) return;
        setQuickDiffLoading(false);
        setQuickDiffError(err instanceof Error ? err.message : 'Failed to load diff');
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspectorTab, commit?.sha, selectedFile?.path, commitInfoCollapsed]);

  // Drag resize Quick Diff panel
  useEffect(() => {
    if (!draggingSplit) return;
    const onMove = (e: MouseEvent) => {
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const nextH = Math.min(540, Math.max(140, rect.bottom - e.clientY));
      onCommitInfoHeightChange(Math.round(nextH));
    };
    const onUp = () => setDraggingSplit(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingSplit, onCommitInfoHeightChange]);

  // Close overflow menu on outside click / Escape / resize
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuPopoverRef.current?.contains(target) ||
        menuBtnRef.current?.contains(target)
      ) {
        return;
      }
      setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const onClose = () => setMenuOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onClose);
    };
  }, [menuOpen]);

  const handleCopy = async (key: string, value: string, toastLabel: string) => {
    if (!value) return;
    await onCopy(value, toastLabel);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((cur) => (cur === key ? null : cur));
    }, 1400);
  };

  const openOverflowMenu = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    const rect = menuBtnRef.current?.getBoundingClientRect();
    if (rect) {
      const menuW = 216;
      const left = Math.min(window.innerWidth - menuW - 8, Math.max(8, rect.right - menuW));
      const top = Math.min(window.innerHeight - 200, rect.bottom + 6);
      setMenuPos({ top, left });
    }
    setMenuOpen(true);
  };

  const shaToShort = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of allCommits) map.set(c.sha, c.shortSha);
    return map;
  }, [allCommits]);

  const sortedFiles = useMemo(() => {
    const copy = [...files];
    copy.sort((a, b) => {
      const cmp = a.path.localeCompare(b.path);
      return sortOrder === 'asc' ? cmp : -cmp;
    });
    return viewAllFiles ? copy : copy.slice(0, 200);
  }, [files, sortOrder, viewAllFiles]);

  const treeNodes = useMemo(
    () => buildFileTree(sortedFiles, sortOrder, true),
    [sortedFiles, sortOrder]
  );

  const activeDetails =
    commit && commitDetails && commitDetails.sha === commit.sha ? commitDetails : null;

  const parsedSubject = useMemo(
    () => parseConventionalCommit(commit?.title ?? ''),
    [commit?.title]
  );

  const totalAdd =
    activeDetails?.totalAdditions ?? files.reduce((s, f) => s + f.additions, 0);
  const totalDel =
    activeDetails?.totalDeletions ?? files.reduce((s, f) => s + f.deletions, 0);
  const totalLines = totalAdd + totalDel;
  const addPct = totalLines > 0 ? Math.round((totalAdd / totalLines) * 100) : 50;

  const authorEmail = activeDetails?.email || commit?.authorEmail || '';
  const authoredAt = activeDetails?.authoredAt || commit?.authoredAt;
  const committerName = activeDetails?.committer || commit?.committerName || '';
  const committerEmail = activeDetails?.committerEmail || '';
  const committedAt = activeDetails?.committedAt || commit?.committedAt;
  const bodyText = (activeDetails?.body ?? commit?.body ?? '').trim();

  const sameCommitter = useMemo(() => {
    if (!commit || !committerName) return true;
    const sameName =
      committerName.trim().toLowerCase() === commit.authorName.trim().toLowerCase();
    const sameEmail =
      !committerEmail ||
      !authorEmail ||
      committerEmail.trim().toLowerCase() === authorEmail.trim().toLowerCase();
    const sameDate =
      !committedAt ||
      !authoredAt ||
      formatAuthorDate(committedAt) === formatAuthorDate(authoredAt);
    return sameName && sameEmail && sameDate;
  }, [commit, committerName, committerEmail, authorEmail, committedAt, authoredAt]);

  const refChips = useMemo(() => {
    if (!commit) return [] as Array<{ name: string; kind: 'branch' | 'tag' }>;
    if (activeDetails) {
      return [
        ...activeDetails.containingBranches.map((name) => ({ name, kind: 'branch' as const })),
        ...activeDetails.containingTags.map((name) => ({ name, kind: 'tag' as const })),
      ];
    }
    return commit.refs.map((r) => ({
      name: r.name,
      kind: r.type === 'tag' ? ('tag' as const) : ('branch' as const),
    }));
  }, [commit, activeDetails]);

  const visibleRefs = showAllRefs ? refChips : refChips.slice(0, 3);
  const hiddenRefsCount = Math.max(0, refChips.length - visibleRefs.length);

  const conflictFiles = useMemo(
    () => workingFiles.filter((f) => f.isConflict),
    [workingFiles]
  );
  const unstagedFiles = useMemo(
    () => workingFiles.filter((f) => !f.staged && !f.isConflict),
    [workingFiles]
  );
  const stagedFiles = useMemo(
    () => workingFiles.filter((f) => f.staged && !f.isConflict),
    [workingFiles]
  );
  const uniqueDirtyCount = useMemo(
    () =>
      typeof dirtyCount === 'number'
        ? dirtyCount
        : new Set(workingFiles.map((f) => f.path)).size,
    [dirtyCount, workingFiles]
  );

  const selectedWorkingFile = useMemo(
    () => workingFiles.find((f) => workingKeyOf(f) === selectedWorkingKey) ?? null,
    [workingFiles, selectedWorkingKey]
  );

  useEffect(() => {
    if (workingFiles.length === 0) {
      setSelectedWorkingKey(null);
      setWorkingDiffText('');
      setWorkingDiffError(null);
      return;
    }
    if (!selectedWorkingKey || !workingFiles.some((f) => workingKeyOf(f) === selectedWorkingKey)) {
      const preferred = conflictFiles[0] ?? unstagedFiles[0] ?? stagedFiles[0] ?? workingFiles[0];
      setSelectedWorkingKey(preferred ? workingKeyOf(preferred) : null);
    }
  }, [workingFiles, conflictFiles, unstagedFiles, stagedFiles, selectedWorkingKey]);

  const selectedWorkingSig = selectedWorkingFile
    ? `${workingKeyOf(selectedWorkingFile)}:${selectedWorkingFile.status}:${selectedWorkingFile.additions ?? 0}:${selectedWorkingFile.deletions ?? 0}`
    : '';

  useEffect(() => {
    if (inspectorTab !== 'wip' || !isRealRepo || !selectedWorkingFile || commitInfoCollapsed) {
      if (!selectedWorkingFile) loadedWorkingKeyRef.current = null;
      return;
    }
    const wfKey = workingKeyOf(selectedWorkingFile);
    const isSameSelection = loadedWorkingKeyRef.current === wfKey;
    let cancelled = false;
    if (!isSameSelection) {
      setWorkingDiffLoading(true);
      setWorkingDiffError(null);
    }
    loadWorkingDiffRef
      .current(selectedWorkingFile)
      .then((text) => {
        if (cancelled) return;
        loadedWorkingKeyRef.current = wfKey;
        setWorkingDiffText((prev) => (prev === text ? prev : text));
        setWorkingDiffError(null);
        setWorkingDiffLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setWorkingDiffLoading(false);
        setWorkingDiffError(err instanceof Error ? err.message : 'Failed to load diff');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspectorTab, isRealRepo, selectedWorkingSig, commitInfoCollapsed]);

  const unstagedTreeNodes = useMemo(
    () => buildFileTree(unstagedFiles, sortOrder, true),
    [unstagedFiles, sortOrder]
  );
  const stagedTreeNodes = useMemo(
    () => buildFileTree(stagedFiles, sortOrder, true),
    [stagedFiles, sortOrder]
  );

  const handleFileSelect = (file: ChangedFile) => {
    setSelectedFilePath(file.path);
    if (commitInfoCollapsed) {
      onCommitInfoCollapsedChange(false);
    }
  };

  const handleExpandFullDiff = async () => {
    if (!commit || !selectedFile) return;
    try {
      const diffText =
        quickDiffText || (await onLoadFileDiff(commit, selectedFile));
      onOpenDiffViewer({
        title: selectedFile.path,
        diffText,
        workingFileState: null,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load diff', true);
    }
  };

  const handleWorkingFileSelect = (wf: WorkingFile) => {
    setSelectedWorkingKey(workingKeyOf(wf));
    if (commitInfoCollapsed) {
      onCommitInfoCollapsedChange(false);
    }
  };

  const handleWorkingFileExpand = async (wf: WorkingFile) => {
    setSelectedWorkingKey(workingKeyOf(wf));
    try {
      const diffText = await onLoadWorkingDiff(wf);
      onOpenDiffViewer({
        title: wf.path,
        diffText,
        workingFileState: wf.staged ? 'staged' : 'unstaged',
        filePath: wf.path,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load diff', true);
    }
  };

  const handleCheckIgnoredClick = async () => {
    if (!onCheckIgnoredFiles) return;
    setIgnoredModalOpen(true);
    setIgnoredLoading(true);
    setIgnoredError(null);
    try {
      const list = await onCheckIgnoredFiles();
      setIgnoredFiles(list);
    } catch (err) {
      setIgnoredError(err instanceof Error ? err.message : 'Failed to inspect ignored files');
      setIgnoredFiles([]);
    } finally {
      setIgnoredLoading(false);
    }
  };

  const handleRefreshStatusClick = async () => {
    if (!onRefreshStatus || refreshingStatus) return;
    setRefreshingStatus(true);
    try {
      await onRefreshStatus();
    } finally {
      setRefreshingStatus(false);
    }
  };

  const renderWorkingFileRow = (
    wf: WorkingFile,
    displayName: string,
    paddingLeft: number,
    key: string
  ) => {
    const wfKey = workingKeyOf(wf);
    const isActive = selectedWorkingKey === wfKey;
    const badge = getWorkingBadge(wf);
    const labelWithOld = wf.oldPath ? `${displayName} ← ${wf.oldPath}` : displayName;

    return (
      <div
        key={key}
        className={`kl-insp-file-row kl-wip-file-row${isActive ? ' active' : ''}`}
        style={{ paddingLeft }}
        onClick={() => {
          handleWorkingFileSelect(wf);
          if (wf.isConflict && onOpenConflictResolver) {
            onOpenConflictResolver(wf.path);
          }
        }}
        onContextMenu={(e) => {
          if (onFileContextMenu) {
            e.preventDefault();
            e.stopPropagation();
            onFileContextMenu(e, wf.path);
          }
        }}
        onDoubleClick={() => void handleWorkingFileExpand(wf)}
        title={`${wf.oldPath ? `${wf.oldPath} -> ` : ''}${wf.path} (Click to preview, double-click for full diff)`}
      >
        <span className="kl-insp-file-left">
          <span className={`kl-status-badge ${badge.cls}`} title={badge.label}>
            {badge.code}
          </span>
          <span className="kl-insp-file-name">{labelWithOld}</span>
        </span>

        <span className="kl-insp-file-right">
          {wf.isBinary ? (
            <span className="kl-wip-binary-tag">bin</span>
          ) : (wf.additions ?? 0) > 0 || (wf.deletions ?? 0) > 0 ? (
            <span className="kl-insp-file-delta tabular-nums">
              {(wf.additions ?? 0) > 0 && (
                <span className="kl-delta-add">+{wf.additions}</span>
              )}
              {(wf.deletions ?? 0) > 0 && (
                <span className="kl-delta-del">-{wf.deletions}</span>
              )}
            </span>
          ) : null}

          <span className="kl-wip-row-actions">
            {wf.isConflict ? (
              <>
                {onOpenConflictResolver && (
                  <button
                    type="button"
                    className="kl-pop-mini-btn"
                    title="Open 3-Way Merge Resolver"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenConflictResolver(wf.path);
                    }}
                  >
                    <GitMerge size={11} color="#FB7185" />
                  </button>
                )}
                <button
                  type="button"
                  className="kl-pop-mini-btn"
                  title="Mark resolved & stage"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onResolveConflict?.(wf, 'stage');
                  }}
                >
                  <Check size={11} color="#4ADE80" />
                </button>
              </>
            ) : wf.staged ? (
              <button
                type="button"
                className="kl-pop-mini-btn"
                title="Unstage file"
                onClick={(e) => {
                  e.stopPropagation();
                  void onUnstageFiles?.([wf.path]);
                }}
              >
                <Minus size={11} />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="kl-pop-mini-btn"
                  title="Stage file"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onStageFiles?.([wf.path]);
                  }}
                >
                  <Plus size={11} color="#4ADE80" />
                </button>
                <button
                  type="button"
                  className="kl-pop-mini-btn danger"
                  title={
                    wf.status === 'untracked' || wf.status === '?'
                      ? 'Delete untracked file'
                      : 'Discard changes'
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    onDiscardFile?.(wf);
                  }}
                >
                  <RotateCcw size={11} />
                </button>
              </>
            )}
          </span>
        </span>
      </div>
    );
  };

  const renderWorkingTree = (
    nodes: FileTreeNode<WorkingFile>[],
    sectionPrefix: string,
    depth = 0
  ): React.ReactNode => {
    return nodes.map((node) => {
      if (node.type === 'folder') {
        const foldKey = `${sectionPrefix}:${node.path}`;
        const isCollapsed = collapsedFolders[foldKey] ?? false;
        return (
          <div key={`${sectionPrefix}:${node.id}`}>
            <button
              type="button"
              className="kl-insp-folder-row"
              style={{ paddingLeft: 12 + depth * 14 }}
              title={node.path}
              onClick={() =>
                setCollapsedFolders((prev) => ({ ...prev, [foldKey]: !isCollapsed }))
              }
            >
              {isCollapsed ? (
                <ChevronRight size={12} className="kl-insp-folder-chev" />
              ) : (
                <ChevronDown size={12} className="kl-insp-folder-chev" />
              )}
              {isCollapsed ? (
                <Folder size={13} className="kl-insp-folder-icon" />
              ) : (
                <FolderOpen size={13} className="kl-insp-folder-icon" />
              )}
              <span className="kl-insp-folder-name">{node.name}</span>
            </button>
            {!isCollapsed && renderWorkingTree(node.children, sectionPrefix, depth + 1)}
          </div>
        );
      }

      const wf = node.file!;
      return renderWorkingFileRow(wf, node.name, 16 + depth * 14, `${sectionPrefix}:${node.id}`);
    });
  };

  const renderFileRow = (
    file: ChangedFile,
    displayName: string,
    paddingLeft: number,
    key: string
  ) => {
    const isActive = selectedFilePath === file.path;
    const badge = STATUS_BADGE_MAP[file.status];

    return (
      <button
        key={key}
        type="button"
        className={`kl-insp-file-row${isActive ? ' active' : ''}`}
        style={{ paddingLeft }}
        onClick={() => handleFileSelect(file)}
        onContextMenu={(e) => {
          if (onFileContextMenu) {
            e.preventDefault();
            e.stopPropagation();
            onFileContextMenu(e, file.path, commit?.sha);
          }
        }}
        onDoubleClick={() => {
          setSelectedFilePath(file.path);
          void onLoadFileDiff(commit!, file)
            .then((diffText) =>
              onOpenDiffViewer({ title: file.path, diffText, workingFileState: null })
            )
            .catch((err) =>
              onNotify(err instanceof Error ? err.message : 'Failed to load diff', true)
            );
        }}
        title={`${file.path} (Click to preview, double-click for full diff)`}
      >
        <span className="kl-insp-file-left">
          <FileCode2 size={13} className="kl-insp-file-icon" />
          <span className="kl-insp-file-name">{displayName}</span>
        </span>
        <span className="kl-insp-file-right">
          {(file.additions > 0 || file.deletions > 0) && (
            <span className="kl-insp-file-delta tabular-nums">
              {file.additions > 0 && (
                <span className="kl-delta-add">+{file.additions}</span>
              )}
              {file.deletions > 0 && (
                <span className="kl-delta-del">-{file.deletions}</span>
              )}
            </span>
          )}
          <span className={`kl-status-badge ${badge.cls}`} title={badge.label}>
            {badge.code}
          </span>
        </span>
      </button>
    );
  };

  const renderTree = (nodes: FileTreeNode[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      if (node.type === 'folder') {
        const isCollapsed = collapsedFolders[node.path] ?? false;
        return (
          <div key={node.id}>
            <button
              type="button"
              className="kl-insp-folder-row"
              style={{ paddingLeft: 12 + depth * 14 }}
              title={node.path}
              onClick={() =>
                setCollapsedFolders((prev) => ({ ...prev, [node.path]: !isCollapsed }))
              }
            >
              {isCollapsed ? (
                <ChevronRight size={12} className="kl-insp-folder-chev" />
              ) : (
                <ChevronDown size={12} className="kl-insp-folder-chev" />
              )}
              {isCollapsed ? (
                <Folder size={13} className="kl-insp-folder-icon" />
              ) : (
                <FolderOpen size={13} className="kl-insp-folder-icon" />
              )}
              <span className="kl-insp-folder-name">{node.name}</span>
            </button>
            {!isCollapsed && renderTree(node.children, depth + 1)}
          </div>
        );
      }

      const file = node.file!;
      return renderFileRow(file, node.name, 16 + depth * 14, node.id);
    });
  };

  return (
    <aside className="kl-inspector" style={{ width }}>
      {/* A. Clean Sticky Header (40px) */}
      <div className="kl-inspector-header">
        <div className="kl-inspector-tabs">
          {isRealRepo ? (
            <>
              <button
                type="button"
                className={`kl-insp-tab${inspectorTab === 'wip' ? ' active' : ''}`}
                onClick={() => onInspectorTabChange('wip')}
              >
                <span>Working</span>
                <span
                  className={`kl-insp-tab-count tabular-nums${
                    conflictFiles.length > 0
                      ? ' conflict'
                      : uniqueDirtyCount > 0
                      ? ' dirty'
                      : ''
                  }`}
                >
                  {uniqueDirtyCount}
                </span>
              </button>
              <button
                type="button"
                className={`kl-insp-tab${inspectorTab === 'commit' ? ' active' : ''}`}
                onClick={() => onInspectorTabChange('commit')}
              >
                <span>Commit</span>
              </button>
            </>
          ) : (
            <div className="kl-insp-tab active" style={{ cursor: 'default' }}>
              <FileDiff size={13} color="var(--accent-text)" />
              <span>Commit</span>
            </div>
          )}
        </div>

        {inspectorTab === 'commit' && commit && (
          <div className="kl-inspector-hdr-actions">
            <button
              type="button"
              className="kl-sha-chip"
              title={`Copy SHA ${commit.sha}`}
              onClick={() => handleCopy('hdr-sha', commit.sha, `Copied SHA ${commit.shortSha}`)}
            >
              <span>{commit.shortSha}</span>
              {copiedKey === 'hdr-sha' ? (
                <Check size={11} color="#4ADE80" />
              ) : (
                <Copy size={11} color="#94A3B8" />
              )}
            </button>
            <button
              ref={menuBtnRef}
              type="button"
              className="kl-icon-btn"
              title="Commit actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={openOverflowMenu}
            >
              <MoreHorizontal size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Overflow Menu Portal */}
      {menuOpen &&
        commit &&
        createPortal(
          <div
            ref={menuPopoverRef}
            className="kl-insp-overflow-menu"
            role="menu"
            style={{ top: menuPos.top, left: menuPos.left }}
          >
            <button
              type="button"
              className="kl-insp-menu-item"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onCreateBranchFromCommit(commit);
              }}
            >
              <GitBranch size={13} />
              <span>Create branch here...</span>
            </button>
            <button
              type="button"
              className="kl-insp-menu-item"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onCheckoutCommit(commit);
              }}
            >
              <GitCommitHorizontal size={13} />
              <span>Checkout detached HEAD</span>
            </button>
            <div className="kl-insp-menu-div" />
            <button
              type="button"
              className="kl-insp-menu-item"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                void handleCopy(
                  'menu-gitshow',
                  `git show ${commit.shortSha}`,
                  'Copied git show command'
                );
              }}
            >
              <Terminal size={13} />
              <span>Copy git show command</span>
            </button>
            <button
              type="button"
              className="kl-insp-menu-item"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                const msg = bodyText ? `${commit.title}\n\n${bodyText}` : commit.title;
                void handleCopy('menu-msg', msg, 'Copied commit message');
              }}
            >
              <Copy size={13} />
              <span>Copy commit message</span>
            </button>
            <button
              type="button"
              className="kl-insp-menu-item"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                void handleCopy('menu-sha', commit.sha, 'Full SHA copied');
              }}
            >
              <Copy size={13} />
              <span>Copy full SHA</span>
            </button>
          </div>,
          document.body
        )}

      {/* Working Tab */}
      {inspectorTab === 'wip' && isRealRepo ? (
        <div ref={splitContainerRef} className="kl-commit-split">
          <div className="kl-commit-top-scroll">
            {/* View Mode + Refresh Bar */}
            <div className="kl-wip-top-bar">
              <div className="kl-insp-seg" role="group" aria-label="Working file view mode">
                <button
                  type="button"
                  className={`kl-insp-seg-btn${viewMode === 'path' ? ' active' : ''}`}
                  onClick={() => setViewMode('path')}
                  title="Flat path list"
                >
                  <List size={11} />
                  <span>Path</span>
                </button>
                <button
                  type="button"
                  className={`kl-insp-seg-btn${viewMode === 'tree' ? ' active' : ''}`}
                  onClick={() => setViewMode('tree')}
                  title="Compacted folder tree"
                >
                  <FolderTree size={11} />
                  <span>Tree</span>
                </button>
              </div>

              <div className="kl-wip-top-actions">
                <button
                  type="button"
                  className="kl-insp-ctrl-icon"
                  onClick={() => setSortOrder((s) => (s === 'asc' ? 'desc' : 'asc'))}
                  title={sortOrder === 'asc' ? 'Sort Z–A' : 'Sort A–Z'}
                >
                  <ArrowUpDown size={12} />
                </button>
                <button
                  type="button"
                  className="kl-insp-ctrl-icon"
                  onClick={() => void handleRefreshStatusClick()}
                  title="Refresh working directory status"
                >
                  <RefreshCw size={12} className={refreshingStatus ? 'kl-spin' : undefined} />
                </button>
                {onCheckIgnoredFiles && (
                  <button
                    type="button"
                    className="kl-insp-ctrl-icon"
                    onClick={() => void handleCheckIgnoredClick()}
                    title="Check ignored files (.gitignore)"
                  >
                    <EyeOff size={12} />
                  </button>
                )}
              </div>
            </div>

            {uniqueDirtyCount === 0 ? (
              <div className="kl-wip-clean-card">
                <div className="kl-wip-clean-icon">
                  <CheckCircle2 size={20} color="#4ADE80" />
                </div>
                <div className="kl-wip-clean-title">Working tree is clean</div>
                <div className="kl-wip-clean-sub">
                  No modified, staged, or untracked changes detected in this repository.
                </div>
                <div className="kl-wip-clean-btns">
                  <button
                    type="button"
                    className="kl-btn-secondary"
                    style={{ fontSize: 11.5, padding: '5px 10px' }}
                    onClick={() => void handleRefreshStatusClick()}
                    disabled={refreshingStatus}
                  >
                    {refreshingStatus ? (
                      <Loader2 size={12} className="kl-spin" />
                    ) : (
                      <RefreshCw size={12} />
                    )}
                    <span>Refresh Status</span>
                  </button>
                  {onCheckIgnoredFiles && (
                    <button
                      type="button"
                      className="kl-btn-secondary"
                      style={{ fontSize: 11.5, padding: '5px 10px' }}
                      onClick={() => void handleCheckIgnoredClick()}
                    >
                      <EyeOff size={12} />
                      <span>Check Ignored Files</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* Section 1: Merge Conflicts */}
                {conflictFiles.length > 0 && (
                  <div className="kl-wip-section">
                    <div className="kl-wip-section-hdr conflict">
                      <span className="kl-wip-section-title">
                        <AlertTriangle size={12} color="#F87171" />
                        <span>Conflicts</span>
                        <span className="kl-insp-files-badge conflict tabular-nums">
                          {conflictFiles.length}
                        </span>
                      </span>
                    </div>
                    <div className="kl-insp-files-list">
                      {conflictFiles.map((wf) =>
                        renderWorkingFileRow(wf, wf.path, 16, `c:${wf.path}`)
                      )}
                    </div>
                  </div>
                )}

                {/* Section 2: Unstaged Files */}
                <div className="kl-wip-section">
                  <div className="kl-wip-section-hdr">
                    <span className="kl-wip-section-title">
                      <span>Unstaged Files</span>
                      <span className="kl-insp-files-badge tabular-nums">
                        {unstagedFiles.length}
                      </span>
                    </span>
                    {unstagedFiles.length > 0 && (
                      <span className="kl-wip-section-actions">
                        <button
                          type="button"
                          className="kl-wip-hdr-btn"
                          onClick={() => void onStageFiles?.([])}
                          title="Stage all files (Ctrl+Shift+S)"
                        >
                          Stage All
                        </button>
                        {onDiscardAllUnstaged && (
                          <button
                            type="button"
                            className="kl-wip-hdr-btn danger"
                            onClick={onDiscardAllUnstaged}
                            title="Discard all unstaged changes"
                          >
                            Discard All
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="kl-insp-files-list">
                    {unstagedFiles.length === 0 ? (
                      <div className="kl-insp-files-empty">No unstaged changes</div>
                    ) : viewMode === 'tree' ? (
                      renderWorkingTree(unstagedTreeNodes, 'unstaged')
                    ) : (
                      unstagedFiles.map((wf) =>
                        renderWorkingFileRow(wf, wf.path, 16, `u:${wf.path}`)
                      )
                    )}
                  </div>
                </div>

                {/* Section 3: Staged Files */}
                <div className="kl-wip-section">
                  <div className="kl-wip-section-hdr">
                    <span className="kl-wip-section-title">
                      <span>Staged Files</span>
                      <span className="kl-insp-files-badge tabular-nums">
                        {stagedFiles.length}
                      </span>
                    </span>
                    {stagedFiles.length > 0 && (
                      <span className="kl-wip-section-actions">
                        <button
                          type="button"
                          className="kl-wip-hdr-btn"
                          onClick={() => void onUnstageFiles?.([])}
                          title="Unstage all staged files"
                        >
                          Unstage All
                        </button>
                      </span>
                    )}
                  </div>
                  <div className="kl-insp-files-list">
                    {stagedFiles.length === 0 ? (
                      <div className="kl-insp-files-empty">No staged files</div>
                    ) : viewMode === 'tree' ? (
                      renderWorkingTree(stagedTreeNodes, 'staged')
                    ) : (
                      stagedFiles.map((wf) =>
                        renderWorkingFileRow(wf, wf.path, 16, `s:${wf.path}`)
                      )
                    )}
                  </div>
                </div>
              </>
            )}

            <div style={{ padding: '10px 14px 14px' }}>
              <CommitTextbox
                stagedCount={stagedFiles.length}
                hasAnyWorkingChanges={uniqueDirtyCount > 0}
                lastCommitTitle={allCommits[0]?.title}
                lastCommitBody={allCommits[0]?.body}
                isAheadZeroAndHasRemote={ahead === 0 && hasRemotes}
                summary={draftSummary}
                description={draftDescription}
                onSummaryChange={onDraftSummaryChange}
                onDescriptionChange={onDraftDescriptionChange}
                amendChecked={amendChecked}
                onAmendChange={onAmendChange}
                commitPrefixRule={commitPrefixRule}
                defaultStyleMode={defaultCommitStyle}
                aiSourceBadge={aiSourceBadge}
                identityStatus={identityStatus}
                onSwitchLocalIdentity={onSwitchLocalIdentity}
                onGenerateAi={async (styleMode) => {
                  await onGenerateAi?.(styleMode);
                }}
                onOpenAdvanceCommit={() => onOpenAdvanceCommit?.()}
                onCommit={async (summary, desc, amend, alsoPush) => {
                  await onCreateCommit?.(summary, desc, amend, alsoPush);
                }}
              />
            </div>
          </div>

          {uniqueDirtyCount > 0 && (
            <>
              {!commitInfoCollapsed && (
                <div
                  className={`kl-h-resizer${draggingSplit ? ' dragging' : ''}`}
                  onMouseDown={() => setDraggingSplit(true)}
                  title="Drag to resize Quick Diff preview"
                />
              )}

              <QuickDiffPreview
                file={selectedWorkingFile}
                hasAnyFiles={workingFiles.length > 0}
                diffText={workingDiffText}
                loading={workingDiffLoading}
                error={workingDiffError}
                collapsed={commitInfoCollapsed}
                height={commitInfoHeight}
                onToggleCollapse={() => onCommitInfoCollapsedChange(!commitInfoCollapsed)}
                onExpandFullDiff={() => {
                  if (selectedWorkingFile) {
                    void handleWorkingFileExpand(selectedWorkingFile);
                  }
                }}
              />
            </>
          )}

          {ignoredModalOpen &&
            createPortal(
              <div
                className="kl-modal-backdrop"
                onClick={() => setIgnoredModalOpen(false)}
              >
                <div
                  className="kl-modal-card"
                  style={{ width: 480, maxWidth: '92vw' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="kl-modal-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <EyeOff size={15} color="var(--accent-text)" />
                      <h3 className="kl-modal-title">Ignored Files (.gitignore)</h3>
                    </div>
                    <button
                      type="button"
                      className="kl-icon-btn"
                      onClick={() => setIgnoredModalOpen(false)}
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <div className="kl-modal-body">
                    <p style={{ margin: 0, fontSize: 12, color: '#94A3B8' }}>
                      Files ignored by <code>.gitignore</code> or Git exclude rules are hidden
                      from Working Directory changes.
                    </p>
                    {ignoredLoading ? (
                      <div style={{ padding: 16, display: 'flex', gap: 8, color: '#94A3B8', fontSize: 12 }}>
                        <Loader2 size={14} className="kl-spin" />
                        <span>Scanning ignored paths...</span>
                      </div>
                    ) : ignoredError ? (
                      <div className="kl-error-banner">{ignoredError}</div>
                    ) : ignoredFiles.length === 0 ? (
                      <div style={{ padding: 14, color: '#64748B', fontSize: 12 }}>
                        No ignored untracked files detected in this repository.
                      </div>
                    ) : (
                      <div className="kl-ignored-list">
                        {ignoredFiles.map((item) => (
                          <div key={item} className="kl-ignored-row" title={item}>
                            {item}
                          </div>
                        ))}
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="kl-btn-secondary"
                        onClick={() => setIgnoredModalOpen(false)}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              </div>,
              document.body
            )}
        </div>
      ) : !commit ? (
        <div className="kl-inspector-scroll" style={{ color: '#64748B' }}>
          Select a commit to inspect details.
        </div>
      ) : (
        <div ref={splitContainerRef} className="kl-commit-split">
          {/* Upper Scrollable Commit Overview & Changed Files */}
          <div className="kl-commit-top-scroll">
            {/* B. Commit Hero Block */}
            <div className="kl-insp-hero">
              <div className="kl-insp-hero-eyebrow">
                {parsedSubject.isConventional ? (
                  <div className="kl-insp-cc-badges">
                    <span className={`kl-cc-pill ${parsedSubject.tone}`}>
                      {parsedSubject.type}
                      {parsedSubject.breaking ? '!' : ''}
                    </span>
                    {parsedSubject.scope && (
                      <span className="kl-cc-scope">{parsedSubject.scope}</span>
                    )}
                  </div>
                ) : (
                  <span className="kl-insp-commit-kind">Commit</span>
                )}
                <span className="kl-insp-reltime tabular-nums">
                  {commit.relativeTime}
                </span>
              </div>

              <h2 className="kl-inspector-title">
                {parsedSubject.summary || commit.title}
              </h2>

              {bodyText && <p className="kl-insp-body-text">{bodyText}</p>}
            </div>

            {/* C. Deduplicated, High-Contrast Author Row */}
            <div className="kl-insp-author-block">
              <div className="kl-insp-author-row">
                <div className="kl-insp-author-left">
                  <span
                    className="kl-insp-avatar"
                    style={{ background: softAvatarGradient(commit.authorName) }}
                  >
                    {commit.authorInitials}
                  </span>
                  <div className="kl-insp-author-meta">
                    <div className="kl-insp-author-name">{commit.authorName}</div>
                    <div className="kl-insp-author-sub tabular-nums">
                      <span>{formatAuthorDate(authoredAt, commit.relativeTime)}</span>
                      {authorEmail && (
                        <button
                          type="button"
                          className="kl-insp-email-chip"
                          title={`Copy ${authorEmail}`}
                          onClick={() =>
                            void handleCopy('author-email', authorEmail, 'Author email copied')
                          }
                        >
                          <span>&lt;{authorEmail}&gt;</span>
                          {copiedKey === 'author-email' ? (
                            <Check size={10} color="#4ADE80" />
                          ) : (
                            <Copy size={10} />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="kl-insp-parents">
                  {commit.parents.length === 0 ? (
                    <span className="kl-insp-root-chip" title="Initial root commit">
                      Root
                    </span>
                  ) : (
                    commit.parents.map((pSha) => (
                      <button
                        key={pSha}
                        type="button"
                        className="kl-parent-link"
                        title={`Jump to parent ${pSha}`}
                        onClick={() => onJumpToParent(pSha)}
                      >
                        ↑ {shaToShort.get(pSha) ?? pSha.slice(0, 7)}
                      </button>
                    ))
                  )}
                </div>
              </div>

              {!sameCommitter && (
                <div className="kl-insp-committer-line">
                  Committed by <span style={{ color: '#CBD5E1' }}>{committerName}</span>
                  {committedAt ? ` • ${formatAuthorDate(committedAt)}` : ''}
                </div>
              )}
            </div>

            {/* D. Quiet Structured Commit Details Strip */}
            <div className="kl-insp-details-band">
              <button
                type="button"
                className="kl-insp-details-toggle"
                onClick={() => setDetailsOpen((o) => !o)}
                aria-expanded={detailsOpen}
              >
                <span className="kl-insp-details-toggle-left">
                  {detailsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  <span>Commit details</span>
                </span>
                {!detailsOpen && (
                  <span className="kl-insp-details-summary tabular-nums">
                    <span>{commit.shortSha}</span>
                    <span>•</span>
                    <span className="kl-delta-add">+{totalAdd}</span>
                    <span className="kl-delta-del">-{totalDel}</span>
                    {refChips.length > 0 && (
                      <>
                        <span>•</span>
                        <span>{refChips.length} refs</span>
                      </>
                    )}
                  </span>
                )}
              </button>

              {detailsOpen && (
                <div className="kl-insp-kv-grid">
                  <div className="kl-insp-kv-key">SHA</div>
                  <div className="kl-insp-kv-val kl-insp-hover-row">
                    <span className="kl-insp-mono-hash" title={commit.sha}>
                      {truncateHash(commit.sha)}
                    </span>
                    <button
                      type="button"
                      className="kl-insp-hover-copy"
                      title="Copy full SHA"
                      onClick={() => void handleCopy('full-sha', commit.sha, 'Full SHA copied')}
                    >
                      {copiedKey === 'full-sha' ? (
                        <Check size={11} color="#4ADE80" />
                      ) : (
                        <Copy size={11} />
                      )}
                    </button>
                  </div>

                  <div className="kl-insp-kv-key">Tree</div>
                  <div className="kl-insp-kv-val kl-insp-hover-row">
                    {commitDetailsLoading && !activeDetails ? (
                      <div className="kl-skeleton-line" style={{ width: 110, height: 11 }} />
                    ) : activeDetails?.treeSha ? (
                      <>
                        <span className="kl-insp-mono-hash" title={activeDetails.treeSha}>
                          {truncateHash(activeDetails.treeSha)}
                        </span>
                        <button
                          type="button"
                          className="kl-insp-hover-copy"
                          title="Copy Tree SHA"
                          onClick={() =>
                            void handleCopy(
                              'tree-sha',
                              activeDetails.treeSha,
                              'Tree SHA copied'
                            )
                          }
                        >
                          {copiedKey === 'tree-sha' ? (
                            <Check size={11} color="#4ADE80" />
                          ) : (
                            <Copy size={11} />
                          )}
                        </button>
                      </>
                    ) : (
                      <span style={{ color: '#64748B' }}>—</span>
                    )}
                  </div>

                  {refChips.length > 0 && (
                    <>
                      <div className="kl-insp-kv-key">Refs</div>
                      <div className="kl-insp-kv-val">
                        <div className="kl-insp-ref-list">
                          {visibleRefs.map((ref) =>
                            ref.kind === 'branch' ? (
                              <button
                                key={`b-${ref.name}`}
                                type="button"
                                className="kl-insp-ref-pill branch"
                                title={`Jump to ${ref.name}`}
                                onClick={() => onSelectBranch(ref.name)}
                              >
                                <GitBranch size={10} />
                                <span>{ref.name}</span>
                              </button>
                            ) : (
                              <span key={`t-${ref.name}`} className="kl-insp-ref-pill tag">
                                <Tag size={10} />
                                <span>{ref.name}</span>
                              </span>
                            )
                          )}
                          {hiddenRefsCount > 0 && (
                            <button
                              type="button"
                              className="kl-insp-ref-pill more"
                              onClick={() => setShowAllRefs(true)}
                            >
                              +{hiddenRefsCount}
                            </button>
                          )}
                          {showAllRefs && refChips.length > 3 && (
                            <button
                              type="button"
                              className="kl-insp-ref-pill more"
                              onClick={() => setShowAllRefs(false)}
                            >
                              less
                            </button>
                          )}
                        </div>
                      </div>
                    </>
                  )}

                  <div className="kl-insp-kv-key">Changes</div>
                  <div className="kl-insp-kv-val">
                    <div className="kl-insp-changes-row tabular-nums">
                      <span>
                        {files.length} {files.length === 1 ? 'file' : 'files'}
                      </span>
                      <span className="kl-delta-add">+{totalAdd}</span>
                      <span className="kl-delta-del">-{totalDel}</span>
                      <span className="kl-insp-diffbar" aria-hidden="true">
                        <span
                          className="kl-insp-diffbar-add"
                          style={{ width: `${totalLines > 0 ? addPct : 0}%` }}
                        />
                        <span
                          className="kl-insp-diffbar-del"
                          style={{ width: `${totalLines > 0 ? 100 - addPct : 0}%` }}
                        />
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {commitDetailsError && (
                <div className="kl-insp-details-err">
                  <AlertCircle size={12} />
                  <span>{commitDetailsError}</span>
                </div>
              )}
            </div>

            {/* E. Upgraded Changed Files Section */}
            <div className="kl-insp-files-section">
              <div className="kl-insp-files-hdr">
                <div className="kl-insp-files-title">
                  <span>Changed files</span>
                  <span className="kl-insp-files-badge tabular-nums">{files.length}</span>
                </div>

                <div className="kl-insp-files-controls">
                  <div className="kl-insp-seg" role="group" aria-label="File view mode">
                    <button
                      type="button"
                      className={`kl-insp-seg-btn${viewMode === 'path' ? ' active' : ''}`}
                      onClick={() => setViewMode('path')}
                      title="Flat path list"
                    >
                      <List size={11} />
                      <span>Path</span>
                    </button>
                    <button
                      type="button"
                      className={`kl-insp-seg-btn${viewMode === 'tree' ? ' active' : ''}`}
                      onClick={() => setViewMode('tree')}
                      title="Compacted folder tree"
                    >
                      <FolderTree size={11} />
                      <span>Tree</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    className="kl-insp-ctrl-icon"
                    onClick={() => setSortOrder((s) => (s === 'asc' ? 'desc' : 'asc'))}
                    title={sortOrder === 'asc' ? 'Sort Z–A' : 'Sort A–Z'}
                  >
                    <ArrowUpDown size={12} />
                  </button>

                  <button
                    type="button"
                    className={`kl-insp-all-pill${viewAllFiles ? ' active' : ''}`}
                    onClick={() => setViewAllFiles((v) => !v)}
                    title="Show all changed files (over 200)"
                  >
                    All
                  </button>
                </div>
              </div>

              <div className="kl-insp-files-list">
                {sortedFiles.length === 0 ? (
                  <div className="kl-insp-files-empty">No changed files recorded.</div>
                ) : viewMode === 'tree' ? (
                  renderTree(treeNodes)
                ) : (
                  sortedFiles.map((file) =>
                    renderFileRow(file, file.path, 16, `path:${file.path}`)
                  )
                )}
              </div>
            </div>
          </div>

          {/* Horizontal Draggable Resize Handle */}
          {!commitInfoCollapsed && (
            <div
              className={`kl-h-resizer${draggingSplit ? ' dragging' : ''}`}
              onMouseDown={() => setDraggingSplit(true)}
              title="Drag to resize Quick Diff preview"
            />
          )}

          {/* F. Purposeful Lower Area — Inline Quick Diff Preview */}
          <QuickDiffPreview
            file={selectedFile}
            hasAnyFiles={files.length > 0}
            diffText={quickDiffText}
            loading={quickDiffLoading}
            error={quickDiffError}
            collapsed={commitInfoCollapsed}
            height={commitInfoHeight}
            onToggleCollapse={() => onCommitInfoCollapsedChange(!commitInfoCollapsed)}
            onExpandFullDiff={() => void handleExpandFullDiff()}
          />
        </div>
      )}
    </aside>
  );
};
