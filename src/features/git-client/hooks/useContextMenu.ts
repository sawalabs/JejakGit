import { useCallback, useState } from 'react';
import type React from 'react';
import type {
  BranchRef,
  CommitItem,
  PullRequestItem,
  SubmoduleItem,
  TabGroup,
  WorkspaceTab,
} from '../types';
import type { RealStashItem } from '../api/gitApi';

export type SidebarSectionKey =
  | 'local'
  | 'remote'
  | 'tags'
  | 'stashes'
  | 'prs'
  | 'submodules';

export type ContextMenuTargetType =
  | 'commit'
  | 'localBranch'
  | 'remoteBranch'
  | 'tag'
  | 'canvas'
  | 'remoteFolder'
  | 'stash'
  | 'pullRequest'
  | 'submodule'
  | 'sectionHeader'
  | 'sidebarCanvas'
  | 'tab'
  | 'tabGroup'
  | 'tabBarCanvas'
  | 'wip'
  | 'file';

export type ContextMenuPayload =
  | { type: 'commit'; commit: CommitItem }
  | {
      type: 'localBranch';
      branchRef: BranchRef;
      commit?: CommitItem;
      upstream?: string | null;
      source?: 'graph' | 'sidebar';
    }
  | {
      type: 'remoteBranch';
      branchRef: BranchRef;
      commit?: CommitItem;
      source?: 'graph' | 'sidebar';
    }
  | {
      type: 'tag';
      branchRef: BranchRef;
      commit?: CommitItem;
      source?: 'graph' | 'sidebar';
    }
  | { type: 'canvas' }
  | { type: 'remoteFolder'; remoteName: string; remoteUrl?: string }
  | { type: 'stash'; stash: RealStashItem }
  | { type: 'pullRequest'; pr: PullRequestItem }
  | { type: 'submodule'; submodule: SubmoduleItem }
  | { type: 'sectionHeader'; section: SidebarSectionKey; isOpen: boolean; count: number }
  | { type: 'sidebarCanvas' }
  | {
      type: 'tab';
      tab: WorkspaceTab;
      tabIndex: number;
      totalTabs: number;
      hasOtherUnpinned: boolean;
      hasRightUnpinned: boolean;
    }
  | {
      type: 'tabGroup';
      group: TabGroup;
      memberTabs: WorkspaceTab[];
      totalGroups: number;
    }
  | {
      type: 'tabBarCanvas';
      canReopenClosed: boolean;
      hasUnpinned: boolean;
      hasGroups?: boolean;
      hasCollapsedGroups?: boolean;
      hasExpandedGroups?: boolean;
    }
  | {
      type: 'wip';
      dirtyCount: number;
      unstagedCount: number;
      stagedCount: number;
      conflictCount: number;
    }
  | {
      type: 'file';
      filePath: string;
      rev?: string;
      isWorking?: boolean;
    };

export interface ContextMenuState {
  isOpen: boolean;
  position: { x: number; y: number };
  targetType: ContextMenuTargetType | null;
  payload: ContextMenuPayload | null;
}

export function useContextMenu() {
  const [state, setState] = useState<ContextMenuState>({
    isOpen: false,
    position: { x: 0, y: 0 },
    targetType: null,
    payload: null,
  });

  const openMenu = useCallback(
    (e: React.MouseEvent, payload: ContextMenuPayload) => {
      e.preventDefault();
      e.stopPropagation();
      setState({
        isOpen: true,
        position: { x: e.clientX, y: e.clientY },
        targetType: payload.type,
        payload,
      });
    },
    []
  );

  const openMenuAt = useCallback((x: number, y: number, payload: ContextMenuPayload) => {
    setState({
      isOpen: true,
      position: { x, y },
      targetType: payload.type,
      payload,
    });
  }, []);

  const closeMenu = useCallback(() => {
    setState((prev) =>
      prev.isOpen
        ? { isOpen: false, position: { x: 0, y: 0 }, targetType: null, payload: null }
        : prev
    );
  }, []);

  return {
    ...state,
    openMenu,
    openMenuAt,
    closeMenu,
  };
}
