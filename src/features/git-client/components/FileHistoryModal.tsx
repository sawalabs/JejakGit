import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Copy,
  Eye,
  FileCode2,
  GitCommitHorizontal,
  History,
  Loader2,
  RotateCcw,
  StepBack,
  X,
} from 'lucide-react';
import type { BlameLineEntry, FileHistoryEntry } from '../types';
import {
  fetchCompareFileDiff,
  fetchFileAtRevision,
  fetchFileBlame,
  fetchFileHistory,
  fetchRealDiff,
  restoreFileRevisionClient,
} from '../api/gitApi';
import { Badge, Button, Modal, SegmentedControl } from '../../../components/ui';
import { DiffViewer } from './DiffViewer';

interface FileHistoryModalProps {
  isOpen: boolean;
  repoPath: string;
  filePath: string;
  initialTab?: 'history' | 'blame';
  initialRev?: string;
  onInspectCommit: (sha: string) => void;
  onRestored: () => Promise<void> | void;
  onNotify: (msg: string, isError?: boolean) => void;
  onClose: () => void;
}

function deterministicAuthorTint(author: string): string {
  let h = 0;
  for (let i = 0; i < author.length; i++) {
    h = (h * 31 + author.charCodeAt(i)) >>> 0;
  }
  const hue = h % 360;
  return `hsl(${hue}, 55%, 56%)`;
}

function ageHeatOpacity(authorTimeSec: number): number {
  if (!authorTimeSec) return 0.25;
  const days = Math.max(0, (Date.now() / 1000 - authorTimeSec) / 86400);
  if (days <= 7) return 0.92;
  if (days <= 30) return 0.68;
  if (days <= 180) return 0.45;
  return 0.25;
}

export const FileHistoryModal: React.FC<FileHistoryModalProps> = ({
  isOpen,
  repoPath,
  filePath,
  initialTab = 'history',
  initialRev = 'HEAD',
  onInspectCommit,
  onRestored,
  onNotify,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'history' | 'blame'>(initialTab);
  const [diffMode, setDiffMode] = useState<'unified' | 'split'>('unified');
  const [viewMode, setViewMode] = useState<'diff' | 'content'>('diff');

  // File History state
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [entries, setEntries] = useState<FileHistoryEntry[]>([]);
  const [selectedSha, setSelectedSha] = useState<string | null>(null);
  const [compareBaseSha, setCompareBaseSha] = useState<string | null>(null);
  const [diffText, setDiffText] = useState('');
  const [revContent, setRevContent] = useState<{ content: string; isBinary: boolean } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [restoreConfirmEntry, setRestoreConfirmEntry] = useState<FileHistoryEntry | null>(null);
  const [restoring, setRestoring] = useState(false);

  // Blame state
  const [blameRev, setBlameRev] = useState(initialRev);
  const [blamePath, setBlamePath] = useState(filePath);
  const [blameHistoryStack, setBlameHistoryStack] = useState<Array<{ rev: string; path: string }>>([]);
  const [blameLoading, setBlameLoading] = useState(false);
  const [blameError, setBlameError] = useState<string | null>(null);
  const [blameLines, setBlameLines] = useState<BlameLineEntry[]>([]);
  const [activeBlameSha, setActiveBlameSha] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setBlameRev(initialRev || 'HEAD');
    setBlamePath(filePath);
    setBlameHistoryStack([]);
    setCompareBaseSha(null);
    setViewMode('diff');
  }, [isOpen, initialTab, initialRev, filePath]);

  // Load File History
  useEffect(() => {
    if (!isOpen || !repoPath || !filePath) return;
    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError(null);
    fetchFileHistory(repoPath, filePath, 150)
      .then((list) => {
        if (cancelled) return;
        setEntries(list);
        setSelectedSha(list[0]?.sha ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        setHistoryError(err instanceof Error ? err.message : 'Failed to load file history');
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, repoPath, filePath]);

  const selectedEntry = useMemo(
    () => entries.find((e) => e.sha === selectedSha) ?? null,
    [entries, selectedSha]
  );

  // Load Revision Diff or File Content
  useEffect(() => {
    if (!isOpen || activeTab !== 'history' || !selectedEntry || !repoPath) return;
    let cancelled = false;
    setDetailLoading(true);
    if (viewMode === 'content') {
      fetchFileAtRevision(repoPath, selectedEntry.sha, selectedEntry.filePath)
        .then((res) => {
          if (!cancelled) setRevContent(res);
        })
        .catch((err) => {
          if (!cancelled) onNotify(err instanceof Error ? err.message : 'Failed to read file', true);
        })
        .finally(() => {
          if (!cancelled) setDetailLoading(false);
        });
    } else if (compareBaseSha && compareBaseSha !== selectedEntry.sha) {
      fetchCompareFileDiff(
        repoPath,
        compareBaseSha,
        selectedEntry.sha,
        selectedEntry.filePath,
        'two-dot'
      )
        .then((txt) => {
          if (!cancelled) setDiffText(txt);
        })
        .catch((err) => {
          if (!cancelled) onNotify(err instanceof Error ? err.message : 'Failed to load diff', true);
        })
        .finally(() => {
          if (!cancelled) setDetailLoading(false);
        });
    } else {
      fetchRealDiff(repoPath, selectedEntry.filePath, selectedEntry.sha)
        .then((txt) => {
          if (!cancelled) setDiffText(txt);
        })
        .catch((err) => {
          if (!cancelled) onNotify(err instanceof Error ? err.message : 'Failed to load diff', true);
        })
        .finally(() => {
          if (!cancelled) setDetailLoading(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab, selectedEntry, viewMode, compareBaseSha, repoPath, onNotify]);

  // Load Blame
  const loadBlame = useCallback(
    async (rev: string, targetPath: string) => {
      if (!repoPath || !targetPath) return;
      setBlameLoading(true);
      setBlameError(null);
      try {
        const list = await fetchFileBlame(repoPath, targetPath, rev);
        setBlameLines(list);
        setActiveBlameSha(list[0]?.sha ?? null);
      } catch (err) {
        setBlameError(err instanceof Error ? err.message : 'Failed to load git blame');
        setBlameLines([]);
      } finally {
        setBlameLoading(false);
      }
    },
    [repoPath]
  );

  useEffect(() => {
    if (!isOpen || activeTab !== 'blame') return;
    void loadBlame(blameRev, blamePath);
  }, [isOpen, activeTab, blameRev, blamePath, loadBlame]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !restoreConfirmEntry) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, restoreConfirmEntry, onClose]);

  const activeBlameMeta = useMemo(
    () => blameLines.find((b) => b.sha === activeBlameSha) ?? null,
    [blameLines, activeBlameSha]
  );

  if (!isOpen) return null;

  return createPortal(
    <div className="jg-modal-backdrop" onClick={onClose}>
      <div
        className="kl-fh-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`File History & Blame: ${filePath}`}
      >
        {/* Top Bar */}
        <div className="kl-fh-topbar">
          <div className="kl-fh-title-wrap">
            <FileCode2 size={16} color="var(--accent-primary)" />
            <span className="kl-fh-path" title={filePath}>
              {filePath}
            </span>
            <Badge variant="neutral">{entries.length} revisions</Badge>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <SegmentedControl
              ariaLabel="File inspection mode"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: 'history', label: 'File History' },
                { value: 'blame', label: 'Git Blame' },
              ]}
            />
            <Button variant="ghost" size="sm" onClick={onClose} leftIcon={<X size={15} />} />
          </div>
        </div>

        {/* Body */}
        {activeTab === 'history' ? (
          <div className="kl-fh-split">
            {/* Left Revision List */}
            <div className="kl-fh-rev-list">
              {historyLoading ? (
                <div className="kl-conflict-center">
                  <Loader2 size={16} className="jg-btn-spin" color="var(--accent-primary)" />
                  <span>Loading file history...</span>
                </div>
              ) : historyError ? (
                <div className="kl-conflict-center" style={{ color: 'var(--error-text)' }}>
                  {historyError}
                </div>
              ) : entries.length === 0 ? (
                <div className="kl-conflict-center">No commit history found for this file.</div>
              ) : (
                entries.map((entry) => {
                  const isSel = entry.sha === selectedSha;
                  const isBase = entry.sha === compareBaseSha;
                  return (
                    <div
                      key={`${entry.sha}:${entry.filePath}`}
                      className={`kl-fh-rev-row${isSel ? ' active' : ''}`}
                      onClick={() => setSelectedSha(entry.sha)}
                    >
                      <div className="kl-fh-rev-top">
                        <span className="kl-fh-rev-sha">{entry.shortSha}</span>
                        <Badge
                          variant={
                            entry.status === 'A'
                              ? 'emerald'
                              : entry.status === 'D'
                              ? 'danger'
                              : entry.status === 'R'
                              ? 'incoming'
                              : 'neutral'
                          }
                        >
                          {entry.status}
                        </Badge>
                        {entry.previousPath && (
                          <span className="kl-fh-rename-chip" title={`Renamed from ${entry.previousPath}`}>
                            renamed from {entry.previousPath.split('/').pop()}
                          </span>
                        )}
                        {isBase && <Badge variant="warning">Base</Badge>}
                        <span className="kl-fh-rev-time tabular-nums">{entry.relativeTime}</span>
                      </div>
                      <div className="kl-fh-rev-subj" title={entry.subject}>
                        {entry.subject}
                      </div>
                      <div className="kl-fh-rev-author">{entry.authorName}</div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Right Diff / Content Preview */}
            <div className="kl-fh-detail-pane">
              {selectedEntry ? (
                <>
                  <div className="kl-fh-detail-hdr">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <SegmentedControl
                        size="sm"
                        value={viewMode}
                        onChange={setViewMode}
                        options={[
                          { value: 'diff', label: 'Diff' },
                          { value: 'content', label: 'File Content' },
                        ]}
                      />
                      {viewMode === 'diff' && (
                        <SegmentedControl
                          size="sm"
                          value={diffMode}
                          onChange={setDiffMode}
                          options={[
                            { value: 'unified', label: 'Unified' },
                            { value: 'split', label: 'Split' },
                          ]}
                        />
                      )}
                      {compareBaseSha && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => setCompareBaseSha(null)}
                        >
                          Clear Compare ({compareBaseSha.slice(0, 7)})
                        </Button>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() =>
                          setCompareBaseSha((cur) =>
                            cur === selectedEntry.sha ? null : selectedEntry.sha
                          )
                        }
                        title="Select this revision as compare base, then click another revision"
                      >
                        {compareBaseSha === selectedEntry.sha ? 'Base Selected' : 'Set Compare Base'}
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        leftIcon={<Eye size={11} />}
                        onClick={() => {
                          onInspectCommit(selectedEntry.sha);
                          onClose();
                        }}
                      >
                        Inspect Commit
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        leftIcon={<Copy size={11} />}
                        onClick={() => {
                          void navigator.clipboard?.writeText(selectedEntry.sha);
                          onNotify(`Copied ${selectedEntry.shortSha}`);
                        }}
                      >
                        Copy SHA
                      </Button>
                      <Button
                        variant="primary"
                        size="xs"
                        leftIcon={<RotateCcw size={11} />}
                        onClick={() => setRestoreConfirmEntry(selectedEntry)}
                      >
                        Restore Version
                      </Button>
                    </div>
                  </div>

                  <div className="kl-fh-detail-body">
                    {detailLoading ? (
                      <div className="kl-conflict-center">
                        <Loader2 size={16} className="jg-btn-spin" color="var(--accent-primary)" />
                        <span>Loading...</span>
                      </div>
                    ) : viewMode === 'content' ? (
                      revContent?.isBinary ? (
                        <div className="kl-conflict-center">Binary or oversized file preview skipped.</div>
                      ) : (
                        <pre className="kl-fh-code-pre">{revContent?.content ?? ''}</pre>
                      )
                    ) : (
                      <DiffViewer
                        inline
                        title={selectedEntry.filePath}
                        diffText={diffText}
                        loading={detailLoading}
                        mode={diffMode}
                        onModeChange={setDiffMode}
                      />
                    )}
                  </div>
                </>
              ) : (
                <div className="kl-conflict-center">Select a revision to inspect changes</div>
              )}
            </div>
          </div>
        ) : (
          /* Git Blame Tab */
          <div className="kl-fh-blame-wrap">
            <div className="kl-fh-blame-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Badge variant="emerald">
                  <History size={11} />
                  <span>Blame @ {blameRev === 'HEAD' ? 'HEAD' : blameRev.slice(0, 7)}</span>
                </Badge>
                {blameHistoryStack.length > 0 && (
                  <Button
                    variant="secondary"
                    size="xs"
                    leftIcon={<StepBack size={11} />}
                    onClick={() => {
                      const prev = blameHistoryStack[blameHistoryStack.length - 1];
                      setBlameHistoryStack((s) => s.slice(0, -1));
                      setBlameRev(prev.rev);
                      setBlamePath(prev.path);
                    }}
                  >
                    Back
                  </Button>
                )}
              </div>

              {activeBlameMeta && (
                <div className="kl-fh-blame-active-meta">
                  <GitCommitHorizontal size={12} color="var(--accent-primary)" />
                  <span className="kl-fh-rev-sha">{activeBlameMeta.shortSha}</span>
                  <span className="kl-fh-blame-summary" title={activeBlameMeta.summary}>
                    {activeBlameMeta.summary}
                  </span>
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => {
                      onInspectCommit(activeBlameMeta.sha);
                      onClose();
                    }}
                  >
                    Inspect
                  </Button>
                  {activeBlameMeta.previousSha && (
                    <Button
                      variant="incoming"
                      size="xs"
                      leftIcon={<StepBack size={11} />}
                      onClick={() => {
                        setBlameHistoryStack((s) => [...s, { rev: blameRev, path: blamePath }]);
                        setBlameRev(activeBlameMeta.previousSha!);
                        if (activeBlameMeta.previousFilename) {
                          setBlamePath(activeBlameMeta.previousFilename);
                        }
                      }}
                    >
                      Blame Parent ({activeBlameMeta.previousSha.slice(0, 7)})
                    </Button>
                  )}
                </div>
              )}
            </div>

            <div className="kl-fh-blame-scroll">
              {blameLoading ? (
                <div className="kl-conflict-center">
                  <Loader2 size={16} className="jg-btn-spin" color="var(--accent-primary)" />
                  <span>Computing line annotations...</span>
                </div>
              ) : blameError ? (
                <div className="kl-conflict-center" style={{ color: 'var(--error-text)' }}>
                  {blameError}
                </div>
              ) : blameLines.length === 0 ? (
                <div className="kl-conflict-center">No blame lines available.</div>
              ) : (
                blameLines.map((line, idx) => {
                  const prev = idx > 0 ? blameLines[idx - 1] : null;
                  const sameBlock = prev?.sha === line.sha;
                  const isActiveBlock = line.sha === activeBlameSha;
                  const tint = deterministicAuthorTint(line.author);
                  const heat = ageHeatOpacity(line.authorTime);

                  return (
                    <div
                      key={line.lineNumber}
                      className={`kl-fh-blame-row${isActiveBlock ? ' active' : ''}${
                        sameBlock ? ' cont' : ' block-start'
                      }`}
                      onClick={() => setActiveBlameSha(line.sha)}
                    >
                      <div className="kl-fh-blame-gutter" title={`${line.shortSha} · ${line.author} · ${line.summary}`}>
                        <span
                          className="kl-fh-blame-heat"
                          style={{ backgroundColor: tint, opacity: heat }}
                        />
                        {!sameBlock ? (
                          <>
                            <span className="kl-fh-blame-sha">{line.shortSha}</span>
                            <span className="kl-fh-blame-author">{line.author}</span>
                            <span className="kl-fh-blame-time tabular-nums">{line.relativeTime}</span>
                          </>
                        ) : (
                          <span className="kl-fh-blame-cont-line" />
                        )}
                      </div>
                      <span className="kl-cr-ln tabular-nums">{line.lineNumber}</span>
                      <span className="kl-fh-blame-code">{line.content || '\u00A0'}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        <Modal
          isOpen={Boolean(restoreConfirmEntry)}
          title="Restore File Version"
          icon={<AlertTriangle size={16} color="var(--accent-warning)" />}
          onClose={() => !restoring && setRestoreConfirmEntry(null)}
          footer={
            <>
              <Button
                variant="secondary"
                size="md"
                disabled={restoring}
                onClick={() => setRestoreConfirmEntry(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="md"
                loading={restoring}
                onClick={async () => {
                  if (!restoreConfirmEntry) return;
                  setRestoring(true);
                  try {
                    await restoreFileRevisionClient(
                      repoPath,
                      restoreConfirmEntry.sha,
                      restoreConfirmEntry.filePath
                    );
                    await onRestored();
                    onNotify(
                      `Restored ${filePath} from ${restoreConfirmEntry.shortSha} to working tree`
                    );
                    setRestoreConfirmEntry(null);
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : 'Restore failed', true);
                  } finally {
                    setRestoring(false);
                  }
                }}
              >
                Restore to Worktree
              </Button>
            </>
          }
        >
          <p className="kl-cr-confirm-lead">
            Overwrite working copy of <code>{filePath}</code> with the version from commit{' '}
            <code>{restoreConfirmEntry?.shortSha}</code>?
          </p>
          <p className="kl-cr-confirm-sub">
            This writes directly to your working tree without creating a commit.
          </p>
        </Modal>
      </div>
    </div>,
    document.body
  );
};
