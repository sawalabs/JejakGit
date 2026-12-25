import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  FolderGit2,
  Folder,
  FolderPlus,
  DownloadCloud,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { PopoverPortal } from './PopoverPortal';
import { normalizeRepoPathKey } from '../api/gitApi';
import type { ExternalToolId, ExternalToolInfo } from '../types';

interface RepoSwitcherDropdownProps {
  isOpen: boolean;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  currentRepoPath?: string;
  openRepoPaths?: string[];
  openRepoGroupByPath?: Record<string, { name: string; accent: string }>;
  recentRepos: string[];
  onSelectRecent: (path: string, inNewTab?: boolean) => void;
  onRemoveRecent: (path: string) => void;
  onOpenRepoModal: (initialTab?: 'open' | 'init' | 'clone') => void;
  onLoadDemo: () => void;
  externalTools?: ExternalToolInfo[];
  onOpenExternalTool?: (toolId: ExternalToolId, targetPath: string) => void;
  isMac: boolean;
}

export const RepoSwitcherDropdown: React.FC<RepoSwitcherDropdownProps> = ({
  isOpen,
  anchorEl,
  onClose,
  currentRepoPath,
  openRepoPaths = [],
  openRepoGroupByPath = {},
  recentRepos,
  onSelectRecent,
  onRemoveRecent,
  onOpenRepoModal,
  onLoadDemo,
  externalTools = [],
  onOpenExternalTool,
  isMac,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isOpen]);

  const openKeySet = useMemo(
    () => new Set(openRepoPaths.map((p) => normalizeRepoPathKey(p))),
    [openRepoPaths]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recentRepos.filter((r) => r.toLowerCase().includes(q));
  }, [recentRepos, query]);

  const modKey = isMac ? '⌘' : 'Ctrl';

  return (
    <PopoverPortal isOpen={isOpen} anchorEl={anchorEl} onClose={onClose} width={350}>
      <div className="kl-pop-body" style={{ maxHeight: 420, display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '8px', borderBottom: '1px solid #343B4A' }}>
          <div className="kl-filter-box">
            <Search size={13} className="kl-filter-icon" />
            <input
              ref={inputRef}
              type="text"
              className="kl-filter-input"
              style={{ paddingRight: 10 }}
              placeholder="Filter recent repositories..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0' }}>
          <div className="kl-pop-sec-hdr">
            <span>RECENT REPOSITORIES</span>
            <span className="kl-counter-pill">{filtered.length}</span>
          </div>

          {filtered.length === 0 ? (
            <div style={{ padding: '8px 12px', fontSize: 12, color: '#6B7280' }}>
              No recent repositories match.
            </div>
          ) : (
            filtered.map((repo) => {
              const name = repo.split(/[\\/]/).filter(Boolean).pop() || repo;
              const isCurrent =
                Boolean(currentRepoPath) &&
                normalizeRepoPathKey(repo) === normalizeRepoPathKey(currentRepoPath!);
              const normRepo = normalizeRepoPathKey(repo);
              const isOpenInTab = openKeySet.has(normRepo);
              const openGroup = openRepoGroupByPath[normRepo];
              return (
                <div
                  key={repo}
                  className={`kl-pop-row${isCurrent ? ' current' : ''}`}
                  title={isOpenInTab ? 'Click to switch to open tab' : 'Click to open (Ctrl+Click for New Tab)'}
                  onClick={(e) => {
                    onClose();
                    onSelectRecent(repo, e.ctrlKey || e.metaKey);
                  }}
                >
                  <div className="kl-pop-row-left" style={{ flex: 1, minWidth: 0 }}>
                    <FolderGit2 size={14} color={isCurrent ? '#22C55E' : 'var(--accent-text)'} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 12.5, color: '#E6EDF3', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>{name}</span>
                        {isOpenInTab && (
                          <span className="kl-repo-open-badge">
                            <span className="kl-repo-open-dot" />
                            <span>Open</span>
                          </span>
                        )}
                        {openGroup && (
                          <span
                            className="kl-repo-group-badge"
                            style={{
                              borderColor: `${openGroup.accent}55`,
                              color: openGroup.accent,
                            }}
                          >
                            <span
                              className="kl-repo-open-dot"
                              style={{ background: openGroup.accent }}
                            />
                            <span>{openGroup.name}</span>
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 10.5,
                          color: '#6B7280',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {repo}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="kl-pop-mini-btn danger"
                    title="Remove from history"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveRecent(repo);
                    }}
                  >
                    <X size={11} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Sticky Bottom Actions */}
        <div style={{ borderTop: '1px solid #343B4A', padding: 4, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <button
            type="button"
            className="kl-ctx-item"
            onClick={() => {
              onClose();
              onOpenRepoModal('open');
            }}
          >
            <span className="kl-ctx-icon"><Folder size={14} /></span>
            <span className="kl-ctx-label">Open Folder...</span>
            <kbd className="kl-kbd">{modKey}+O</kbd>
          </button>
          <button
            type="button"
            className="kl-ctx-item"
            onClick={() => {
              onClose();
              onOpenRepoModal('init');
            }}
          >
            <span className="kl-ctx-icon"><FolderPlus size={14} /></span>
            <span className="kl-ctx-label">Initialize Repo</span>
          </button>
          <button
            type="button"
            className="kl-ctx-item"
            onClick={() => {
              onClose();
              onOpenRepoModal('clone');
            }}
          >
            <span className="kl-ctx-icon"><DownloadCloud size={14} /></span>
            <span className="kl-ctx-label">Clone from URL</span>
          </button>
          <button
            type="button"
            className="kl-ctx-item"
            onClick={() => {
              onClose();
              onLoadDemo();
            }}
          >
            <span className="kl-ctx-icon"><Sparkles size={14} color="var(--accent-text)" /></span>
            <span className="kl-ctx-label">Load Demo Repository</span>
          </button>
          {currentRepoPath && onOpenExternalTool && externalTools.some((t) => t.available) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: '6px 8px 2px', borderTop: '1px solid #262C38', marginTop: 4 }}>
              <span style={{ fontSize: 10, color: '#6B7280', width: '100%', display: 'flex', alignItems: 'center', gap: 4 }}>
                <Terminal size={10} /> Open current repo in:
              </span>
              {externalTools
                .filter((t) => t.available)
                .map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="kl-btn-secondary"
                    style={{ padding: '2px 7px', fontSize: 10.5 }}
                    onClick={() => {
                      onClose();
                      onOpenExternalTool(t.id, currentRepoPath);
                    }}
                  >
                    {t.name}
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>
    </PopoverPortal>
  );
};
