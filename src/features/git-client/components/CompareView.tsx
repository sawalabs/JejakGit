import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  Eye,
  FileCode2,
  GitCompare,
  History,
  Loader2,
  X,
} from 'lucide-react';
import type {
  CompareChangedFile,
  CompareMode,
  CompareSummaryResult,
  LocalBranchMeta,
  RemoteBranchMeta,
  TagMeta,
} from '../types';
import { fetchCompareFileDiff, fetchCompareRefs } from '../api/gitApi';
import { Badge, Button, SegmentedControl } from '../../../components/ui';
import { DiffViewer } from './DiffViewer';

interface CompareViewProps {
  isOpen: boolean;
  repoPath: string;
  initialBaseRef: string;
  initialTargetRef: string;
  localBranches: LocalBranchMeta[];
  remoteBranches: RemoteBranchMeta[];
  tags: TagMeta[];
  onInspectCommit: (sha: string) => void;
  onOpenFileHistory: (filePath: string, tab: 'history' | 'blame') => void;
  onClose: () => void;
}

export const CompareView: React.FC<CompareViewProps> = ({
  isOpen,
  repoPath,
  initialBaseRef,
  initialTargetRef,
  localBranches,
  remoteBranches,
  tags,
  onInspectCommit,
  onOpenFileHistory,
  onClose,
}) => {
  const [baseRef, setBaseRef] = useState(initialBaseRef);
  const [targetRef, setTargetRef] = useState(initialTargetRef);
  const [mode, setMode] = useState<CompareMode>('three-dot');
  const [subTab, setSubTab] = useState<'files' | 'commits'>('files');
  const [diffMode, setDiffMode] = useState<'unified' | 'split'>('unified');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<CompareSummaryResult | null>(null);

  const [selectedFile, setSelectedFile] = useState<CompareChangedFile | null>(null);
  const [fileDiff, setFileDiff] = useState('');
  const [diffLoading, setDiffLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setBaseRef(initialBaseRef || 'HEAD');
    setTargetRef(initialTargetRef || 'HEAD');
    setSubTab('files');
  }, [isOpen, initialBaseRef, initialTargetRef]);

  const refOptions = useMemo(() => {
    const set = new Set<string>(['HEAD']);
    for (const b of localBranches) set.add(b.name);
    for (const r of remoteBranches) set.add(r.name);
    for (const t of tags) set.add(t.name);
    if (baseRef) set.add(baseRef);
    if (targetRef) set.add(targetRef);
    return Array.from(set);
  }, [localBranches, remoteBranches, tags, baseRef, targetRef]);

  useEffect(() => {
    if (!isOpen || !repoPath || !baseRef || !targetRef) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchCompareRefs(repoPath, baseRef, targetRef, mode)
      .then((res) => {
        if (cancelled) return;
        setSummary(res);
        setSelectedFile(res.files[0] ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to compare refs');
        setSummary(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, repoPath, baseRef, targetRef, mode]);

  useEffect(() => {
    if (!isOpen || !repoPath || !selectedFile || !baseRef || !targetRef) {
      setFileDiff('');
      return;
    }
    let cancelled = false;
    setDiffLoading(true);
    fetchCompareFileDiff(repoPath, baseRef, targetRef, selectedFile.path, mode)
      .then((txt) => {
        if (!cancelled) setFileDiff(txt);
      })
      .catch(() => {
        if (!cancelled) setFileDiff('');
      })
      .finally(() => {
        if (!cancelled) setDiffLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, repoPath, selectedFile, baseRef, targetRef, mode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div className="jg-modal-backdrop" onClick={onClose}>
      <div
        className="kl-fh-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Compare Branches or Commits"
      >
        {/* Top Bar */}
        <div className="kl-fh-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <GitCompare size={16} color="var(--accent-primary)" />
            <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>
              Compare
            </span>

            <select
              className="kl-cmp-select"
              value={baseRef}
              onChange={(e) => setBaseRef(e.target.value)}
              aria-label="Base ref"
            >
              {refOptions.map((r) => (
                <option key={`b:${r}`} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <Button
              variant="ghost"
              size="xs"
              title="Swap Base and Target"
              onClick={() => {
                setBaseRef(targetRef);
                setTargetRef(baseRef);
              }}
              leftIcon={<ArrowLeftRight size={13} />}
            />

            <select
              className="kl-cmp-select"
              value={targetRef}
              onChange={(e) => setTargetRef(e.target.value)}
              aria-label="Target ref"
            >
              {refOptions.map((r) => (
                <option key={`t:${r}`} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <SegmentedControl
              size="sm"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'three-dot', label: 'A...B (PR)' },
                { value: 'two-dot', label: 'A..B (Tree)' },
              ]}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {summary && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Badge variant="emerald">Ahead {summary.ahead}</Badge>
                <Badge variant="incoming">Behind {summary.behind}</Badge>
                <Badge variant="neutral">{summary.files.length} files</Badge>
                <Badge variant="neutral" className="tabular-nums">
                  +{summary.totalAdditions} / -{summary.totalDeletions}
                </Badge>
              </div>
            )}
            <Button variant="ghost" size="sm" onClick={onClose} leftIcon={<X size={15} />} />
          </div>
        </div>

        {/* Sub-tab Strip */}
        <div className="kl-cmp-subbar">
          <SegmentedControl
            size="sm"
            value={subTab}
            onChange={setSubTab}
            options={[
              { value: 'files', label: `Files Changed (${summary?.files.length ?? 0})` },
              { value: 'commits', label: `Commits (${summary?.commits.length ?? 0})` },
            ]}
          />
          {subTab === 'files' && (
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
        </div>

        {/* Body */}
        {loading ? (
          <div className="kl-conflict-center">
            <Loader2 size={18} className="jg-btn-spin" color="var(--accent-primary)" />
            <span>Comparing {baseRef} and {targetRef}...</span>
          </div>
        ) : error ? (
          <div className="kl-conflict-center" style={{ color: 'var(--error-text)' }}>
            {error}
          </div>
        ) : !summary ? null : subTab === 'commits' ? (
          <div className="kl-cmp-commits-list">
            {summary.commits.length === 0 ? (
              <div className="kl-conflict-center">No divergent commits between these refs.</div>
            ) : (
              summary.commits.map((c) => (
                <div
                  key={c.sha}
                  className="kl-reflog-row"
                  onClick={() => {
                    onInspectCommit(c.sha);
                    onClose();
                  }}
                >
                  <span className="kl-fh-rev-sha">{c.shortSha}</span>
                  <span className="kl-reflog-msg">{c.subject}</span>
                  <span className="kl-reflog-meta">{c.authorName}</span>
                  <span className="kl-reflog-meta tabular-nums">{c.relativeTime}</span>
                  <Button variant="ghost" size="xs" leftIcon={<Eye size={11} />}>
                    Inspect
                  </Button>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="kl-fh-split">
            <div className="kl-fh-rev-list">
              {summary.files.length === 0 ? (
                <div className="kl-conflict-center">No file differences.</div>
              ) : (
                summary.files.map((f) => {
                  const isSel = selectedFile?.path === f.path;
                  return (
                    <div
                      key={f.path}
                      className={`kl-fh-rev-row${isSel ? ' active' : ''}`}
                      onClick={() => setSelectedFile(f)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <Badge
                          variant={
                            f.status === 'A'
                              ? 'emerald'
                              : f.status === 'D'
                              ? 'danger'
                              : f.status === 'R'
                              ? 'incoming'
                              : 'warning'
                          }
                        >
                          {f.status}
                        </Badge>
                        <span
                          style={{
                            flex: 1,
                            minWidth: 0,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            fontSize: 12,
                            color: 'var(--text-primary)',
                          }}
                          title={f.path}
                        >
                          {f.path}
                        </span>
                        <span className="tabular-nums" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          +{f.additions} -{f.deletions}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="kl-fh-detail-pane">
              {selectedFile ? (
                <>
                  <div className="kl-fh-detail-hdr">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <FileCode2 size={13} color="var(--accent-primary)" />
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                        {selectedFile.path}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <Button
                        variant="secondary"
                        size="xs"
                        leftIcon={<History size={11} />}
                        onClick={() => onOpenFileHistory(selectedFile.path, 'history')}
                      >
                        File History
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => onOpenFileHistory(selectedFile.path, 'blame')}
                      >
                        Blame
                      </Button>
                    </div>
                  </div>
                  <div className="kl-fh-detail-body">
                    {diffLoading ? (
                      <div className="kl-conflict-center">
                        <Loader2 size={16} className="jg-btn-spin" color="var(--accent-primary)" />
                        <span>Loading diff...</span>
                      </div>
                    ) : (
                      <DiffViewer
                        inline
                        title={selectedFile.path}
                        diffText={fileDiff}
                        loading={diffLoading}
                        mode={diffMode}
                        onModeChange={setDiffMode}
                      />
                    )}
                  </div>
                </>
              ) : (
                <div className="kl-conflict-center">Select a changed file to view diff</div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
