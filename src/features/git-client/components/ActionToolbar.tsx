import React from 'react';
import {
  Folder,
  RefreshCw,
  CloudDownload,
  ArrowDown,
  ArrowUp,
  GitBranch,
  Archive,
  ArchiveRestore,
  Search,
  ChevronDown,
  AlertTriangle,
  Terminal,
  Undo2,
} from 'lucide-react';
import { SplitActionButton, type SplitMenuItem } from './SplitActionButton';
import type { GitRemoteAction } from '../api/gitApi';
import type { ExternalToolId, ExternalToolInfo } from '../types';

export type ToolbarOverlay =
  | 'none'
  | 'repo'
  | 'branch-left'
  | 'branch-center'
  | 'fetch'
  | 'pull'
  | 'push'
  | 'stash'
  | 'pop'
  | 'tools'
  | 'context';

interface ActionToolbarProps {
  hasRepo: boolean;
  repoName: string;
  branchName: string;
  isDetached?: boolean;
  ahead: number;
  behind: number;
  stashCount: number;
  hasRemotes: boolean;
  isMock: boolean;
  busyAction: string | null;
  activeOverlay: ToolbarOverlay;
  onSetOverlay: (overlay: ToolbarOverlay) => void;
  repoAnchorRef: React.RefObject<HTMLButtonElement | null>;
  branchLeftAnchorRef: React.RefObject<HTMLButtonElement | null>;
  branchCenterAnchorRef?: React.RefObject<HTMLButtonElement | null>;
  stashAnchorRef: React.RefObject<HTMLDivElement | null>;
  popAnchorRef: React.RefObject<HTMLDivElement | null>;
  onRefresh: () => void;
  onUndoLastCommit?: () => void;
  undoTitle?: string;
  onRemoteAction: (action: GitRemoteAction) => void;
  onForcePushLease: () => void;
  onFocusFilter: () => void;
  onOpenPalette: () => void;
  onOpenSettings?: () => void;
  externalTools?: ExternalToolInfo[];
  onOpenExternalTool?: (toolId: ExternalToolId) => void;
  isMac: boolean;
}

export const ActionToolbar: React.FC<ActionToolbarProps> = ({
  hasRepo,
  repoName,
  branchName,
  isDetached = false,
  ahead,
  behind,
  stashCount,
  hasRemotes,
  isMock,
  busyAction,
  activeOverlay,
  onSetOverlay,
  repoAnchorRef,
  branchLeftAnchorRef,
  stashAnchorRef,
  popAnchorRef,
  onRefresh,
  onUndoLastCommit,
  undoTitle,
  onRemoteAction,
  onForcePushLease,
  onFocusFilter,
  onOpenPalette,
  externalTools = [],
  onOpenExternalTool,
  isMac,
}) => {
  const modKey = isMac ? '⌘' : 'Ctrl';
  const noRemoteReason = !hasRemotes && !isMock ? 'No remote configured' : undefined;

  const fetchItems: SplitMenuItem[] = [
    { id: 'fetch-origin', label: 'Fetch origin', disabled: Boolean(noRemoteReason), disabledReason: noRemoteReason, onSelect: () => onRemoteAction('fetch-origin') },
    { id: 'fetch-all', label: 'Fetch all remotes', disabled: Boolean(noRemoteReason), disabledReason: noRemoteReason, onSelect: () => onRemoteAction('fetch-all') },
    { id: 'fetch-prune', label: 'Fetch & prune (--prune)', disabled: Boolean(noRemoteReason), disabledReason: noRemoteReason, onSelect: () => onRemoteAction('fetch-prune') },
  ];

  const pullItems: SplitMenuItem[] = [
    { id: 'pull-merge', label: 'Pull (fast-forward / merge)', disabled: Boolean(noRemoteReason), disabledReason: noRemoteReason, onSelect: () => onRemoteAction('pull') },
    { id: 'pull-rebase', label: 'Pull with rebase (--rebase)', disabled: Boolean(noRemoteReason), disabledReason: noRemoteReason, onSelect: () => onRemoteAction('pull-rebase') },
    { id: 'pull-ff', label: 'Pull fast-forward only (--ff-only)', disabled: Boolean(noRemoteReason), disabledReason: noRemoteReason, onSelect: () => onRemoteAction('pull-ff') },
  ];

  const pushItems: SplitMenuItem[] = [
    { id: 'push-default', label: 'Push', disabled: Boolean(noRemoteReason), disabledReason: noRemoteReason, onSelect: () => onRemoteAction('push') },
    { id: 'push-upstream', label: 'Push & set upstream (-u)', disabled: Boolean(noRemoteReason), disabledReason: noRemoteReason, onSelect: () => onRemoteAction('push-upstream') },
    { id: 'push-tags', label: 'Push tags (--tags)', disabled: Boolean(noRemoteReason), disabledReason: noRemoteReason, onSelect: () => onRemoteAction('push-tags') },
    { id: 'push-force', label: 'Force push (--force-with-lease)', destructive: true, disabled: Boolean(noRemoteReason), disabledReason: noRemoteReason, onSelect: onForcePushLease },
  ];

  return (
    <header className="kl-context-bar">
      {/* Left: Inline Breadcrumb Context Switcher */}
      <div className="kl-ctx-breadcrumb">
        <button
          ref={repoAnchorRef}
          type="button"
          className={`kl-crumb-btn${activeOverlay === 'repo' ? ' active' : ''}`}
          onClick={() => onSetOverlay(activeOverlay === 'repo' ? 'none' : 'repo')}
          title={`Switch or open repository (${modKey}+O)`}
        >
          <Folder size={13} color="var(--accent-text)" />
          <span className="kl-crumb-text">{hasRepo ? repoName : 'No Repository'}</span>
          <ChevronDown size={12} className="kl-crumb-caret" />
        </button>

        {hasRepo && (
          <>
            <span className="kl-crumb-sep" aria-hidden="true">/</span>
            <button
              ref={branchLeftAnchorRef}
              type="button"
              className={`kl-crumb-btn${
                activeOverlay === 'branch-left' || activeOverlay === 'branch-center' ? ' active' : ''
              }`}
              onClick={() =>
                onSetOverlay(activeOverlay === 'branch-left' ? 'none' : 'branch-left')
              }
              title={`Switch or create branch (${modKey}+B)`}
            >
              <GitBranch size={13} color="var(--accent-cyan)" />
              <span className="kl-crumb-text">{branchName}</span>
              <ChevronDown size={12} className="kl-crumb-caret" />
            </button>

            {isDetached && (
              <span
                className="kl-detached-inline-pill"
                title="Detached HEAD state — create or checkout a branch"
              >
                <AlertTriangle size={11} />
                <span>Detached</span>
              </span>
            )}
          </>
        )}
      </div>

      {/* Center: Sleek Command & Search Trigger */}
      <div className="kl-ctx-search-wrap">
        <button
          type="button"
          className="kl-cmd-trigger"
          onClick={onOpenPalette}
          title={`Search commands & jump (${isMac ? '⌘⇧P' : 'Ctrl+Shift+P'})`}
        >
          <Search size={13} className="kl-cmd-trigger-icon" />
          <span className="kl-cmd-trigger-placeholder">
            Search commits, files, or run command...
          </span>
          <kbd className="kl-kbd">{isMac ? '⌘⇧P' : 'Ctrl+Shift+P'}</kbd>
        </button>

        {hasRepo && (
          <button
            type="button"
            className="kl-ctx-filter-mini"
            onClick={onFocusFilter}
            title={`Filter commits (${modKey}+F)`}
          >
            <kbd className="kl-kbd">{modKey}+F</kbd>
          </button>
        )}
      </div>

      {/* Right: Compact Single-Line Segmented Sync Group */}
      <div className="kl-sync-pill-group" role="group" aria-label="Git sync actions">
        <button
          type="button"
          className="kl-seg-btn kl-seg-icon-only"
          disabled={!hasRepo}
          title={!hasRepo ? 'Open a repository first' : 'Refresh repository (F5)'}
          onClick={onRefresh}
        >
          <RefreshCw size={13} />
        </button>

        {onUndoLastCommit && (
          <>
            <span className="kl-seg-sep" />
            <button
              type="button"
              className="kl-seg-btn"
              disabled={!hasRepo || isMock || busyAction !== null}
              title={
                !hasRepo || isMock
                  ? 'Open a local repository first'
                  : undoTitle || 'Undo last commit (git reset --soft HEAD~1)'
              }
              onClick={onUndoLastCommit}
            >
              <Undo2 size={13} />
              <span className="kl-seg-label">Undo</span>
            </button>
          </>
        )}

        <span className="kl-seg-sep" />

        <SplitActionButton
          label="Fetch"
          icon={<CloudDownload size={13} />}
          disabled={!hasRepo}
          busy={busyAction?.startsWith('fetch')}
          title="Fetch & prune remotes"
          isMenuOpen={activeOverlay === 'fetch'}
          onToggleMenu={() => onSetOverlay(activeOverlay === 'fetch' ? 'none' : 'fetch')}
          onCloseMenu={() => onSetOverlay('none')}
          onPrimaryClick={() => onRemoteAction('fetch-prune')}
          items={fetchItems}
        />

        <span className="kl-seg-sep" />

        <SplitActionButton
          label="Pull"
          icon={<ArrowDown size={13} />}
          badge={behind > 0 ? `↓${behind}` : null}
          badgeTone="behind"
          disabled={!hasRepo}
          busy={busyAction?.startsWith('pull')}
          title="Pull from upstream"
          isMenuOpen={activeOverlay === 'pull'}
          onToggleMenu={() => onSetOverlay(activeOverlay === 'pull' ? 'none' : 'pull')}
          onCloseMenu={() => onSetOverlay('none')}
          onPrimaryClick={() => onRemoteAction('pull')}
          items={pullItems}
        />

        <span className="kl-seg-sep" />

        <SplitActionButton
          label="Push"
          icon={<ArrowUp size={13} />}
          badge={ahead > 0 ? `↑${ahead}` : null}
          badgeTone="ahead"
          disabled={!hasRepo}
          busy={busyAction?.startsWith('push')}
          title="Push to upstream"
          isMenuOpen={activeOverlay === 'push'}
          onToggleMenu={() => onSetOverlay(activeOverlay === 'push' ? 'none' : 'push')}
          onCloseMenu={() => onSetOverlay('none')}
          onPrimaryClick={() => onRemoteAction('push')}
          items={pushItems}
        />

        <span className="kl-seg-sep" />

        {/* Stash Split Pill */}
        <div ref={stashAnchorRef} className={`kl-split-btn kl-seg-item${!hasRepo ? ' disabled' : ''}`}>
          <button
            type="button"
            className="kl-seg-btn kl-split-main"
            disabled={!hasRepo || busyAction === 'stash'}
            title={!hasRepo ? 'Open a repository first' : 'Quick stash changes'}
            onClick={() => onRemoteAction('stash')}
          >
            <Archive size={13} />
            <span className="kl-seg-label">Stash</span>
          </button>
          <button
            type="button"
            className="kl-seg-caret"
            disabled={!hasRepo}
            title="Stash options"
            onClick={() => onSetOverlay(activeOverlay === 'stash' ? 'none' : 'stash')}
          >
            <ChevronDown size={11} />
          </button>
        </div>

        <span className="kl-seg-sep" />

        {/* Pop / Stash Manager Split Pill */}
        <div ref={popAnchorRef} className={`kl-split-btn kl-seg-item${!hasRepo ? ' disabled' : ''}`}>
          <button
            type="button"
            className="kl-seg-btn kl-split-main"
            disabled={!hasRepo || busyAction === 'pop'}
            title={!hasRepo ? 'Open a repository first' : 'Pop latest stash'}
            onClick={() => onRemoteAction('pop')}
          >
            <ArchiveRestore size={13} />
            {stashCount > 0 && (
              <span className="kl-seg-badge neutral tabular-nums">{stashCount}</span>
            )}
          </button>
          <button
            type="button"
            className="kl-seg-caret"
            disabled={!hasRepo}
            title="View & manage all stashes"
            onClick={() => onSetOverlay(activeOverlay === 'pop' ? 'none' : 'pop')}
          >
            <ChevronDown size={11} />
          </button>
        </div>

        {onOpenExternalTool && externalTools.some((t) => t.available) && (
          <>
            <span className="kl-seg-sep" />
            <SplitActionButton
              label=""
              icon={<Terminal size={13} />}
              disabled={!hasRepo || isMock}
              title={!hasRepo || isMock ? 'Open a local repository first' : 'Open repository in external tool'}
              isMenuOpen={activeOverlay === 'tools'}
              onToggleMenu={() => onSetOverlay(activeOverlay === 'tools' ? 'none' : 'tools')}
              onCloseMenu={() => onSetOverlay('none')}
              onPrimaryClick={() => {
                const first = externalTools.find((t) => t.available);
                if (first) onOpenExternalTool(first.id);
              }}
              items={externalTools
                .filter((t) => t.available)
                .map((t) => ({
                  id: `tb-tool-${t.id}`,
                  label: t.name,
                  onSelect: () => onOpenExternalTool(t.id),
                }))}
            />
          </>
        )}
      </div>
    </header>
  );
};
