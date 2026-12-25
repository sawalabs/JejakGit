import React, { useState } from 'react';
import { Archive, ArchiveRestore, Eye, Trash2, Check } from 'lucide-react';
import { Badge, Button, Input } from '../../../components/ui';
import type { RealStashItem } from '../api/gitApi';
import { PopoverPortal } from './PopoverPortal';

interface StashCreatePopoverProps {
  isOpen: boolean;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  onQuickStash: (message: string, includeUntracked: boolean) => Promise<void>;
}

export const StashCreatePopover: React.FC<StashCreatePopoverProps> = ({
  isOpen,
  anchorEl,
  onClose,
  onQuickStash,
}) => {
  const [message, setMessage] = useState('');
  const [includeUntracked, setIncludeUntracked] = useState(true);
  const [busy, setBusy] = useState(false);

  const handleRun = async (customMsg?: string, untracked = includeUntracked) => {
    setBusy(true);
    try {
      await onQuickStash(customMsg ?? '', untracked);
      setMessage('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <PopoverPortal isOpen={isOpen} anchorEl={anchorEl} onClose={onClose} width={290}>
      <div className="kl-pop-body" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button
          type="button"
          className="kl-ctx-item"
          disabled={busy}
          onClick={() => handleRun('', false)}
        >
          <span className="kl-ctx-icon"><Archive size={14} /></span>
          <span className="kl-ctx-label">Quick stash all tracked changes</span>
        </button>

        <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)' }}>
            Stash with message
          </span>
          <Input
            size="sm"
            placeholder="WIP: description..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleRun(message, includeUntracked);
            }}
          />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--text-primary)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={includeUntracked}
              onChange={(e) => setIncludeUntracked(e.target.checked)}
            />
            <span>Include untracked files (-u)</span>
          </label>
          <Button
            variant="primary"
            size="sm"
            loading={busy}
            onClick={() => handleRun(message, includeUntracked)}
          >
            Save Stash
          </Button>
        </div>
      </div>
    </PopoverPortal>
  );
};

interface StashManagerPopoverProps {
  isOpen: boolean;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  stashes: RealStashItem[];
  onApplyStash: (ref: string, pop: boolean) => Promise<void>;
  onPreviewStash: (ref: string) => Promise<void>;
  onDropStash: (ref: string) => Promise<void>;
}

export const StashManagerPopover: React.FC<StashManagerPopoverProps> = ({
  isOpen,
  anchorEl,
  onClose,
  stashes,
  onApplyStash,
  onPreviewStash,
  onDropStash,
}) => {
  const [busyRef, setBusyRef] = useState<string | null>(null);
  const [confirmDropRef, setConfirmDropRef] = useState<string | null>(null);

  return (
    <PopoverPortal isOpen={isOpen} anchorEl={anchorEl} onClose={onClose} width={350}>
      <div className="kl-pop-body" style={{ maxHeight: 360, display: 'flex', flexDirection: 'column' }}>
        <div className="kl-pop-sec-hdr">
          <span>SAVED STASHES</span>
          <Badge variant="neutral">{stashes.length}</Badge>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0' }}>
          {stashes.length === 0 ? (
            <div style={{ padding: '12px', fontSize: 12, color: 'var(--text-muted)' }}>
              No saved stashes in this repository.
            </div>
          ) : (
            stashes.map((s) => (
              <div
                key={s.ref}
                style={{
                  padding: '7px 10px',
                  borderBottom: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {s.message}
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
                    {s.ref}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{s.date}</span>
                  {confirmDropRef === s.ref ? (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <Button
                        size="xs"
                        variant="danger"
                        loading={busyRef === s.ref}
                        onClick={async () => {
                          setBusyRef(s.ref);
                          try {
                            await onDropStash(s.ref);
                            setConfirmDropRef(null);
                          } finally {
                            setBusyRef(null);
                          }
                        }}
                      >
                        Confirm Drop
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => setConfirmDropRef(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={busyRef === s.ref}
                        leftIcon={<Check size={10} />}
                        onClick={async () => {
                          setBusyRef(s.ref);
                          try {
                            await onApplyStash(s.ref, false);
                            onClose();
                          } finally {
                            setBusyRef(null);
                          }
                        }}
                      >
                        Apply
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={busyRef === s.ref}
                        leftIcon={<ArchiveRestore size={10} />}
                        onClick={async () => {
                          setBusyRef(s.ref);
                          try {
                            await onApplyStash(s.ref, true);
                            onClose();
                          } finally {
                            setBusyRef(null);
                          }
                        }}
                      >
                        Pop
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        leftIcon={<Eye size={10} />}
                        onClick={async () => {
                          await onPreviewStash(s.ref);
                          onClose();
                        }}
                      >
                        Preview
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        iconOnly
                        style={{ color: 'var(--error-text)' }}
                        title="Drop stash"
                        onClick={() => setConfirmDropRef(s.ref)}
                      >
                        <Trash2 size={11} />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </PopoverPortal>
  );
};
