import React, { useState } from 'react';
import { ChevronDown, ChevronRight, AlertTriangle, Loader2 } from 'lucide-react';

interface CommitBoxProps {
  stagedCount: number;
  lastCommitTitle?: string;
  lastCommitBody?: string;
  isAheadZeroAndHasRemote: boolean;
  summary?: string;
  description?: string;
  onSummaryChange?: (val: string) => void;
  onDescriptionChange?: (val: string) => void;
  amendChecked: boolean;
  onAmendChange: (checked: boolean) => void;
  onCommit: (summary: string, description: string, amend: boolean, alsoPush: boolean) => Promise<void>;
}

export const CommitBox: React.FC<CommitBoxProps> = ({
  stagedCount,
  lastCommitTitle = '',
  lastCommitBody = '',
  isAheadZeroAndHasRemote,
  summary: controlledSummary,
  description: controlledDescription,
  onSummaryChange,
  onDescriptionChange,
  amendChecked,
  onAmendChange,
  onCommit,
}) => {
  const [localSummary, setLocalSummary] = useState('');
  const [localDescription, setLocalDescription] = useState('');
  const [showDesc, setShowDesc] = useState(Boolean(controlledDescription));
  const [busy, setBusy] = useState(false);

  const summary = controlledSummary !== undefined ? controlledSummary : localSummary;
  const description =
    controlledDescription !== undefined ? controlledDescription : localDescription;

  const setSummary = (v: string) => {
    if (onSummaryChange) onSummaryChange(v);
    else setLocalSummary(v);
  };

  const setDescription = (v: string) => {
    if (onDescriptionChange) onDescriptionChange(v);
    else setLocalDescription(v);
  };

  const handleToggleAmend = (checked: boolean) => {
    onAmendChange(checked);
    if (checked && !summary.trim() && lastCommitTitle) {
      setSummary(lastCommitTitle);
      if (lastCommitBody) {
        setDescription(lastCommitBody);
        setShowDesc(true);
      }
    }
  };

  const canCommit = summary.trim().length > 0 && (stagedCount > 0 || amendChecked) && !busy;

  const submit = async (alsoPush: boolean) => {
    if (!canCommit) return;
    setBusy(true);
    try {
      await onCommit(summary.trim(), description, amendChecked, alsoPush);
      setSummary('');
      setDescription('');
      onAmendChange(false);
    } finally {
      setBusy(false);
    }
  };

  const len = summary.length;
  const counterColor = len > 72 ? '#EF4444' : len > 50 ? '#F59E0B' : '#6B7280';

  return (
    <div className="kl-meta-card" style={{ marginTop: 'auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: '#9AA4B2', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={amendChecked}
            onChange={(e) => handleToggleAmend(e.target.checked)}
          />
          <span>Amend last commit</span>
        </label>

        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: counterColor }}>
          {len}/72
        </span>
      </div>

      {amendChecked && isAheadZeroAndHasRemote && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#F59E0B', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: 4, padding: '4px 7px' }}>
          <AlertTriangle size={12} style={{ flexShrink: 0 }} />
          <span>Previous commit may already be pushed; amending rewrites history.</span>
        </div>
      )}

      <input
        type="text"
        className="kl-input"
        style={{ height: 32, fontFamily: 'var(--font-ui)' }}
        placeholder="Commit summary (required)"
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submit(false);
        }}
      />

      <button
        type="button"
        className="kl-show-all"
        style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 3, color: '#9AA4B2' }}
        onClick={() => setShowDesc((v) => !v)}
      >
        {showDesc ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        <span>{showDesc ? 'Hide description' : 'Add description'}</span>
      </button>

      {(showDesc || description.length > 0) && (
        <textarea
          className="kl-input"
          style={{ height: 64, padding: 8, resize: 'vertical', fontFamily: 'var(--font-ui)' }}
          placeholder="Extended commit description..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submit(false);
          }}
        />
      )}

      {stagedCount === 0 && !amendChecked && (
        <div style={{ fontSize: 11, color: '#6B7280' }}>
          Stage at least one file to create a commit.
        </div>
      )}

      <div style={{ display: 'flex', gap: 6 }}>
        <button
          type="button"
          className="kl-btn-primary"
          style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
          disabled={!canCommit}
          onClick={() => submit(false)}
          title="Commit staged changes (Ctrl+Enter)"
        >
          {busy && <Loader2 size={12} className="kl-spin" />}
          <span>
            {amendChecked
              ? 'Amend Commit'
              : `Commit (${stagedCount} file${stagedCount === 1 ? '' : 's'})`}
          </span>
        </button>
        <button
          type="button"
          className="kl-btn-secondary"
          disabled={!canCommit}
          onClick={() => submit(true)}
          title="Commit and push to remote"
        >
          Commit &amp; Push
        </button>
      </div>
    </div>
  );
};
