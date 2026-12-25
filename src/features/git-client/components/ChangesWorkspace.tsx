import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  EyeOff,
  FileDiff,
  Folder,
  FolderOpen,
  FolderTree,
  GitMerge,
  List,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import type { CommitPrefixRule } from '../../../services/platformAdapter';
import type { CommitItem, WorkingFile } from '../types';
import { buildFileTree, type FileTreeNode } from '../utils/buildFileTree';
import type { CommitStyleMode } from '../../../skills/commitSkill';
import { CommitTextbox } from './CommitTextbox';
import { DiffViewer } from './DiffViewer';

interface ChangesWorkspaceProps {
  leftWidth: number;
  onLeftWidthChange: (w: number) => void;
  workingFiles: WorkingFile[];
  dirtyCount?: number;
  allCommits: CommitItem[];
  isRealRepo: boolean;
  ahead: number;
  hasRemotes: boolean;
  draftSummary: string;
  draftDescription: string;
  onDraftSummaryChange: (val: string) => void;
  onDraftDescriptionChange: (val: string) => void;
  amendChecked: boolean;
  onAmendChange: (checked: boolean) => void;
  commitPrefixRule?: CommitPrefixRule | null;
  defaultCommitStyle?: CommitStyleMode;
  aiSourceBadge?: string | null;
  onGenerateAi?: (styleMode: CommitStyleMode) => Promise<void>;
  onOpenAdvanceCommit?: () => void;
  diffMode: 'unified' | 'split';
  onDiffModeChange: (mode: 'unified' | 'split') => void;
  onOpenDiffViewer: (opts: {
    title: string;
    diffText: string;
    workingFileState?: 'unstaged' | 'staged' | null;
    filePath?: string;
  }) => void;
  onLoadWorkingDiff: (file: WorkingFile) => Promise<string>;
  onHunkAction?: (
    filePath: string,
    workingFileState: 'unstaged' | 'staged',
    patchText: string,
    action: 'stage' | 'unstage' | 'discard'
  ) => Promise<string | void>;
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
  onNotify: (msg: string, isError?: boolean) => void;
}

function getWorkingBadge(wf: WorkingFile): { code: string; cls: string; label: string } {
  if (wf.isConflict) return { code: 'U', cls: 'deleted', label: 'Merge Conflict' };
  const s = (wf.status || '').toUpperCase();
  if (s === 'UNTRACKED' || s === '?') return { code: '?', cls: 'added', label: 'Untracked' };
  if (s === 'A') return { code: 'A', cls: 'added', label: 'Added' };
  if (s === 'D') return { code: 'D', cls: 'deleted', label: 'Deleted' };
  if (s === 'R' || s === 'C') return { code: 'R', cls: 'renamed', label: 'Renamed' };
  return { code: 'M', cls: 'modified', label: 'Modified' };
}

function workingKeyOf(wf: WorkingFile): string {
  return `${wf.isConflict ? 'c' : wf.staged ? 's' : 'u'}:${wf.path}`;
}

export const ChangesWorkspace: React.FC<ChangesWorkspaceProps> = ({
  leftWidth,
  onLeftWidthChange,
  workingFiles,
  dirtyCount,
  allCommits,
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
  defaultCommitStyle,
  aiSourceBadge,
  onGenerateAi,
  onOpenAdvanceCommit,
  diffMode,
  onDiffModeChange,
  onOpenDiffViewer,
  onLoadWorkingDiff,
  onHunkAction,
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
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'path' | 'tree'>('tree');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [selectedWorkingKey, setSelectedWorkingKey] = useState<string | null>(null);
  const [diffText, setDiffText] = useState('');
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  const loadWorkingDiffRef = useRef(onLoadWorkingDiff);
  loadWorkingDiffRef.current = onLoadWorkingDiff;
  const loadedWorkingKeyRef = useRef<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [ignoredOpen, setIgnoredOpen] = useState(false);
  const [ignoredLoading, setIgnoredLoading] = useState(false);
  const [ignoredFiles, setIgnoredFiles] = useState<string[]>([]);
  const [ignoredError, setIgnoredError] = useState<string | null>(null);

  // Responsive default for Changes view: Split on >= 1200px wide windows
  const [wideSplitPref, setWideSplitPref] = useState<'unified' | 'split'>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1200 ? 'split' : diffMode
  );

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 1200 && wideSplitPref === 'split') {
        setWideSplitPref('unified');
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [wideSplitPref]);

  useEffect(() => {
    if (!draggingSplit) return;
    const onMove = (e: MouseEvent) => {
      const next = Math.max(280, Math.min(540, e.clientX - 48));
      onLeftWidthChange(next);
    };
    const onUp = () => setDraggingSplit(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingSplit, onLeftWidthChange]);

  const sortList = (arr: WorkingFile[]) => {
    const copy = [...arr];
    copy.sort((a, b) => {
      const cmp = a.path.localeCompare(b.path);
      return sortOrder === 'asc' ? cmp : -cmp;
    });
    return copy;
  };

  const conflictFiles = useMemo(
    () => sortList(workingFiles.filter((f) => f.isConflict)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workingFiles, sortOrder]
  );
  const unstagedFiles = useMemo(
    () => sortList(workingFiles.filter((f) => !f.staged && !f.isConflict)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workingFiles, sortOrder]
  );
  const stagedFiles = useMemo(
    () => sortList(workingFiles.filter((f) => f.staged && !f.isConflict)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workingFiles, sortOrder]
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
      setDiffText('');
      setDiffError(null);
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
    if (!isRealRepo || !selectedWorkingFile) {
      loadedWorkingKeyRef.current = null;
      return;
    }
    const wfKey = workingKeyOf(selectedWorkingFile);
    const isSameSelection = loadedWorkingKeyRef.current === wfKey;
    let cancelled = false;
    if (!isSameSelection) {
      setDiffLoading(true);
      setDiffError(null);
    }
    loadWorkingDiffRef
      .current(selectedWorkingFile)
      .then((txt) => {
        if (cancelled) return;
        loadedWorkingKeyRef.current = wfKey;
        setDiffText((prev) => (prev === txt ? prev : txt));
        setDiffError(null);
        setDiffLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setDiffLoading(false);
        setDiffError(err instanceof Error ? err.message : 'Failed to load diff');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRealRepo, selectedWorkingSig]);

  const unstagedTreeNodes = useMemo(
    () => buildFileTree(unstagedFiles, sortOrder, true),
    [unstagedFiles, sortOrder]
  );
  const stagedTreeNodes = useMemo(
    () => buildFileTree(stagedFiles, sortOrder, true),
    [stagedFiles, sortOrder]
  );

  const handleRefresh = async () => {
    if (!onRefreshStatus || refreshing) return;
    setRefreshing(true);
    try {
      await onRefreshStatus();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCheckIgnored = async () => {
    if (!onCheckIgnoredFiles) return;
    setIgnoredOpen(true);
    setIgnoredLoading(true);
    setIgnoredError(null);
    try {
      const list = await onCheckIgnoredFiles();
      setIgnoredFiles(list);
    } catch (err) {
      setIgnoredError(err instanceof Error ? err.message : 'Failed to check ignored files');
      setIgnoredFiles([]);
    } finally {
      setIgnoredLoading(false);
    }
  };

  const renderWorkingRow = (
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
          setSelectedWorkingKey(wfKey);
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
        onDoubleClick={() => {
          void onLoadWorkingDiff(wf)
            .then((txt) =>
              onOpenDiffViewer({
                title: wf.path,
                diffText: txt,
                workingFileState: wf.staged ? 'staged' : 'unstaged',
                filePath: wf.path,
              })
            )
            .catch((err) => onNotify(err instanceof Error ? err.message : 'Diff error', true));
        }}
        title={`${wf.oldPath ? `${wf.oldPath} -> ` : ''}${wf.path}`}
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
              {(wf.additions ?? 0) > 0 && <span className="kl-delta-add">+{wf.additions}</span>}
              {(wf.deletions ?? 0) > 0 && <span className="kl-delta-del">-{wf.deletions}</span>}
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
  ): React.ReactNode =>
    nodes.map((node) => {
      if (node.type === 'folder') {
        const foldKey = `${sectionPrefix}:${node.path}`;
        const isFolded = collapsedFolders[foldKey] ?? false;
        return (
          <div key={`${sectionPrefix}:${node.id}`}>
            <button
              type="button"
              className="kl-insp-folder-row"
              style={{ paddingLeft: 12 + depth * 14 }}
              title={node.path}
              onClick={() =>
                setCollapsedFolders((prev) => ({ ...prev, [foldKey]: !isFolded }))
              }
            >
              {isFolded ? (
                <ChevronRight size={12} className="kl-insp-folder-chev" />
              ) : (
                <ChevronDown size={12} className="kl-insp-folder-chev" />
              )}
              {isFolded ? (
                <Folder size={13} className="kl-insp-folder-icon" />
              ) : (
                <FolderOpen size={13} className="kl-insp-folder-icon" />
              )}
              <span className="kl-insp-folder-name">{node.name}</span>
            </button>
            {!isFolded && renderWorkingTree(node.children, sectionPrefix, depth + 1)}
          </div>
        );
      }
      const wf = node.file!;
      return renderWorkingRow(wf, node.name, 16 + depth * 14, `${sectionPrefix}:${node.id}`);
    });

  if (!isRealRepo) {
    return (
      <div className="kl-changes-empty-full">
        <FileDiff size={28} color="var(--accent-text)" />
        <div style={{ fontSize: 15, fontWeight: 600 }}>Demo Repository Read-Only</div>
        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
          Open a local Git repository to stage files, inspect diffs, and commit changes.
        </div>
      </div>
    );
  }

  return (
    <div className="kl-changes-workspace">
      {/* Left Column: Working Files + Sticky Commit Box */}
      <aside className="kl-changes-left" style={{ width: leftWidth }}>
        <div className="kl-changes-hdr">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="kl-changes-title">Working Changes</span>
            <span className="kl-insp-files-badge tabular-nums">{uniqueDirtyCount}</span>
          </div>

          <div className="kl-wip-top-actions">
            <div className="kl-insp-seg">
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
              title="Toggle sort"
            >
              <ArrowUpDown size={12} />
            </button>
            <button
              type="button"
              className="kl-insp-ctrl-icon"
              onClick={() => void handleRefresh()}
              title="Refresh working status"
            >
              <RefreshCw size={12} className={refreshing ? 'kl-spin' : undefined} />
            </button>
            {onCheckIgnoredFiles && (
              <button
                type="button"
                className="kl-insp-ctrl-icon"
                onClick={() => void handleCheckIgnored()}
                title="Check ignored files (.gitignore)"
              >
                <EyeOff size={12} />
              </button>
            )}
          </div>
        </div>

        <div className="kl-changes-files-scroll">
          {uniqueDirtyCount === 0 ? (
            <div className="kl-wip-clean-card" style={{ margin: 14 }}>
              <div className="kl-wip-clean-icon">
                <CheckCircle2 size={20} color="#4ADE80" />
              </div>
              <div className="kl-wip-clean-title">Working tree is clean</div>
              <div className="kl-wip-clean-sub">
                No modified, staged, or untracked files in this repository.
              </div>
              <div className="kl-wip-clean-btns">
                <button
                  type="button"
                  className="kl-btn-secondary"
                  style={{ fontSize: 11.5, padding: '5px 10px' }}
                  onClick={() => void handleRefresh()}
                >
                  <RefreshCw size={12} />
                  <span>Refresh Status</span>
                </button>
                {onCheckIgnoredFiles && (
                  <button
                    type="button"
                    className="kl-btn-secondary"
                    style={{ fontSize: 11.5, padding: '5px 10px' }}
                    onClick={() => void handleCheckIgnored()}
                  >
                    <EyeOff size={12} />
                    <span>Check Ignored Files</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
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
                      renderWorkingRow(wf, wf.path, 14, `c:${wf.path}`)
                    )}
                  </div>
                </div>
              )}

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
                        title="Stage all changes (Ctrl+Shift+S)"
                      >
                        Stage All
                      </button>
                      {onDiscardAllUnstaged && (
                        <button
                          type="button"
                          className="kl-wip-hdr-btn danger"
                          onClick={onDiscardAllUnstaged}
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
                      renderWorkingRow(wf, wf.path, 14, `u:${wf.path}`)
                    )
                  )}
                </div>
              </div>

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
                      renderWorkingRow(wf, wf.path, 14, `s:${wf.path}`)
                    )
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Sticky Bottom Unified Commit Textbox */}
        <div className="kl-changes-commit-dock">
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
      </aside>

      <div
        className={`kl-resizer${draggingSplit ? ' dragging' : ''}`}
        onMouseDown={() => setDraggingSplit(true)}
        title="Drag to resize working files panel"
      />

      {/* Right Column: Spacious Full-Height Diff Viewer */}
      <section className="kl-changes-right">
        {selectedWorkingFile ? (
          <DiffViewer
            inline
            title={`${selectedWorkingFile.path}${
              selectedWorkingFile.staged ? ' (staged)' : ' (unstaged)'
            }`}
            diffText={diffText}
            loading={diffLoading}
            error={diffError}
            additions={selectedWorkingFile.additions}
            deletions={selectedWorkingFile.deletions}
            mode={wideSplitPref}
            onModeChange={(m) => {
              setWideSplitPref(m);
              onDiffModeChange(m);
            }}
            workingFileState={
              selectedWorkingFile.isConflict
                ? null
                : selectedWorkingFile.staged
                ? 'staged'
                : 'unstaged'
            }
            onHunkAction={
              onHunkAction && !selectedWorkingFile.isConflict
                ? async (patch, action) => {
                    const wfState = selectedWorkingFile.staged ? 'staged' : 'unstaged';
                    const updated = await onHunkAction(
                      selectedWorkingFile.path,
                      wfState,
                      patch,
                      action
                    );
                    if (typeof updated === 'string') setDiffText(updated);
                  }
                : undefined
            }
            onExpand={() =>
              onOpenDiffViewer({
                title: selectedWorkingFile.path,
                diffText,
                workingFileState: selectedWorkingFile.staged ? 'staged' : 'unstaged',
                filePath: selectedWorkingFile.path,
              })
            }
          />
        ) : (
          <div className="kl-changes-empty-full">
            <FileDiff size={26} color="var(--text-muted)" />
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
              {uniqueDirtyCount === 0 ? 'Working tree is clean' : 'Select a file to inspect changes'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              {uniqueDirtyCount === 0
                ? 'Edit files in your editor or switch back to History to browse commits.'
                : 'Click any modified, staged, or untracked file on the left to review its diff.'}
            </div>
          </div>
        )}
      </section>

      {ignoredOpen &&
        createPortal(
          <div className="kl-modal-backdrop" onClick={() => setIgnoredOpen(false)}>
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
                  onClick={() => setIgnoredOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>
              <div className="kl-modal-body">
                {ignoredLoading ? (
                  <div style={{ padding: 16, display: 'flex', gap: 8, color: 'var(--text-secondary)', fontSize: 12 }}>
                    <Loader2 size={14} className="kl-spin" />
                    <span>Scanning ignored paths...</span>
                  </div>
                ) : ignoredError ? (
                  <div className="kl-error-banner">{ignoredError}</div>
                ) : ignoredFiles.length === 0 ? (
                  <div style={{ padding: 14, color: 'var(--text-muted)', fontSize: 12 }}>
                    No ignored untracked files detected.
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
                    onClick={() => setIgnoredOpen(false)}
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
  );
};
