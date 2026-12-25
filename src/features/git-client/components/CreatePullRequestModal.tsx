import React, { useEffect, useState } from 'react';
import { GitPullRequest } from 'lucide-react';
import { Button, Input, Modal } from '../../../components/ui';
import type { GitHostAccount, HostPullRequest } from '../../../services/platformAdapter';
import { createHostPullRequestClient } from '../api/gitApi';

interface CreatePullRequestModalProps {
  isOpen: boolean;
  remoteUrl: string;
  hostAccounts: GitHostAccount[];
  defaultSourceBranch: string;
  defaultTargetBranch: string;
  defaultTitle?: string;
  branchOptions?: string[];
  onClose: () => void;
  onCreated: (pr: HostPullRequest) => Promise<void> | void;
}

export const CreatePullRequestModal: React.FC<CreatePullRequestModalProps> = ({
  isOpen,
  remoteUrl,
  hostAccounts,
  defaultSourceBranch,
  defaultTargetBranch,
  defaultTitle = '',
  branchOptions = [],
  onClose,
  onCreated,
}) => {
  const [title, setTitle] = useState('');
  const [sourceBranch, setSourceBranch] = useState('');
  const [targetBranch, setTargetBranch] = useState('');
  const [body, setBody] = useState('');
  const [draft, setDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSourceBranch(defaultSourceBranch);
    setTargetBranch(defaultTargetBranch);
    setTitle(defaultTitle || defaultSourceBranch);
    setBody('');
    setDraft(false);
    setError(null);
    setBusy(false);
  }, [isOpen, defaultSourceBranch, defaultTargetBranch, defaultTitle]);

  const handleSubmit = async () => {
    if (!title.trim() || !sourceBranch.trim() || !targetBranch.trim()) {
      setError('Title, source branch, and target branch are required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const pr = await createHostPullRequestClient(remoteUrl, hostAccounts, {
        title: title.trim(),
        body,
        sourceBranch: sourceBranch.trim(),
        targetBranch: targetBranch.trim(),
        draft,
      });
      await onCreated(pr);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create pull request');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      title="Create Pull Request"
      icon={<GitPullRequest size={15} color="var(--accent-primary)" />}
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
            disabled={!title.trim() || !sourceBranch.trim() || !targetBranch.trim()}
            onClick={() => void handleSubmit()}
          >
            Create Pull Request
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label className="kl-settings-label">Source Branch</label>
            <Input
              size="sm"
              list="jg-pr-branches"
              value={sourceBranch}
              disabled={busy}
              onChange={(e) => setSourceBranch(e.target.value)}
            />
          </div>
          <div>
            <label className="kl-settings-label">Target Branch</label>
            <Input
              size="sm"
              list="jg-pr-branches"
              value={targetBranch}
              disabled={busy}
              onChange={(e) => setTargetBranch(e.target.value)}
            />
          </div>
        </div>
        {branchOptions.length > 0 && (
          <datalist id="jg-pr-branches">
            {branchOptions.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        )}

        <div>
          <label className="kl-settings-label">Title</label>
          <Input
            autoFocus
            size="sm"
            placeholder="Pull request title..."
            value={title}
            disabled={busy}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div>
          <label className="kl-settings-label">Description</label>
          <textarea
            rows={4}
            placeholder="Optional summary..."
            value={body}
            disabled={busy}
            onChange={(e) => setBody(e.target.value)}
            style={{
              width: '100%',
              resize: 'vertical',
              background: 'var(--bg-input)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-md)',
              padding: 'var(--space-2) var(--space-3)',
              fontFamily: 'var(--font-ui)',
              fontSize: 12.5,
              lineHeight: 1.5,
              outline: 'none',
            }}
          />
        </div>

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
            checked={draft}
            disabled={busy}
            onChange={(e) => setDraft(e.target.checked)}
          />
          <span>Create as draft</span>
        </label>

        {error && (
          <div
            style={{
              padding: 'var(--space-2) var(--space-3)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--error-bg)',
              border: '1px solid var(--error-border)',
              color: 'var(--error-text)',
              fontSize: 12,
            }}
          >
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
};
