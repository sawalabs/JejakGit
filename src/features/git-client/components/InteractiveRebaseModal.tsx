import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  GitBranch,
  GripVertical,
  Loader2,
  Play,
  X,
} from 'lucide-react';
import type {
  InteractiveRebaseAction,
  InteractiveRebasePlanItem,
  InteractiveRebasePreflight,
} from '../types';
import {
  executeInteractiveRebaseClient,
  prepareInteractiveRebaseClient,
  runRealGitAction,
} from '../api/gitApi';
import { Badge, Button } from '../../../components/ui';

interface InteractiveRebaseModalProps {
  isOpen: boolean;
  repoPath: string;
  baseSha: string;
  onCompleted: (hasConflicts: boolean) => Promise<void> | void;
  onNotify: (msg: string, isError?: boolean) => void;
  onClose: () => void;
}

const ACTION_OPTIONS: Array<{ value: InteractiveRebaseAction; label: string }> = [
  { value: 'pick', label: 'pick' },
  { value: 'reword', label: 'reword' },
  { value: 'squash', label: 'squash' },
  { value: 'fixup', label: 'fixup' },
  { value: 'drop', label: 'drop' },
];

export const InteractiveRebaseModal: React.FC<InteractiveRebaseModalProps> = ({
  isOpen,
  repoPath,
  baseSha,
  onCompleted,
  onNotify,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preflight, setPreflight] = useState<InteractiveRebasePreflight | null>(null);
  const [items, setItems] = useState<InteractiveRebasePlanItem[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const loadPreflight = async () => {
    if (!repoPath || !baseSha) return;
    setLoading(true);
    setError(null);
    try {
      const res = await prepareInteractiveRebaseClient(repoPath, baseSha);
      setPreflight(res);
      setItems(res.commits);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to prepare interactive rebase');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    void loadPreflight();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, repoPath, baseSha]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !executing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, executing, onClose]);

  const moveItem = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= items.length || fromIdx === toIdx) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleActionChange = (idx: number, action: InteractiveRebaseAction) => {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const defaultMsg =
          item.newMessage ??
          (item.body ? `${item.subject}\n\n${item.body}` : item.subject);
        return {
          ...item,
          action,
          newMessage: action === 'reword' || action === 'squash' ? defaultMsg : item.newMessage,
        };
      })
    );
  };

  const handleRun = async () => {
    if (!preflight || items.length === 0) return;
    setExecuting(true);
    try {
      const res = await executeInteractiveRebaseClient(
        repoPath,
        baseSha,
        items.map((it) => ({
          sha: it.sha,
          action: it.action,
          newMessage: it.newMessage,
          subject: it.subject,
        }))
      );
      await onCompleted(res.hasConflicts);
      if (res.hasConflicts) {
        onNotify('Interactive rebase paused with conflicts — resolve in banner / Conflict Resolver');
      } else {
        onNotify(`Interactive rebase completed onto ${preflight.baseShortSha}`);
      }
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Interactive rebase failed', true);
    } finally {
      setExecuting(false);
    }
  };

  if (!isOpen) return null;

  const firstActiveIdx = items.findIndex((it) => it.action !== 'drop');
  const blockedByPreflight = Boolean(
    preflight && (preflight.isDetached || !preflight.isAncestor || preflight.isDirty)
  );

  return createPortal(
    <div className="jg-modal-backdrop" onClick={() => !executing && onClose()}>
      <div
        className="kl-ir-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Interactive Rebase"
      >
        <div className="kl-fh-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <GitBranch size={16} color="var(--accent-primary)" />
            <span style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--text-primary)' }}>
              Interactive Rebase
            </span>
            {preflight && (
              <>
                <Badge variant="neutral">onto {preflight.baseShortSha}</Badge>
                <Badge variant="emerald">Applied top → bottom</Badge>
              </>
            )}
          </div>
          <Button
            variant="ghost"
            size="sm"
            disabled={executing}
            onClick={onClose}
            leftIcon={<X size={15} />}
          />
        </div>

        {loading ? (
          <div className="kl-conflict-center">
            <Loader2 size={18} className="jg-btn-spin" color="var(--accent-primary)" />
            <span>Inspecting commit sequence...</span>
          </div>
        ) : error ? (
          <div className="kl-conflict-center" style={{ color: 'var(--error-text)' }}>
            {error}
          </div>
        ) : preflight ? (
          <div className="kl-ir-body">
            {/* Preflight Warnings */}
            {preflight.isDetached && (
              <div className="kl-ir-warn danger">
                <AlertTriangle size={14} />
                <span>Cannot start interactive rebase while HEAD is detached. Checkout a branch first.</span>
              </div>
            )}
            {!preflight.isDetached && !preflight.isAncestor && (
              <div className="kl-ir-warn danger">
                <AlertTriangle size={14} />
                <span>
                  Commit <code>{preflight.baseShortSha}</code> is not an ancestor of{' '}
                  <code>{preflight.currentBranch}</code>.
                </span>
              </div>
            )}
            {!preflight.isDetached && preflight.isAncestor && preflight.isDirty && (
              <div className="kl-ir-warn warn">
                <AlertTriangle size={14} />
                <span>Working tree has uncommitted changes. Stash them before rebasing.</span>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={async () => {
                    try {
                      await runRealGitAction(repoPath, 'stash', {
                        message: 'Auto-stash before interactive rebase',
                        includeUntracked: true,
                      });
                      onNotify('Stashed working changes');
                      await loadPreflight();
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Stash failed', true);
                    }
                  }}
                >
                  Stash &amp; Continue
                </Button>
              </div>
            )}
            {preflight.hasMergeCommits && (
              <div className="kl-ir-warn warn">
                <AlertTriangle size={14} />
                <span>
                  Range includes merge commits — linear interactive rebase will flatten them.
                </span>
              </div>
            )}
            {preflight.includesPushedCommits && (
              <div className="kl-ir-warn warn">
                <AlertTriangle size={14} />
                <span>
                  Includes pushed commits — pushing afterward will require <code>force-with-lease</code>.
                </span>
              </div>
            )}

            {/* Todo Commit List */}
            <div className="kl-ir-list">
              {items.length === 0 ? (
                <div className="kl-conflict-center">
                  No commits between {preflight.baseShortSha} and HEAD.
                </div>
              ) : (
                items.map((item, idx) => {
                  const canSquashOrFixup = firstActiveIdx !== -1 && idx > firstActiveIdx;
                  return (
                    <div
                      key={item.sha}
                      className={`kl-ir-row${item.action === 'drop' ? ' dropped' : ''}`}
                      draggable={!executing}
                      onDragStart={() => setDragIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIdx !== null) moveItem(dragIdx, idx);
                        setDragIdx(null);
                      }}
                    >
                      <div className="kl-ir-row-main">
                        <span className="kl-ir-grip" title="Drag to reorder">
                          <GripVertical size={13} />
                        </span>

                        <select
                          className={`kl-ir-action-select act-${item.action}`}
                          value={item.action}
                          disabled={executing}
                          onChange={(e) =>
                            handleActionChange(idx, e.target.value as InteractiveRebaseAction)
                          }
                        >
                          {ACTION_OPTIONS.map((opt) => (
                            <option
                              key={opt.value}
                              value={opt.value}
                              disabled={
                                !canSquashOrFixup &&
                                (opt.value === 'squash' || opt.value === 'fixup')
                              }
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>

                        <span className="kl-fh-rev-sha">{item.shortSha}</span>
                        <span className="kl-ir-subject" title={item.subject}>
                          {item.subject}
                        </span>
                        {item.isPushed && <Badge variant="warning">pushed</Badge>}
                        <span className="kl-reflog-meta">{item.authorName}</span>

                        <div style={{ display: 'flex', gap: 3 }}>
                          <Button
                            variant="ghost"
                            size="xs"
                            disabled={idx === 0 || executing}
                            onClick={() => moveItem(idx, idx - 1)}
                            leftIcon={<ArrowUp size={11} />}
                            title="Move earlier"
                          />
                          <Button
                            variant="ghost"
                            size="xs"
                            disabled={idx === items.length - 1 || executing}
                            onClick={() => moveItem(idx, idx + 1)}
                            leftIcon={<ArrowDown size={11} />}
                            title="Move later"
                          />
                        </div>
                      </div>

                      {(item.action === 'reword' || item.action === 'squash') && (
                        <div className="kl-ir-msg-box">
                          <label className="kl-ir-msg-lbl">
                            {item.action === 'reword'
                              ? 'New commit message:'
                              : 'Combined squash message (optional):'}
                          </label>
                          <textarea
                            className="kl-ir-msg-input"
                            rows={2}
                            value={item.newMessage ?? ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setItems((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, newMessage: val } : it))
                              );
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="kl-cr-footer">
              <div className="kl-cr-footer-meta">
                <span>
                  {items.length} commit{items.length === 1 ? '' : 's'} ·{' '}
                  {items.filter((i) => i.action === 'drop').length} dropped
                </span>
              </div>
              <div className="kl-cr-footer-actions">
                <Button variant="ghost" size="sm" disabled={executing} onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={executing}
                  disabled={executing || blockedByPreflight || items.length === 0}
                  leftIcon={<Play size={12} />}
                  onClick={() => void handleRun()}
                >
                  Start Rebase
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
};
