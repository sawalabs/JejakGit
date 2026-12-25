import React from 'react';
import { ArrowDownToLine, HelpCircle, Loader2, SquareTerminal, Terminal } from 'lucide-react';

export interface StatusIndicator {
  kind: 'idle' | 'pending' | 'ready' | 'error';
  message: string;
}

interface StatusBarProps {
  hasRepo: boolean;
  repoName: string;
  branchName: string;
  dirtyCount: number;
  isMock: boolean;
  indicator: StatusIndicator;
  logOpen: boolean;
  logCount: number;
  onToggleLog: () => void;
  terminalOpen?: boolean;
  onToggleTerminal?: () => void;
  onShowShortcuts: () => void;
  updateAvailableVersion?: string | null;
  onOpenUpdateModal?: () => void;
  isMac?: boolean;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  hasRepo,
  repoName,
  branchName,
  dirtyCount,
  isMock,
  indicator,
  logOpen,
  logCount,
  onToggleLog,
  terminalOpen = false,
  onToggleTerminal,
  onShowShortcuts,
  updateAvailableVersion,
  onOpenUpdateModal,
}) => {
  const dotColor =
    indicator.kind === 'error'
      ? '#EF4444'
      : indicator.kind === 'pending'
      ? 'var(--accent-primary)'
      : hasRepo
      ? 'var(--accent-primary)'
      : 'var(--text-muted)';

  const leftText =
    indicator.kind === 'pending' || indicator.kind === 'error'
      ? indicator.message
      : hasRepo
      ? `${repoName} • ${branchName} (${dirtyCount === 0 ? 'clean' : `${dirtyCount} uncommitted`})`
      : 'Ready';

  return (
    <footer className="kl-statusbar kl-statusbar-minimal">
      <div className="kl-status-left">
        {indicator.kind === 'pending' ? (
          <Loader2 size={11} color="var(--accent-text)" className="kl-spin" />
        ) : (
          <span className="kl-status-dot" style={{ background: dotColor }} />
        )}
        <span style={{ color: indicator.kind === 'error' ? 'var(--error-text)' : 'var(--text-secondary)' }}>
          {leftText}
        </span>
        {hasRepo && isMock && <span className="kl-demo-pill">DEMO</span>}
      </div>

      <div className="kl-status-right">
        {updateAvailableVersion && onOpenUpdateModal && (
          <button
            type="button"
            className="kl-status-mini-btn"
            style={{
              color: '#34D399',
              background: 'rgba(16, 185, 129, 0.12)',
              borderColor: 'rgba(16, 185, 129, 0.3)',
            }}
            onClick={onOpenUpdateModal}
            title={`Update available: v${updateAvailableVersion}`}
          >
            <ArrowDownToLine size={11} />
            <span>Update v{updateAvailableVersion}</span>
          </button>
        )}
        {onToggleTerminal && (
          <button
            type="button"
            className={`kl-status-mini-btn${terminalOpen ? ' active' : ''}`}
            onClick={onToggleTerminal}
            title="Toggle Integrated Terminal (Ctrl+`)"
          >
            <SquareTerminal size={11} />
            <span>Terminal</span>
          </button>
        )}

        <button
          type="button"
          className={`kl-status-mini-btn${logOpen ? ' active' : ''}`}
          onClick={onToggleLog}
          title="Toggle Git Activity Log drawer"
        >
          <Terminal size={11} />
          <span>Log{logCount > 0 ? ` (${logCount})` : ''}</span>
        </button>

        <button
          type="button"
          className="kl-status-mini-btn"
          onClick={onShowShortcuts}
          title="Keyboard shortcuts"
        >
          <HelpCircle size={11} />
          <span>Shortcuts</span>
        </button>
      </div>
    </footer>
  );
};
