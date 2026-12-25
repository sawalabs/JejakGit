import React, { useEffect, useState } from 'react';
import {
  FolderGit2,
  Folder,
  FolderPlus,
  DownloadCloud,
  AlertCircle,
  X,
  ArrowUp,
  ChevronRight,
  Layers,
  Sparkles,
} from 'lucide-react';
import type { ProjectWorkspace } from '../types';
import { TAB_GROUP_COLORS } from '../utils/tabGroupHelpers';
import {
  cloneRealRepo,
  initRealRepo,
  listDirectory,
  openRealRepo,
  pickNativeFolder,
  type FsListing,
} from '../api/gitApi';
import { JejakGitMark, JejakGitWordmark } from '../../../components/BrandMark';

interface WelcomeViewProps {
  recentRepos: string[];
  workspaces?: ProjectWorkspace[];
  onSelectWorkspace?: (ws: ProjectWorkspace) => void;
  onCreateWorkspace?: () => void;
  onRemoveRecent: (path: string) => void;
  onOpenedRepo: (rootPath: string) => Promise<void>;
  onLoadDemo: () => void;
  onPickerStatusChange: (status: { kind: 'idle' | 'pending' | 'error'; message?: string }) => void;
  backgroundImage?: string | null;
  backgroundDim?: number;
  backgroundBlur?: number;
  isMac: boolean;
}

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  recentRepos,
  workspaces = [],
  onSelectWorkspace,
  onCreateWorkspace,
  onRemoveRecent,
  onOpenedRepo,
  onLoadDemo,
  onPickerStatusChange,
  backgroundImage = null,
  backgroundDim = 65,
  backgroundBlur = 4,
  isMac,
}) => {
  const [tab, setTab] = useState<'open' | 'init' | 'clone'>('open');
  const [pathInput, setPathInput] = useState('');
  const [initBranch, setInitBranch] = useState('main');
  const [cloneUrl, setCloneUrl] = useState('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showFolderBrowser, setShowFolderBrowser] = useState(false);
  const [listing, setListing] = useState<FsListing | null>(null);

  const modKey = isMac ? '⌘' : 'Ctrl';

  const loadFolder = async (dir?: string) => {
    try {
      const res = await listDirectory(dir);
      setListing(res);
      setErrorBanner(null);
    } catch (err) {
      setListing(null);
      const msg = err instanceof Error ? err.message : 'Folder browser unavailable';
      setErrorBanner(msg);
      onPickerStatusChange({ kind: 'error', message: msg });
    }
  };

  useEffect(() => {
    if (showFolderBrowser && !listing) {
      loadFolder(pathInput || undefined);
    }
  }, [showFolderBrowser]);

  const handleBrowse = async () => {
    setErrorBanner(null);
    setBusy(true);
    onPickerStatusChange({ kind: 'pending', message: 'Waiting for folder picker...' });
    try {
      const selected = await pickNativeFolder();
      if (selected) {
        setPathInput(selected);
        onPickerStatusChange({ kind: 'idle' });
        if (tab === 'open') {
          const res = await openRealRepo(selected);
          await onOpenedRepo(res.root);
        }
      } else {
        onPickerStatusChange({ kind: 'idle' });
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Folder picker failed';
      const friendly = raw.toLowerCase().includes('not found')
        ? "Couldn't open the system folder dialog. Paste a folder path or browse folders below."
        : raw;
      setErrorBanner(friendly);
      onPickerStatusChange({ kind: 'error', message: 'Folder picker unavailable' });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async () => {
    setErrorBanner(null);
    const trimmed = pathInput.trim();
    if (!trimmed) {
      setErrorBanner('Please enter or select a folder path.');
      return;
    }

    setBusy(true);
    try {
      if (tab === 'open') {
        const res = await openRealRepo(trimmed);
        await onOpenedRepo(res.root);
      } else if (tab === 'init') {
        const res = await initRealRepo(trimmed, initBranch.trim() || 'main');
        await onOpenedRepo(res.root);
      } else {
        if (!cloneUrl.trim()) {
          setErrorBanner('Please enter a remote repository URL to clone.');
          return;
        }
        const res = await cloneRealRepo(cloneUrl.trim(), trimmed);
        await onOpenedRepo(res.root);
      }
      onPickerStatusChange({ kind: 'idle' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not access repository';
      setErrorBanner(msg);
      onPickerStatusChange({ kind: 'error', message: msg });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="kl-welcome-canvas" style={{ position: 'relative', overflow: 'hidden' }}>
      {backgroundImage && (
        <>
          <div
            style={{
              position: 'absolute',
              inset: -24,
              backgroundImage: `url("${backgroundImage}")`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              filter: `blur(${backgroundBlur}px)`,
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `rgba(9, 12, 12, ${Math.min(0.96, Math.max(0, backgroundDim / 100))})`,
              pointerEvents: 'none',
            }}
          />
        </>
      )}
      <div className="kl-welcome-card" style={{ position: 'relative', zIndex: 1 }}>
        {/* Card Header */}
        <div className="kl-welcome-header">
          <div className="kl-welcome-icon">
            <JejakGitMark variant="app" size={44} />
          </div>
          <div>
            <div style={{ marginBottom: 4 }}>
              <JejakGitWordmark fontSize={18} />
            </div>
            <h1 className="kl-welcome-title">Get Started with a Repository</h1>
            <p className="kl-welcome-sub">
              Clean multi-repo Git client for tracking every change.
            </p>
          </div>
        </div>

        {/* Segmented Action Tabs */}
        <div className="kl-seg-tabs" role="tablist" aria-label="Repository action">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'open'}
            className={`kl-seg-tab${tab === 'open' ? ' active' : ''}`}
            onClick={() => {
              setTab('open');
              setErrorBanner(null);
            }}
          >
            <Folder size={13} />
            <span>Open</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'init'}
            className={`kl-seg-tab${tab === 'init' ? ' active' : ''}`}
            onClick={() => {
              setTab('init');
              setErrorBanner(null);
            }}
          >
            <FolderPlus size={13} />
            <span>Create</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'clone'}
            className={`kl-seg-tab${tab === 'clone' ? ' active' : ''}`}
            onClick={() => {
              setTab('clone');
              setErrorBanner(null);
            }}
          >
            <DownloadCloud size={13} />
            <span>Clone</span>
          </button>
        </div>

        {/* Inline Error Alert Banner (only shown when error exists) */}
        {errorBanner && (
          <div className="kl-error-banner" role="alert">
            <div className="kl-error-left">
              <AlertCircle size={16} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              className="kl-icon-btn"
              style={{ width: 20, height: 20, color: '#FCA5A5' }}
              onClick={() => setErrorBanner(null)}
              title="Dismiss error"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* Tab Forms */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {tab === 'clone' && (
            <div>
              <label style={{ display: 'block', fontSize: 11, color: '#9AA4B2', marginBottom: 4 }}>
                Remote Repository URL
              </label>
              <input
                type="text"
                className="kl-input"
                placeholder="https://github.com/org/repo.git"
                value={cloneUrl}
                onChange={(e) => setCloneUrl(e.target.value)}
              />
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: 11, color: '#9AA4B2', marginBottom: 4 }}>
              {tab === 'clone' ? 'Destination Folder' : 'Repository Directory'}
            </label>
            <div className="kl-input-group">
              <input
                type="text"
                className="kl-input"
                placeholder="e.g. D:\path\to\repo"
                value={pathInput}
                onChange={(e) => setPathInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSubmit();
                }}
              />
              <button
                type="button"
                className="kl-browse-btn"
                onClick={handleBrowse}
                disabled={busy}
                title="Choose folder using system dialog"
              >
                <Folder size={14} />
                <span>Browse...</span>
              </button>
            </div>
          </div>

          {tab === 'init' && (
            <div>
              <label style={{ display: 'block', fontSize: 11, color: '#9AA4B2', marginBottom: 4 }}>
                Initial Branch Name (optional)
              </label>
              <input
                type="text"
                className="kl-input"
                placeholder="main"
                value={initBranch}
                onChange={(e) => setInitBranch(e.target.value)}
              />
            </div>
          )}

          {tab === 'open' && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button
                type="button"
                className="kl-show-all"
                onClick={() => setShowFolderBrowser((v) => !v)}
              >
                {showFolderBrowser ? 'Hide folder list' : 'Or browse folders here...'}
              </button>
            </div>
          )}

          {tab === 'open' && showFolderBrowser && listing && (
            <div className="kl-fb-box">
              <div className="kl-fb-bar">
                {listing.drives.map((drv) => (
                  <button
                    key={drv}
                    type="button"
                    className="kl-seg-btn"
                    style={{
                      border: '1px solid var(--border-input)',
                      color: listing.current.toUpperCase().startsWith(drv.toUpperCase())
                        ? 'var(--accent-text)'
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
                      border: '1px solid var(--border-input)',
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
              </div>
              <div className="kl-fb-list">
                {listing.folders.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    className="kl-fb-row"
                    onClick={() => {
                      setPathInput(f.path);
                      if (!f.isGitRepo) loadFolder(f.path);
                    }}
                    onDoubleClick={async () => {
                      if (f.isGitRepo) {
                        const res = await openRealRepo(f.path);
                        await onOpenedRepo(res.root);
                      } else {
                        loadFolder(f.path);
                      }
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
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
                          background: 'rgba(34, 197, 94, 0.12)',
                          border: '1px solid rgba(34, 197, 94, 0.35)',
                          borderRadius: 4,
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

          {tab === 'open' && (
            <button
              type="button"
              className="kl-cta-emerald"
              disabled={busy}
              onClick={handleSubmit}
            >
              <span>Open Repository</span>
            </button>
          )}

          {tab === 'init' && (
            <button
              type="button"
              className="kl-cta-purple"
              disabled={busy}
              onClick={handleSubmit}
            >
              <span>Create Repository</span>
            </button>
          )}

          {tab === 'clone' && (
            <button
              type="button"
              className="kl-cta-purple"
              disabled={busy}
              onClick={handleSubmit}
            >
              <span>Clone Repository</span>
            </button>
          )}
        </div>

        {/* Multi-Stack Workspaces */}
        {(workspaces.length > 0 || onCreateWorkspace) && (
          <div className="kl-recent-section" style={{ marginBottom: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.05em', color: '#6B7280', textTransform: 'uppercase' }}>
                Workspaces
              </span>
              {onCreateWorkspace && (
                <button
                  type="button"
                  className="kl-show-all"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  title="Group related repositories into a single workspace"
                  onClick={onCreateWorkspace}
                >
                  <Layers size={11} />
                  <span>+ New Workspace</span>
                </button>
              )}
            </div>
            {workspaces.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {workspaces.map((ws) => {
                  const token = TAB_GROUP_COLORS[ws.color] ?? TAB_GROUP_COLORS.indigo;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      className="kl-ws-quick-chip"
                      style={{
                        borderColor: token.border,
                        background: token.bg,
                        color: '#F8FAFC',
                        padding: '5px 10px',
                      }}
                      onClick={() => onSelectWorkspace?.(ws)}
                    >
                      <span className="kl-ws-dot" style={{ background: token.accent }} />
                      <span style={{ fontWeight: 600 }}>{ws.name}</span>
                      <span style={{ opacity: 0.7, fontSize: 10 }}>({ws.repos.length})</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Recent Repositories */}
        <div className="kl-recent-section">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.05em', color: '#6B7280', textTransform: 'uppercase' }}>
              Recent Repositories
            </span>
            <button
              type="button"
              className="kl-show-all"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              onClick={onLoadDemo}
            >
              <Sparkles size={11} />
              <span>Preview Demo Repo</span>
            </button>
          </div>

          {recentRepos.length === 0 ? (
            <div style={{ fontSize: 12, color: '#6B7280', padding: '4px 0' }}>
              No recent repositories yet. Open a folder above to get started.
            </div>
          ) : (
            recentRepos.map((repo) => {
              const name = repo.split(/[\\/]/).filter(Boolean).pop() || repo;
              return (
                <div
                  key={repo}
                  className="kl-recent-row"
                  onClick={async () => {
                    setErrorBanner(null);
                    try {
                      const res = await openRealRepo(repo);
                      await onOpenedRepo(res.root);
                    } catch (err) {
                      const msg = err instanceof Error ? err.message : 'Failed to open repository';
                      setErrorBanner(msg);
                      onPickerStatusChange({ kind: 'error', message: msg });
                    }
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <FolderGit2 size={14} color="var(--accent-text)" style={{ flexShrink: 0 }} />
                    <span style={{ fontWeight: 600, color: '#E6EDF3', whiteSpace: 'nowrap' }}>{name}</span>
                    <ChevronRight size={12} color="#6B7280" style={{ flexShrink: 0 }} />
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 11,
                        color: '#6B7280',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {repo}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="kl-icon-btn"
                    style={{ width: 22, height: 22 }}
                    title="Remove from recent"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveRecent(repo);
                    }}
                  >
                    <X size={12} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Quick Shortcut Footer Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 11, color: '#6B7280' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <kbd className="kl-kbd">{modKey}+O</kbd>
            <span>Open</span>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <kbd className="kl-kbd">{isMac ? '⌘⇧P' : 'Ctrl+Shift+P'}</kbd>
            <span>Palette</span>
          </span>
        </div>
      </div>
    </main>
  );
};
