export const ROW_HEIGHT = 32;
export const LANE_WIDTH = 18;
export const PADDING_X = 14;
export const NODE_RADIUS = 4;

export const OBSIDIAN_LANE_PALETTE = [
  '#10B981', // Lane 0: Emerald
  '#38BDF8', // Lane 1: Sky
  '#A78BFA', // Lane 2: Violet
  '#F59E0B', // Lane 3: Amber
  '#F472B6', // Lane 4: Rose/Pink
  '#2DD4BF', // Lane 5: Teal
  '#FB923C', // Lane 6: Orange
  '#94A3B8', // Lane 7: Slate
] as const;

export const WARM_AMBER_LANE_PALETTE = [
  '#F59E0B', // Lane 0: Amber
  '#38BDF8', // Lane 1: Sky
  '#34D399', // Lane 2: Emerald
  '#FB7185', // Lane 3: Coral
  '#A78BFA', // Lane 4: Violet
  '#2DD4BF', // Lane 5: Teal
  '#FDBA74', // Lane 6: Peach
  '#94A3B8', // Lane 7: Slate
] as const;

export const SLATE_INDIGO_LANE_PALETTE = [
  '#5B8DEF', // Lane 0: Steel Indigo
  '#4BA89C', // Lane 1: Muted Sage Teal
  '#8B7FD9', // Lane 2: Soft Lavender
  '#D49A4A', // Lane 3: Muted Amber
  '#D96B6B', // Lane 4: Soft Coral
  '#689BF2', // Lane 5: Sky Slate
  '#6CB2B8', // Lane 6: Cool Cyan
  '#C586C0', // Lane 7: Dusty Rose
] as const;

export const GRAPH_LANE_PALETTE = OBSIDIAN_LANE_PALETTE;

export function getGraphPalette(
  themePreset?: 'slate-indigo' | 'obsidian-emerald' | 'warm-graphite-amber'
): readonly string[] {
  if (themePreset === 'slate-indigo') return SLATE_INDIGO_LANE_PALETTE;
  if (themePreset === 'warm-graphite-amber') return WARM_AMBER_LANE_PALETTE;
  return OBSIDIAN_LANE_PALETTE;
}

export function getLaneColor(
  lane: number,
  palette: readonly string[] = GRAPH_LANE_PALETTE
): string {
  return palette[Math.abs(lane) % palette.length];
}

interface PendingEdge {
  fromSha: string;
  fromX: number;
  fromY: number;
  color: string;
  type: 'straight' | 'fork' | 'merge';
}

export interface ComputedCommitGraph {
  nodes: import('../types').GraphNodeLayout[];
  edges: import('../types').GraphEdgeLayout[];
  colorBySha: Map<string, string>;
  maxLanes: number;
  svgWidth: number;
  svgHeight: number;
}

export function computeCommitGraph(
  commits: import('../types').CommitItem[],
  colorOverrides?: Map<string, string>,
  palette: readonly string[] = GRAPH_LANE_PALETTE,
  rowHeight: number = ROW_HEIGHT
): ComputedCommitGraph {
  const visibleShaSet = new Set(commits.map((c) => c.sha));
  const activeLanes: (string | null)[] = [];
  const pendingEdges = new Map<string, PendingEdge[]>();
  const colorBySha = new Map<string, string>();
  const nodes: import('../types').GraphNodeLayout[] = [];
  const edges: import('../types').GraphEdgeLayout[] = [];
  let maxLanes = 1;

  for (let row = 0; row < commits.length; row++) {
    const commit = commits[row];

    let lane = activeLanes.indexOf(commit.sha);
    if (lane === -1) {
      lane = activeLanes.indexOf(null);
      if (lane === -1) {
        lane = activeLanes.length;
        activeLanes.push(commit.sha);
      } else {
        activeLanes[lane] = commit.sha;
      }
    }

    // Free all lane expectations pointing to this commit (converging merges)
    for (let i = 0; i < activeLanes.length; i++) {
      if (activeLanes[i] === commit.sha) {
        activeLanes[i] = null;
      }
    }

    const color = colorOverrides?.get(commit.sha) ?? getLaneColor(lane, palette);
    colorBySha.set(commit.sha, color);
    const x = PADDING_X + lane * LANE_WIDTH;
    const y = row * rowHeight + rowHeight / 2;

    // Resolve all incoming edges targeting this commit
    const incoming = pendingEdges.get(commit.sha);
    if (incoming) {
      for (const edge of incoming) {
        edges.push({
          fromSha: edge.fromSha,
          toSha: commit.sha,
          fromX: edge.fromX,
          fromY: edge.fromY,
          toX: x,
          toY: y,
          color: edge.color,
          type: edge.fromX === x ? 'straight' : edge.type,
        });
      }
      pendingEdges.delete(commit.sha);
    }

    let hasOffscreenParent = false;

    // Schedule edges ONLY to parents present in visibleShaSet (prevents staircase lane leaks!)
    if (commit.parents.length > 0) {
      const firstParent = commit.parents[0];
      if (visibleShaSet.has(firstParent)) {
        const existingFirstLane = activeLanes.indexOf(firstParent);

        if (existingFirstLane !== -1 && existingFirstLane !== lane) {
          // Branch merges back into an already-tracked lane
          const list = pendingEdges.get(firstParent) ?? [];
          list.push({
            fromSha: commit.sha,
            fromX: x,
            fromY: y,
            color,
            type: 'merge',
          });
          pendingEdges.set(firstParent, list);
        } else {
          activeLanes[lane] = firstParent;
          const list = pendingEdges.get(firstParent) ?? [];
          list.push({
            fromSha: commit.sha,
            fromX: x,
            fromY: y,
            color,
            type: 'straight',
          });
          pendingEdges.set(firstParent, list);
        }
      } else {
        hasOffscreenParent = true;
      }

      // Secondary parents (merge commits)
      for (let pIdx = 1; pIdx < commit.parents.length; pIdx++) {
        const parentSha = commit.parents[pIdx];
        if (!visibleShaSet.has(parentSha)) {
          hasOffscreenParent = true;
          continue;
        }
        let targetLane = activeLanes.indexOf(parentSha);
        if (targetLane === -1) {
          targetLane = activeLanes.indexOf(null);
          if (targetLane === -1) {
            targetLane = activeLanes.length;
            activeLanes.push(parentSha);
          } else {
            activeLanes[targetLane] = parentSha;
          }
        }
        const edgeColor = colorOverrides?.get(parentSha) ?? getLaneColor(targetLane, palette);
        const list = pendingEdges.get(parentSha) ?? [];
        list.push({
          fromSha: commit.sha,
          fromX: x,
          fromY: y,
          color: edgeColor,
          type: 'fork',
        });
        pendingEdges.set(parentSha, list);
      }
    }

    nodes.push({ commit, row, lane, color, x, y, hasOffscreenParent });

    while (activeLanes.length > 0 && activeLanes[activeLanes.length - 1] === null) {
      activeLanes.pop();
    }

    maxLanes = Math.max(maxLanes, activeLanes.length, lane + 1);
  }

  return {
    nodes,
    edges,
    colorBySha,
    maxLanes,
    svgWidth: Math.max(44, maxLanes * LANE_WIDTH + 16),
    svgHeight: Math.max(commits.length * rowHeight, rowHeight),
  };
}
