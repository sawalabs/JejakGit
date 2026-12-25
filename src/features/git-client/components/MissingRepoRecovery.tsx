import React from 'react';
import { AlertTriangle, FolderOpen, RefreshCw, X } from 'lucide-react';

interface MissingRepoRecoveryProps {
  repoPath: string | null;
  errorMessage: string;
  onLocateFolder: () => void;
  onRetry: () => void;
  onCloseTab: () => void;
}

export const MissingRepoRecovery: React.FC<MissingRepoRecoveryProps> = ({
  repoPath,
  errorMessage,
  onLocateFolder,
  onRetry,
  onCloseTab,
}) => {
  return (
    <div className="kl-welcome-canvas">
      <div className="kl-welcome-card" style={{ maxWidth: 520 }}>
        <div className="kl-welcome-head">
          <div
            className="kl-welcome-logo"
            style={{ background: 'rgba(239, 68, 68, 0.14)', borderColor: 'rgba(239, 68, 68, 0.35)' }}
          >
            <AlertTriangle size={22} color="#EF4444" />
          </div>
          <div>
            <h1 className="kl-welcome-title">Repository folder not found</h1>
            <p className="kl-welcome-sub">
              The repository at{' '}
              <code style={{ color: '#E2E8F0', fontFamily: 'var(--font-mono)' }}>
                {repoPath || '(unknown path)'}
              </code>{' '}
              is unavailable or no longer a Git repository.
            </p>
          </div>
        </div>

        <div className="kl-error-banner" role="alert">
          <div className="kl-error-left">
            <AlertTriangle size={14} color="#EF4444" style={{ flexShrink: 0 }} />
            <span>{errorMessage}</span>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <button type="button" className="kl-btn-secondary" onClick={onCloseTab} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <X size={13} />
            <span>Close Tab</span>
          </button>
          <button type="button" className="kl-btn-secondary" onClick={onRetry} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <RefreshCw size={13} />
            <span>Retry</span>
          </button>
          <button type="button" className="kl-btn-primary" onClick={onLocateFolder} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <FolderOpen size={13} />
            <span>Locate Folder...</span>
          </button>
        </div>
      </div>
    </div>
  );
};
