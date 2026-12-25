import React, { useMemo } from 'react';
import { ChevronDown, ChevronRight, FileCode2, Loader2, Maximize2 } from 'lucide-react';
import { parseCompactDiffLines } from '../utils/commitSubject';

export interface QuickDiffFileSummary {
  path: string;
  additions?: number;
  deletions?: number;
}

interface QuickDiffPreviewProps {
  file: QuickDiffFileSummary | null;
  hasAnyFiles: boolean;
  diffText: string;
  loading: boolean;
  error: string | null;
  collapsed: boolean;
  height: number;
  onToggleCollapse: () => void;
  onExpandFullDiff: () => void;
}

export const QuickDiffPreview: React.FC<QuickDiffPreviewProps> = ({
  file,
  hasAnyFiles,
  diffText,
  loading,
  error,
  collapsed,
  height,
  onToggleCollapse,
  onExpandFullDiff,
}) => {
  const parsedLines = useMemo(() => parseCompactDiffLines(diffText), [diffText]);
  const fileName = file ? file.path.split('/').pop() || file.path : null;

  return (
    <section
      className="kl-qd-panel"
      style={{ height: collapsed ? 32 : height }}
      aria-label="Quick Diff Preview"
    >
      <div
        className="kl-qd-header"
        onClick={onToggleCollapse}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleCollapse();
          }
        }}
        title={collapsed ? 'Expand Quick Diff' : 'Collapse Quick Diff'}
      >
        <div className="kl-qd-header-left">
          {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          <span className="kl-qd-title">QUICK DIFF</span>
          {fileName && (
            <span className="kl-qd-filename" title={file?.path}>
              {fileName}
            </span>
          )}
          {file && ((file.additions ?? 0) > 0 || (file.deletions ?? 0) > 0) && (
            <span className="kl-qd-delta tabular-nums">
              {(file.additions ?? 0) > 0 && <span className="kl-badge-add">+{file.additions}</span>}
              {(file.deletions ?? 0) > 0 && <span className="kl-badge-del">-{file.deletions}</span>}
            </span>
          )}
        </div>

        <div className="kl-qd-header-actions">
          {loading && Boolean(diffText) && (
            <Loader2 size={11} className="kl-spin" color="var(--text-muted)" />
          )}
          {file && (
            <button
              type="button"
              className="kl-qd-expand-btn"
              title="Open full Unified / Split Diff Viewer"
              onClick={(e) => {
                e.stopPropagation();
                onExpandFullDiff();
              }}
            >
              <Maximize2 size={12} />
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="kl-qd-body">
          {loading && !diffText && !error ? (
            <div className="kl-qd-skeleton">
              <div className="kl-skeleton-line" style={{ width: '58%' }} />
              <div className="kl-skeleton-line" style={{ width: '88%' }} />
              <div className="kl-skeleton-line" style={{ width: '76%' }} />
              <div className="kl-skeleton-line" style={{ width: '84%' }} />
            </div>
          ) : error ? (
            <div className="kl-qd-empty" style={{ color: '#F87171' }}>
              {error}
            </div>
          ) : !file ? (
            <div className="kl-qd-empty">
              <FileCode2 size={16} color="#64748B" />
              <span>
                {hasAnyFiles
                  ? 'Select a changed file above to preview diff'
                  : 'No changed files to preview'}
              </span>
            </div>
          ) : parsedLines.length === 0 ? (
            <div className="kl-qd-empty">
              <span>
                {diffText.trim()
                  ? diffText.trim().split('\n').slice(0, 4).join(' • ')
                  : 'Binary file or no textual diff lines'}
              </span>
            </div>
          ) : (
            <div className="kl-qd-code">
              {parsedLines.map((line, idx) => {
                if (line.kind === 'hunk') {
                  return (
                    <div key={idx} className="kl-qd-hunk">
                      {line.text}
                    </div>
                  );
                }
                return (
                  <div key={idx} className={`kl-qd-line ${line.kind}`}>
                    <span className="kl-qd-ln tabular-nums">
                      {line.oldNum ?? ''}
                    </span>
                    <span className="kl-qd-ln tabular-nums">
                      {line.newNum ?? ''}
                    </span>
                    <span className="kl-qd-sigil">
                      {line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' '}
                    </span>
                    <span className="kl-qd-text">{line.text || ' '}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
