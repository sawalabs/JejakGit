import React, { useMemo } from 'react';
import { Terminal, Copy, Trash2, X } from 'lucide-react';
import type { GitLogEntry } from '../types';

interface GitLogDrawerProps {
  isOpen: boolean;
  entries: GitLogEntry[];
  activeTabId: string;
  scope: 'current' | 'all';
  onScopeChange: (scope: 'current' | 'all') => void;
  onCopyAll: () => void;
  onClear: () => void;
  onClose: () => void;
}

export const GitLogDrawer: React.FC<GitLogDrawerProps> = ({
  isOpen,
  entries,
  activeTabId,
  scope,
  onScopeChange,
  onCopyAll,
  onClear,
  onClose,
}) => {
  const visibleEntries = useMemo(() => {
    if (scope === 'all') return entries;
    return entries.filter((e) => !e.tabId || e.tabId === activeTabId);
  }, [entries, scope, activeTabId]);

  if (!isOpen) return null;

  return (
    <section className="kl-log-drawer" aria-label="Git Command Activity Log">
      <div className="kl-log-hdr">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 600 }}>
            <Terminal size={13} color="var(--accent-text)" />
            <span>Git Activity Log ({visibleEntries.length})</span>
          </span>
          <div className="kl-insp-seg" role="group" aria-label="Log scope">
            <button
              type="button"
              className={`kl-insp-seg-btn${scope === 'current' ? ' active' : ''}`}
              onClick={() => onScopeChange('current')}
            >
              Current Tab
            </button>
            <button
              type="button"
              className={`kl-insp-seg-btn${scope === 'all' ? ' active' : ''}`}
              onClick={() => onScopeChange('all')}
            >
              All Tabs
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="kl-btn-secondary"
            style={{ padding: '2px 8px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
            onClick={onCopyAll}
          >
            <Copy size={11} /> Copy
          </button>
          <button
            type="button"
            className="kl-btn-secondary"
            style={{ padding: '2px 8px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
            onClick={onClear}
          >
            <Trash2 size={11} /> Clear
          </button>
          <button type="button" className="kl-icon-btn" onClick={onClose} title="Close log">
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="kl-log-body">
        {visibleEntries.length === 0 ? (
          <div style={{ padding: 12, color: '#6B7280', fontSize: 12 }}>
            No Git commands recorded {scope === 'current' ? 'for this tab ' : ''}yet.
          </div>
        ) : (
          visibleEntries.map((e) => (
            <div key={e.id} className="kl-log-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ color: '#6B7280' }}>{e.timestamp}</span>
                {e.repoName && (
                  <span className="kl-log-repo-pill">{e.repoName}</span>
                )}
                <span className={`kl-log-pill ${e.status}`}>
                  {e.status === 'ok' ? 'OK' : 'FAIL'}
                </span>
                <code style={{ color: '#E6EDF3' }}>{e.command}</code>
                <span style={{ color: '#6B7280', marginLeft: 'auto' }}>{e.durationMs}ms</span>
              </div>
              {e.output && <pre className="kl-log-output">{e.output}</pre>}
            </div>
          ))
        )}
      </div>
    </section>
  );
};
