import React from 'react';
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import type { TabGroup, TabRuntimeState, WorkspaceTab } from '../types';
import { getGroupStatusRollup, TAB_GROUP_COLORS } from '../utils/tabGroupHelpers';

interface TabGroupChipProps {
  group: TabGroup;
  memberTabs: WorkspaceTab[];
  runtimeByTabId: Record<string, TabRuntimeState>;
  isActiveWithin: boolean;
  isDropTarget: boolean;
  isContextActive: boolean;
  onToggleOrFocus: (altKey: boolean) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onDragEnd: () => void;
}

export const TabGroupChip: React.FC<TabGroupChipProps> = ({
  group,
  memberTabs,
  runtimeByTabId,
  isActiveWithin,
  isDropTarget,
  isContextActive,
  onToggleOrFocus,
  onContextMenu,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
}) => {
  const token = TAB_GROUP_COLORS[group.color] ?? TAB_GROUP_COLORS.purple;
  const rollup = getGroupStatusRollup(memberTabs, runtimeByTabId);

  const tooltipLines = [
    `${group.name} (${rollup.memberCount} tab${rollup.memberCount === 1 ? '' : 's'})`,
    group.collapsed ? 'Click to expand • Alt+Click to focus' : 'Click to collapse • Alt+Click to focus',
  ];
  if (rollup.dirtyReposCount > 0) {
    tooltipLines.push(
      `${rollup.dirtyReposCount} repo${rollup.dirtyReposCount === 1 ? '' : 's'} with uncommitted changes`
    );
  }
  if (rollup.hasError) {
    tooltipLines.push('Contains repository error(s)');
  }

  return (
    <button
      type="button"
      data-group-id={group.id}
      draggable
      className={`kl-tab-group-chip${group.collapsed ? ' collapsed' : ''}${
        isActiveWithin ? ' has-active' : ''
      }${isDropTarget ? ' drop-target' : ''}${isContextActive ? ' kl-ctx-active' : ''}`}
      style={{
        background: isDropTarget ? token.border : token.bg,
        borderColor: isDropTarget ? token.accent : token.border,
        color: '#F8FAFC',
        ['--group-accent' as string]: token.accent,
      }}
      title={tooltipLines.join('\n')}
      onClick={(e) => {
        e.stopPropagation();
        onToggleOrFocus(e.altKey);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onContextMenu(e);
      }}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      <span
        className="kl-tab-group-dot"
        style={{ background: token.accent }}
      />
      <span className="kl-tab-group-chev" style={{ color: token.accent }}>
        {group.collapsed ? <ChevronRight size={11} /> : <ChevronDown size={11} />}
      </span>
      <span className="kl-tab-group-name">{group.name}</span>

      {group.collapsed && (
        <span
          className="kl-tab-group-count tabular-nums"
          style={{ color: token.accent }}
        >
          {rollup.memberCount}
        </span>
      )}

      {rollup.isBusy && (
        <Loader2 size={10} className="kl-spin" color={token.accent} />
      )}
      {group.collapsed && rollup.hasError && (
        <span
          className="kl-tab-group-status-dot error"
          title="Repository error in group"
        />
      )}
      {group.collapsed && rollup.dirtyReposCount > 0 && (
        <span
          className="kl-tab-group-status-dot dirty"
          title={`${rollup.dirtyReposCount} repo${
            rollup.dirtyReposCount === 1 ? '' : 's'
          } with uncommitted changes`}
        />
      )}
    </button>
  );
};
