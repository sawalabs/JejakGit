import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  Folder,
  FolderOpen,
  FolderTree,
  GitBranch,
  GitCommitHorizontal,
  List,
  MoreHorizontal,
  Tag,
  Terminal,
} from 'lucide-react';
import type { ChangedFile, CommitDetails, CommitItem } from '../types';
import {
  buildFileTree,
  softAvatarGradient,
  type FileTreeNode,
} from '../utils/buildFileTree';
import { parseConventionalCommit } from '../utils/commitSubject';
import { DiffViewer } from './DiffViewer';

interface BottomCommitInspectorProps {
  height: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  commit: CommitItem | null;
  commitDetails: CommitDetails | null;
  commitDetailsLoading: boolean;
  allCommits: CommitItem[];
  diffMode: 'unified' | 'split';
  onDiffModeChange: (mode: 'unified' | 'split') => void;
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
  onFileContextMenu?: (e: React.MouseEvent, filePath: string, rev?: string) => void;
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

export const BottomCommitInspector: React.FC<BottomCommitInspectorProps> = ({
  height,
  collapsed,
  onToggleCollapse,
  commit,
  commitDetails,
  commitDetailsLoading,
  allCommits,
  diffMode,
  onDiffModeChange,
  onJumpToParent,
  onSelectBranch,
  onCreateBranchFromCommit,
  onCheckoutCommit,
  onCopy,
  onNotify,
  onOpenDiffViewer,
  onLoadFileDiff,
  onFileContextMenu,
}) => {
  const [viewMode, setViewMode] = useState<'path' | 'tree'>('tree');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [diffText, setDiffText] = useState('');
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const menuPopRef = useRef<HTMLDivElement | null>(null);
  const diffCacheRef = useRef<Map<string, string>>(new Map());
  const diffReqSeqRef = useRef(0);
  const loadFileDiffRef = useRef(onLoadFileDiff);
  loadFileDiffRef.current = onLoadFileDiff;

  const activeDetails =
    commitDetails && commit && commitDetails.sha === commit.sha ? commitDetails : null;
  const files = useMemo(
    () => activeDetails?.files ?? commit?.files ?? [],
    [activeDetails, commit]
  );

  const sortedFiles = useMemo(() => {
    const copy = [...files];
    copy.sort((a, b) => {
      const cmp = a.path.localeCompare(b.path);
      return sortOrder === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [files, sortOrder]);

  const treeNodes = useMemo(
    () => buildFileTree(sortedFiles, sortOrder, true),
    [sortedFiles, sortOrder]
  );

  // Auto-select first changed file when commit switches
  useEffect(() => {
    setCollapsedFolders({});
    if (sortedFiles.length === 0) {
      setSelectedFilePath(null);
      setDiffText('');
      setDiffError(null);
      return;
    }
    setSelectedFilePath((prev) =>
      prev && sortedFiles.some((f) => f.path === prev) ? prev : sortedFiles[0].path
    );
  }, [commit?.sha, sortedFiles]);

  const selectedFile = useMemo(
    () => sortedFiles.find((f) => f.path === selectedFilePath) ?? sortedFiles[0] ?? null,
    [sortedFiles, selectedFilePath]
  );

  useEffect(() => {
    if (!commit || !selectedFile || collapsed) return;
    const cacheKey = `${commit.sha}:${selectedFile.path}`;
    const cached = diffCacheRef.current.get(cacheKey);
    if (cached !== undefined) {
      setDiffText((prev) => (prev === cached ? prev : cached));
      setDiffLoading(false);
      setDiffError(null);
      return;
    }

    const reqId = ++diffReqSeqRef.current;
    let cancelled = false;
    setDiffLoading(true);
    setDiffError(null);
    loadFileDiffRef
      .current(commit, selectedFile)
      .then((text) => {
        if (cancelled || diffReqSeqRef.current !== reqId) return;
        diffCacheRef.current.set(cacheKey, text);
        setDiffText(text);
        setDiffLoading(false);
      })
      .catch((err) => {
        if (cancelled || diffReqSeqRef.current !== reqId) return;
        setDiffLoading(false);
        setDiffError(err instanceof Error ? err.message : 'Failed to load diff');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commit?.sha, selectedFile?.path, collapsed]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (menuPopRef.current?.contains(t) || menuBtnRef.current?.contains(t)) return;
      setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const shaToShort = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of allCommits) m.set(c.sha, c.shortSha);
    return m;
  }, [allCommits]);

  const parsedSubject = useMemo(
    () => parseConventionalCommit(commit?.title || ''),
    [commit?.title]
  );

  const handleCopy = async (key: string, text: string, label: string) => {
    await onCopy(text, label);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1400);
  };

  const openMenu = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    const rect = menuBtnRef.current?.getBoundingClientRect();
    if (rect) {
      setMenuPos({
        top: Math.max(8, rect.top - 165),
        left: Math.min(window.innerWidth - 210, Math.max(8, rect.right - 196)),
      });
    }
    setMenuOpen(true);
  };

  const bodyText = activeDetails?.body ?? commit?.body ?? '';
  const authorEmail = activeDetails?.email ?? commit?.authorEmail ?? '';
  const authoredAt = activeDetails?.authoredAt ?? commit?.authoredAt;
  const totalAdd =
    activeDetails?.totalAdditions ??
    files.reduce((sum, f) => sum + (f.additions || 0), 0);
  const totalDel =
    activeDetails?.totalDeletions ??
    files.reduce((sum, f) => sum + (f.deletions || 0), 0);

  const refChips = useMemo(() => {
    const items: Array<{ kind: 'branch' | 'tag'; name: string }> = [];
    const seen = new Set<string>();
    const addBranch = (n: string) => {
      if (!n || seen.has(`b:${n}`)) return;
      seen.add(`b:${n}`);
      items.push({ kind: 'branch', name: n });
    };
    const addTag = (n: string) => {
      if (!n || seen.has(`t:${n}`)) return;
      seen.add(`t:${n}`);
      items.push({ kind: 'tag', name: n });
    };
    for (const r of commit?.refs || []) {
      if (r.type === 'tag') addTag(r.name);
      else addBranch(r.name);
    }
    for (const b of activeDetails?.containingBranches || []) addBranch(b);
    for (const t of activeDetails?.containingTags || []) addTag(t);
    return items;
  }, [commit?.refs, activeDetails?.containingBranches, activeDetails?.containingTags]);

  const renderFileRow = (
    file: ChangedFile,
    displayName: string,
    paddingLeft: number,
    key: string
  ) => {
    const isActive = selectedFile?.path === file.path;
    const badge = STATUS_BADGE_MAP[file.status];
    return (
      <button
        key={key}
        type="button"
        className={`kl-insp-file-row${isActive ? ' active' : ''}`}
        style={{ paddingLeft }}
        onClick={() => setSelectedFilePath(file.path)}
        onContextMenu={(e) => {
          if (onFileContextMenu) {
            e.preventDefault();
            e.stopPropagation();
            onFileContextMenu(e, file.path, commit?.sha);
          }
        }}
        onDoubleClick={() => {
          if (!commit) return;
          void onLoadFileDiff(commit, file)
            .then((text) =>
              onOpenDiffViewer({ title: file.path, diffText: text, workingFileState: null })
            )
            .catch((err) =>
              onNotify(err instanceof Error ? err.message : 'Failed to load diff', true)
            );
        }}
        title={`${file.path} (Click to inspect, double-click to expand)`}
      >
        <span className="kl-insp-file-left">
          <FileCode2 size={13} className="kl-insp-file-icon" />
          <span className="kl-insp-file-name">{displayName}</span>
        </span>
        <span className="kl-insp-file-right">
          {(file.additions > 0 || file.deletions > 0) && (
            <span className="kl-insp-file-delta tabular-nums">
              {file.additions > 0 && <span className="kl-delta-add">+{file.additions}</span>}
              {file.deletions > 0 && <span className="kl-delta-del">-{file.deletions}</span>}
            </span>
          )}
          <span className={`kl-status-badge ${badge.cls}`} title={badge.label}>
            {badge.code}
          </span>
        </span>
      </button>
    );
  };

  const renderTree = (nodes: FileTreeNode[], depth = 0): React.ReactNode =>
    nodes.map((node) => {
      if (node.type === 'folder') {
        const isFolded = collapsedFolders[node.path] ?? false;
        return (
          <div key={node.id}>
            <button
              type="button"
              className="kl-insp-folder-row"
              style={{ paddingLeft: 10 + depth * 13 }}
              title={node.path}
              onClick={() =>
                setCollapsedFolders((prev) => ({ ...prev, [node.path]: !isFolded }))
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
            {!isFolded && renderTree(node.children, depth + 1)}
          </div>
        );
      }
      const file = node.file!;
      return renderFileRow(file, node.name, 14 + depth * 13, node.id);
    });

  return (
    <section
      className={`kl-bottom-inspector${collapsed ? ' collapsed' : ''}`}
      style={{ height: collapsed ? 32 : height }}
    >
      {/* Compact Header Strip */}
      <div className="kl-bottom-insp-bar">
        <button
          type="button"
          className="kl-bottom-insp-toggle"
          onClick={onToggleCollapse}
          title={collapsed ? 'Expand commit inspector' : 'Collapse commit inspector'}
        >
          {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          <span>COMMIT INSPECTOR</span>
          {commit && (
            <span className="kl-bottom-insp-summary">
              <span className="kl-sha-mini">{commit.shortSha}</span>
              <span className="kl-bottom-insp-title-preview">{commit.title}</span>
              <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {files.length} {files.length === 1 ? 'file' : 'files'}
              </span>
              {(totalAdd > 0 || totalDel > 0) && (
                <span className="kl-diff-hdr-stats tabular-nums">
                  <span className="kl-delta-add">+{totalAdd}</span>
                  <span className="kl-delta-del">-{totalDel}</span>
                </span>
              )}
            </span>
          )}
        </button>

        {commit && (
          <div className="kl-inspector-hdr-actions">
            <button
              type="button"
              className="kl-sha-chip"
              title={`Copy SHA ${commit.sha}`}
              onClick={() => handleCopy('bot-sha', commit.sha, `Copied SHA ${commit.shortSha}`)}
            >
              <span>{commit.shortSha}</span>
              {copiedKey === 'bot-sha' ? (
                <Check size={11} color="#4ADE80" />
              ) : (
                <Copy size={11} color="var(--text-secondary)" />
              )}
            </button>
            <button
              ref={menuBtnRef}
              type="button"
              className="kl-icon-btn"
              title="Commit actions"
              onClick={openMenu}
            >
              <MoreHorizontal size={14} />
            </button>
          </div>
        )}
      </div>

      {menuOpen &&
        commit &&
        createPortal(
          <div
            ref={menuPopRef}
            className="kl-insp-overflow-menu"
            role="menu"
            style={{ top: menuPos.top, left: menuPos.left }}
          >
            <button
              type="button"
              className="kl-insp-menu-item"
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
              onClick={() => {
                setMenuOpen(false);
                void handleCopy('m-gitshow', `git show ${commit.shortSha}`, 'Copied git show command');
              }}
            >
              <Terminal size={13} />
              <span>Copy git show command</span>
            </button>
            <button
              type="button"
              className="kl-insp-menu-item"
              onClick={() => {
                setMenuOpen(false);
                const msg = bodyText ? `${commit.title}\n\n${bodyText}` : commit.title;
                void handleCopy('m-msg', msg, 'Copied commit message');
              }}
            >
              <Copy size={13} />
              <span>Copy commit message</span>
            </button>
            <button
              type="button"
              className="kl-insp-menu-item"
              onClick={() => {
                setMenuOpen(false);
                void handleCopy('m-sha', commit.sha, 'Full SHA copied');
              }}
            >
              <Copy size={13} />
              <span>Copy full SHA</span>
            </button>
          </div>,
          document.body
        )}

      {!collapsed && (
        <div className="kl-bottom-insp-body">
          {!commit ? (
            <div className="kl-bottom-insp-empty">Select a commit to inspect metadata and diff.</div>
          ) : (
            <>
              {/* Left Sub-Pane (~36%, min 280px): Metadata + Changed Files */}
              <div className="kl-bottom-insp-left">
                <div className="kl-bottom-meta-card">
                  <div className="kl-insp-hero-eyebrow" style={{ marginBottom: 4 }}>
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
                    <span className="kl-insp-reltime tabular-nums">{commit.relativeTime}</span>
                  </div>

                  <div className="kl-bottom-commit-title">
                    {parsedSubject.summary || commit.title}
                  </div>
                  {bodyText && <div className="kl-bottom-commit-body">{bodyText}</div>}

                  <div className="kl-bottom-author-row">
                    <div className="kl-insp-author-left">
                      <span
                        className="kl-insp-avatar"
                        style={{
                          width: 24,
                          height: 24,
                          fontSize: 10,
                          background: softAvatarGradient(commit.authorName),
                        }}
                      >
                        {commit.authorInitials}
                      </span>
                      <div className="kl-insp-author-meta">
                        <div className="kl-insp-author-name" style={{ fontSize: 12 }}>
                          {commit.authorName}
                        </div>
                        <div className="kl-insp-author-sub tabular-nums" style={{ fontSize: 11 }}>
                          <span>{formatAuthorDate(authoredAt, commit.relativeTime)}</span>
                          {authorEmail && (
                            <button
                              type="button"
                              className="kl-insp-email-chip"
                              onClick={() =>
                                void handleCopy('a-email', authorEmail, 'Author email copied')
                              }
                            >
                              <span>&lt;{authorEmail}&gt;</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="kl-insp-parents">
                      {commit.parents.map((pSha) => (
                        <button
                          key={pSha}
                          type="button"
                          className="kl-parent-link"
                          title={`Jump to parent ${pSha}`}
                          onClick={() => onJumpToParent(pSha)}
                        >
                          ↑ {shaToShort.get(pSha) ?? pSha.slice(0, 7)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quiet 1-line metadata strip */}
                  <div className="kl-bottom-meta-strip tabular-nums">
                    <button
                      type="button"
                      className="kl-meta-inline-copy"
                      title={`SHA: ${commit.sha}`}
                      onClick={() => void handleCopy('strip-sha', commit.sha, 'Full SHA copied')}
                    >
                      <span>SHA {commit.shortSha}</span>
                    </button>
                    {activeDetails?.treeSha ? (
                      <button
                        type="button"
                        className="kl-meta-inline-copy"
                        title={`Tree: ${activeDetails.treeSha}`}
                        onClick={() =>
                          void handleCopy('strip-tree', activeDetails.treeSha, 'Tree SHA copied')
                        }
                      >
                        <span>Tree {activeDetails.treeSha.slice(0, 7)}</span>
                      </button>
                    ) : commitDetailsLoading ? (
                      <span style={{ color: 'var(--text-muted)' }}>Tree ...</span>
                    ) : null}
                    {refChips.slice(0, 2).map((ref) =>
                      ref.kind === 'branch' ? (
                        <button
                          key={`br-${ref.name}`}
                          type="button"
                          className="kl-insp-ref-pill branch"
                          onClick={() => onSelectBranch(ref.name)}
                        >
                          <GitBranch size={9} />
                          <span>{ref.name}</span>
                        </button>
                      ) : (
                        <span key={`tg-${ref.name}`} className="kl-insp-ref-pill tag">
                          <Tag size={9} />
                          <span>{ref.name}</span>
                        </span>
                      )
                    )}
                    {refChips.length > 2 && (
                      <span className="kl-insp-ref-pill more">+{refChips.length - 2}</span>
                    )}
                  </div>
                </div>

                {/* Changed Files List */}
                <div className="kl-bottom-files-hdr">
                  <div className="kl-insp-files-title">
                    <span>Changed files</span>
                    <span className="kl-insp-files-badge tabular-nums">{files.length}</span>
                  </div>
                  <div className="kl-insp-files-controls">
                    <div className="kl-insp-seg">
                      <button
                        type="button"
                        className={`kl-insp-seg-btn${viewMode === 'path' ? ' active' : ''}`}
                        onClick={() => setViewMode('path')}
                      >
                        <List size={11} />
                        <span>Path</span>
                      </button>
                      <button
                        type="button"
                        className={`kl-insp-seg-btn${viewMode === 'tree' ? ' active' : ''}`}
                        onClick={() => setViewMode('tree')}
                      >
                        <FolderTree size={11} />
                        <span>Tree</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      className="kl-insp-ctrl-icon"
                      onClick={() => setSortOrder((s) => (s === 'asc' ? 'desc' : 'asc'))}
                      title="Toggle sort A–Z / Z–A"
                    >
                      <ArrowUpDown size={12} />
                    </button>
                  </div>
                </div>

                <div className="kl-bottom-files-scroll">
                  {sortedFiles.length === 0 ? (
                    <div className="kl-insp-files-empty">No changed files recorded.</div>
                  ) : viewMode === 'tree' ? (
                    renderTree(treeNodes)
                  ) : (
                    sortedFiles.map((f) => renderFileRow(f, f.path, 12, `p:${f.path}`))
                  )}
                </div>
              </div>

              {/* Right Sub-Pane (~64%): Full-Height Inline Diff Viewer */}
              <div className="kl-bottom-insp-right">
                {selectedFile ? (
                  <DiffViewer
                    inline
                    title={selectedFile.path}
                    diffText={diffText}
                    loading={diffLoading}
                    error={diffError}
                    additions={selectedFile.additions}
                    deletions={selectedFile.deletions}
                    mode={diffMode}
                    onModeChange={onDiffModeChange}
                    onExpand={() =>
                      onOpenDiffViewer({
                        title: selectedFile.path,
                        diffText,
                        workingFileState: null,
                      })
                    }
                  />
                ) : (
                  <div className="kl-bottom-insp-empty">
                    No changed file selected to preview diff.
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
