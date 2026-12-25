import React from 'react';
import {
  Command,
  FileDiff,
  GitCommitHorizontal,
  History,
  Layers,
  PanelLeft,
  Settings,
  SquareTerminal,
  Terminal,
} from 'lucide-react';

export type WorkspaceViewMode = 'history' | 'changes' | 'reflog';

interface ActivityRailProps {
  hasRepo: boolean;
  workspaceView: WorkspaceViewMode;
  onWorkspaceViewChange: (view: WorkspaceViewMode) => void;
  workspaceSidebarOpen?: boolean;
  onToggleWorkspaceSidebar?: () => void;
  workspaceRepoCount?: number;
  workspaceBusy?: boolean;
  refsDrawerOpen: boolean;
  onToggleRefsDrawer: () => void;
  dirtyCount: number;
  conflictCount: number;
  logOpen: boolean;
  onToggleLog: () => void;
  terminalOpen?: boolean;
  onToggleTerminal?: () => void;
  onOpenPalette: () => void;
  onOpenSettings: () => void;
  isMac: boolean;
}

export const ActivityRail: React.FC<ActivityRailProps> = ({
  hasRepo,
  workspaceView,
  onWorkspaceViewChange,
  workspaceSidebarOpen = false,
  onToggleWorkspaceSidebar,
  workspaceRepoCount = 0,
  workspaceBusy = false,
  refsDrawerOpen,
  onToggleRefsDrawer,
  dirtyCount,
  conflictCount,
  logOpen,
  onToggleLog,
  terminalOpen = false,
  onToggleTerminal,
  onOpenPalette,
  onOpenSettings,
  isMac,
}) => {
  const modKey = isMac ? '⌘' : 'Ctrl';

  return (
    <aside className="kl-activity-rail" aria-label="Workspace navigation">
      <div className="kl-rail-group">
        {onToggleWorkspaceSidebar && (
          <button
            type="button"
            className={`kl-rail-btn${workspaceSidebarOpen ? ' active-soft' : ''}`}
            onClick={onToggleWorkspaceSidebar}
            title="Toggle Multi-Stack Workspaces Sidebar"
            aria-label="Workspaces"
          >
            <Layers size={18} />
            {workspaceBusy ? (
              <span className="kl-rail-badge dirty">•</span>
            ) : workspaceRepoCount > 0 ? (
              <span className="kl-rail-badge tabular-nums">{workspaceRepoCount}</span>
            ) : null}
          </button>
        )}

        <button
          type="button"
          className={`kl-rail-btn${workspaceView === 'history' ? ' active' : ''}`}
          disabled={!hasRepo}
          onClick={() => onWorkspaceViewChange('history')}
          title={`Commit History (${modKey}+1 view)`}
          aria-label="Commit History"
        >
          <GitCommitHorizontal size={18} />
        </button>

        <button
          type="button"
          className={`kl-rail-btn${workspaceView === 'changes' ? ' active' : ''}`}
          disabled={!hasRepo}
          onClick={() => onWorkspaceViewChange('changes')}
          title={`Working Changes & Commit (${dirtyCount} changed)`}
          aria-label="Working Changes"
        >
          <FileDiff size={18} />
          {hasRepo && conflictCount > 0 ? (
            <span className="kl-rail-badge conflict tabular-nums">{conflictCount}</span>
          ) : hasRepo && dirtyCount > 0 ? (
            <span className="kl-rail-badge dirty tabular-nums">
              {dirtyCount > 99 ? '99+' : dirtyCount}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          className={`kl-rail-btn${workspaceView === 'reflog' ? ' active' : ''}`}
          disabled={!hasRepo}
          onClick={() => onWorkspaceViewChange('reflog')}
          title="Reflog Time Machine"
          aria-label="Reflog Time Machine"
        >
          <History size={18} />
        </button>

        <button
          type="button"
          className={`kl-rail-btn${
            hasRepo && workspaceView === 'history' && refsDrawerOpen ? ' active-soft' : ''
          }`}
          disabled={!hasRepo || workspaceView !== 'history'}
          onClick={onToggleRefsDrawer}
          title={
            workspaceView !== 'history'
              ? 'Refs drawer available in History view'
              : refsDrawerOpen
              ? 'Hide Branches & Refs drawer'
              : 'Show Branches & Refs drawer'
          }
          aria-label="Toggle Refs Drawer"
        >
          <PanelLeft size={18} />
        </button>
      </div>

      <div className="kl-rail-group">
        {onToggleWorkspaceSidebar && (
          <button
            type="button"
            className={`kl-rail-btn${workspaceSidebarOpen ? ' active-soft' : ''}`}
            onClick={onToggleWorkspaceSidebar}
            title="Toggle Multi-Stack Workspaces Sidebar"
            aria-label="Workspaces"
          >
            <Layers size={18} />
            {workspaceBusy ? (
              <span className="kl-rail-badge dirty">•</span>
            ) : workspaceRepoCount > 0 ? (
              <span className="kl-rail-badge tabular-nums">{workspaceRepoCount}</span>
            ) : null}
          </button>
        )}

        {onToggleTerminal && (
          <button
            type="button"
            className={`kl-rail-btn${terminalOpen ? ' active-soft' : ''}`}
            onClick={onToggleTerminal}
            title={`Toggle Integrated Terminal (${modKey}+\`)`}
            aria-label="Toggle Integrated Terminal"
          >
            <SquareTerminal size={17} />
          </button>
        )}

        <button
          type="button"
          className={`kl-rail-btn${logOpen ? ' active-soft' : ''}`}
          onClick={onToggleLog}
          title="Toggle Git Activity Log"
          aria-label="Toggle Activity Log"
        >
          <Terminal size={17} />
        </button>

        <button
          type="button"
          className="kl-rail-btn"
          onClick={onOpenPalette}
          title={`Command Palette (${modKey}+K)`}
          aria-label="Command Palette"
        >
          <Command size={17} />
        </button>

        <button
          type="button"
          className="kl-rail-btn"
          onClick={onOpenSettings}
          title={`Settings (${modKey}+,)`}
          aria-label="Settings"
        >
          <Settings size={17} />
        </button>
      </div>
    </aside>
  );
};
