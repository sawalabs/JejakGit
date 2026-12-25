import React, { useEffect, useMemo, useState } from 'react';
import { Folder, FolderGit2, ArrowUp, X, Sparkles, Search, Lock, Globe } from 'lucide-react';
import type { GitHostAccount } from '../../../services/platformAdapter';
import {
  cloneRealRepo,
  initRealRepo,
  listDirectory,
  listHostReposClient,
  openRealRepo,
  pickNativeFolder,
  type FsListing,
  type HostRepoItem,
} from '../api/gitApi';

interface RepoManagerModalProps {
  currentRepoPath?: string;
  initialTab?: 'open' | 'init' | 'clone';
  hostAccounts?: GitHostAccount[];
  onClose: () => void;
  onOpenedRepo: (rootPath: string) => Promise<void>;
  onSwitchToMock: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const RepoManagerModal: React.FC<RepoManagerModalProps> = ({
  currentRepoPath,
  initialTab = 'open',
  hostAccounts = [],
  onClose,
  onOpenedRepo,
  onSwitchToMock,
  onNotify,
}) => {
  const [mode, setMode] = useState<'open' | 'init' | 'clone'>(initialTab);
  const [pathInput, setPathInput] = useState(currentRepoPath || '');
  const [cloneUrl, setCloneUrl] = useState('');
  const [listing, setListing] = useState<FsListing | null>(null);
  const [listingError, setListingError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [remoteRepos, setRemoteRepos] = useState<HostRepoItem[]>([]);
  const [remoteReposLoading, setRemoteReposLoading] = useState(false);
  const [repoSearch, setRepoSearch] = useState('');

  useEffect(() => {
    if (mode !== 'clone' || hostAccounts.length === 0) return;
    let cancelled = false;
    setRemoteReposLoading(true);
    listHostReposClient(hostAccounts)
      .then((list) => {
        if (!cancelled) setRemoteRepos(list);
      })
      .catch(() => {
        if (!cancelled) setRemoteRepos([]);
      })
      .finally(() => {
        if (!cancelled) setRemoteReposLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, hostAccounts]);

  const filteredRemoteRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return remoteRepos;
    return remoteRepos.filter(
      (r) => r.fullName.toLowerCase().includes(q) || r.provider.toLowerCase().includes(q)
    );
  }, [remoteRepos, repoSearch]);

  const inferRepoNameFromUrl = (urlStr: string): string => {
    const clean = urlStr.trim().replace(/\/+$/, '').replace(/\.git$/, '');
    const last = clean.split('/').pop() || '';
    return last;
  };

  const loadFolder = async (dir?: string) => {
    try {
      const res = await listDirectory(dir);
      setListing(res);
      setListingError(null);
    } catch (err) {
      setListing(null);
      setListingError(err instanceof Error ? err.message : 'Folder browser unavailable');
    }
  };

  useEffect(() => {
    loadFolder(currentRepoPath);
  }, [currentRepoPath]);

  const handleBrowseNative = async () => {
    try {
      const selected = await pickNativeFolder();
      if (selected) {
        if (mode === 'clone' && cloneUrl.trim()) {
          const rName = inferRepoNameFromUrl(cloneUrl);
          const sep = selected.includes('\\') ? '\\' : '/';
          setPathInput(rName ? `${selected.replace(/[\\/]+$/, '')}${sep}${rName}` : selected);
        } else {
          setPathInput(selected);
        }
        if (mode === 'open') {
          setBusy(true);
          const res = await openRealRepo(selected);
          await onOpenedRepo(res.root);
          onClose();
        }
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Native picker failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async () => {
    if (!pathInput.trim()) {
      onNotify('Please enter or select a folder path', true);
      return;
    }
    setBusy(true);
    try {
      if (mode === 'open') {
        const res = await openRealRepo(pathInput.trim());
        await onOpenedRepo(res.root);
      } else if (mode === 'init') {
        const res = await initRealRepo(pathInput.trim());
        await onOpenedRepo(res.root);
      } else {
        if (!cloneUrl.trim()) {
          onNotify('Clone URL is required', true);
          return;
        }
        const res = await cloneRealRepo(cloneUrl.trim(), pathInput.trim());
        await onOpenedRepo(res.root);
      }
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Operation failed', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="kl-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="kl-modal" style={{ width: 580 }}>
        <div className="kl-modal-hdr">
          <span>Repository Manager</span>
          <button type="button" className="kl-icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="kl-seg-group">
              {(['open', 'init', 'clone'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`kl-seg-btn${mode === m ? ' active' : ''}`}
                  onClick={() => setMode(m)}
                >
                  {m === 'open' ? 'Open Local' : m === 'init' ? 'Init New' : 'Clone URL'}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="kl-btn-secondary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}
              onClick={() => {
                onSwitchToMock();
                onClose();
              }}
            >
              <Sparkles size={13} color="#38BDF8" />
              <span>Load Demo Repository</span>
            </button>
          </div>

          {mode === 'clone' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input
                type="text"
                className="kl-filter-input"
                style={{ paddingLeft: 10 }}
                placeholder="https://github.com/user/repo.git"
                value={cloneUrl}
                onChange={(e) => setCloneUrl(e.target.value)}
              />
              {hostAccounts.length > 0 && (
                <div
                  style={{
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-surface)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 10px',
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <Search size={13} color="var(--text-muted)" />
                    <input
                      type="text"
                      style={{
                        flex: 1,
                        background: 'transparent',
                        border: 'none',
                        outline: 'none',
                        color: 'var(--text-primary)',
                        fontSize: 12,
                      }}
                      placeholder="Search your GitHub / GitLab / Bitbucket / Gitea repos..."
                      value={repoSearch}
                      onChange={(e) => setRepoSearch(e.target.value)}
                    />
                  </div>
                  <div style={{ maxHeight: 160, overflowY: 'auto' }}>
                    {remoteReposLoading ? (
                      <div style={{ padding: 10, fontSize: 12, color: 'var(--text-muted)' }}>
                        Loading repositories...
                      </div>
                    ) : filteredRemoteRepos.length === 0 ? (
                      <div style={{ padding: 10, fontSize: 12, color: 'var(--text-muted)' }}>
                        No matching repositories found.
                      </div>
                    ) : (
                      filteredRemoteRepos.slice(0, 50).map((r) => {
                        const isPicked = cloneUrl === r.cloneUrl;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            className={`kl-palette-item${isPicked ? ' active' : ''}`}
                            style={{ padding: '6px 10px', borderRadius: 0 }}
                            onClick={() => {
                              setCloneUrl(r.cloneUrl);
                              const baseDir = pathInput.trim() || listing?.current || '';
                              if (baseDir) {
                                const sep = baseDir.includes('\\') ? '\\' : '/';
                                const cleanBase = baseDir.replace(/[\\/]+$/, '');
                                if (!cleanBase.endsWith(r.name)) {
                                  setPathInput(`${cleanBase}${sep}${r.name}`);
                                }
                              }
                            }}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                              {r.isPrivate ? (
                                <Lock size={11} color="var(--text-muted)" />
                              ) : (
                                <Globe size={11} color="var(--text-muted)" />
                              )}
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {r.fullName}
                              </span>
                            </span>
                            <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
                              {r.provider}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              className="kl-filter-input"
              style={{ paddingLeft: 10, flex: 1 }}
              placeholder="D:\path\to\git-repository"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSubmit();
                if (e.key === 'Escape') onClose();
              }}
            />
            <button
              type="button"
              className="kl-btn-secondary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              onClick={handleBrowseNative}
              disabled={busy}
            >
              <Folder size={13} />
              <span>Browse...</span>
            </button>
            <button
              type="button"
              className="kl-btn-primary"
              onClick={handleSubmit}
              disabled={busy}
            >
              {mode === 'open' ? 'Open' : mode === 'init' ? 'Init' : 'Clone'}
            </button>
          </div>

          {mode === 'open' && listingError && (
            <div style={{ fontSize: 11.5, color: '#F59E0B' }}>
              Folder browser error: {listingError} (pastikan server terbaru sudah dijalankan ulang).
            </div>
          )}

          {/* Clickable Folder Browser */}
          {mode === 'open' && listing && (
            <div
              style={{
                border: '1px solid var(--border-hairline)',
                borderRadius: 6,
                background: 'var(--bg-window)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 8px',
                  borderBottom: '1px solid var(--border-hairline)',
                  background: 'var(--bg-toolbar)',
                  flexWrap: 'wrap',
                }}
              >
                {listing.drives.map((drv) => (
                  <button
                    key={drv}
                    type="button"
                    className="kl-seg-btn"
                    style={{
                      border: '1px solid var(--border-hairline)',
                      color: listing.current.toUpperCase().startsWith(drv.toUpperCase())
                        ? '#38BDF8'
                        : '#9AA4B2',
                    }}
                    onClick={() => loadFolder(drv)}
                  >
                    {drv.replace('\\', '')}
                  </button>
                ))}
                {listing.parent && (
                  <button
                    type="button"
                    className="kl-seg-btn"
                    style={{
                      border: '1px solid var(--border-hairline)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      color: '#E6EDF3',
                    }}
                    onClick={() => loadFolder(listing.parent!)}
                  >
                    <ArrowUp size={11} />
                    <span>Up</span>
                  </button>
                )}
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    color: '#9AA4B2',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    flex: 1,
                  }}
                >
                  {listing.current}
                </span>
                {listing.currentIsRepo && (
                  <button
                    type="button"
                    className="kl-btn-primary"
                    style={{ padding: '2px 8px', fontSize: 11 }}
                    onClick={async () => {
                      const res = await openRealRepo(listing.current);
                      await onOpenedRepo(res.root);
                      onClose();
                    }}
                  >
                    Open This Repo
                  </button>
                )}
              </div>

              <div style={{ maxHeight: 210, overflowY: 'auto' }}>
                {listing.folders.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    className="kl-file-item"
                    style={{ fontFamily: 'var(--font-ui)', padding: '6px 10px' }}
                    onClick={() => {
                      setPathInput(f.path);
                      if (!f.isGitRepo) loadFolder(f.path);
                    }}
                    onDoubleClick={async () => {
                      if (f.isGitRepo) {
                        const res = await openRealRepo(f.path);
                        await onOpenedRepo(res.root);
                        onClose();
                      } else {
                        loadFolder(f.path);
                      }
                    }}
                  >
                    <span className="kl-file-left">
                      {f.isGitRepo ? (
                        <FolderGit2 size={14} color="#22C55E" />
                      ) : (
                        <Folder size={14} color="#6B7280" />
                      )}
                      <span>{f.name}</span>
                    </span>
                    {f.isGitRepo && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: '#22C55E',
                          background: 'rgba(34, 197, 94, 0.14)',
                          border: '1px solid rgba(34, 197, 94, 0.35)',
                          borderRadius: 3,
                          padding: '1px 6px',
                        }}
                      >
                        GIT REPO
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
