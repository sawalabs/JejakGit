import React from 'react';
import { AlertTriangle, GitBranch } from 'lucide-react';

interface DetachedHeadBannerProps {
  headLabel: string;
  onCreateBranchHere: () => void;
  onSwitchBranch: () => void;
}

export const DetachedHeadBanner: React.FC<DetachedHeadBannerProps> = ({
  headLabel,
  onCreateBranchHere,
  onSwitchBranch,
}) => {
  return (
    <div className="kl-detached-banner">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <AlertTriangle size={14} color="#F59E0B" />
        <span>
          <strong>Detached {headLabel}</strong> — commits made here won&apos;t belong to a branch.
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          className="kl-btn-secondary"
          style={{ padding: '2px 9px', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}
          onClick={onCreateBranchHere}
        >
          <GitBranch size={11} /> Create branch here
        </button>
        <button
          type="button"
          className="kl-btn-secondary"
          style={{ padding: '2px 9px', fontSize: 11.5 }}
          onClick={onSwitchBranch}
        >
          Switch branch
        </button>
      </div>
    </div>
  );
};
