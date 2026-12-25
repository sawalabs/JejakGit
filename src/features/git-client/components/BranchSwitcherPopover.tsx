import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  GitBranch,
  Cloud,
  Tag,
  Check,
  Plus,
  ChevronDown,
  ChevronRight,
  GitMerge,
  Pencil,
  Trash2,
  Loader2,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import type { LocalBranchMeta, RemoteBranchMeta, TagMeta } from '../types';
import { validateGitRefName } from '../utils/gitRefValidation';
import { PopoverPortal } from './PopoverPortal';

interface BranchSwitcherPopoverProps {
  isOpen: boolean;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  headBranch: string;
  localBranches: LocalBranchMeta[];
  remoteBranches: RemoteBranchMeta[];
  tags: TagMeta[];
  onCheckoutBranch: (ref: string, isRemote?: boolean) => Promise<void>;
  onCreateBranch: (name: string, startPoint: string, checkoutAfter: boolean) => Promise<void>;
  onMergeBranch: (name: string) => void;
  onRenameBranch: (name: string) => void;
  onDeleteBranch: (name: string) => void;
}

export const BranchSwitcherPopover: React.FC<BranchSwitcherPopoverProps> = ({
  isOpen,
  anchorEl,
  onClose,
  headBranch,
  localBranches,
  remoteBranches,
  tags,
  onCheckoutBranch,
  onCreateBranch,
  onMergeBranch,
  onRenameBranch,
  onDeleteBranch,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [baseRef, setBaseRef] = useState('HEAD');
  const [validationErr, setValidationErr] = useState<string | null>(null);
  const [busyRef, setBusyRef] = useState<string | null>(null);
  const [remoteOpen, setRemoteOpen] = useState(true);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setShowCreateForm(false);
      setBaseRef('HEAD');
      setValidationErr(null);
      setBusyRef(null);
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isOpen]);

  const q = query.trim().toLowerCase();

  const filteredLocal = useMemo(
    () => localBranches.filter((b) => b.name.toLowerCase().includes(q)),
    [localBranches, q]
  );

  const filteredRemote = useMemo(
    () => remoteBranches.filter((b) => b.name.toLowerCase().includes(q)),
    [remoteBranches, q]
  );

  const filteredTags = useMemo(
    () => tags.filter((t) => t.name.toLowerCase().includes(q)),
    [tags, q]
  );

  const exactMatchExists = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return true;
    return (
      localBranches.some((b) => b.name === trimmed) ||
      remoteBranches.some((r) => r.name === trimmed)
    );
  }, [query, localBranches, remoteBranches]);

  const navigableItems = useMemo(() => {
    const list: Array<{ key: string; ref: string; isRemote?: boolean }> = [];
    filteredLocal.forEach((b) => list.push({ key: `l:${b.name}`, ref: b.name }));
    if (remoteOpen) {
      filteredRemote.forEach((r) =>
        list.push({ key: `r:${r.name}`, ref: r.name, isRemote: true })
      );
    }
    if (tagsOpen) {
      filteredTags.forEach((t) => list.push({ key: `t:${t.name}`, ref: t.name }));
    }
    return list;
  }, [filteredLocal, filteredRemote, filteredTags, remoteOpen, tagsOpen]);

  const handleCheckout = async (ref: string, isRemote = false) => {
    if (busyRef) return;
    setBusyRef(ref);
    try {
      await onCheckoutBranch(ref, isRemote);
      onClose();
    } finally {
      setBusyRef(null);
    }
  };

  const handleCreateSubmit = async (nameToCreate: string) => {
    const err = validateGitRefName(nameToCreate);
    if (err) {
      setValidationErr(err);
      return;
    }
    setBusyRef('__create__');
    try {
      await onCreateBranch(nameToCreate.trim(), baseRef, true);
      onClose();
    } catch (e) {
      setValidationErr(e instanceof Error ? e.message : 'Failed to create branch');
    } finally {
      setBusyRef(null);
    }
  };

  const baseOptions = useMemo(() => {
    const opts = ['HEAD', ...localBranches.map((b) => b.name), ...remoteBranches.map((r) => r.name), ...tags.map((t) => t.name)];
    return Array.from(new Set(opts));
  }, [localBranches, remoteBranches, tags]);

  return (
    <PopoverPortal isOpen={isOpen} anchorEl={anchorEl} onClose={onClose} width={340}>
      <div className="kl-pop-body" style={{ maxHeight: 440, display: 'flex', flexDirection: 'column' }}>
        {/* Search Input */}
        <div style={{ padding: '8px 8px 6px', borderBottom: '1px solid #343B4A' }}>
          <div className="kl-filter-box">
            <Search size={13} className="kl-filter-icon" />
            <input
              ref={inputRef}
              type="text"
              className="kl-filter-input"
              style={{ paddingRight: 10 }}
              placeholder="Search or create branch..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setValidationErr(null);
                setActiveIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' && navigableItems.length > 0) {
                  e.preventDefault();
                  setActiveIdx((i) => (i + 1) % navigableItems.length);
                } else if (e.key === 'ArrowUp' && navigableItems.length > 0) {
                  e.preventDefault();
                  setActiveIdx((i) => (i - 1 + navigableItems.length) % navigableItems.length);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (showCreateForm && query.trim()) {
                    handleCreateSubmit(query);
                  } else if (navigableItems[activeIdx]) {
                    const item = navigableItems[activeIdx];
                    handleCheckout(item.ref, item.isRemote);
                  } else if (query.trim() && !exactMatchExists) {
                    handleCreateSubmit(query);
                  }
                }
              }}
            />
          </div>

          {validationErr && (
            <div style={{ fontSize: 11, color: '#FCA5A5', marginTop: 5 }}>{validationErr}</div>
          )}

          {/* Smart Inline Create Row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, gap: 6 }}>
            {!exactMatchExists && query.trim() ? (
              <button
                type="button"
                className="kl-pop-create-cta"
                disabled={busyRef === '__create__'}
                onClick={() => handleCreateSubmit(query)}
              >
                {busyRef === '__create__' ? <Loader2 size={12} className="kl-spin" /> : <Plus size={12} />}
                <span>Create &amp; checkout &ldquo;{query.trim()}&rdquo;</span>
              </button>
            ) : (
              <button
                type="button"
                className="kl-show-all"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5 }}
                onClick={() => setShowCreateForm((v) => !v)}
              >
                <Plus size={12} />
                <span>{showCreateForm ? 'Hide create options' : 'New branch...'}</span>
              </button>
            )}
          </div>

          {(showCreateForm || (!exactMatchExists && query.trim().length > 0)) && (
            <div
              style={{
                marginTop: 6,
                padding: '6px 8px',
                borderRadius: 5,
                background: '#1A1D24',
                border: '1px solid #343B4A',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11,
              }}
            >
              <span style={{ color: '#9AA4B2', whiteSpace: 'nowrap' }}>Create from:</span>
              <select
                value={baseRef}
                onChange={(e) => setBaseRef(e.target.value)}
                style={{
                  flex: 1,
                  background: '#16191F',
                  color: '#E6EDF3',
                  border: '1px solid #343B4A',
                  borderRadius: 4,
                  padding: '2px 5px',
                  fontSize: 11,
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {baseOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === 'HEAD' ? `HEAD (${headBranch})` : opt}
                  </option>
                ))}
              </select>
              {showCreateForm && query.trim() && exactMatchExists && (
                <button
                  type="button"
                  className="kl-btn-primary"
                  style={{ padding: '2px 8px', fontSize: 11 }}
                  onClick={() => handleCreateSubmit(query)}
                >
                  Create
                </button>
              )}
            </div>
          )}
        </div>

        {/* Scrollable Grouped Branch List */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0' }}>
          {/* LOCAL */}
          <div className="kl-pop-sec-hdr">
            <span>LOCAL</span>
            <span className="kl-counter-pill">{filteredLocal.length}</span>
          </div>

          {filteredLocal.length === 0 ? (
            <div style={{ padding: '6px 12px', fontSize: 11.5, color: '#6B7280' }}>
              No matching local branches
            </div>
          ) : (
            filteredLocal.map((b) => {
              const idx = navigableItems.findIndex((x) => x.key === `l:${b.name}`);
              const isHighlighted = idx === activeIdx;
              const isBusy = busyRef === b.name;

              return (
                <div
                  key={b.name}
                  className={`kl-pop-row${isHighlighted ? ' active' : ''}${b.isCurrent ? ' current' : ''}`}
                  onClick={() => {
                    if (!b.isCurrent) handleCheckout(b.name, false);
                  }}
                >
                  <div className="kl-pop-row-left">
                    {isBusy ? (
                      <Loader2 size={13} className="kl-spin" color="var(--accent-text)" />
                    ) : b.isCurrent ? (
                      <Check size={13} color="#22C55E" />
                    ) : (
                      <GitBranch size={13} color="#38BDF8" />
                    )}
                    <span className="kl-pop-row-name">{b.name}</span>
                    {b.ahead > 0 && (
                      <span className="kl-sync-pill ahead" title={`${b.ahead} commit(s) ahead`}>
                        <ArrowUp size={9} />
                        {b.ahead}
                      </span>
                    )}
                    {b.behind > 0 && (
                      <span className="kl-sync-pill behind" title={`${b.behind} commit(s) behind`}>
                        <ArrowDown size={9} />
                        {b.behind}
                      </span>
                    )}
                  </div>

                  <div className="kl-pop-row-right">
                    <span className="kl-pop-row-time">{b.relativeDate}</span>
                    <div className="kl-pop-row-actions">
                      {!b.isCurrent && (
                        <button
                          type="button"
                          className="kl-pop-mini-btn"
                          title={`Merge ${b.name} into ${headBranch}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onClose();
                            onMergeBranch(b.name);
                          }}
                        >
                          <GitMerge size={11} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="kl-pop-mini-btn"
                        title={`Rename ${b.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onClose();
                          onRenameBranch(b.name);
                        }}
                      >
                        <Pencil size={11} />
                      </button>
                      <button
                        type="button"
                        className="kl-pop-mini-btn danger"
                        disabled={b.isCurrent}
                        title={
                          b.isCurrent
                            ? 'Cannot delete current branch'
                            : `Delete ${b.name}`
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          if (b.isCurrent) return;
                          onClose();
                          onDeleteBranch(b.name);
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {/* REMOTE */}
          <button
            type="button"
            className="kl-pop-sec-hdr kl-pop-sec-toggle"
            onClick={() => setRemoteOpen((v) => !v)}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              {remoteOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              <span>REMOTE</span>
            </span>
            <span className="kl-counter-pill">{filteredRemote.length}</span>
          </button>

          {remoteOpen &&
            filteredRemote.map((r) => {
              const idx = navigableItems.findIndex((x) => x.key === `r:${r.name}`);
              const isHighlighted = idx === activeIdx;
              const isBusy = busyRef === r.name;

              return (
                <div
                  key={r.name}
                  className={`kl-pop-row${isHighlighted ? ' active' : ''}`}
                  title={`Click to checkout & track ${r.name}`}
                  onClick={() => handleCheckout(r.name, true)}
                >
                  <div className="kl-pop-row-left">
                    {isBusy ? (
                      <Loader2 size={13} className="kl-spin" color="var(--accent-text)" />
                    ) : (
                      <Cloud size={13} color="#0EA5E9" />
                    )}
                    <span className="kl-pop-row-name">{r.name}</span>
                  </div>
                  <span className="kl-pop-row-time">{r.relativeDate}</span>
                </div>
              );
            })}

          {/* TAGS */}
          {filteredTags.length > 0 && (
            <>
              <button
                type="button"
                className="kl-pop-sec-hdr kl-pop-sec-toggle"
                onClick={() => setTagsOpen((v) => !v)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  {tagsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  <span>TAGS</span>
                </span>
                <span className="kl-counter-pill">{filteredTags.length}</span>
              </button>

              {tagsOpen &&
                filteredTags.map((t) => {
                  const idx = navigableItems.findIndex((x) => x.key === `t:${t.name}`);
                  const isHighlighted = idx === activeIdx;
                  return (
                    <div
                      key={t.name}
                      className={`kl-pop-row${isHighlighted ? ' active' : ''}`}
                      title={`Checkout tag ${t.name} (detached HEAD)`}
                      onClick={() => handleCheckout(t.name, false)}
                    >
                      <div className="kl-pop-row-left">
                        <Tag size={13} color="#EAB308" />
                        <span className="kl-pop-row-name">{t.name}</span>
                      </div>
                      <span className="kl-pop-row-time">{t.sha}</span>
                    </div>
                  );
                })}
            </>
          )}
        </div>
      </div>
    </PopoverPortal>
  );
};
