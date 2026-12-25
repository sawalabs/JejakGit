import React, { useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, Loader2, X } from 'lucide-react';
import type { GitModalRequest } from '../utils/gitContextMenuItems';
import {
  validateGitRefName,
  validateRemoteNameClient,
  validateRemoteUrlClient,
} from '../utils/gitRefValidation';

interface GitActionModalProps {
  modal: GitModalRequest | null;
  onClose: () => void;
  onExecute: (
    modal: GitModalRequest,
    params: {
      name?: string;
      message?: string;
      url?: string;
      checkoutAfter?: boolean;
      force?: boolean;
      alsoDeleteRemote?: boolean;
      includeUntracked?: boolean;
    }
  ) => Promise<void>;
}

export const GitActionModal: React.FC<GitActionModalProps> = ({
  modal,
  onClose,
  onExecute,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [tagMessage, setTagMessage] = useState('');
  const [checkoutAfter, setCheckoutAfter] = useState(true);
  const [forceDelete, setForceDelete] = useState(false);
  const [alsoDeleteRemote, setAlsoDeleteRemote] = useState(false);
  const [includeUntracked, setIncludeUntracked] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [execError, setExecError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!modal) return;
    if (modal.kind === 'renameBranch') {
      setNameInput(modal.oldName);
      setUrlInput('');
    } else if (modal.kind === 'editRemoteUrl') {
      setNameInput(modal.remoteName);
      setUrlInput(modal.currentUrl);
    } else if (modal.kind === 'addRemote') {
      setNameInput('origin');
      setUrlInput('');
    } else {
      setNameInput('');
      setUrlInput('');
    }
    setTagMessage('');
    setCheckoutAfter(true);
    setForceDelete(false);
    setAlsoDeleteRemote(false);
    setIncludeUntracked(true);
    setValidationError(null);
    setExecError(null);
    setBusy(false);
  }, [modal]);

  useEffect(() => {
    if (!modal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, busy, onClose]);

  if (!modal) return null;

  const isRefInputModal =
    modal.kind === 'createBranch' ||
    modal.kind === 'createTag' ||
    modal.kind === 'renameBranch' ||
    modal.kind === 'stashBranch';

  const isRemoteModal = modal.kind === 'addRemote' || modal.kind === 'editRemoteUrl';

  const isDestructive =
    modal.kind === 'resetHard' ||
    modal.kind === 'deleteBranch' ||
    modal.kind === 'deleteRemoteBranch' ||
    modal.kind === 'deleteTag' ||
    modal.kind === 'removeRemote' ||
    modal.kind === 'dropStash' ||
    modal.kind === 'clearStashes' ||
    modal.kind === 'discardAllUnstaged';

  const getTitle = (): string => {
    switch (modal.kind) {
      case 'createBranch':
        return `Create Branch at ${modal.targetLabel}`;
      case 'createTag':
        return `Create Tag at ${modal.targetLabel}`;
      case 'renameBranch':
        return `Rename Branch "${modal.oldName}"`;
      case 'deleteBranch':
        return `Delete Branch "${modal.branchName}"`;
      case 'deleteRemoteBranch':
        return `Delete Remote Branch "${modal.remoteRef}"`;
      case 'deleteTag':
        return `Delete Tag "${modal.tagName}"`;
      case 'checkoutDetached':
        return modal.isTag ? `Checkout Tag "${modal.label}"` : `Checkout Commit ${modal.label}`;
      case 'resetHard':
        return `Hard Reset ${modal.branchName} to ${modal.shortSha}`;
      case 'revert':
        return `Revert Commit ${modal.commit.shortSha}`;
      case 'cherryPick':
        return `Cherry-pick Commit ${modal.commit.shortSha}`;
      case 'merge':
        return `Merge "${modal.refName}"`;
      case 'rebase':
        return `Rebase onto "${modal.refName}"`;
      case 'addRemote':
        return 'Add Git Remote';
      case 'editRemoteUrl':
        return `Edit Remote "${modal.remoteName}"`;
      case 'removeRemote':
        return `Remove Remote "${modal.remoteName}"`;
      case 'stashMessage':
        return 'Stash Working Changes';
      case 'stashBranch':
        return `Create Branch from ${modal.stashRef}`;
      case 'dropStash':
        return `Drop ${modal.stashRef}`;
      case 'clearStashes':
        return `Drop All ${modal.count} Stashes`;
      case 'discardAllUnstaged':
        return `Discard All ${modal.count} Unstaged Changes`;
    }
  };

  const handleConfirm = async () => {
    if (busy) return;
    setExecError(null);

    if (isRefInputModal) {
      const err = validateGitRefName(nameInput);
      if (err) {
        setValidationError(err);
        return;
      }
    }

    if (modal.kind === 'addRemote') {
      const nameErr = validateRemoteNameClient(nameInput);
      if (nameErr) {
        setValidationError(nameErr);
        return;
      }
      const urlErr = validateRemoteUrlClient(urlInput);
      if (urlErr) {
        setValidationError(urlErr);
        return;
      }
    } else if (modal.kind === 'editRemoteUrl') {
      const urlErr = validateRemoteUrlClient(urlInput);
      if (urlErr) {
        setValidationError(urlErr);
        return;
      }
    }

    setBusy(true);
    try {
      await onExecute(modal, {
        name: nameInput.trim(),
        message: tagMessage.trim(),
        url: urlInput.trim(),
        checkoutAfter,
        force: forceDelete,
        alsoDeleteRemote,
        includeUntracked,
      });
      onClose();
    } catch (err) {
      setExecError(err instanceof Error ? err.message : 'Git operation failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="kl-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="kl-modal" style={{ width: 440 }}>
        <div className="kl-modal-hdr">
          <span>{getTitle()}</span>
          <button
            type="button"
            className="kl-icon-btn"
            disabled={busy}
            onClick={onClose}
            title="Close (Esc)"
          >
            <X size={15} />
          </button>
        </div>

        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {execError && (
            <div className="kl-error-banner" role="alert">
              <div className="kl-error-left">
                <AlertCircle size={15} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{execError}</span>
              </div>
            </div>
          )}

          {isRefInputModal && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={{ fontSize: 11.5, color: '#9AA4B2' }}>
                {modal.kind === 'createTag' ? 'Tag name' : 'Branch name'}
              </label>
              <input
                autoFocus
                type="text"
                className="kl-input"
                placeholder={modal.kind === 'createTag' ? 'v1.0.0' : 'feat/my-branch'}
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  setValidationError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirm();
                }}
              />
              {validationError && (
                <div style={{ fontSize: 11.5, color: '#FCA5A5' }}>{validationError}</div>
              )}

              {modal.kind === 'createTag' && (
                <>
                  <label style={{ fontSize: 11.5, color: '#9AA4B2', marginTop: 4 }}>
                    Annotation message (optional — creates annotated tag)
                  </label>
                  <input
                    type="text"
                    className="kl-input"
                    style={{ fontFamily: 'var(--font-ui)' }}
                    placeholder="Release notes or tag description"
                    value={tagMessage}
                    onChange={(e) => setTagMessage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirm();
                    }}
                  />
                </>
              )}

              {modal.kind === 'createBranch' && (
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                    fontSize: 12,
                    color: '#E6EDF3',
                    cursor: 'pointer',
                    marginTop: 2,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checkoutAfter}
                    onChange={(e) => setCheckoutAfter(e.target.checked)}
                  />
                  <span>Checkout branch after creation</span>
                </label>
              )}
            </div>
          )}

          {isRemoteModal && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={{ fontSize: 11.5, color: '#9AA4B2' }}>Remote name</label>
              <input
                autoFocus={modal.kind === 'addRemote'}
                disabled={modal.kind === 'editRemoteUrl'}
                type="text"
                className="kl-input"
                placeholder="origin"
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  setValidationError(null);
                }}
              />
              <label style={{ fontSize: 11.5, color: '#9AA4B2', marginTop: 4 }}>
                Remote URL
              </label>
              <input
                autoFocus={modal.kind === 'editRemoteUrl'}
                type="text"
                className="kl-input"
                placeholder="https://github.com/org/repo.git"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  setValidationError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirm();
                }}
              />
              {validationError && (
                <div style={{ fontSize: 11.5, color: '#FCA5A5' }}>{validationError}</div>
              )}
            </div>
          )}

          {modal.kind === 'stashMessage' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={{ fontSize: 11.5, color: '#9AA4B2' }}>
                Stash message (optional)
              </label>
              <input
                autoFocus
                type="text"
                className="kl-input"
                style={{ fontFamily: 'var(--font-ui)' }}
                placeholder="WIP: work in progress"
                value={tagMessage}
                onChange={(e) => setTagMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirm();
                }}
              />
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  fontSize: 12,
                  color: '#E6EDF3',
                  cursor: 'pointer',
                  marginTop: 2,
                }}
              >
                <input
                  type="checkbox"
                  checked={includeUntracked}
                  onChange={(e) => setIncludeUntracked(e.target.checked)}
                />
                <span>Include untracked files (-u)</span>
              </label>
            </div>
          )}

          {modal.kind === 'resetHard' && (
            <div className="kl-error-banner">
              <div className="kl-error-left">
                <AlertTriangle size={16} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>Destructive action:</strong> Resetting <code>{modal.branchName}</code>{' '}
                  to <code>{modal.shortSha}</code> with <code>--hard</code> will permanently
                  discard all uncommitted and unstaged changes in your working directory.
                </div>
              </div>
            </div>
          )}

          {modal.kind === 'deleteBranch' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12.5, color: '#9AA4B2', lineHeight: 1.45 }}>
                Delete local branch <strong style={{ color: '#E6EDF3' }}>{modal.branchName}</strong>?
              </div>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  fontSize: 12,
                  color: '#FCA5A5',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={forceDelete}
                  onChange={(e) => setForceDelete(e.target.checked)}
                />
                <span>Force delete (-D) even if unmerged</span>
              </label>
            </div>
          )}

          {modal.kind === 'deleteRemoteBranch' && (
            <div className="kl-error-banner">
              <div className="kl-error-left">
                <AlertTriangle size={16} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  This will delete <strong>{modal.remoteRef}</strong> on the remote server (
                  <code>git push --delete</code>). Other collaborators may be affected.
                </div>
              </div>
            </div>
          )}

          {modal.kind === 'removeRemote' && (
            <div className="kl-error-banner">
              <div className="kl-error-left">
                <AlertTriangle size={16} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  Remove remote <strong style={{ color: '#E6EDF3' }}>{modal.remoteName}</strong>?
                  This removes its remote configuration and tracking refs from this local clone.
                </div>
              </div>
            </div>
          )}

          {modal.kind === 'deleteTag' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12.5, color: '#9AA4B2' }}>
                Delete local tag <strong style={{ color: '#E6EDF3' }}>{modal.tagName}</strong>?
              </div>
              {modal.defaultRemote && (
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                    fontSize: 12,
                    color: '#FCA5A5',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={alsoDeleteRemote}
                    onChange={(e) => setAlsoDeleteRemote(e.target.checked)}
                  />
                  <span>Also delete from {modal.defaultRemote}</span>
                </label>
              )}
            </div>
          )}

          {modal.kind === 'dropStash' && (
            <div className="kl-error-banner">
              <div className="kl-error-left">
                <AlertTriangle size={16} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  Permanently drop <code>{modal.stashRef}</code> ({modal.message})?
                </div>
              </div>
            </div>
          )}

          {modal.kind === 'clearStashes' && (
            <div className="kl-error-banner">
              <div className="kl-error-left">
                <AlertTriangle size={16} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  Permanently drop all <strong>{modal.count}</strong> stashes? This cannot be undone.
                </div>
              </div>
            </div>
          )}

          {modal.kind === 'discardAllUnstaged' && (
            <div className="kl-error-banner">
              <div className="kl-error-left">
                <AlertTriangle size={16} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  Discard all <strong>{modal.count}</strong> unstaged changes? Modified tracked files
                  will revert to index/HEAD and untracked files will be{' '}
                  <strong>permanently deleted</strong>.
                </div>
              </div>
            </div>
          )}

          {modal.kind === 'checkoutDetached' && (
            <div style={{ fontSize: 12.5, color: '#9AA4B2', lineHeight: 1.45 }}>
              Checking out <strong style={{ color: '#E6EDF3' }}>{modal.label}</strong> will put
              your repository into a <strong>detached HEAD</strong> state. Create a branch if you
              plan to make new commits.
            </div>
          )}

          {modal.kind === 'revert' && (
            <div style={{ fontSize: 12.5, color: '#9AA4B2', lineHeight: 1.45 }}>
              Create a new commit that reverses changes introduced by{' '}
              <code style={{ color: '#E6EDF3' }}>{modal.commit.shortSha}</code> (
              {modal.commit.title})?
            </div>
          )}

          {modal.kind === 'cherryPick' && (
            <div style={{ fontSize: 12.5, color: '#9AA4B2', lineHeight: 1.45 }}>
              Apply changes from commit{' '}
              <code style={{ color: '#E6EDF3' }}>{modal.commit.shortSha}</code> (
              {modal.commit.title}) onto the current branch?
            </div>
          )}

          {modal.kind === 'merge' && (
            <div style={{ fontSize: 12.5, color: '#9AA4B2', lineHeight: 1.45 }}>
              Merge <strong style={{ color: '#E6EDF3' }}>{modal.refName}</strong> into the
              currently checked-out branch?
            </div>
          )}

          {modal.kind === 'rebase' && (
            <div style={{ fontSize: 12.5, color: '#9AA4B2', lineHeight: 1.45 }}>
              Rebase current branch commits onto{' '}
              <strong style={{ color: '#E6EDF3' }}>{modal.refName}</strong>? This rewrites local
              commit history.
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button
              type="button"
              className="kl-btn-secondary"
              disabled={busy}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              className="kl-btn-primary"
              disabled={busy}
              onClick={handleConfirm}
              style={{
                background: isDestructive ? '#DC2626' : undefined,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {busy && <Loader2 size={13} className="kl-spin" />}
              <span>{isDestructive ? 'Confirm Delete / Reset' : 'Confirm'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
