import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Eye,
  GitBranch,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { ReflogEntry } from '../types';
import { fetchReflog } from '../api/gitApi';
import type { ContextMenuPayload } from '../hooks/useContextMenu';
import type { GitModalRequest } from '../utils/gitContextMenuItems';

interface ReflogPanelProps {
  repoPath: string;
  currentBranch?: string | null;
  isRealRepo: boolean;
  refreshToken: number;
  contextActiveSha?: string | null;
  onInspectCommit: (sha: string) => void;
  onOpenGitModal: (req: GitModalRequest) => void;
  onCopySha: (sha: string) => void;
  onContextMenu: (e: React.MouseEvent, payload: ContextMenuPayload) => void;
}

const ACTION_BADGE_MAP: Record<ReflogEntry['actionKind'], { label: string; cls: string }> = {
  commit: { label: 'commit', cls: 'commit' },
  amend: { label: 'amend', cls: 'amend' },
  reset: { label: 'reset', cls: 'reset' },
  checkout: { label: 'checkout', cls: 'checkout' },
  rebase: { label: 'rebase', cls: 'rebase' },
  merge: { label: 'merge', cls: 'merge' },
  pull: { label: 'pull', cls: 'checkout' },
  branch: { label: 'branch', cls: 'commit' },
  other: { label: 'op', cls: 'other' },
};

export const ReflogPanel: React.FC<ReflogPanelProps> = ({
  repoPath,
  currentBranch,
  isRealRepo,
  refreshToken,
  contextActiveSha,
  onInspectCommit,
  onOpenGitModal,
  onCopySha,
  onContextMenu,
}) => {
  const [entries, setEntries] = useState<ReflogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const loadReflog = useCallback(async () => {
    if (!isRealRepo || !repoPath) {
      setEntries([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await fetchReflog(repoPath, 200);
      setEntries(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reflog');
    } finally {
      setLoading(false);
    }
  }, [isRealRepo, repoPath]);

  useEffect(() => {
    let cancelled = false;
    if (!isRealRepo || !repoPath) {
      setEntries([]);
      return;
    }
    setLoading(true);
    setError(null);
    fetchReflog(repoPath, 200)
      .then((list) => {
        if (!cancelled) setEntries(list);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load reflog');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isRealRepo, repoPath, refreshToken]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.shortSha.toLowerCase().includes(q) ||
        e.sha.toLowerCase().includes(q) ||
        e.selector.toLowerCase().includes(q) ||
        e.rawAction.toLowerCase().includes(q) ||
        e.author.toLowerCase().includes(q)
    );
  }, [entries, query]);

  if (!isRealRepo) {
    return (
      <div className="kl-changes-empty-full">
        <History size={28} color="var(--accent-text)" />
        <div style={{ fontSize: 15, fontWeight: 600 }}>Reflog Unavailable in Demo Mode</div>
        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
          Open a local Git repository to inspect HEAD reflog history and recover lost commits.
        </div>
      </div>
    );
  }

  return (
    <div className="kl-reflog-workspace">
      <div className="kl-reflog-hdr">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <History size={15} color="var(--accent-text)" />
          <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>
            Reflog Time Machine
          </span>
          <span className="kl-insp-files-badge tabular-nums">
            {query.trim() ? `${filtered.length}/${entries.length}` : entries.length}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="kl-filter-box" style={{ width: 280 }}>
            <Search size={12} className="kl-filter-icon" />
            <input
              type="text"
              className="kl-filter-input"
              style={{ height: 26, fontSize: 11.5 }}
              placeholder="Filter reflog (SHA, reset, checkout, message...)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="kl-icon-btn"
                style={{ width: 18, height: 18 }}
                onClick={() => setQuery('')}
                title="Clear filter"
              >
                <X size={11} />
              </button>
            )}
          </div>

          <button
            type="button"
            className="kl-insp-ctrl-icon"
            onClick={() => void loadReflog()}
            disabled={loading}
            title="Refresh reflog"
          >
            <RefreshCw size={12} className={loading ? 'kl-spin' : undefined} />
          </button>
        </div>
      </div>

      {error && (
        <div className="kl-error-banner" style={{ margin: '10px 14px 0' }}>
          <span>{error}</span>
        </div>
      )}

      <div className="kl-reflog-list">
        {loading && entries.length === 0 ? (
          <div className="kl-conflict-center">
            <Loader2 size={16} className="kl-spin" color="var(--accent-text)" />
            <span>Loading HEAD reflog...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="kl-conflict-center" style={{ color: 'var(--text-muted)' }}>
            <span>{query.trim() ? 'No reflog entries match filter.' : 'No reflog entries found.'}</span>
          </div>
        ) : (
          filtered.map((entry) => {
            const badge = ACTION_BADGE_MAP[entry.actionKind];
            const isCtx = contextActiveSha === entry.sha;
            return (
              <div
                key={`${entry.selector}:${entry.sha}`}
                className={`kl-reflog-row${isCtx ? ' context-active' : ''}`}
                onClick={() => onInspectCommit(entry.sha)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onContextMenu(e, {
                    type: 'commit',
                    commit: {
                      sha: entry.sha,
                      shortSha: entry.shortSha,
                      parents: [],
                      title: entry.message,
                      authorName: entry.author,
                      authorInitials: entry.author.slice(0, 2).toUpperCase(),
                      authorEmail: '',
                      authoredAt: entry.authoredAt,
                      relativeTime: entry.relativeTime,
                      committerName: entry.author,
                      committerInitials: entry.author.slice(0, 2).toUpperCase(),
                      committedAt: entry.authoredAt,
                      refs: [],
                      files: [],
                    },
                  });
                }}
              >
                <span className="kl-reflog-selector">{entry.selector}</span>
                <span className={`kl-reflog-badge ${badge.cls}`}>{badge.label}</span>
                <span className="kl-reflog-msg" title={entry.rawAction}>
                  {entry.message}
                </span>
                <span className="kl-reflog-meta">{entry.author}</span>
                <span className="kl-reflog-meta tabular-nums">{entry.relativeTime}</span>
                <span className="kl-reflog-sha">{entry.shortSha}</span>

                <span
                  className="kl-reflog-actions"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="kl-pop-mini-btn"
                    title="Inspect commit in History"
                    onClick={() => onInspectCommit(entry.sha)}
                  >
                    <Eye size={11} />
                  </button>
                  <button
                    type="button"
                    className="kl-pop-mini-btn"
                    title="Create branch at this commit..."
                    onClick={() =>
                      onOpenGitModal({
                        kind: 'createBranch',
                        targetRef: entry.sha,
                        targetLabel: `${entry.selector} (${entry.shortSha})`,
                      })
                    }
                  >
                    <GitBranch size={11} color="#34D399" />
                  </button>
                  <button
                    type="button"
                    className="kl-pop-mini-btn"
                    title="Reset current branch here (Hard)..."
                    onClick={() =>
                      onOpenGitModal({
                        kind: 'resetHard',
                        sha: entry.sha,
                        shortSha: entry.shortSha,
                        branchName: currentBranch || 'HEAD',
                      })
                    }
                  >
                    <RotateCcw size={11} color="#FBBF24" />
                  </button>
                  <button
                    type="button"
                    className="kl-pop-mini-btn"
                    title="Copy full SHA"
                    onClick={() => onCopySha(entry.sha)}
                  >
                    <Copy size={11} />
                  </button>
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
