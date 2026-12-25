import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Eye,
  GitBranch,
  Loader2,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  TabGroup,
  TabGroupColorKey,
  TabRuntimeState,
  WorkspaceTab,
} from '../types';
import { PopoverPortal } from './PopoverPortal';
import { TabGroupChip } from './TabGroupChip';
import {
  TabGroupEditorPopover,
  type TabGroupEditorTarget,
} from './TabGroupEditorPopover';
import {
  buildTabBarSegments,
  TAB_GROUP_COLORS,
} from '../utils/tabGroupHelpers';
import { JejakGitMark, JejakGitWordmark } from '../../../components/BrandMark';

type DragPayload =
  | { kind: 'tab'; id: string }
  | { kind: 'group'; id: string };

interface TabBarProps {
  tabs: WorkspaceTab[];
  tabGroups: TabGroup[];
  activeTabId: string;
  runtimeByTabId: Record<string, TabRuntimeState>;
  isDesktop: boolean;
  isWindows: boolean;
  isMac: boolean;
  contextActiveTabId?: string | null;
  contextActiveGroupId?: string | null;
  groupEditorTarget: TabGroupEditorTarget | null;
  onGroupEditorTargetChange: (target: TabGroupEditorTarget | null) => void;
  onActivateTab: (tabId: string) => void;
  onNewTab: (groupId?: string | null) => void;
  onCloseTab: (tabId: string) => void;
  onReorderTabs: (
    dragTabId: string,
    targetIndex: number,
    targetGroupId?: string | null
  ) => void;
  onReorderGroup: (dragGroupId: string, targetIndex: number) => void;
  onToggleGroupCollapsed: (groupId: string) => void;
  onFocusGroup: (groupId: string) => void;
  onCreateGroup: (name: string, color: TabGroupColorKey, tabId?: string) => void;
  onRenameRecolorGroup: (
    groupId: string,
    name: string,
    color: TabGroupColorKey
  ) => void;
  onLiveRecolorGroup: (groupId: string, color: TabGroupColorKey) => void;
  onUngroupTabs: (groupId: string) => void;
  onRequestCloseGroup: (groupId: string) => void;
  onTabContextMenu: (e: React.MouseEvent, tab: WorkspaceTab) => void;
  onGroupContextMenu: (
    e: React.MouseEvent,
    group: TabGroup,
    memberTabs: WorkspaceTab[]
  ) => void;
  onTabBarContextMenu: (e: React.MouseEvent) => void;
  identityProfiles?: import('../types').GitIdentityProfile[];
  onAssignIdentity?: (groupId: string, profileId: string | null) => void;
  onNotify?: (msg: string) => void;
}

export const TabBar: React.FC<TabBarProps> = ({
  tabs,
  tabGroups,
  activeTabId,
  runtimeByTabId,
  isDesktop,
  isWindows,
  isMac,
  contextActiveTabId,
  contextActiveGroupId,
  groupEditorTarget,
  onGroupEditorTargetChange,
  onActivateTab,
  onNewTab,
  onCloseTab,
  onReorderTabs,
  onReorderGroup,
  onToggleGroupCollapsed,
  onFocusGroup,
  onCreateGroup,
  onRenameRecolorGroup,
  onLiveRecolorGroup,
  onUngroupTabs,
  onRequestCloseGroup,
  onTabContextMenu,
  onGroupContextMenu,
  onTabBarContextMenu,
  identityProfiles = [],
  onAssignIdentity,
  onNotify,
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const overflowBtnRef = useRef<HTMLButtonElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<DragPayload | null>(null);

  const [dragState, setDragState] = useState<DragPayload | null>(null);
  const [dropIndicatorIdx, setDropIndicatorIdx] = useState<number | null>(null);
  const [dropTargetGroupId, setDropTargetGroupId] = useState<string | null>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [overflowQuery, setOverflowQuery] = useState('');

  const modKey = isMac ? '⌘' : 'Ctrl';

  const segments = useMemo(
    () => buildTabBarSegments(tabs, tabGroups),
    [tabs, tabGroups]
  );

  // Detect horizontal overflow for sticky dropdown badge
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const check = () => {
      setIsOverflowing(
        el.scrollWidth > el.clientWidth + 4 || tabs.length >= 6 || tabGroups.length > 0
      );
    };
    check();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    ro?.observe(el);
    window.addEventListener('resize', check);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', check);
    };
  }, [tabs.length, tabGroups.length]);

  useEffect(() => {
    if (overflowOpen) {
      setOverflowQuery('');
      setTimeout(() => searchRef.current?.focus(), 10);
    }
  }, [overflowOpen]);

  // Keep active tab scrolled into view
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const activeEl = el.querySelector<HTMLElement>(`[data-tab-id="${activeTabId}"]`);
    activeEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeTabId, tabGroups]);

  const clearDrag = () => {
    dragRef.current = null;
    setDragState(null);
    setDropIndicatorIdx(null);
    setDropTargetGroupId(null);
  };

  const renderTabItem = (
    tab: WorkspaceTab,
    idx: number,
    groupColorAccent?: string
  ) => {
    const isActive = tab.id === activeTabId;
    const rt = runtimeByTabId[tab.id];
    const badges = rt?.badges;
    const hasDirty = (badges?.dirtyCount ?? 0) > 0;
    const hasDraft = Boolean(rt?.commitDraftSummary?.trim());
    const hasError = Boolean(badges?.hasError);
    const isBusy = Boolean(badges?.isBusy);
    const branch = badges?.branch;

    const tooltipParts = [tab.repoPath || tab.title];
    if (branch) tooltipParts.push(`Branch: ${branch}`);
    if (hasDirty) tooltipParts.push(`${badges!.dirtyCount} uncommitted changes`);
    if (hasError && badges?.errorMessage) tooltipParts.push(`Error: ${badges.errorMessage}`);

    const isBeingDragged =
      dragState?.kind === 'tab' && dragState.id === tab.id;
    const showDropBefore =
      dropIndicatorIdx === idx && dragState !== null && !isBeingDragged;
    const showDropAfter =
      idx === tabs.length - 1 && dropIndicatorIdx === tabs.length && dragState !== null;

    return (
      <React.Fragment key={tab.id}>
        {showDropBefore && (
          <span
            className="kl-tab-drop-line"
            style={groupColorAccent ? { background: groupColorAccent } : undefined}
          />
        )}
        <div
          data-tab-id={tab.id}
          role="tab"
          aria-selected={isActive}
          draggable
          className={`kl-tab${isActive ? ' active' : ''}${tab.pinned ? ' pinned' : ''}${
            groupColorAccent ? ' in-group' : ''
          }${contextActiveTabId === tab.id ? ' kl-ctx-active' : ''}`}
          style={
            groupColorAccent
              ? ({ ['--tab-group-accent' as string]: groupColorAccent } as React.CSSProperties)
              : undefined
          }
          title={tooltipParts.join('\n')}
          onClick={() => onActivateTab(tab.id)}
          onMouseDown={(e) => {
            if (e.button === 1 && !tab.pinned) {
              e.preventDefault();
              e.stopPropagation();
              onCloseTab(tab.id);
            }
          }}
          onContextMenu={(e) => onTabContextMenu(e, tab)}
          onDragStart={(e) => {
            e.stopPropagation();
            const payload: DragPayload = { kind: 'tab', id: tab.id };
            dragRef.current = payload;
            setDragState(payload);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', tab.id);
            e.dataTransfer.setData('application/x-jejakgit-drag', JSON.stringify(payload));
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDropTargetGroupId(null);
            const rect = e.currentTarget.getBoundingClientRect();
            const before = e.clientX < rect.left + rect.width / 2;
            setDropIndicatorIdx(before ? idx : idx + 1);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const activeDrag = dragRef.current;
            const rect = e.currentTarget.getBoundingClientRect();
            const before = e.clientX < rect.left + rect.width / 2;
            const targetIdx = before ? idx : idx + 1;
            if (activeDrag?.kind === 'group') {
              onReorderGroup(activeDrag.id, targetIdx);
            } else {
              const draggedId =
                activeDrag?.id || e.dataTransfer.getData('text/plain');
              if (draggedId) {
                onReorderTabs(draggedId, targetIdx, tab.pinned ? null : tab.groupId);
              }
            }
            clearDrag();
          }}
          onDragEnd={clearDrag}
        >
          {/* Left Status Indicator */}
          <span className="kl-tab-status-icon">
            {isBusy ? (
              <Loader2 size={11} className="kl-spin" color="var(--accent-text)" />
            ) : hasError ? (
              <span className="kl-tab-dot error" />
            ) : tab.type === 'welcome' ? (
              <Sparkles size={11} color="var(--accent-text)" />
            ) : (
              <span
                className="kl-tab-dot"
                style={{ background: tab.colorTag || 'var(--accent-primary)' }}
              />
            )}
          </span>

          <span className="kl-tab-title">{tab.title}</span>

          {!tab.pinned && isActive && branch && (
            <span className="kl-tab-branch">
              <GitBranch size={9} />
              <span>{branch}</span>
            </span>
          )}

          {hasDirty && (
            <span
              className="kl-tab-dirty-dot"
              title={`${badges!.dirtyCount} uncommitted change${
                badges!.dirtyCount === 1 ? '' : 's'
              }`}
            />
          )}

          {hasDraft && (
            <span className="kl-tab-draft-icon" title="Unsaved commit draft">
              <Pencil size={9} />
            </span>
          )}

          {tab.pinned ? (
            <span className="kl-tab-pin-icon" title="Pinned tab">
              <Pin size={10} />
            </span>
          ) : (
            <button
              type="button"
              className="kl-tab-close"
              title={`Close tab (${modKey}+W)`}
              onClick={(e) => {
                e.stopPropagation();
                onCloseTab(tab.id);
              }}
            >
              <X size={11} />
            </button>
          )}
        </div>
        {showDropAfter && (
          <span
            className="kl-tab-drop-line"
            style={groupColorAccent ? { background: groupColorAccent } : undefined}
          />
        )}
      </React.Fragment>
    );
  };

  // Grouped Overflow Menu Data
  const overflowSections = useMemo(() => {
    const q = overflowQuery.trim().toLowerCase();
    const matchesTab = (t: WorkspaceTab, groupName = '') => {
      if (!q) return true;
      const rt = runtimeByTabId[t.id];
      const branch = rt?.badges.branch || '';
      return (
        t.title.toLowerCase().includes(q) ||
        (t.repoPath || '').toLowerCase().includes(q) ||
        branch.toLowerCase().includes(q) ||
        groupName.toLowerCase().includes(q)
      );
    };

    const pinned = tabs.filter((t) => t.pinned && matchesTab(t));
    const groups = tabGroups
      .map((g) => {
        const members = tabs.filter((t) => !t.pinned && t.groupId === g.id);
        const groupMatched = q && g.name.toLowerCase().includes(q);
        const filteredMembers = groupMatched
          ? members
          : members.filter((t) => matchesTab(t, g.name));
        return { group: g, members: filteredMembers };
      })
      .filter((entry) => entry.members.length > 0);
    const ungrouped = tabs.filter((t) => !t.pinned && !t.groupId && matchesTab(t));

    return { pinned, groups, ungrouped };
  }, [tabs, tabGroups, runtimeByTabId, overflowQuery]);

  const renderOverflowTabRow = (t: WorkspaceTab, indent = false) => {
    const rt = runtimeByTabId[t.id];
    const isActive = t.id === activeTabId;
    const dirty = rt?.badges.dirtyCount ?? 0;
    const hasError = Boolean(rt?.badges.hasError);
    const isBusy = Boolean(rt?.badges.isBusy);

    return (
      <div
        key={t.id}
        className={`kl-pop-row${isActive ? ' current' : ''}`}
        style={indent ? { paddingLeft: 20 } : undefined}
        onClick={() => {
          setOverflowOpen(false);
          onActivateTab(t.id);
        }}
      >
        <div className="kl-pop-row-left" style={{ flex: 1, minWidth: 0 }}>
          {isBusy ? (
            <Loader2 size={11} className="kl-spin" color="var(--accent-text)" />
          ) : (
            <span
              className={`kl-tab-dot${hasError ? ' error' : ''}`}
              style={hasError ? undefined : { background: t.colorTag || 'var(--accent-primary)' }}
            />
          )}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontWeight: 600,
                fontSize: 12,
                color: '#F1F5F9',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <span
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {t.title}
              </span>
              {t.pinned && <Pin size={10} color="#94A3B8" />}
              {dirty > 0 && <span className="kl-tab-dirty-dot" />}
            </div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 10.5,
                color: '#64748B',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {rt?.badges.branch ? `${rt.badges.branch} • ` : ''}
              {t.repoPath || 'New Tab'}
            </div>
          </div>
        </div>
        {!t.pinned && (
          <button
            type="button"
            className="kl-pop-mini-btn danger"
            title="Close tab"
            onClick={(e) => {
              e.stopPropagation();
              onCloseTab(t.id);
            }}
          >
            <X size={11} />
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      className={`kl-tabbar${isDesktop && isWindows ? ' desktop-win' : ''}${
        isDesktop && isMac ? ' desktop-mac' : ''
      }`}
      onContextMenu={onTabBarContextMenu}
    >
      {/* Compact Brand Badge */}
      <div className="kl-tabbar-brand" title="JejakGit">
        <span className="kl-brand-icon kl-brand-geo" aria-hidden="true">
          <JejakGitMark variant="glyph" size={16} />
        </span>
        <span className="kl-tabbar-brand-text">
          <JejakGitWordmark fontSize={12} />
        </span>
      </div>

      {/* Horizontal Tab Scroller */}
      <div
        ref={scrollerRef}
        className="kl-tabbar-scroll"
        onWheel={(e) => {
          if (e.deltaY !== 0 && scrollerRef.current) {
            scrollerRef.current.scrollLeft += e.deltaY;
          }
        }}
        onDragOver={(e) => {
          if (dragRef.current) {
            e.preventDefault();
          }
        }}
        onDrop={(e) => {
          // Dropping onto empty scroller trailing space ungroups dragged tab or moves group to end
          const activeDrag = dragRef.current;
          if (!activeDrag) return;
          e.preventDefault();
          if (activeDrag.kind === 'group') {
            onReorderGroup(activeDrag.id, tabs.length);
          } else {
            onReorderTabs(activeDrag.id, tabs.length, null);
          }
          clearDrag();
        }}
      >
        {segments.map((seg) => {
          if (seg.kind === 'tab' && seg.tab && seg.tabIndex !== undefined) {
            return renderTabItem(seg.tab, seg.tabIndex);
          }

          if (seg.kind === 'group' && seg.group && seg.members) {
            const grp = seg.group;
            const members = seg.members;
            const tok = TAB_GROUP_COLORS[grp.color] ?? TAB_GROUP_COLORS.purple;
            const firstMemberIndex = members[0]?.index ?? 0;
            const lastMemberIndex = members[members.length - 1]?.index ?? 0;
            const isActiveWithin = members.some((m) => m.tab.id === activeTabId);
            const showGroupDropBefore =
              dropIndicatorIdx === firstMemberIndex &&
              dragState?.kind === 'group' &&
              dragState.id !== grp.id;

            return (
              <div
                key={grp.id}
                className={`kl-tab-group-wrap${grp.collapsed ? ' collapsed' : ''}`}
                style={{ ['--group-accent' as string]: tok.accent }}
              >
                {showGroupDropBefore && (
                  <span
                    className="kl-tab-drop-line"
                    style={{ background: tok.accent }}
                  />
                )}
                <TabGroupChip
                  group={grp}
                  memberTabs={members.map((m) => m.tab)}
                  runtimeByTabId={runtimeByTabId}
                  isActiveWithin={isActiveWithin}
                  isDropTarget={dropTargetGroupId === grp.id}
                  isContextActive={contextActiveGroupId === grp.id}
                  onToggleOrFocus={(altKey) => {
                    if (altKey) onFocusGroup(grp.id);
                    else onToggleGroupCollapsed(grp.id);
                  }}
                  onContextMenu={(e) =>
                    onGroupContextMenu(
                      e,
                      grp,
                      members.map((m) => m.tab)
                    )
                  }
                  onDragStart={(e) => {
                    e.stopPropagation();
                    const payload: DragPayload = { kind: 'group', id: grp.id };
                    dragRef.current = payload;
                    setDragState(payload);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', grp.id);
                    e.dataTransfer.setData(
                      'application/x-jejakgit-drag',
                      JSON.stringify(payload)
                    );
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const activeDrag = dragRef.current;
                    if (activeDrag?.kind === 'tab') {
                      setDropTargetGroupId(grp.id);
                      setDropIndicatorIdx(null);
                    } else if (activeDrag?.kind === 'group' && activeDrag.id !== grp.id) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const before = e.clientX < rect.left + rect.width / 2;
                      setDropIndicatorIdx(
                        before ? firstMemberIndex : lastMemberIndex + 1
                      );
                    }
                  }}
                  onDragLeave={() => {
                    setDropTargetGroupId((cur) => (cur === grp.id ? null : cur));
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const activeDrag = dragRef.current;
                    if (activeDrag?.kind === 'tab') {
                      const draggedTab = tabs.find((t) => t.id === activeDrag.id);
                      onReorderTabs(activeDrag.id, -1, grp.id);
                      if (grp.collapsed && draggedTab) {
                        onNotify?.(`Moved ${draggedTab.title} to ${grp.name}`);
                      }
                    } else if (activeDrag?.kind === 'group' && activeDrag.id !== grp.id) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const before = e.clientX < rect.left + rect.width / 2;
                      onReorderGroup(
                        activeDrag.id,
                        before ? firstMemberIndex : lastMemberIndex + 1
                      );
                    }
                    clearDrag();
                  }}
                  onDragEnd={clearDrag}
                />

                {!grp.collapsed && (
                  <div className="kl-tab-group-rail-box">
                    <span
                      className="kl-tab-group-rail"
                      style={{ background: tok.accent }}
                    />
                    {members.map((m) =>
                      renderTabItem(m.tab, m.index, tok.accent)
                    )}
                  </div>
                )}
              </div>
            );
          }

          return null;
        })}

        <button
          type="button"
          className="kl-tab-new-btn"
          title={`New Tab (${modKey}+T)`}
          onClick={() => onNewTab(null)}
          onDragOver={(e) => {
            if (dragRef.current) {
              e.preventDefault();
              e.stopPropagation();
              setDropTargetGroupId(null);
              setDropIndicatorIdx(tabs.length);
            }
          }}
          onDrop={(e) => {
            const activeDrag = dragRef.current;
            if (!activeDrag) return;
            e.preventDefault();
            e.stopPropagation();
            if (activeDrag.kind === 'group') {
              onReorderGroup(activeDrag.id, tabs.length);
            } else {
              onReorderTabs(activeDrag.id, tabs.length, null);
            }
            clearDrag();
          }}
        >
          <Plus size={14} />
        </button>
      </div>

      {/* Empty Drag Region for Electron Frameless Window */}
      <div className="kl-tabbar-drag-spacer" />

      {/* Sticky Overflow Tabs Switcher */}
      {isOverflowing && (
        <button
          ref={overflowBtnRef}
          type="button"
          className={`kl-tab-overflow-btn${overflowOpen ? ' active' : ''}`}
          title="All open tabs & groups"
          onClick={() => setOverflowOpen((v) => !v)}
        >
          <span className="tabular-nums">{tabs.length}</span>
          <ChevronDown size={12} />
        </button>
      )}

      <PopoverPortal
        isOpen={overflowOpen}
        anchorEl={overflowBtnRef.current}
        onClose={() => setOverflowOpen(false)}
        width={320}
      >
        <div
          className="kl-pop-body"
          style={{ maxHeight: 420, display: 'flex', flexDirection: 'column' }}
        >
          <div style={{ padding: 8, borderBottom: '1px solid #343B4A' }}>
            <div className="kl-filter-box">
              <Search size={13} className="kl-filter-icon" />
              <input
                ref={searchRef}
                type="text"
                className="kl-filter-input"
                style={{ paddingRight: 10 }}
                placeholder="Jump to repo or group..."
                value={overflowQuery}
                onChange={(e) => setOverflowQuery(e.target.value)}
              />
            </div>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0' }}>
            {overflowSections.pinned.length > 0 && (
              <>
                <div className="kl-pop-sec-hdr">
                  <span>PINNED</span>
                  <span className="kl-counter-pill">{overflowSections.pinned.length}</span>
                </div>
                {overflowSections.pinned.map((t) => renderOverflowTabRow(t))}
              </>
            )}

            {overflowSections.groups.map(({ group, members }) => {
              const tok = TAB_GROUP_COLORS[group.color] ?? TAB_GROUP_COLORS.purple;
              return (
                <div key={group.id}>
                  <div className="kl-pop-sec-hdr kl-overflow-grp-hdr">
                    <button
                      type="button"
                      className="kl-overflow-grp-toggle"
                      onClick={() => onToggleGroupCollapsed(group.id)}
                      title={group.collapsed ? 'Expand group' : 'Collapse group'}
                    >
                      {group.collapsed ? (
                        <ChevronRight size={11} />
                      ) : (
                        <ChevronDown size={11} />
                      )}
                      <span
                        className="kl-tab-group-dot"
                        style={{ background: tok.accent }}
                      />
                      <span style={{ color: '#E2E8F0', fontWeight: 600 }}>
                        {group.name}
                      </span>
                      <span className="kl-counter-pill">{members.length}</span>
                    </button>
                    {tabGroups.length > 1 && (
                      <button
                        type="button"
                        className="kl-overflow-grp-focus"
                        title={`Expand only "${group.name}"`}
                        onClick={() => onFocusGroup(group.id)}
                      >
                        <Eye size={11} />
                      </button>
                    )}
                  </div>
                  {members.map((t) => renderOverflowTabRow(t, true))}
                </div>
              );
            })}

            {overflowSections.ungrouped.length > 0 && (
              <>
                <div className="kl-pop-sec-hdr">
                  <span>UNGROUPED</span>
                  <span className="kl-counter-pill">{overflowSections.ungrouped.length}</span>
                </div>
                {overflowSections.ungrouped.map((t) => renderOverflowTabRow(t))}
              </>
            )}

            {overflowSections.pinned.length === 0 &&
              overflowSections.groups.length === 0 &&
              overflowSections.ungrouped.length === 0 && (
                <div style={{ padding: '12px', fontSize: 12, color: '#64748B' }}>
                  No matching tabs or groups.
                </div>
              )}
          </div>
        </div>
      </PopoverPortal>

      <TabGroupEditorPopover
        target={groupEditorTarget}
        onClose={() => onGroupEditorTargetChange(null)}
        onCreateGroup={onCreateGroup}
        onSaveEdit={onRenameRecolorGroup}
        onLiveRecolor={onLiveRecolorGroup}
        onNewTabInGroup={(gid) => onNewTab(gid)}
        onFocusGroup={onFocusGroup}
        onUngroup={onUngroupTabs}
        onCloseGroup={onRequestCloseGroup}
        identityProfiles={identityProfiles}
        onAssignIdentity={onAssignIdentity}
      />
    </div>
  );
};
