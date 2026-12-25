import type {
  TabGroup,
  TabGroupColorKey,
  TabRuntimeState,
  WorkspaceTab,
} from '../types';

export interface TabGroupColorToken {
  key: TabGroupColorKey;
  label: string;
  accent: string;
  bg: string;
  border: string;
}

export const TAB_GROUP_COLORS: Record<TabGroupColorKey, TabGroupColorToken> = {
  purple: {
    key: 'purple',
    label: 'Purple',
    accent: '#A78BFA',
    bg: 'rgba(139, 92, 246, 0.18)',
    border: 'rgba(139, 92, 246, 0.45)',
  },
  cyan: {
    key: 'cyan',
    label: 'Cyan',
    accent: '#22D3EE',
    bg: 'rgba(6, 182, 212, 0.16)',
    border: 'rgba(6, 182, 212, 0.42)',
  },
  blue: {
    key: 'blue',
    label: 'Blue',
    accent: '#60A5FA',
    bg: 'rgba(59, 130, 246, 0.16)',
    border: 'rgba(59, 130, 246, 0.42)',
  },
  emerald: {
    key: 'emerald',
    label: 'Emerald',
    accent: '#34D399',
    bg: 'rgba(16, 185, 129, 0.16)',
    border: 'rgba(16, 185, 129, 0.42)',
  },
  amber: {
    key: 'amber',
    label: 'Amber',
    accent: '#FBBF24',
    bg: 'rgba(245, 158, 11, 0.16)',
    border: 'rgba(245, 158, 11, 0.42)',
  },
  rose: {
    key: 'rose',
    label: 'Rose',
    accent: '#FB7185',
    bg: 'rgba(244, 63, 94, 0.16)',
    border: 'rgba(244, 63, 94, 0.42)',
  },
  indigo: {
    key: 'indigo',
    label: 'Indigo',
    accent: '#818CF8',
    bg: 'rgba(99, 102, 241, 0.18)',
    border: 'rgba(99, 102, 241, 0.45)',
  },
  teal: {
    key: 'teal',
    label: 'Teal',
    accent: '#2DD4BF',
    bg: 'rgba(20, 184, 166, 0.16)',
    border: 'rgba(20, 184, 166, 0.42)',
  },
};

export const TAB_GROUP_COLOR_KEYS: TabGroupColorKey[] = [
  'emerald',
  'teal',
  'cyan',
  'amber',
  'blue',
  'indigo',
  'rose',
  'purple',
];

export function createGroupId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `grp-${crypto.randomUUID()}`;
  }
  return `grp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Enforce invariants:
 * 1. Pinned tabs stay on the far left and NEVER belong to a group (groupId = null).
 * 2. Any orphan tab referencing a non-existent groupId resets to groupId = null.
 * 3. Tabs sharing the same groupId stay strictly contiguous in array order.
 */
export function normalizeGroupedTabOrder(
  tabs: WorkspaceTab[],
  groups: TabGroup[]
): WorkspaceTab[] {
  const validGroupIds = new Set(groups.map((g) => g.id));

  const sanitized = tabs.map((t) => {
    if (t.pinned) {
      return t.groupId ? { ...t, groupId: null } : t;
    }
    if (t.groupId && !validGroupIds.has(t.groupId)) {
      return { ...t, groupId: null };
    }
    return t;
  });

  const pinned = sanitized.filter((t) => t.pinned);
  const unpinned = sanitized.filter((t) => !t.pinned);
  const orderedUnpinned: WorkspaceTab[] = [];
  const emittedGroups = new Set<string>();

  for (const tab of unpinned) {
    if (!tab.groupId) {
      orderedUnpinned.push(tab);
    } else if (!emittedGroups.has(tab.groupId)) {
      emittedGroups.add(tab.groupId);
      for (const member of unpinned) {
        if (member.groupId === tab.groupId) {
          orderedUnpinned.push(member);
        }
      }
    }
  }

  return [...pinned, ...orderedUnpinned];
}

export function cleanupEmptyTabGroups(
  tabs: WorkspaceTab[],
  groups: TabGroup[]
): TabGroup[] {
  const populated = new Set<string>();
  for (const t of tabs) {
    if (!t.pinned && t.groupId) populated.add(t.groupId);
  }
  return groups.filter((g) => populated.has(g.id));
}

export function reconcileTabsAndGroups(
  tabs: WorkspaceTab[],
  groups: TabGroup[]
): { tabs: WorkspaceTab[]; groups: TabGroup[] } {
  const nextTabs = normalizeGroupedTabOrder(tabs, groups);
  const nextGroups = cleanupEmptyTabGroups(nextTabs, groups);
  return { tabs: nextTabs, groups: nextGroups };
}

export interface GroupStatusRollup {
  memberCount: number;
  repoCount: number;
  isBusy: boolean;
  hasError: boolean;
  dirtyReposCount: number;
  dirtyTotalCount: number;
  hasDraft: boolean;
}

export function getGroupStatusRollup(
  memberTabs: WorkspaceTab[],
  runtimeByTabId: Record<string, TabRuntimeState>
): GroupStatusRollup {
  let repoCount = 0;
  let isBusy = false;
  let hasError = false;
  let dirtyReposCount = 0;
  let dirtyTotalCount = 0;
  let hasDraft = false;

  for (const t of memberTabs) {
    if (t.type === 'repo') repoCount += 1;
    const rt = runtimeByTabId[t.id];
    const b = rt?.badges;
    if (b?.isBusy) isBusy = true;
    if (b?.hasError) hasError = true;
    const dc = b?.dirtyCount ?? 0;
    if (dc > 0) {
      dirtyReposCount += 1;
      dirtyTotalCount += dc;
    }
    if (rt?.commitDraftSummary?.trim()) hasDraft = true;
  }

  return {
    memberCount: memberTabs.length,
    repoCount,
    isBusy,
    hasError,
    dirtyReposCount,
    dirtyTotalCount,
    hasDraft,
  };
}

/**
 * Move an individual tab to `targetIndex` (in normalized `tabs` space) and optionally assign `targetGroupId`.
 */
export function moveTabInBar(
  tabs: WorkspaceTab[],
  groups: TabGroup[],
  dragTabId: string,
  targetIndex: number,
  targetGroupId?: string | null
): { tabs: WorkspaceTab[]; groups: TabGroup[] } {
  const fromIdx = tabs.findIndex((t) => t.id === dragTabId);
  if (fromIdx < 0) return reconcileTabsAndGroups(tabs, groups);

  const original = tabs[fromIdx];
  const pinnedCount = tabs.filter((t) => t.pinned).length;
  const copy = [...tabs];
  copy.splice(fromIdx, 1);

  let insertIdx = targetIndex > fromIdx ? targetIndex - 1 : targetIndex;
  insertIdx = Math.max(0, Math.min(copy.length, insertIdx));

  if (original.pinned) {
    insertIdx = Math.min(insertIdx, Math.max(0, pinnedCount - 1));
    copy.splice(insertIdx, 0, { ...original, groupId: null });
    return reconcileTabsAndGroups(copy, groups);
  }

  insertIdx = Math.max(insertIdx, pinnedCount);
  const nextGroupId =
    targetGroupId !== undefined ? targetGroupId : original.groupId;

  const updated: WorkspaceTab = {
    ...original,
    groupId: nextGroupId,
  };

  if (nextGroupId && targetGroupId !== undefined) {
    // If dropping directly onto a group chip/header, place at end of that group
    const lastMemberIdx = copy.reduce(
      (acc, item, i) => (item.groupId === nextGroupId ? i : acc),
      -1
    );
    if (targetIndex < 0) {
      const targetPos = lastMemberIdx >= 0 ? lastMemberIdx + 1 : copy.length;
      copy.splice(targetPos, 0, updated);
      return reconcileTabsAndGroups(copy, groups);
    }
  }

  copy.splice(insertIdx, 0, updated);
  return reconcileTabsAndGroups(copy, groups);
}

/**
 * Move an entire TabGroup block (all contiguous members) to `targetIndex` in `tabs` space.
 * Never drops inside the pinned zone or splits another group block.
 */
export function moveGroupBlockInBar(
  tabs: WorkspaceTab[],
  groups: TabGroup[],
  dragGroupId: string,
  targetIndex: number
): { tabs: WorkspaceTab[]; groups: TabGroup[] } {
  const firstMemberIdx = tabs.findIndex((t) => !t.pinned && t.groupId === dragGroupId);
  if (firstMemberIdx < 0) return reconcileTabsAndGroups(tabs, groups);

  const groupTabs = tabs.filter((t) => !t.pinned && t.groupId === dragGroupId);
  const otherTabs = tabs.filter((t) => t.pinned || t.groupId !== dragGroupId);
  const pinnedCount = otherTabs.filter((t) => t.pinned).length;

  // Map original targetIndex into `otherTabs` index space
  let removedBefore = 0;
  for (let i = 0; i < Math.min(targetIndex, tabs.length); i++) {
    if (!tabs[i].pinned && tabs[i].groupId === dragGroupId) {
      removedBefore += 1;
    }
  }
  let insertIdx = Math.max(pinnedCount, Math.min(otherTabs.length, targetIndex - removedBefore));

  // Avoid splitting another group if insertIdx lands between two members of the same group
  const left = insertIdx > pinnedCount ? otherTabs[insertIdx - 1] : null;
  const right = insertIdx < otherTabs.length ? otherTabs[insertIdx] : null;
  if (left?.groupId && right?.groupId && left.groupId === right.groupId) {
    const movingRight = targetIndex > firstMemberIdx;
    if (movingRight) {
      while (insertIdx < otherTabs.length && otherTabs[insertIdx]?.groupId === left.groupId) {
        insertIdx += 1;
      }
    } else {
      while (insertIdx > pinnedCount && otherTabs[insertIdx - 1]?.groupId === left.groupId) {
        insertIdx -= 1;
      }
    }
  }

  const next = [...otherTabs];
  next.splice(insertIdx, 0, ...groupTabs);
  return reconcileTabsAndGroups(next, groups);
}

export interface TabBarRenderSegment {
  kind: 'tab' | 'group';
  tab?: WorkspaceTab;
  tabIndex?: number;
  group?: TabGroup;
  members?: Array<{ tab: WorkspaceTab; index: number }>;
}

export function buildTabBarSegments(
  tabs: WorkspaceTab[],
  groups: TabGroup[]
): TabBarRenderSegment[] {
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const segments: TabBarRenderSegment[] = [];

  let i = 0;
  while (i < tabs.length) {
    const t = tabs[i];
    if (!t.pinned && t.groupId && groupById.has(t.groupId)) {
      const group = groupById.get(t.groupId)!;
      const members: Array<{ tab: WorkspaceTab; index: number }> = [];
      while (i < tabs.length && !tabs[i].pinned && tabs[i].groupId === group.id) {
        members.push({ tab: tabs[i], index: i });
        i += 1;
      }
      segments.push({ kind: 'group', group, members });
    } else {
      segments.push({ kind: 'tab', tab: t, tabIndex: i });
      i += 1;
    }
  }

  return segments;
}
