import React, { useEffect, useState } from 'react';
import { AlertTriangle, Pencil } from 'lucide-react';
import { Button, Modal } from '../../../components/ui';
import type { CommitItem } from '../types';
import {
  getCommitRemotesClient,
  rewordCommitClient,
  type CommitRemotesResult,
} from '../api/gitApi';

interface RewordCommitModalProps {
  isOpen: boolean;
  repoPath: string;
  commit: CommitItem | null;
  onClose: () => void;
  onSuccess: (result: {
    backupRef: string | null;
    previousHead: string;
    newHead: string;
    shortSha: string;
  }) => Promise<void> | void;
}

export const RewordCommitModal: React.FC<RewordCommitModalProps> = ({
  isOpen,
  repoPath,
  commit,
  onClose,
  onSuccess,
}) => {
  const [message, setMessage] = useState('');
  const [preserveMerges, setPreserveMerges] = useState(true);
  const [createBackupRef, setCreateBackupRef] = useState(true);
  const [remotesInfo, setRemotesInfo] = useState<CommitRemotesResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !commit) return;
    const initial = commit.body ? `${commit.title}\n\n${commit.body}` : commit.title;
    setMessage(initial);
    setPreserveMerges(true);
    setCreateBackupRef(true);
    setRemotesInfo(null);
    setError(null);
    setBusy(false);

    let cancelled = false;
    if (repoPath) {
      getCommitRemotesClient(repoPath, commit.sha)
        .then((res) => {
          if (!cancelled) setRemotesInfo(res);
        })
        .catch(() => {
          if (!cancelled) setRemotesInfo(null);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, repoPath, commit]);

  const handleApply = async () => {
    if (!commit || !repoPath) return;
    const trimmed = message.trim();
    if (!trimmed) {
      setError('Commit message cannot be empty.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await rewordCommitClient(repoPath, {
        commitHash: commit.sha,
        newMessage: trimmed,
        preserveMerges,
        createBackupRef,
      });
      await onSuccess({ ...res, shortSha: commit.shortSha });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reword commit');
    } finally {
      setBusy(false);
    }
  };

  const remoteListLabel =
    remotesInfo && remotesInfo.remotes.length > 0
      ? remotesInfo.remotes.join(', ')
      : remotesInfo?.remoteBranches.join(', ') || '';

  return (
    <Modal
      isOpen={isOpen && Boolean(commit)}
      title={`Edit Commit Message (${commit?.shortSha || ''})`}
      icon={<Pencil size={15} color="var(--accent-primary)" />}
      onClose={() => !busy && onClose()}
      maxWidth={500}
      footer={
        <>
          <Button
            variant="ghost"
            size="sm"
            className="whitespace-nowrap shrink-0"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            className="whitespace-nowrap shrink-0"
            loading={busy}
            disabled={!message.trim()}
            onClick={() => void handleApply()}
          >
            Apply Reword
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <textarea
          autoFocus
          rows={5}
          value={message}
          disabled={busy}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !busy && message.trim()) {
              e.preventDefault();
              void handleApply();
            }
          }}
          placeholder="Commit subject and optional body..."
          style={{
            width: '100%',
            resize: 'vertical',
            background: 'var(--bg-input)',
            color: 'var(--text-primary)',
            border: '1px solid var(--border-default)',
            borderRadius: 'var(--radius-md)',
            padding: 'var(--space-2) var(--space-3)',
            fontFamily: 'var(--font-mono)',
            fontSize: 12.5,
            lineHeight: 1.5,
            outline: 'none',
          }}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12.5,
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={preserveMerges}
              disabled={busy}
              onChange={(e) => setPreserveMerges(e.target.checked)}
            />
            <span>Preserve merge commits</span>
          </label>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12.5,
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={createBackupRef}
              disabled={busy}
              onChange={(e) => setCreateBackupRef(e.target.checked)}
            />
            <span>Create backup ref before rebase</span>
          </label>
        </div>

        {remotesInfo?.pushedToRemote && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: 'var(--space-2) var(--space-3)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--accent-warning-soft)',
              border: '1px solid var(--accent-warning)',
              color: 'var(--accent-warning)',
              fontSize: 12,
              lineHeight: 1.4,
            }}
          >
            <AlertTriangle size={14} style={{ flexShrink: 0 }} />
            <span>Rewrites history. Force-push required for: {remoteListLabel}.</span>
          </div>
        )}

        {error && (
          <div
            style={{
              padding: 'var(--space-2) var(--space-3)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--error-bg)',
              border: '1px solid var(--error-border)',
              color: 'var(--error-text)',
              fontSize: 12,
              lineHeight: 1.4,
            }}
          >
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
};
