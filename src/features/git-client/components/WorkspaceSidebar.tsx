import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ChevronDown,
  CloudDownload,
  ExternalLink,
  FolderGit2,
  GitBranch,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  ProjectWorkspace,
  WorkspaceRepoSummary,
} from '../types';
import { normalizeRepoPathKey } from '../api/gitApi';
import { TAB_GROUP_COLORS } from '../utils/tabGroupHelpers';
import { PopoverPortal } from './PopoverPortal';
import { SplitActionButton, type SplitMenuItem } from './SplitActionButton';
import type { WorkspaceBatchAction } from '../hooks/useWorkspaces';

interface WorkspaceSidebarProps {
  isOpen: boolean;
  workspaces: ProjectWorkspace[];
  activeWorkspace: ProjectWorkspace | null;
  activeRepoPath: string | null;
  openRepoPaths: string[];
  summaryByRepoPath: Record<string, WorkspaceRepoSummary>;
  batchBusy: boolean;
  onSelectWorkspace: (workspaceId: string) => void;
  onSelectSpace: (repoPath: string) => void;
  onBatchAction: (workspaceId: string, action: WorkspaceBatchAction) => void;
  onOpenAllTabs: (workspaceId: string) => void;
  onCreateWorkspace: () => void;
  onEditWorkspace: (workspace: ProjectWorkspace) => void;
  onDeleteWorkspace: (workspaceId: string) => void;
  onSaveOpenTabsAsWorkspace?: () => void;
  canSaveOpenTabs?: boolean;
  isMac: boolean;
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  isOpen,
  workspaces,
  activeWorkspace,
  activeRepoPath,
  openRepoPaths,
  summaryByRepoPath,
  batchBusy,
  onSelectWorkspace,
  onSelectSpace,
  onBatchAction,
  onOpenAllTabs,
  onCreateWorkspace,
  onEditWorkspace,
  onDeleteWorkspace,
  onSaveOpenTabsAsWorkspace,
  canSaveOpenTabs = false,
  isMac,
}) => {
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [pullMenuOpen, setPullMenuOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const switcherRef = useRef<HTMLButtonElement | null>(null);

  const modKey = isMac ? '⌘' : 'Ctrl';

  const openKeySet = useMemo(
    () => new Set(openRepoPaths.map((p) => normalizeRepoPathKey(p))),
    [openRepoPaths]
  );

  const activeKey = activeRepoPath ? normalizeRepoPathKey(activeRepoPath) : '';

  const filteredRepos = useMemo(() => {
    if (!activeWorkspace) return [];
    const q = filterQuery.trim().toLowerCase();
    if (!q) return activeWorkspace.repos;
    return activeWorkspace.repos.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        r.path.toLowerCase().includes(q)
    );
  }, [activeWorkspace, filterQuery]);

  const totalBehind = useMemo(() => {
    if (!activeWorkspace) return 0;
    return activeWorkspace.repos.reduce((acc, r) => {
      const sum = summaryByRepoPath[normalizeRepoPathKey(r.path)];
      return acc + (sum?.behind ?? 0);
    }, 0);
  }, [activeWorkspace, summaryByRepoPath]);

  const anyBusy = useMemo(() => {
    if (batchBusy) return true;
    if (!activeWorkspace) return false;
    return activeWorkspace.repos.some(
      (r) => summaryByRepoPath[normalizeRepoPathKey(r.path)]?.isBusy
    );
  }, [activeWorkspace, batchBusy, summaryByRepoPath]);

  if (!isOpen) return null;

  const activeToken = activeWorkspace
    ? TAB_GROUP_COLORS[activeWorkspace.color] ?? TAB_GROUP_COLORS.indigo
    : TAB_GROUP_COLORS.indigo;

  const pullItems: SplitMenuItem[] = activeWorkspace
    ? [
        {
          id: 'ws-pull-default',
          label: 'Pull All (fast-forward / merge)',
          onSelect: () => onBatchAction(activeWorkspace.id, 'pull'),
        },
        {
          id: 'ws-pull-ff',
          label: 'Pull All (--ff-only)',
          onSelect: () => onBatchAction(activeWorkspace.id, 'pull-ff'),
        },
        {
          id: 'ws-pull-rebase',
          label: 'Pull All (--rebase)',
          onSelect: () => onBatchAction(activeWorkspace.id, 'pull-rebase'),
        },
      ]
    : [];

  return (
    <aside className="kl-workspace-sidebar" aria-label="Workspaces">
      <div className="kl-ws-header">
        <div className="kl-ws-header-top">
          <button
            ref={switcherRef}
            type="button"
            className="kl-ws-switcher-btn"
            onClick={() => setSwitcherOpen((v) => !v)}
            title="Switch or manage workspaces"
          >
            <span
              className="kl-ws-dot"
              style={{ background: activeWorkspace ? activeToken.accent : '#64748B' }}
            />
            <span className="kl-ws-title">
              {activeWorkspace ? activeWorkspace.name : 'Workspaces'}
            </span>
            {activeWorkspace && (
              <span className="kl-ws-count tabular-nums">
                {activeWorkspace.repos.length}
              </span>
            )}
            <ChevronDown size={13} className="kl-ws-chev" />
          </button>

          <div className="kl-ws-header-actions">
            {activeWorkspace && (
              <button
                type="button"
                className="kl-icon-btn"
                title="Edit Workspace"
                onClick={() => onEditWorkspace(activeWorkspace)}
              >
                <Pencil size={13} />
              </button>
            )}
            <button
              type="button"
              className="kl-icon-btn"
              title="New Workspace"
              onClick={onCreateWorkspace}
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <PopoverPortal
          isOpen={switcherOpen}
          anchorEl={switcherRef.current}
          onClose={() => setSwitcherOpen(false)}
          width={260}
        >
          <div className="kl-pop-body" style={{ padding: '6px 0' }}>
            <div className="kl-pop-sec-hdr">
              <span>WORKSPACES</span>
              <span className="kl-counter-pill">{workspaces.length}</span>
            </div>

            {workspaces.length === 0 ? (
              <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text-muted)' }}>
                No workspaces created yet.
              </div>
            ) : (
              workspaces.map((ws) => {
                const token = TAB_GROUP_COLORS[ws.color] ?? TAB_GROUP_COLORS.indigo;
                const isSelected = ws.id === activeWorkspace?.id;
                return (
                  <div
                    key={ws.id}
                    className={`kl-pop-row${isSelected ? ' current' : ''}`}
                    onClick={() => {
                      setSwitcherOpen(false);
                      onSelectWorkspace(ws.id);
                    }}
                  >
                    <div className="kl-pop-row-left" style={{ flex: 1, minWidth: 0 }}>
                      <span
                        className="kl-ws-dot"
                        style={{ background: token.accent }}
                      />
                      <span className="kl-ws-pop-name">{ws.name}</span>
                    </div>
                    <div className="kl-ws-pop-right">
                      <span className="kl-counter-pill">{ws.repos.length}</span>
                      <button
                        type="button"
                        className="kl-icon-btn"
                        title="Edit workspace"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSwitcherOpen(false);
                          onEditWorkspace(ws);
                        }}
                      >
                        <Pencil size={11} />
                      </button>
                      <button
                        type="button"
                        className="kl-icon-btn"
                        title="Delete workspace"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteWorkspace(ws.id);
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}

            <div className="kl-pop-divider" />
            <button
              type="button"
              className="kl-pop-action"
              onClick={() => {
                setSwitcherOpen(false);
                onCreateWorkspace();
              }}
            >
              <Plus size={13} />
              <span>Create New Workspace...</span>
            </button>
            {canSaveOpenTabs && onSaveOpenTabsAsWorkspace && (
              <button
                type="button"
                className="kl-pop-action"
                onClick={() => {
                  setSwitcherOpen(false);
                  onSaveOpenTabsAsWorkspace();
                }}
              >
                <Layers size={13} />
                <span>Save Open Tabs as Workspace</span>
              </button>
            )}
          </div>
        </PopoverPortal>

        {activeWorkspace && (
          <div className="kl-ws-actions">
            <SplitActionButton
              label="Pull All"
              icon={<ArrowDown size={13} />}
              badge={totalBehind > 0 ? `↓${totalBehind}` : null}
              badgeTone="behind"
              disabled={activeWorkspace.repos.length === 0}
              busy={anyBusy}
              title={`Pull all ${activeWorkspace.repos.length} repos in ${activeWorkspace.name}`}
              isMenuOpen={pullMenuOpen}
              onToggleMenu={() => setPullMenuOpen((v) => !v)}
              onCloseMenu={() => setPullMenuOpen(false)}
              onPrimaryClick={() => onBatchAction(activeWorkspace.id, 'pull')}
              items={pullItems}
            />

            <button
              type="button"
              className="kl-ws-tool-btn"
              disabled={activeWorkspace.repos.length === 0 || anyBusy}
              title="Fetch & prune all repos in workspace"
              onClick={() => onBatchAction(activeWorkspace.id, 'fetch-prune')}
            >
              <CloudDownload size={13} />
            </button>

            <button
              type="button"
              className="kl-ws-tool-btn"
              disabled={activeWorkspace.repos.length === 0 || anyBusy}
              title="Refresh all repo statuses"
              onClick={() => onBatchAction(activeWorkspace.id, 'refresh')}
            >
              <RefreshCw size={13} className={anyBusy ? 'kl-spin' : ''} />
            </button>

            <button
              type="button"
              className="kl-ws-tool-btn"
              disabled={activeWorkspace.repos.length === 0}
              title="Open all spaces as tabs"
              onClick={() => onOpenAllTabs(activeWorkspace.id)}
            >
              <ExternalLink size={13} />
            </button>
          </div>
        )}

        {activeWorkspace && activeWorkspace.repos.length > 5 && (
          <div className="kl-ws-filter">
            <div className="kl-filter-box">
              <Search size={12} className="kl-filter-icon" />
              <input
                type="text"
                className="kl-filter-input"
                placeholder="Filter spaces..."
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
              />
            </div>
          </div>
        )}
      </div>

      <div className="kl-ws-list">
        {!activeWorkspace ? (
          <div className="kl-ws-empty">
            <Layers size={28} strokeWidth={1.5} color="var(--text-muted)" />
            <div className="kl-ws-empty-title">Multi-Stack Workspaces</div>
            <p className="kl-ws-empty-desc">
              Group backend, frontend, android, and desktop repos into 1 workspace to switch fast and Pull All at once.
            </p>
            <button
              type="button"
              className="kl-ws-create-btn"
              onClick={onCreateWorkspace}
            >
              <Plus size={14} />
              <span>Create Workspace</span>
            </button>
            {canSaveOpenTabs && onSaveOpenTabsAsWorkspace && (
              <button
                type="button"
                className="kl-ws-secondary-btn"
                onClick={onSaveOpenTabsAsWorkspace}
              >
                Save Open Tabs as Workspace
              </button>
            )}
          </div>
        ) : activeWorkspace.repos.length === 0 ? (
          <div className="kl-ws-empty">
            <FolderGit2 size={24} strokeWidth={1.5} color="var(--text-muted)" />
            <div className="kl-ws-empty-title">No Spaces Added</div>
            <p className="kl-ws-empty-desc">
              Add repositories to {activeWorkspace.name} to switch between stacks.
            </p>
            <button
              type="button"
              className="kl-ws-create-btn"
              onClick={() => onEditWorkspace(activeWorkspace)}
            >
              <Plus size={14} />
              <span>Add Repositories</span>
            </button>
          </div>
        ) : filteredRepos.length === 0 ? (
          <div className="kl-ws-empty" style={{ paddingTop: 24 }}>
            <p className="kl-ws-empty-desc">No spaces match "{filterQuery}".</p>
          </div>
        ) : (
          filteredRepos.map((repo, index) => {
            const key = normalizeRepoPathKey(repo.path);
            const isCurrent = Boolean(activeKey && key === activeKey);
            const isOpenInTab = openKeySet.has(key);
            const sum = summaryByRepoPath[key];
            const shortcutNum = index < 9 ? index + 1 : null;
            const spaceColor = repo.color
              ? TAB_GROUP_COLORS[repo.color]?.accent
              : activeToken.accent;

            return (
              <button
                key={repo.id}
                type="button"
                className={`kl-space-item${isCurrent ? ' active' : ''}`}
                title={`${repo.label}\n${repo.path}${shortcutNum ? `\nShortcut: ${modKey}+Alt+${shortcutNum}` : ''}`}
                onClick={() => onSelectSpace(repo.path)}
              >
                <div className="kl-space-top">
                  <div className="kl-space-name-wrap">
                    <span
                      className="kl-space-dot"
                      style={{ background: spaceColor }}
                    />
                    <span className="kl-space-label">{repo.label}</span>
                  </div>
                  <div className="kl-space-badges">
                    {sum?.isBusy && (
                      <Loader2 size={11} className="kl-spin" color="var(--accent-text)" />
                    )}
                    {sum?.hasError && (
                      <span
                        className="kl-space-err"
                        title={sum.errorMessage || 'Repository error'}
                      >
                        <AlertTriangle size={11} />
                      </span>
                    )}
                    {sum && sum.dirtyCount > 0 && (
                      <span className="kl-space-pill dirty tabular-nums" title={`${sum.dirtyCount} uncommitted change(s)`}>
                        *{sum.dirtyCount}
                      </span>
                    )}
                    {shortcutNum && (
                      <span className="kl-space-kbd tabular-nums">
                        {shortcutNum}
                      </span>
                    )}
                  </div>
                </div>

                <div className="kl-space-meta">
                  <span className="kl-space-branch">
                    <GitBranch size={11} />
                    <span>{sum?.branch || (isOpenInTab ? 'loading...' : 'not opened')}</span>
                  </span>

                  <span className="kl-space-sync tabular-nums">
                    {sum && sum.ahead > 0 && (
                      <span className="kl-space-ahead" title={`${sum.ahead} commit(s) ahead`}>
                        ↑{sum.ahead}
                      </span>
                    )}
                    {sum && sum.behind > 0 && (
                      <span className="kl-space-behind" title={`${sum.behind} commit(s) behind`}>
                        ↓{sum.behind}
                      </span>
                    )}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
