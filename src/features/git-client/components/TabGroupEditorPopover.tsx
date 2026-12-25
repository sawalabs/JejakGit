import React, { useEffect, useRef, useState } from 'react';
import { Check, Eye, Plus, Trash2, Unlink, X } from 'lucide-react';
import type { GitIdentityProfile, TabGroup, TabGroupColorKey } from '../types';
import { TAB_GROUP_COLORS, TAB_GROUP_COLOR_KEYS } from '../utils/tabGroupHelpers';
import { PopoverPortal } from './PopoverPortal';

export type TabGroupEditorTarget =
  | { mode: 'create-from-tab'; tabId: string; tabTitle: string; anchorEl: HTMLElement | null }
  | { mode: 'create-new'; anchorEl: HTMLElement | null }
  | { mode: 'edit'; group: TabGroup; anchorEl: HTMLElement | null };

interface TabGroupEditorPopoverProps {
  target: TabGroupEditorTarget | null;
  onClose: () => void;
  onCreateGroup: (name: string, color: TabGroupColorKey, tabId?: string) => void;
  onSaveEdit: (groupId: string, name: string, color: TabGroupColorKey) => void;
  onLiveRecolor: (groupId: string, color: TabGroupColorKey) => void;
  onNewTabInGroup: (groupId: string) => void;
  onFocusGroup: (groupId: string) => void;
  onUngroup: (groupId: string) => void;
  onCloseGroup: (groupId: string) => void;
  identityProfiles?: GitIdentityProfile[];
  onAssignIdentity?: (groupId: string, profileId: string | null) => void;
}

export const TabGroupEditorPopover: React.FC<TabGroupEditorPopoverProps> = ({
  target,
  onClose,
  onCreateGroup,
  onSaveEdit,
  onLiveRecolor,
  onNewTabInGroup,
  onFocusGroup,
  onUngroup,
  onCloseGroup,
  identityProfiles = [],
  onAssignIdentity,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState<TabGroupColorKey>('purple');

  useEffect(() => {
    if (!target) return;
    if (target.mode === 'edit') {
      setName(target.group.name);
      setColor(target.group.color);
    } else {
      setName('');
      setColor('purple');
    }
    const timer = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 15);
    return () => clearTimeout(timer);
  }, [target]);

  if (!target) return null;

  const isEdit = target.mode === 'edit';
  const trimmed = name.trim();
  const canSubmit = trimmed.length > 0;

  const handleSubmit = () => {
    const finalName = trimmed.slice(0, 32) || (isEdit ? target.group.name : 'Group');
    if (isEdit) {
      onSaveEdit(target.group.id, finalName, color);
    } else {
      onCreateGroup(
        finalName,
        color,
        target.mode === 'create-from-tab' ? target.tabId : undefined
      );
    }
    onClose();
  };

  return (
    <PopoverPortal
      isOpen={Boolean(target)}
      anchorEl={target.anchorEl}
      onClose={onClose}
      width={268}
      className="kl-popover kl-group-editor-pop"
    >
      <div className="kl-group-editor-body">
        <div className="kl-group-editor-hdr">
          <span>
            {isEdit
              ? 'Edit Tab Group'
              : target.mode === 'create-from-tab'
              ? `Group "${target.tabTitle}"`
              : 'New Tab Group'}
          </span>
          <button
            type="button"
            className="kl-icon-btn"
            style={{ width: 20, height: 20 }}
            onClick={onClose}
            title="Cancel (Esc)"
          >
            <X size={12} />
          </button>
        </div>

        <input
          ref={inputRef}
          type="text"
          maxLength={32}
          className="kl-input"
          style={{ height: 30, fontSize: 12.5 }}
          placeholder="Name this group (e.g. Frontend)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }
          }}
        />

        <div className="kl-group-swatch-grid" role="radiogroup" aria-label="Group color">
          {TAB_GROUP_COLOR_KEYS.map((key) => {
            const tok = TAB_GROUP_COLORS[key];
            const selected = color === key;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`kl-group-swatch${selected ? ' selected' : ''}`}
                style={{
                  background: tok.accent,
                  boxShadow: selected ? `0 0 0 2px #252A34, 0 0 0 4px ${tok.accent}` : undefined,
                }}
                title={tok.label}
                onClick={() => {
                  setColor(key);
                  if (isEdit) {
                    onLiveRecolor(target.group.id, key);
                  }
                }}
              >
                {selected && <Check size={11} color="#0F1116" strokeWidth={3} />}
              </button>
            );
          })}
        </div>

        {isEdit ? (
          <>
            {onAssignIdentity && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }}>
                <label
                  style={{
                    fontSize: 10.5,
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  Git Identity Profile
                </label>
                <select
                  className="kl-input"
                  style={{ height: 28, fontSize: 12, padding: '0 8px' }}
                  value={target.group.identityProfileId || ''}
                  onChange={(e) => onAssignIdentity(target.group.id, e.target.value || null)}
                >
                  <option value="">None (Use Repo / Global)</option>
                  {identityProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.gitUserEmail})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="kl-group-editor-div" />
            <div className="kl-group-editor-actions">
              <button
                type="button"
                className="kl-group-editor-action"
                onClick={() => {
                  onNewTabInGroup(target.group.id);
                  onClose();
                }}
              >
                <Plus size={13} />
                <span>New tab in group</span>
              </button>
              <button
                type="button"
                className="kl-group-editor-action"
                onClick={() => {
                  onFocusGroup(target.group.id);
                  onClose();
                }}
              >
                <Eye size={13} />
                <span>Expand only this group</span>
              </button>
              <button
                type="button"
                className="kl-group-editor-action"
                onClick={() => {
                  onUngroup(target.group.id);
                  onClose();
                }}
              >
                <Unlink size={13} />
                <span>Ungroup</span>
              </button>
              <button
                type="button"
                className="kl-group-editor-action destructive"
                onClick={() => {
                  const gid = target.group.id;
                  onClose();
                  onCloseGroup(gid);
                }}
              >
                <Trash2 size={13} />
                <span>Close group</span>
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 2 }}>
              <button type="button" className="kl-btn-secondary" style={{ padding: '4px 10px', fontSize: 11.5 }} onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="kl-btn-primary"
                style={{ padding: '4px 10px', fontSize: 11.5 }}
                onClick={handleSubmit}
              >
                Save
              </button>
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 2 }}>
            <button type="button" className="kl-btn-secondary" style={{ padding: '4px 10px', fontSize: 11.5 }} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="kl-btn-primary"
              style={{ padding: '4px 10px', fontSize: 11.5 }}
              disabled={!canSubmit}
              onClick={handleSubmit}
            >
              Create Group
            </button>
          </div>
        )}
      </div>
    </PopoverPortal>
  );
};
