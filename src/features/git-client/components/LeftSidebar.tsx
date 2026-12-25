import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Cloud,
  Tag,
  GitPullRequest,
  Archive,
  Check,
  Folder,
  Box,
  FolderGit2,
  Plus,
  Trash2,
  X,
  Eye,
} from 'lucide-react';
import type {
  BranchRef,
  LocalBranchMeta,
  PullRequestItem,
  RemoteInfo,
  SubmoduleItem,
} from '../types';
import type { RealStashItem, WorktreeItem } from '../api/gitApi';
import type { ContextMenuPayload, SidebarSectionKey } from '../hooks/useContextMenu';

export interface ExpandedSectionsState {
  local: boolean;
  remote: boolean;
  tags: boolean;
  stashes: boolean;
  prs?: boolean;
  submodules?: boolean;
}

interface LeftSidebarProps {
  width: number;
  filterText: string;
  onFilterChange: (val: string) => void;
  filterInputRef: React.RefObject<HTMLInputElement | null>;
  activeBranchFilter?: string | null;
  localRefs: BranchRef[];
  localBranchesMeta: LocalBranchMeta[];
  remoteRefs: BranchRef[];
  remotes: RemoteInfo[];
  tagRefs: BranchRef[];
  stashes: RealStashItem[];
  pullRequests: PullRequestItem[];
  submodules: SubmoduleItem[];
  selectedCommitSha: string;
  activeSidebarKey: string | null;
  contextActiveKey: string | null;
  expandedSections: ExpandedSectionsState;
  expandedRemotes: Record<string, boolean>;
  onToggleSection: (section: SidebarSectionKey, open: boolean) => void;
  onToggleRemoteGroup: (remoteName: string, open: boolean) => void;
  onSelectRef: (ref: BranchRef, itemKey: string) => void;
  onCheckoutRef: (ref: BranchRef) => void;
  onToggleFilterRef: (refName: string) => void;
  onPreviewStash: (stash: RealStashItem) => void;
  onOpenSubmodule: (submodule: SubmoduleItem) => void;
  compareBaseRef?: string | null;
  onCtrlClickCompare?: (ref: string) => void;
  worktrees?: WorktreeItem[];
  onOpenWorktree?: (wt: WorktreeItem) => void;
  onRevealWorktree?: (wt: WorktreeItem) => void;
  onAddWorktreeClick?: () => void;
  onRemoveWorktree?: (wt: WorktreeItem) => void;
  hasHostIntegration?: boolean;
  onOpenIntegrationsSettings?: () => void;
  onCreatePrClick?: () => void;
  onOpenItemContextMenu: (
    e: React.MouseEvent,
    payload: ContextMenuPayload,
    itemKey: string
  ) => void;
  onOpenItemContextMenuAt: (
    x: number,
    y: number,
    payload: ContextMenuPayload,
    itemKey: string
  ) => void;
}

interface FlatFocusableEntry {
  key: string;
  kind: 'section' | 'remoteFolder' | 'localBranch' | 'remoteBranch' | 'tag' | 'stash' | 'pr' | 'submodule';
  section?: SidebarSectionKey;
  remoteName?: string;
  isOpen?: boolean;
  payload: ContextMenuPayload;
  onActivate: () => void;
  onSecondaryActivate?: () => void;
}

function renderNamespaceLabel(fullLabel: string) {
  const lastSlash = fullLabel.lastIndexOf('/');
  if (lastSlash <= 0) {
    return <span className="kl-sb-name-leaf">{fullLabel}</span>;
  }
  const prefix = fullLabel.slice(0, lastSlash + 1);
  const leaf = fullLabel.slice(lastSlash + 1);
  return (
    <span className="kl-sb-name-wrap">
      <span className="kl-sb-name-ns">{prefix}</span>
      <span className="kl-sb-name-leaf">{leaf}</span>
    </span>
  );
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  width,
  filterText,
  onFilterChange,
  filterInputRef,
  activeBranchFilter,
  localRefs,
  localBranchesMeta,
  remoteRefs,
  remotes,
  tagRefs,
  stashes,
  pullRequests,
  submodules,
  selectedCommitSha,
  activeSidebarKey,
  contextActiveKey,
  expandedSections,
  expandedRemotes,
  onToggleSection,
  onToggleRemoteGroup,
  onSelectRef,
  onCheckoutRef,
  onToggleFilterRef,
  onPreviewStash,
  onOpenSubmodule,
  compareBaseRef,
  onCtrlClickCompare,
  worktrees = [],
  onOpenWorktree,
  onRevealWorktree,
  onAddWorktreeClick,
  onRemoveWorktree,
  hasHostIntegration = false,
  onOpenIntegrationsSettings,
  onCreatePrClick,
  onOpenItemContextMenu,
  onOpenItemContextMenuAt,
}) => {
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const rowRefs = useRef<Map<string, HTMLElement>>(new Map());

  const [worktreesOpen, setWorktreesOpen] = useState(false);

  const setRowRef = useCallback((key: string) => (el: HTMLElement | null) => {
    if (el) rowRefs.current.set(key, el);
    else rowRefs.current.delete(key);
  }, []);

  const q = filterText.trim().toLowerCase();
  const isFiltering = q.length > 0;

  const localMetaMap = useMemo(() => {
    const map = new Map<string, LocalBranchMeta>();
    for (const m of localBranchesMeta) map.set(m.name, m);
    return map;
  }, [localBranchesMeta]);

  const remoteUrlMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of remotes) map.set(r.name, r.url);
    return map;
  }, [remotes]);

  const filteredLocal = useMemo(
    () => localRefs.filter((r) => !q || (r.name || '').toLowerCase().includes(q)),
    [localRefs, q]
  );

  const filteredRemote = useMemo(
    () => remoteRefs.filter((r) => !q || (r.name || '').toLowerCase().includes(q)),
    [remoteRefs, q]
  );

  const filteredTags = useMemo(
    () => tagRefs.filter((r) => !q || (r.name || '').toLowerCase().includes(q)),
    [tagRefs, q]
  );

  const filteredStashes = useMemo(
    () =>
      stashes.filter(
        (s) =>
          !q ||
          (s.message || '').toLowerCase().includes(q) ||
          (s.ref || '').toLowerCase().includes(q)
      ),
    [stashes, q]
  );

  const filteredPRs = useMemo(
    () =>
      pullRequests.filter(
        (pr) =>
          !q ||
          (pr.title || '').toLowerCase().includes(q) ||
          `#${pr.number}`.includes(q) ||
          (pr.sourceBranch || '').toLowerCase().includes(q) ||
          (pr.author || '').toLowerCase().includes(q)
      ),
    [pullRequests, q]
  );

  const filteredSubmodules = useMemo(
    () =>
      submodules.filter(
        (sm) =>
          !q ||
          (sm.name || '').toLowerCase().includes(q) ||
          (sm.path || '').toLowerCase().includes(q) ||
          (sm.sha || '').toLowerCase().includes(q)
      ),
    [submodules, q]
  );

  const remoteGroups = useMemo(() => {
    const map = new Map<string, BranchRef[]>();
    // Include configured remotes even if they have 0 branches when not filtered out
    for (const rem of remotes) {
      if (!q || rem.name.toLowerCase().includes(q)) {
        if (!map.has(rem.name)) map.set(rem.name, []);
      }
    }
    for (const r of filteredRemote) {
      const slash = r.name.indexOf('/');
      const group = slash > 0 ? r.name.slice(0, slash) : 'other';
      const arr = map.get(group) ?? [];
      arr.push(r);
      map.set(group, arr);
    }
    return Array.from(map.entries());
  }, [filteredRemote, remotes, q]);

  // Auto-expand matching sections while searching, restore persisted state when cleared
  const effectiveOpen = useMemo(
    () => ({
      local: isFiltering ? filteredLocal.length > 0 : expandedSections.local,
      remote: isFiltering ? remoteGroups.length > 0 : expandedSections.remote,
      tags: isFiltering ? filteredTags.length > 0 : expandedSections.tags,
      stashes: isFiltering ? filteredStashes.length > 0 : expandedSections.stashes,
      prs: isFiltering ? filteredPRs.length > 0 : Boolean(expandedSections.prs),
      submodules: isFiltering
        ? filteredSubmodules.length > 0
        : Boolean(expandedSections.submodules),
    }),
    [
      isFiltering,
      filteredLocal.length,
      remoteGroups.length,
      filteredTags.length,
      filteredStashes.length,
      filteredPRs.length,
      filteredSubmodules.length,
      expandedSections,
    ]
  );

  const isRemoteGroupOpen = useCallback(
    (groupName: string) => {
      if (isFiltering) return true;
      return expandedRemotes[groupName] ?? true;
    },
    [isFiltering, expandedRemotes]
  );

  // Flat list of visible items for keyboard navigation
  const flatItems = useMemo<FlatFocusableEntry[]>(() => {
    const list: FlatFocusableEntry[] = [];

    list.push({
      key: 'sec:local',
      kind: 'section',
      section: 'local',
      isOpen: effectiveOpen.local,
      payload: {
        type: 'sectionHeader',
        section: 'local',
        isOpen: effectiveOpen.local,
        count: localRefs.length,
      },
      onActivate: () => onToggleSection('local', !effectiveOpen.local),
    });
    if (effectiveOpen.local) {
      for (const r of filteredLocal) {
        const itemKey = `local:${r.name}`;
        list.push({
          key: itemKey,
          kind: 'localBranch',
          section: 'local',
          payload: {
            type: 'localBranch',
            branchRef: r,
            upstream: localMetaMap.get(r.name)?.upstream ?? null,
            source: 'sidebar',
          },
          onActivate: () => onSelectRef(r, itemKey),
          onSecondaryActivate: () => onCheckoutRef(r),
        });
      }
    }

    list.push({
      key: 'sec:remote',
      kind: 'section',
      section: 'remote',
      isOpen: effectiveOpen.remote,
      payload: {
        type: 'sectionHeader',
        section: 'remote',
        isOpen: effectiveOpen.remote,
        count: remoteRefs.length,
      },
      onActivate: () => onToggleSection('remote', !effectiveOpen.remote),
    });
    if (effectiveOpen.remote) {
      for (const [groupName, refs] of remoteGroups) {
        const groupOpen = isRemoteGroupOpen(groupName);
        const groupKey = `rf:${groupName}`;
        list.push({
          key: groupKey,
          kind: 'remoteFolder',
          section: 'remote',
          remoteName: groupName,
          isOpen: groupOpen,
          payload: {
            type: 'remoteFolder',
            remoteName: groupName,
            remoteUrl: remoteUrlMap.get(groupName),
          },
          onActivate: () => onToggleRemoteGroup(groupName, !groupOpen),
        });
        if (groupOpen) {
          for (const r of refs) {
            const itemKey = `remote:${r.name}`;
            list.push({
              key: itemKey,
              kind: 'remoteBranch',
              section: 'remote',
              remoteName: groupName,
              payload: { type: 'remoteBranch', branchRef: r, source: 'sidebar' },
              onActivate: () => onSelectRef(r, itemKey),
              onSecondaryActivate: () => onCheckoutRef(r),
            });
          }
        }
      }
    }

    list.push({
      key: 'sec:tags',
      kind: 'section',
      section: 'tags',
      isOpen: effectiveOpen.tags,
      payload: {
        type: 'sectionHeader',
        section: 'tags',
        isOpen: effectiveOpen.tags,
        count: tagRefs.length,
      },
      onActivate: () => onToggleSection('tags', !effectiveOpen.tags),
    });
    if (effectiveOpen.tags) {
      for (const t of filteredTags) {
        const itemKey = `tag:${t.name}`;
        list.push({
          key: itemKey,
          kind: 'tag',
          section: 'tags',
          payload: { type: 'tag', branchRef: t, source: 'sidebar' },
          onActivate: () => onSelectRef(t, itemKey),
          onSecondaryActivate: () => onCheckoutRef(t),
        });
      }
    }

    list.push({
      key: 'sec:stashes',
      kind: 'section',
      section: 'stashes',
      isOpen: effectiveOpen.stashes,
      payload: {
        type: 'sectionHeader',
        section: 'stashes',
        isOpen: effectiveOpen.stashes,
        count: stashes.length,
      },
      onActivate: () => onToggleSection('stashes', !effectiveOpen.stashes),
    });
    if (effectiveOpen.stashes) {
      for (const s of filteredStashes) {
        const itemKey = `stash:${s.ref}`;
        list.push({
          key: itemKey,
          kind: 'stash',
          section: 'stashes',
          payload: { type: 'stash', stash: s },
          onActivate: () => setFocusedKey(itemKey),
          onSecondaryActivate: () => onPreviewStash(s),
        });
      }
    }

    list.push({
      key: 'sec:prs',
      kind: 'section',
      section: 'prs',
      isOpen: effectiveOpen.prs,
      payload: {
        type: 'sectionHeader',
        section: 'prs',
        isOpen: effectiveOpen.prs,
        count: pullRequests.length,
      },
      onActivate: () => onToggleSection('prs', !effectiveOpen.prs),
    });
    if (effectiveOpen.prs) {
      for (const pr of filteredPRs) {
        const itemKey = `pr:${pr.id}`;
        list.push({
          key: itemKey,
          kind: 'pr',
          section: 'prs',
          payload: { type: 'pullRequest', pr },
          onActivate: () => setFocusedKey(itemKey),
        });
      }
    }

    list.push({
      key: 'sec:submodules',
      kind: 'section',
      section: 'submodules',
      isOpen: effectiveOpen.submodules,
      payload: {
        type: 'sectionHeader',
        section: 'submodules',
        isOpen: effectiveOpen.submodules,
        count: submodules.length,
      },
      onActivate: () => onToggleSection('submodules', !effectiveOpen.submodules),
    });
    if (effectiveOpen.submodules) {
      for (const sm of filteredSubmodules) {
        const itemKey = `sm:${sm.path}`;
        list.push({
          key: itemKey,
          kind: 'submodule',
          section: 'submodules',
          payload: { type: 'submodule', submodule: sm },
          onActivate: () => setFocusedKey(itemKey),
          onSecondaryActivate: () => onOpenSubmodule(sm),
        });
      }
    }

    return list;
  }, [
    effectiveOpen,
    localRefs.length,
    remoteRefs.length,
    tagRefs.length,
    stashes.length,
    pullRequests.length,
    submodules.length,
    filteredLocal,
    remoteGroups,
    filteredTags,
    filteredStashes,
    filteredPRs,
    filteredSubmodules,
    localMetaMap,
    remoteUrlMap,
    isRemoteGroupOpen,
    onToggleSection,
    onToggleRemoteGroup,
    onSelectRef,
    onCheckoutRef,
    onPreviewStash,
    onOpenSubmodule,
  compareBaseRef,
  onCtrlClickCompare,
  worktrees = [],
  onOpenWorktree,
  onRevealWorktree,
  onAddWorktreeClick,
  onRemoveWorktree,
  ]);

  useEffect(() => {
    if (focusedKey && !flatItems.some((i) => i.key === focusedKey)) {
      setFocusedKey(flatItems[0]?.key ?? null);
    }
  }, [flatItems, focusedKey]);

  const handleSidebarKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      if (e.key === 'Escape' && filterText) {
        e.preventDefault();
        onFilterChange('');
      }
      return;
    }

    if (flatItems.length === 0) return;
    const curIdx = flatItems.findIndex((i) => i.key === focusedKey);
    const activeIdx = curIdx >= 0 ? curIdx : 0;
    const current = flatItems[activeIdx];

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = flatItems[Math.min(flatItems.length - 1, activeIdx + 1)];
      if (next) {
        setFocusedKey(next.key);
        rowRefs.current.get(next.key)?.focus();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = flatItems[Math.max(0, activeIdx - 1)];
      if (prev) {
        setFocusedKey(prev.key);
        rowRefs.current.get(prev.key)?.focus();
      }
    } else if (e.key === 'ArrowRight') {
      if (current?.kind === 'section' && current.section && !current.isOpen) {
        e.preventDefault();
        onToggleSection(current.section, true);
      } else if (current?.kind === 'remoteFolder' && current.remoteName && !current.isOpen) {
        e.preventDefault();
        onToggleRemoteGroup(current.remoteName, true);
      }
    } else if (e.key === 'ArrowLeft') {
      if (current?.kind === 'section' && current.section && current.isOpen) {
        e.preventDefault();
        onToggleSection(current.section, false);
      } else if (current?.kind === 'remoteFolder' && current.remoteName && current.isOpen) {
        e.preventDefault();
        onToggleRemoteGroup(current.remoteName, false);
      } else if (current?.section) {
        e.preventDefault();
        const parentKey =
          current.kind === 'remoteBranch' && current.remoteName
            ? `rf:${current.remoteName}`
            : `sec:${current.section}`;
        setFocusedKey(parentKey);
        rowRefs.current.get(parentKey)?.focus();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey && current?.onSecondaryActivate) {
        current.onSecondaryActivate();
      } else {
        current?.onActivate();
      }
    } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      const el = rowRefs.current.get(current.key);
      if (el) {
        const rect = el.getBoundingClientRect();
        onOpenItemContextMenuAt(rect.left + 40, rect.top + rect.height / 2, current.payload, current.key);
      }
    } else if (e.key === 'Escape' && filterText) {
      e.preventDefault();
      onFilterChange('');
    }
  };

  const totalRefsCount =
    localRefs.length +
    remoteRefs.length +
    tagRefs.length +
    stashes.length +
    pullRequests.length +
    submodules.length;
  const visibleRefsCount =
    filteredLocal.length +
    filteredRemote.length +
    filteredTags.length +
    filteredStashes.length +
    filteredPRs.length +
    filteredSubmodules.length;

  return (
    <aside className="kl-sidebar" style={{ width }}>
      <div className="kl-sidebar-sticky">
        <div className="kl-viewing-row">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span>REFS</span>
            {isFiltering ? (
              <span className="kl-sb-filter-badge tabular-nums">
                filtered {visibleRefsCount}/{totalRefsCount}
              </span>
            ) : (
              <span className="kl-sb-total-badge tabular-nums">{totalRefsCount}</span>
            )}
          </span>
          {isFiltering && (
            <button type="button" className="kl-show-all" onClick={() => onFilterChange('')}>
              Show All
            </button>
          )}
        </div>

        <div className="kl-filter-box">
          <Search size={13} className="kl-filter-icon" />
          <input
            ref={filterInputRef}
            type="text"
            className="kl-filter-input"
            value={filterText}
            onChange={(e) => onFilterChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && filterText) {
                e.preventDefault();
                e.stopPropagation();
                onFilterChange('');
              }
            }}
            placeholder="Filter refs..."
          />
          {filterText && (
            <button
              type="button"
              onClick={() => onFilterChange('')}
              style={{
                position: 'absolute',
                right: 6,
                background: 'none',
                border: 'none',
                color: '#94A3B8',
                cursor: 'pointer',
                display: 'inline-flex',
              }}
              title="Clear ref filter"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      <div
        className="kl-sidebar-scroll"
        tabIndex={0}
        onKeyDown={handleSidebarKeyDown}
        onContextMenu={(e) => {
          onOpenItemContextMenu(e, { type: 'sidebarCanvas' }, 'sidebar-canvas');
        }}
      >
        {/* LOCAL */}
        <AccordionHeader
          refCb={setRowRef('sec:local')}
          title="LOCAL"
          icon={<GitBranch size={12} color="#38BDF8" />}
          count={isFiltering ? `${filteredLocal.length}/${localRefs.length}` : String(localRefs.length)}
          open={effectiveOpen.local}
          isContextActive={contextActiveKey === 'sec:local'}
          onFocus={() => setFocusedKey('sec:local')}
          onToggle={() => onToggleSection('local', !effectiveOpen.local)}
          onContextMenu={(e) =>
            onOpenItemContextMenu(
              e,
              {
                type: 'sectionHeader',
                section: 'local',
                isOpen: effectiveOpen.local,
                count: localRefs.length,
              },
              'sec:local'
            )
          }
        />
        {effectiveOpen.local &&
          filteredLocal.map((r) => {
            const itemKey = `local:${r.name}`;
            const meta = localMetaMap.get(r.name);
            const isSelected =
              activeSidebarKey === itemKey ||
              (!activeSidebarKey && r.targetCommitSha === selectedCommitSha);
            const isFiltered =
              Boolean(activeBranchFilter) &&
              activeBranchFilter!.toLowerCase() === r.name.toLowerCase();
            return (
              <div
                key={r.id}
                ref={setRowRef(itemKey)}
                role="button"
                tabIndex={-1}
                className={`kl-sidebar-item${isSelected ? ' active' : ''}${
                  contextActiveKey === itemKey ? ' kl-ctx-active' : ''
                }`}
                style={
                  compareBaseRef === r.name
                    ? {
                        boxShadow: 'inset 2px 0 0 var(--accent-incoming)',
                        background: 'var(--accent-incoming-soft)',
                      }
                    : undefined
                }
                onFocus={() => setFocusedKey(itemKey)}
                onClick={(e) => {
                  if ((e.ctrlKey || e.metaKey) && onCtrlClickCompare) {
                    e.preventDefault();
                    e.stopPropagation();
                    onCtrlClickCompare(r.name);
                    return;
                  }
                  setFocusedKey(itemKey);
                  onSelectRef(r, itemKey);
                }}
                onDoubleClick={() => onCheckoutRef(r)}
                onContextMenu={(e) =>
                  onOpenItemContextMenu(
                    e,
                    {
                      type: 'localBranch',
                      branchRef: r,
                      upstream: meta?.upstream ?? null,
                      source: 'sidebar',
                    },
                    itemKey
                  )
                }
                title={`${r.name}${meta?.upstream ? ` → ${meta.upstream}` : ''} • Click to jump • Double-click to checkout`}
              >
                <span className="kl-sidebar-item-label">
                  {r.isCurrent ? (
                    <Check size={12} color="#22C55E" style={{ flexShrink: 0 }} />
                  ) : (
                    <GitBranch size={12} color={r.color} style={{ flexShrink: 0 }} />
                  )}
                  <span className={r.isCurrent ? 'kl-sb-current-branch' : undefined}>
                    {renderNamespaceLabel(r.name)}
                  </span>
                </span>
                <span className="kl-sb-row-right">
                  {meta && (meta.ahead > 0 || meta.behind > 0) && (
                    <span className="kl-sb-sync-badges tabular-nums">
                      {meta.ahead > 0 && <span className="kl-sb-ahead">↑{meta.ahead}</span>}
                      {meta.behind > 0 && <span className="kl-sb-behind">↓{meta.behind}</span>}
                    </span>
                  )}
                  <button
                    type="button"
                    className={`kl-sb-hover-eye${isFiltered ? ' active' : ''}`}
                    title={isFiltered ? 'Clear branch filter' : `Filter graph to ${r.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFilterRef(r.name);
                    }}
                  >
                    <Eye size={11} />
                  </button>
                  {r.isCurrent && <span className="kl-sb-head-dot" />}
                </span>
              </div>
            );
          })}

        {/* REMOTE */}
        <AccordionHeader
          refCb={setRowRef('sec:remote')}
          title="REMOTE"
          icon={<Cloud size={12} color="#0EA5E9" />}
          count={isFiltering ? `${filteredRemote.length}/${remoteRefs.length}` : String(remoteRefs.length)}
          open={effectiveOpen.remote}
          isContextActive={contextActiveKey === 'sec:remote'}
          onFocus={() => setFocusedKey('sec:remote')}
          onToggle={() => onToggleSection('remote', !effectiveOpen.remote)}
          onContextMenu={(e) =>
            onOpenItemContextMenu(
              e,
              {
                type: 'sectionHeader',
                section: 'remote',
                isOpen: effectiveOpen.remote,
                count: remoteRefs.length,
              },
              'sec:remote'
            )
          }
        />
        {effectiveOpen.remote &&
          remoteGroups.map(([groupName, refs]) => {
            const isGroupOpen = isRemoteGroupOpen(groupName);
            const groupKey = `rf:${groupName}`;
            const remoteUrl = remoteUrlMap.get(groupName);
            return (
              <div key={groupName}>
                <button
                  ref={setRowRef(groupKey)}
                  type="button"
                  tabIndex={-1}
                  className={`kl-sidebar-item${
                    contextActiveKey === groupKey ? ' kl-ctx-active' : ''
                  }`}
                  style={{ paddingLeft: 18, color: '#E6EDF3', fontWeight: 500 }}
                  title={remoteUrl ? `${groupName} (${remoteUrl})` : groupName}
                  onFocus={() => setFocusedKey(groupKey)}
                  onClick={() => {
                    setFocusedKey(groupKey);
                    onToggleRemoteGroup(groupName, !isGroupOpen);
                  }}
                  onContextMenu={(e) =>
                    onOpenItemContextMenu(
                      e,
                      { type: 'remoteFolder', remoteName: groupName, remoteUrl },
                      groupKey
                    )
                  }
                >
                  <span className="kl-sidebar-item-label">
                    {isGroupOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    <Folder size={12} color="#0EA5E9" style={{ flexShrink: 0 }} />
                    <span>{groupName}</span>
                  </span>
                  <span className="kl-counter-pill">{refs.length}</span>
                </button>
                {isGroupOpen &&
                  refs.map((r) => {
                    const itemKey = `remote:${r.name}`;
                    const shortLabel = r.name.startsWith(`${groupName}/`)
                      ? r.name.slice(groupName.length + 1)
                      : r.name;
                    const isSelected =
                      activeSidebarKey === itemKey ||
                      (!activeSidebarKey && r.targetCommitSha === selectedCommitSha);
                    const isFiltered =
                      Boolean(activeBranchFilter) &&
                      activeBranchFilter!.toLowerCase() === r.name.toLowerCase();
                    return (
                      <div
                        key={r.id}
                        ref={setRowRef(itemKey)}
                        role="button"
                        tabIndex={-1}
                        style={{
                          paddingLeft: 34,
                          ...(compareBaseRef === r.name
                            ? {
                                boxShadow: 'inset 2px 0 0 var(--accent-incoming)',
                                background: 'var(--accent-incoming-soft)',
                              }
                            : {}),
                        }}
                        className={`kl-sidebar-item${isSelected ? ' active' : ''}${
                          contextActiveKey === itemKey ? ' kl-ctx-active' : ''
                        }`}
                        onFocus={() => setFocusedKey(itemKey)}
                        onClick={(e) => {
                          if ((e.ctrlKey || e.metaKey) && onCtrlClickCompare) {
                            e.preventDefault();
                            e.stopPropagation();
                            onCtrlClickCompare(r.name);
                            return;
                          }
                          setFocusedKey(itemKey);
                          onSelectRef(r, itemKey);
                        }}
                        onDoubleClick={() => onCheckoutRef(r)}
                        onContextMenu={(e) =>
                          onOpenItemContextMenu(
                            e,
                            { type: 'remoteBranch', branchRef: r, source: 'sidebar' },
                            itemKey
                          )
                        }
                        title={`${r.name} • Click to jump • Double-click to checkout & track`}
                      >
                        <span className="kl-sidebar-item-label">
                          <Cloud size={11} color={r.color} style={{ flexShrink: 0 }} />
                          {renderNamespaceLabel(shortLabel)}
                        </span>
                        <span className="kl-sb-row-right">
                          <button
                            type="button"
                            className={`kl-sb-hover-eye${isFiltered ? ' active' : ''}`}
                            title={isFiltered ? 'Clear branch filter' : `Filter graph to ${r.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFilterRef(r.name);
                            }}
                          >
                            <Eye size={11} />
                          </button>
                        </span>
                      </div>
                    );
                  })}
              </div>
            );
          })}

        {/* TAGS */}
        <AccordionHeader
          refCb={setRowRef('sec:tags')}
          title="TAGS"
          icon={<Tag size={12} color="#F59E0B" />}
          count={isFiltering ? `${filteredTags.length}/${tagRefs.length}` : String(tagRefs.length)}
          open={effectiveOpen.tags}
          isContextActive={contextActiveKey === 'sec:tags'}
          onFocus={() => setFocusedKey('sec:tags')}
          onToggle={() => onToggleSection('tags', !effectiveOpen.tags)}
          onContextMenu={(e) =>
            onOpenItemContextMenu(
              e,
              {
                type: 'sectionHeader',
                section: 'tags',
                isOpen: effectiveOpen.tags,
                count: tagRefs.length,
              },
              'sec:tags'
            )
          }
        />
        {effectiveOpen.tags &&
          filteredTags.map((t) => {
            const itemKey = `tag:${t.name}`;
            const isSelected =
              activeSidebarKey === itemKey ||
              (!activeSidebarKey && t.targetCommitSha === selectedCommitSha);
            return (
              <div
                key={t.id}
                ref={setRowRef(itemKey)}
                role="button"
                tabIndex={-1}
                className={`kl-sidebar-item${isSelected ? ' active' : ''}${
                  contextActiveKey === itemKey ? ' kl-ctx-active' : ''
                }`}
                style={
                  compareBaseRef === t.name
                    ? {
                        boxShadow: 'inset 2px 0 0 var(--accent-incoming)',
                        background: 'var(--accent-incoming-soft)',
                      }
                    : undefined
                }
                onFocus={() => setFocusedKey(itemKey)}
                onClick={(e) => {
                  if ((e.ctrlKey || e.metaKey) && onCtrlClickCompare) {
                    e.preventDefault();
                    e.stopPropagation();
                    onCtrlClickCompare(t.name);
                    return;
                  }
                  setFocusedKey(itemKey);
                  onSelectRef(t, itemKey);
                }}
                onDoubleClick={() => onCheckoutRef(t)}
                onContextMenu={(e) =>
                  onOpenItemContextMenu(
                    e,
                    { type: 'tag', branchRef: t, source: 'sidebar' },
                    itemKey
                  )
                }
                title={`${t.name} • Click to jump • Double-click to checkout tag`}
              >
                <span className="kl-sidebar-item-label">
                  <Tag size={11} color="#F59E0B" style={{ flexShrink: 0 }} />
                  {renderNamespaceLabel(t.name)}
                </span>
              </div>
            );
          })}

        {/* STASHES */}
        <AccordionHeader
          refCb={setRowRef('sec:stashes')}
          title="STASHES"
          icon={<Archive size={12} color="var(--accent-teal)" />}
          count={isFiltering ? `${filteredStashes.length}/${stashes.length}` : String(stashes.length)}
          open={effectiveOpen.stashes}
          isContextActive={contextActiveKey === 'sec:stashes'}
          onFocus={() => setFocusedKey('sec:stashes')}
          onToggle={() => onToggleSection('stashes', !effectiveOpen.stashes)}
          onContextMenu={(e) =>
            onOpenItemContextMenu(
              e,
              {
                type: 'sectionHeader',
                section: 'stashes',
                isOpen: effectiveOpen.stashes,
                count: stashes.length,
              },
              'sec:stashes'
            )
          }
        />
        {effectiveOpen.stashes &&
          (filteredStashes.length === 0 ? (
            <div className="kl-sidebar-empty-row">No stashes</div>
          ) : (
            filteredStashes.map((s) => {
              const itemKey = `stash:${s.ref}`;
              return (
                <div
                  key={s.ref}
                  ref={setRowRef(itemKey)}
                  role="button"
                  tabIndex={-1}
                  className={`kl-sidebar-item${
                    focusedKey === itemKey ? ' active' : ''
                  }${contextActiveKey === itemKey ? ' kl-ctx-active' : ''}`}
                  title={`${s.ref} — ${s.message} (${s.date}) • Double-click to preview diff`}
                  onFocus={() => setFocusedKey(itemKey)}
                  onClick={() => setFocusedKey(itemKey)}
                  onDoubleClick={() => onPreviewStash(s)}
                  onContextMenu={(e) =>
                    onOpenItemContextMenu(e, { type: 'stash', stash: s }, itemKey)
                  }
                >
                  <span className="kl-sidebar-item-label">
                    <Archive size={11} color="var(--accent-teal)" style={{ flexShrink: 0 }} />
                    <span className="kl-sb-name-leaf">{s.message}</span>
                  </span>
                  <span className="kl-sb-mono-tag">{s.ref}</span>
                </div>
              );
            })
          ))}

        {/* PULL REQUESTS */}
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <AccordionHeader
              refCb={setRowRef('sec:prs')}
              title="PULL REQUESTS"
              icon={<GitPullRequest size={12} color="var(--accent-text)" />}
              count={isFiltering ? `${filteredPRs.length}/${pullRequests.length}` : String(pullRequests.length)}
              open={effectiveOpen.prs}
              isContextActive={contextActiveKey === 'sec:prs'}
              onFocus={() => setFocusedKey('sec:prs')}
              onToggle={() => onToggleSection('prs', !effectiveOpen.prs)}
              onContextMenu={(e) =>
                onOpenItemContextMenu(
                  e,
                  {
                    type: 'sectionHeader',
                    section: 'prs',
                    isOpen: effectiveOpen.prs,
                    count: pullRequests.length,
                  },
                  'sec:prs'
                )
              }
            />
          </div>
          {hasHostIntegration && onCreatePrClick && (
            <button
              type="button"
              className="kl-icon-btn"
              title="Create Pull Request..."
              style={{ marginRight: 6 }}
              onClick={(e) => {
                e.stopPropagation();
                onCreatePrClick();
              }}
            >
              <Plus size={12} />
            </button>
          )}
        </div>
        {effectiveOpen.prs &&
          (filteredPRs.length === 0 ? (
            <div className="kl-sidebar-empty-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <span>{hasHostIntegration ? 'No open pull requests' : 'Not connected'}</span>
              {!hasHostIntegration && onOpenIntegrationsSettings && (
                <button
                  type="button"
                  className="kl-btn-secondary"
                  style={{ padding: '1px 6px', fontSize: 10.5 }}
                  onClick={onOpenIntegrationsSettings}
                >
                  Connect in Settings
                </button>
              )}
            </div>
          ) : (
            filteredPRs.map((pr) => {
              const itemKey = `pr:${pr.id}`;
              return (
                <div
                  key={pr.id}
                  ref={setRowRef(itemKey)}
                  role="button"
                  tabIndex={-1}
                  className={`kl-sidebar-item${
                    focusedKey === itemKey ? ' active' : ''
                  }${contextActiveKey === itemKey ? ' kl-ctx-active' : ''}`}
                  title={`#${pr.number} ${pr.title} (${pr.sourceBranch} → ${pr.targetBranch})`}
                  onFocus={() => setFocusedKey(itemKey)}
                  onClick={() => setFocusedKey(itemKey)}
                  onContextMenu={(e) =>
                    onOpenItemContextMenu(e, { type: 'pullRequest', pr }, itemKey)
                  }
                >
                  <span className="kl-sidebar-item-label">
                    <GitPullRequest
                      size={12}
                      style={{ flexShrink: 0 }}
                      color={
                        pr.status === 'approved'
                          ? '#22C55E'
                          : pr.status === 'draft'
                          ? '#6B7280'
                          : '#38BDF8'
                      }
                    />
                    <span className="kl-sb-name-leaf">
                      #{pr.number} {pr.title}
                    </span>
                  </span>
                  {pr.ciStatus && pr.ciStatus !== 'unknown' && (
                    <span
                      title={`CI: ${pr.ciStatus}`}
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        flexShrink: 0,
                        background:
                          pr.ciStatus === 'success'
                            ? '#22C55E'
                            : pr.ciStatus === 'failure'
                            ? '#EF4444'
                            : '#F59E0B',
                      }}
                    />
                  )}
                </div>
              );
            })
          ))}

        {/* SUBMODULES */}
        <AccordionHeader
          refCb={setRowRef('sec:submodules')}
          title="SUBMODULES"
          icon={<Box size={12} color="#F97316" />}
          count={isFiltering ? `${filteredSubmodules.length}/${submodules.length}` : String(submodules.length)}
          open={effectiveOpen.submodules}
          isContextActive={contextActiveKey === 'sec:submodules'}
          onFocus={() => setFocusedKey('sec:submodules')}
          onToggle={() => onToggleSection('submodules', !effectiveOpen.submodules)}
          onContextMenu={(e) =>
            onOpenItemContextMenu(
              e,
              {
                type: 'sectionHeader',
                section: 'submodules',
                isOpen: effectiveOpen.submodules,
                count: submodules.length,
              },
              'sec:submodules'
            )
          }
        />
        {effectiveOpen.submodules &&
          (filteredSubmodules.length === 0 ? (
            <div className="kl-sidebar-empty-row">No submodules</div>
          ) : (
            filteredSubmodules.map((sm) => {
              const itemKey = `sm:${sm.path}`;
              return (
                <div
                  key={sm.path}
                  ref={setRowRef(itemKey)}
                  role="button"
                  tabIndex={-1}
                  className={`kl-sidebar-item${
                    focusedKey === itemKey ? ' active' : ''
                  }${contextActiveKey === itemKey ? ' kl-ctx-active' : ''}`}
                  title={`${sm.path}${sm.url ? ` (${sm.url})` : ''} • Double-click to open`}
                  onFocus={() => setFocusedKey(itemKey)}
                  onClick={() => setFocusedKey(itemKey)}
                  onDoubleClick={() => onOpenSubmodule(sm)}
                  onContextMenu={(e) =>
                    onOpenItemContextMenu(e, { type: 'submodule', submodule: sm }, itemKey)
                  }
                >
                  <span className="kl-sidebar-item-label">
                    <Box
                      size={11}
                      color={sm.status === 'uninitialized' ? '#64748B' : '#F97316'}
                      style={{ flexShrink: 0 }}
                    />
                    {renderNamespaceLabel(sm.name)}
                  </span>
                  <span className="kl-sb-mono-tag">{sm.sha}</span>
                </div>
              );
            })
          ))}

        {/* WORKTREES */}
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <AccordionHeader
              refCb={setRowRef('sec:worktrees')}
              title="WORKTREES"
              icon={<FolderGit2 size={12} color="var(--accent-primary)" />}
              count={String(worktrees.length)}
              open={worktreesOpen}
              isContextActive={false}
              onFocus={() => setFocusedKey('sec:worktrees')}
              onToggle={() => setWorktreesOpen((v) => !v)}
              onContextMenu={(e) => e.preventDefault()}
            />
          </div>
          {onAddWorktreeClick && (
            <button
              type="button"
              className="kl-icon-btn"
              title="Add Git Worktree..."
              style={{ marginRight: 6 }}
              onClick={(e) => {
                e.stopPropagation();
                onAddWorktreeClick();
              }}
            >
              <Plus size={12} />
            </button>
          )}
        </div>
        {worktreesOpen &&
          (worktrees.length === 0 ? (
            <div className="kl-sidebar-empty-row">No worktrees</div>
          ) : (
            worktrees.map((wt) => {
              const itemKey = `wt:${wt.path}`;
              const folderName = wt.path.split(/[/\\]/).filter(Boolean).pop() || wt.path;
              return (
                <div
                  key={wt.path}
                  ref={setRowRef(itemKey)}
                  role="button"
                  tabIndex={-1}
                  className={`kl-sidebar-item${focusedKey === itemKey ? ' active' : ''}`}
                  title={`${wt.path} (${wt.branch}) • Double-click to open in tab`}
                  onFocus={() => setFocusedKey(itemKey)}
                  onClick={() => setFocusedKey(itemKey)}
                  onDoubleClick={() => onOpenWorktree?.(wt)}
                >
                  <span className="kl-sidebar-item-label">
                    <FolderGit2
                      size={11}
                      color={wt.isMain ? 'var(--accent-primary)' : 'var(--text-secondary)'}
                      style={{ flexShrink: 0 }}
                    />
                    {renderNamespaceLabel(`${folderName} (${wt.branch})`)}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                    {onRevealWorktree && (
                      <button
                        type="button"
                        className="kl-icon-btn"
                        title="Open in File Explorer"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRevealWorktree(wt);
                        }}
                      >
                        <Folder size={11} />
                      </button>
                    )}
                    {!wt.isMain && onRemoveWorktree && (
                      <button
                        type="button"
                        className="kl-icon-btn"
                        title="Remove Worktree"
                        style={{ color: 'var(--error-text)' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveWorktree(wt);
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </span>
                </div>
              );
            })
          ))}
      </div>
    </aside>
  );
};

interface AccordionHeaderProps {
  refCb: (el: HTMLElement | null) => void;
  title: string;
  icon: React.ReactNode;
  count: string;
  open: boolean;
  isContextActive: boolean;
  onFocus: () => void;
  onToggle: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
}

const AccordionHeader: React.FC<AccordionHeaderProps> = ({
  refCb,
  title,
  icon,
  count,
  open,
  isContextActive,
  onFocus,
  onToggle,
  onContextMenu,
}) => (
  <button
    ref={refCb}
    type="button"
    tabIndex={-1}
    className={`kl-accordion-hdr${isContextActive ? ' kl-ctx-active' : ''}`}
    onFocus={onFocus}
    onClick={onToggle}
    onContextMenu={onContextMenu}
  >
    <span className="kl-accordion-left">
      <span className={`kl-sb-chev${open ? ' open' : ''}`}>
        <ChevronRight size={13} />
      </span>
      {icon}
      <span>{title}</span>
    </span>
    <span className="kl-counter-pill tabular-nums">{count}</span>
  </button>
);
