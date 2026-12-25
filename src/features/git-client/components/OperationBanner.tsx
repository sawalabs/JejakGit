import React from 'react';
import {
  AlertTriangle,
  Check,
  FastForward,
  GitMerge,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { ActiveGitOperation, GitOperationKind } from '../types';

interface OperationBannerProps {
  operation: ActiveGitOperation;
  conflictCount: number;
  busy?: boolean;
  onContinue: (kind: GitOperationKind) => void;
  onSkip: (kind: GitOperationKind) => void;
  onAbort: (kind: GitOperationKind) => void;
  onViewConflicts?: () => void;
}

export const OperationBanner: React.FC<OperationBannerProps> = ({
  operation,
  conflictCount,
  busy = false,
  onContinue,
  onSkip,
  onAbort,
  onViewConflicts,
}) => {
  const hasConflicts = conflictCount > 0;
  const canContinue = operation.kind !== 'bisect';
  const canSkip =
    operation.kind === 'rebase' ||
    operation.kind === 'cherry-pick' ||
    operation.kind === 'revert';

  const stepLabel =
    operation.step && operation.total
      ? `Step ${operation.step}/${operation.total}`
      : null;

  return (
    <div
      className={`kl-operation-banner${hasConflicts ? ' has-conflicts' : ''}`}
      role="status"
      aria-live="polite"
    >
      <div className="kl-operation-left">
        {hasConflicts ? (
          <AlertTriangle size={14} color="#FB7185" style={{ flexShrink: 0 }} />
        ) : (
          <GitMerge size={14} color="#FBBF24" style={{ flexShrink: 0 }} />
        )}

        <span className="kl-operation-title">{operation.label}</span>

        {stepLabel && <span className="kl-operation-pill">{stepLabel}</span>}

        {operation.incomingLabel && (
          <span className="kl-operation-incoming" title={operation.incomingLabel}>
            {operation.incomingLabel}
          </span>
        )}

        {hasConflicts ? (
          <button
            type="button"
            className="kl-operation-conflict-pill"
            onClick={onViewConflicts}
            title="Open Working Changes to resolve conflicts"
          >
            {conflictCount} {conflictCount === 1 ? 'conflict' : 'conflicts'}
          </button>
        ) : operation.kind !== 'bisect' ? (
          <span className="kl-operation-ready-pill">Conflicts resolved</span>
        ) : null}
      </div>

      <div className="kl-operation-actions">
        {canContinue && (
          <button
            type="button"
            className="kl-btn-primary"
            style={{ padding: '3px 10px', fontSize: 11.5, height: 24 }}
            disabled={busy || hasConflicts}
            title={hasConflicts ? 'Resolve all conflicts before continuing' : `Continue ${operation.kind}`}
            onClick={() => onContinue(operation.kind)}
          >
            {busy ? <Loader2 size={11} className="kl-spin" /> : <Check size={11} />}
            <span>Continue</span>
          </button>
        )}

        {canSkip && (
          <button
            type="button"
            className="kl-btn-secondary"
            style={{ padding: '3px 9px', fontSize: 11.5, height: 24 }}
            disabled={busy}
            title={`Skip current ${operation.kind} step`}
            onClick={() => onSkip(operation.kind)}
          >
            <FastForward size={11} />
            <span>Skip</span>
          </button>
        )}

        <button
          type="button"
          className="kl-btn-danger-soft"
          style={{ padding: '3px 9px', fontSize: 11.5, height: 24 }}
          disabled={busy}
          onClick={() => onAbort(operation.kind)}
        >
          <XCircle size={11} />
          <span>{operation.kind === 'bisect' ? 'Reset Bisect' : 'Abort'}</span>
        </button>
      </div>
    </div>
  );
};
