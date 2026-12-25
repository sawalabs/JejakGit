import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GitBranch,
  Tag,
  Cloud,
  Check,
  Search,
  X,
  ArrowUp,
  ArrowDown,
  LocateFixed,
  GitMerge,
  GitFork,
} from 'lucide-react';
import type { BranchRef, CommitItem } from '../types';
import { softAvatarGradient } from '../utils/buildFileTree';
import {
  computeCommitGraph,
  getGraphPalette,
  NODE_RADIUS,
  ROW_HEIGHT,
} from '../utils/graphLayout';

export interface HistoryFilters {
  query: string;
  branchFilter: string | null;
  currentBranchOnly: boolean;
  hideMerges: boolean;
  author: string;
  dateRange: 'all' | 'today' | '7d' | '30d';
}

interface CommitHistoryPanelProps {
  commits: CommitItem[];
  allCommits: CommitItem[];
  totalCommitsCount: number;
  allAuthors: string[];
  filters: HistoryFilters;
  onFiltersChange: (next: HistoryFilters) => void;
  graphMode: 'compact' | 'graph';
  onGraphModeChange: (mode: 'compact' | 'graph') => void;
  onRevealInFullGraph: (sha: string) => void;
  filterInputRef: React.RefObject<HTMLInputElement | null>;
  headSha: string | null;
  selectedSha: string;
  pulseSha: string | null;
  contextActiveSha?: string | null;
  themePreset?: 'slate-indigo' | 'obsidian-emerald' | 'warm-graphite-amber';
  dirtyCount?: number;
  unstagedCount?: number;
  stagedCount?: number;
  conflictCount?: number;
  wipSelected?: boolean;
  contextActiveWip?: boolean;
  onSelectWip?: () => void;
  onWipContextMenu?: (e: React.MouseEvent) => void;
  onSelectCommit: (sha: string) => void;
  compareBaseRef?: string | null;
  onCtrlClickCompare?: (ref: string) => void;
  onCopySha?: (sha: string, shortSha: string) => void;
  onJumpToHead: () => void;
  onCommitContextMenu?: (e: React.MouseEvent, commit: CommitItem) => void;
  onRefContextMenu?: (e: React.MouseEvent, ref: BranchRef, commit: CommitItem) => void;
  onCanvasContextMenu?: (e: React.MouseEvent) => void;
  scrollKey?: string;
  initialScrollTop?: number;
  onScrollTopChange?: (top: number) => void;
  rowHeight?: number;
  hasMoreCommits?: boolean;
  loadingMoreCommits?: boolean;
  onLoadMoreCommits?: () => void;
  onLoadAllCommits?: () => void;
  commitChecksBySha?: Record<string, import('../../../services/platformAdapter').CiCheckStatus>;
  isMac: boolean;
}

function renderCommitTitle(title: string): React.ReactNode {
  const match = title.match(
    /^((?:feat|fix|chore|docs|refactor|test|perf|ci|build)(?:\([^)]+\))?:|Merge pull request #\d+|Merge branch)(.*)$/i
  );
  if (!match) return title;
  return (
    <>
      <span className="kl-commit-prefix">{match[1]}</span>
      <span>{match[2]}</span>
    </>
  );
}

export const CommitHistoryPanel: React.FC<CommitHistoryPanelProps> = ({
  commits,
  allCommits,
  totalCommitsCount,
  allAuthors,
  filters,
  onFiltersChange,
  graphMode,
  onGraphModeChange,
  onRevealInFullGraph,
  filterInputRef,
  headSha,
  selectedSha,
  pulseSha,
  contextActiveSha,
  themePreset = 'obsidian-emerald',
  dirtyCount = 0,
  unstagedCount = 0,
  stagedCount = 0,
  conflictCount = 0,
  wipSelected = false,
  contextActiveWip = false,
  onSelectWip,
  onWipContextMenu,
  onSelectCommit,
  compareBaseRef,
  onCtrlClickCompare,
  onCopySha,
  onJumpToHead,
  onCommitContextMenu,
  onRefContextMenu,
  onCanvasContextMenu,
  scrollKey,
  initialScrollTop = 0,
  onScrollTopChange,
  rowHeight = ROW_HEIGHT,
  hasMoreCommits = false,
  loadingMoreCommits = false,
  onLoadMoreCommits,
  onLoadAllCommits,
  commitChecksBySha,
  isMac,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [viewScrollTop, setViewScrollTop] = useState(initialScrollTop);
  const [viewportHeight, setViewportHeight] = useState(640);

  const isHistoryFiltered =
    Boolean(filters.query.trim()) ||
    Boolean(filters.branchFilter) ||
    filters.currentBranchOnly ||
    filters.hideMerges ||
    filters.author !== 'all' ||
    filters.dateRange !== 'all';

  const isCompactTimeline = isHistoryFiltered && graphMode === 'compact';
  const palette = useMemo(() => getGraphPalette(themePreset), [themePreset]);

  const fullGraph = useMemo(
    () => computeCommitGraph(allCommits, undefined, palette, rowHeight),
    [allCommits, palette, rowHeight]
  );
  const layout = useMemo(() => {
    if (!isHistoryFiltered) return fullGraph;
    return computeCommitGraph(commits, fullGraph.colorBySha, palette, rowHeight);
  }, [isHistoryFiltered, fullGraph, commits, palette, rowHeight]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    setViewportHeight(el.clientHeight || 640);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.height > 0) {
          setViewportHeight(entry.contentRect.height);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = initialScrollTop;
      setViewScrollTop(initialScrollTop);
    }
    // Restore scrollTop only when switching tabs (scrollKey changes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollKey]);

  useEffect(() => {
    const el = rowRefs.current.get(selectedSha);
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    const scroller = scrollRef.current;
    if (!scroller || !selectedSha) return;
    const node = layout.nodes.find((n) => n.commit.sha === selectedSha);
    if (!node) return;
    const rowTop = (dirtyCount > 0 ? rowHeight : 0) + node.row * rowHeight;
    if (rowTop < scroller.scrollTop || rowTop + rowHeight > scroller.scrollTop + viewportHeight) {
      scroller.scrollTo({
        top: Math.max(0, rowTop - viewportHeight / 2),
        behavior: 'smooth',
      });
    }
  }, [selectedSha, isHistoryFiltered, graphMode, layout.nodes, dirtyCount, rowHeight, viewportHeight]);

  const wipQuery = filters.query.trim().toLowerCase();
  const wipMatchesFilter =
    !isHistoryFiltered ||
    (!filters.branchFilter &&
      !filters.currentBranchOnly &&
      !filters.hideMerges &&
      filters.author === 'all' &&
      filters.dateRange === 'all' &&
      Boolean(wipQuery) &&
      'wip uncommitted working'.includes(wipQuery));

  const showWipRow = dirtyCount > 0 && wipMatchesFilter;
  const wipOffsetY = showWipRow ? rowHeight : 0;

  const rawSvgWidth = Math.max(layout.svgWidth, 44);
  const graphColWidth = isCompactTimeline ? 44 : Math.min(rawSvgWidth, 168);

  const headNode = useMemo(() => {
    if (!showWipRow || layout.nodes.length === 0) return null;
    return (
      (headSha ? layout.nodes.find((n) => n.commit.sha === headSha) : null) ??
      layout.nodes[0] ??
      null
    );
  }, [showWipRow, layout.nodes, headSha]);
  const wipNodeX = isCompactTimeline ? 22 : headNode ? headNode.x : 14;
  const wipColor = conflictCount > 0 ? '#EF4444' : '#F59E0B';
  const loadMoreBarHeight = hasMoreCommits ? 34 : 0;
  const totalInnerHeight = Math.max(rowHeight, layout.svgHeight + wipOffsetY + loadMoreBarHeight);

  // Viewport virtualization window (overscan 12 rows)
  const overscan = 12;
  const adjustedScrollTop = Math.max(0, viewScrollTop - wipOffsetY);
  const startRow = Math.max(0, Math.floor(adjustedScrollTop / rowHeight) - overscan);
  const endRow = Math.min(
    Math.max(0, layout.nodes.length - 1),
    Math.ceil((adjustedScrollTop + viewportHeight) / rowHeight) + overscan
  );
  const minEdgeY = startRow * rowHeight - rowHeight;
  const maxEdgeY = (endRow + 1) * rowHeight + rowHeight;

  const visibleNodes = useMemo(
    () => (layout.nodes.length === 0 ? [] : layout.nodes.slice(startRow, endRow + 1)),
    [layout.nodes, startRow, endRow]
  );

  const visibleEdges = useMemo(
    () =>
      layout.edges.filter(
        (e) => Math.max(e.fromY, e.toY) >= minEdgeY && Math.min(e.fromY, e.toY) <= maxEdgeY
      ),
    [layout.edges, minEdgeY, maxEdgeY]
  );
  const modKey = isMac ? '⌘' : 'Ctrl';
  const hasActiveFilter = isHistoryFiltered;

  const stepMatch = (dir: -1 | 1) => {
    if (commits.length === 0) return;
    const idx = commits.findIndex((c) => c.sha === selectedSha);
    const next =
      dir === 1
        ? Math.min(commits.length - 1, Math.max(0, idx + 1))
        : Math.max(0, idx - 1);
    onSelectCommit(commits[next].sha);
  };

  const renderInlineRefPill = (r: BranchRef, commit: CommitItem) => {
    const isHead = r.type === 'head' || r.isCurrent;
    const Icon =
      isHead
        ? Check
        : r.type === 'tag'
        ? Tag
        : r.type === 'remote'
        ? Cloud
        : GitBranch;
    const accent = isHead ? 'var(--accent-primary)' : r.color || 'var(--accent-text)';

    return (
      <span
        key={r.id}
        className={`kl-inline-ref-pill${isHead ? ' head' : ''}${
          r.type === 'tag' ? ' tag' : r.type === 'remote' ? ' remote' : ''
        }`}
        title={commit.refs.map((x) => x.name).join(', ')}
        style={{
          borderColor: isHead ? accent : 'var(--border-hairline)',
          background: isHead ? 'var(--accent-soft)' : 'rgba(255,255,255,0.035)',
          color: isHead ? 'var(--accent-text)' : 'var(--text-primary)',
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onRefContextMenu?.(e, r, commit);
        }}
      >
        <Icon size={10} style={{ color: accent, flexShrink: 0 }} />
        <span className="kl-ref-pill-text">{r.name}</span>
      </span>
    );
  };

  return (
    <section className="kl-center-panel">
      {/* Slim History Filter Bar (36px) */}
      <div className="kl-history-filter-bar">
        <div className="kl-filter-box" style={{ flex: 1, minWidth: 160 }}>
          <Search size={12} className="kl-filter-icon" />
          <input
            ref={filterInputRef}
            type="text"
            className="kl-filter-input"
            style={{ height: 24, fontSize: 11.5 }}
            placeholder={`Filter commits, SHA, branch, or author (${modKey}+F)`}
            value={filters.query}
            onChange={(e) => onFiltersChange({ ...filters, query: e.target.value })}
          />
          {filters.query && (
            <button
              type="button"
              onClick={() => onFiltersChange({ ...filters, query: '' })}
              style={{
                position: 'absolute',
                right: 6,
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'inline-flex',
              }}
              title="Clear search"
            >
              <X size={11} />
            </button>
          )}
        </div>

        <button
          type="button"
          className={`kl-chip-btn${filters.currentBranchOnly ? ' active' : ''}`}
          onClick={() =>
            onFiltersChange({ ...filters, currentBranchOnly: !filters.currentBranchOnly })
          }
          title="Toggle All refs vs Current branch only"
        >
          <GitBranch size={11} />
          <span>{filters.currentBranchOnly ? 'Current branch' : 'All refs'}</span>
        </button>

        <button
          type="button"
          className={`kl-chip-btn${filters.hideMerges ? ' active' : ''}`}
          onClick={() => onFiltersChange({ ...filters, hideMerges: !filters.hideMerges })}
          title="Hide merge commits"
        >
          <GitMerge size={11} />
          <span>No merges</span>
        </button>

        <select
          className="kl-chip-select"
          value={filters.author}
          onChange={(e) => onFiltersChange({ ...filters, author: e.target.value })}
          title="Filter by author"
        >
          <option value="all">Author: All</option>
          {allAuthors.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>

        <select
          className="kl-chip-select"
          value={filters.dateRange}
          onChange={(e) =>
            onFiltersChange({
              ...filters,
              dateRange: e.target.value as HistoryFilters['dateRange'],
            })
          }
          title="Filter by date range"
        >
          <option value="all">Date: All</option>
          <option value="today">Today</option>
          <option value="7d">Last 7d</option>
          <option value="30d">Last 30d</option>
        </select>

        {filters.branchFilter && (
          <button
            type="button"
            className="kl-chip-btn active"
            onClick={() => onFiltersChange({ ...filters, branchFilter: null })}
            title={`Clear branch filter (${filters.branchFilter})`}
          >
            <GitBranch size={11} />
            <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {filters.branchFilter}
            </span>
            <X size={10} />
          </button>
        )}

        {isHistoryFiltered && (
          <button
            type="button"
            className={`kl-chip-btn${graphMode === 'graph' ? ' active' : ''}`}
            onClick={() => onGraphModeChange(graphMode === 'compact' ? 'graph' : 'compact')}
            title={
              graphMode === 'compact'
                ? 'Show pruned multi-lane branch graph for filtered results'
                : 'Switch back to compact filtered timeline'
            }
          >
            <GitFork size={11} />
            <span>Show graph</span>
          </button>
        )}

        <span
          className="tabular-nums"
          style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-secondary)' }}
        >
          {commits.length}/{totalCommitsCount}
        </span>

        <div style={{ display: 'inline-flex', gap: 2 }}>
          <button
            type="button"
            className="kl-icon-btn"
            style={{ width: 22, height: 22 }}
            onClick={() => stepMatch(-1)}
            title="Previous match"
          >
            <ArrowUp size={12} />
          </button>
          <button
            type="button"
            className="kl-icon-btn"
            style={{ width: 22, height: 22 }}
            onClick={() => stepMatch(1)}
            title="Next match"
          >
            <ArrowDown size={12} />
          </button>
        </div>

        {hasActiveFilter && (
          <button
            type="button"
            className="kl-chip-btn"
            onClick={() =>
              onFiltersChange({
                query: '',
                branchFilter: null,
                currentBranchOnly: false,
                hideMerges: false,
                author: 'all',
                dateRange: 'all',
              })
            }
            title="Clear all filters"
          >
            <X size={11} /> Clear
          </button>
        )}

        {headSha && (
          <button
            type="button"
            className="kl-chip-btn"
            onClick={onJumpToHead}
            title="Jump to HEAD commit"
          >
            <LocateFixed size={11} color="var(--accent-text)" />
            <span>HEAD</span>
          </button>
        )}
      </div>

      {/* Column Header Strip */}
      <div className="kl-col-header-strip">
        <div className="kl-col-cell" style={{ width: graphColWidth, flexShrink: 0 }}>
          GRAPH
        </div>
        <div className="kl-col-cell" style={{ flex: 1, minWidth: 260 }}>
          COMMIT MESSAGE
        </div>
        <div className="kl-col-cell kl-hide-compact" style={{ width: 138, flexShrink: 0 }}>
          AUTHOR
        </div>
        <div className="kl-col-cell" style={{ width: 82, flexShrink: 0, justifyContent: 'flex-end' }}>
          DATE
        </div>
        <div className="kl-col-cell" style={{ width: 74, flexShrink: 0, justifyContent: 'flex-end' }}>
          SHA
        </div>
      </div>

      {commits.length === 0 && !showWipRow ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-muted)',
            fontSize: 13,
          }}
          onContextMenu={(e) => onCanvasContextMenu?.(e)}
        >
          No commits match the active filter.
        </div>
      ) : (
        <div
          ref={scrollRef}
          className="kl-graph-scroll"
          onScroll={(e) => {
            const top = e.currentTarget.scrollTop;
            setViewScrollTop(top);
            onScrollTopChange?.(top);
            if (
              hasMoreCommits &&
              !loadingMoreCommits &&
              onLoadMoreCommits &&
              e.currentTarget.scrollHeight - (top + e.currentTarget.clientHeight) < rowHeight * 8
            ) {
              onLoadMoreCommits();
            }
          }}
          onContextMenu={(e) => onCanvasContextMenu?.(e)}
        >
          <div
            className="kl-graph-inner"
            style={
              {
                height: totalInnerHeight,
                '--row-height': `${rowHeight}px`,
              } as React.CSSProperties
            }
          >
            <div
              className={`kl-graph-svg-clip${
                !isCompactTimeline && rawSvgWidth > graphColWidth ? ' scrollable' : ''
              }`}
              style={{
                left: 0,
                width: graphColWidth,
                height: totalInnerHeight,
              }}
            >
              <svg
                className="kl-graph-svg-inner"
                width={isCompactTimeline ? 44 : rawSvgWidth}
                height={totalInnerHeight}
              >
                {isCompactTimeline ? (
                  <>
                    <line
                      x1={22}
                      y1={8}
                      x2={22}
                      y2={Math.max(24, totalInnerHeight - 8)}
                      stroke="var(--border-hairline-solid)"
                      strokeWidth={1.5}
                      strokeDasharray="2 3"
                    />
                    <g transform={`translate(0, ${wipOffsetY})`}>
                      {visibleNodes.map((node) => {
                        const isSelected = !wipSelected && node.commit.sha === selectedSha;
                        const isMerge = node.commit.parents.length > 1;
                        const r = isMerge ? 4.5 : NODE_RADIUS;
                        return (
                          <g key={node.commit.sha}>
                            {isSelected && (
                              <circle
                                cx={22}
                                cy={node.y}
                                r={r + 3.5}
                                fill="none"
                                stroke="var(--accent-primary)"
                                strokeOpacity={0.85}
                                strokeWidth={1.5}
                              />
                            )}
                            <circle
                              cx={22}
                              cy={node.y}
                              r={r}
                              fill={isMerge ? 'var(--bg-canvas)' : node.color}
                              stroke={isMerge ? node.color : 'var(--bg-canvas)'}
                              strokeWidth={isMerge ? 2 : 1.5}
                            />
                          </g>
                        );
                      })}
                    </g>
                  </>
                ) : (
                  <>
                    {showWipRow && headNode && (
                      <path
                        d={`M ${wipNodeX} ${rowHeight / 2} L ${headNode.x} ${headNode.y + wipOffsetY}`}
                        fill="none"
                        stroke={wipColor}
                        strokeWidth={1.75}
                        strokeDasharray="3 3"
                        strokeLinecap="round"
                        strokeOpacity={0.8}
                      />
                    )}

                    <g transform={`translate(0, ${wipOffsetY})`}>
                      {visibleEdges.map((edge, idx) => {
                        let d = '';
                        if (edge.fromX === edge.toX) {
                          d = `M ${edge.fromX} ${edge.fromY} L ${edge.toX} ${edge.toY}`;
                        } else if (edge.type === 'fork') {
                          const cy = edge.fromY + 18;
                          d = `M ${edge.fromX} ${edge.fromY} C ${edge.fromX} ${cy}, ${edge.toX} ${edge.fromY + 6}, ${edge.toX} ${edge.fromY + rowHeight} L ${edge.toX} ${edge.toY}`;
                        } else {
                          const cy = edge.toY - 18;
                          d = `M ${edge.fromX} ${edge.fromY} L ${edge.fromX} ${edge.toY - rowHeight} C ${edge.fromX} ${edge.toY - 6}, ${edge.toX} ${cy}, ${edge.toX} ${edge.toY}`;
                        }

                        return (
                          <path
                            key={`${edge.fromSha}-${edge.toSha}-${idx}`}
                            d={d}
                            fill="none"
                            stroke={edge.color}
                            strokeWidth={1.75}
                            strokeOpacity={0.82}
                            strokeLinecap="round"
                          />
                        );
                      })}

                      {visibleNodes.map((node) => {
                        const isSelected = !wipSelected && node.commit.sha === selectedSha;
                        const isMerge = node.commit.parents.length > 1;
                        const r = isMerge ? 4.5 : NODE_RADIUS;

                        return (
                          <g key={node.commit.sha}>
                            {isHistoryFiltered && node.hasOffscreenParent && (
                              <line
                                x1={node.x}
                                y1={node.y + r}
                                x2={node.x}
                                y2={node.y + r + 8}
                                stroke={node.color}
                                strokeOpacity={0.55}
                                strokeWidth={1.5}
                                strokeDasharray="2 2"
                              />
                            )}
                            {isSelected && (
                              <circle
                                cx={node.x}
                                cy={node.y}
                                r={r + 3.5}
                                fill="none"
                                stroke="var(--accent-primary)"
                                strokeOpacity={0.85}
                                strokeWidth={1.5}
                              />
                            )}
                            <circle
                              cx={node.x}
                              cy={node.y}
                              r={r}
                              fill={isMerge ? 'var(--bg-canvas)' : node.color}
                              stroke={isMerge ? node.color : 'var(--bg-canvas)'}
                              strokeWidth={isMerge ? 2 : 1.5}
                            />
                          </g>
                        );
                      })}
                    </g>
                  </>
                )}

                {showWipRow && (
                  <g>
                    {wipSelected && (
                      <circle
                        cx={wipNodeX}
                        cy={rowHeight / 2}
                        r={8.5}
                        fill="none"
                        stroke={wipColor}
                        strokeOpacity={0.65}
                        strokeWidth={1.5}
                      />
                    )}
                    <circle
                      cx={wipNodeX}
                      cy={rowHeight / 2}
                      r={5}
                      fill="var(--bg-canvas)"
                      stroke={wipColor}
                      strokeWidth={1.75}
                      strokeDasharray="2.5 2"
                    />
                  </g>
                )}
              </svg>
            </div>

            {showWipRow && (
              <div
                className={`kl-graph-row kl-wip-row${wipSelected ? ' selected' : ''}${contextActiveWip ? ' ctx-active' : ''}`}
                style={{ position: 'absolute', top: 0, left: 0, right: 0, height: rowHeight }}
                onClick={() => onSelectWip?.()}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onWipContextMenu?.(e);
                }}
              >
                <div className="kl-track-graph" style={{ width: graphColWidth }} />

                <div className="kl-track-msg">
                  <span
                    className={`kl-inline-ref-pill kl-wip-pill${conflictCount > 0 ? ' conflict' : ''}`}
                    title="Working Directory uncommitted changes"
                  >
                    <span>// WIP</span>
                  </span>
                  <span className="kl-wip-title">
                    Uncommitted changes
                    <span className="kl-wip-counts">
                      {conflictCount > 0 && (
                        <span className="kl-wip-count-conflict">
                          {conflictCount} conflict{conflictCount === 1 ? '' : 's'}
                        </span>
                      )}
                      {unstagedCount > 0 && (
                        <span>
                          {conflictCount > 0 ? ' • ' : ''}
                          {unstagedCount} unstaged
                        </span>
                      )}
                      {stagedCount > 0 && (
                        <span>
                          {conflictCount > 0 || unstagedCount > 0 ? ' • ' : ''}
                          {stagedCount} staged
                        </span>
                      )}
                    </span>
                  </span>
                </div>

                <div className="kl-col-author kl-hide-compact">Working Tree</div>
                <div className="kl-col-date tabular-nums">Now</div>
                <div className="kl-col-sha">
                  <span className="kl-sha-inline-pill">WIP</span>
                </div>
              </div>
            )}

            {visibleNodes.map((node) => {
              const { commit } = node;
              const isSelected = !wipSelected && commit.sha === selectedSha;
              const isPulsing = commit.sha === pulseSha;
              const isCtxActive = commit.sha === contextActiveSha;
              const visibleRefs = commit.refs.slice(0, 2);
              const overflowCount = commit.refs.length - visibleRefs.length;
              const ciStatus = commitChecksBySha?.[commit.sha];

              const isCompareBase =
                Boolean(compareBaseRef) &&
                (compareBaseRef === commit.sha || compareBaseRef === commit.shortSha);

              return (
                <div
                  key={commit.sha}
                  ref={(el) => {
                    if (el) rowRefs.current.set(commit.sha, el);
                    else rowRefs.current.delete(commit.sha);
                  }}
                  style={{
                    position: 'absolute',
                    top: wipOffsetY + node.row * rowHeight,
                    left: 0,
                    right: 0,
                    height: rowHeight,
                    ...(isCompareBase
                      ? {
                          boxShadow: 'inset 2px 0 0 var(--accent-incoming)',
                          background: 'var(--accent-incoming-soft)',
                        }
                      : {}),
                  }}
                  className={`kl-graph-row${isSelected ? ' selected' : ''}${isPulsing ? ' pulse' : ''}${isCtxActive ? ' ctx-active' : ''}`}
                  onClick={(e) => {
                    if ((e.ctrlKey || e.metaKey) && onCtrlClickCompare) {
                      e.preventDefault();
                      onCtrlClickCompare(commit.sha);
                      return;
                    }
                    onSelectCommit(commit.sha);
                  }}
                  onContextMenu={(e) => onCommitContextMenu?.(e, commit)}
                >
                  <div className="kl-track-graph" style={{ width: graphColWidth }} />

                  <div className="kl-track-msg">
                    {visibleRefs.length > 0 && (
                      <div className="kl-inline-ref-group">
                        {visibleRefs.map((r) => renderInlineRefPill(r, commit))}
                        {overflowCount > 0 && (
                          <span
                            className="kl-ref-overflow"
                            title={commit.refs.map((x) => x.name).join(', ')}
                          >
                            +{overflowCount}
                          </span>
                        )}
                      </div>
                    )}

                    <span className="kl-commit-title" title={commit.title}>
                      {renderCommitTitle(commit.title)}
                    </span>

                    {isHistoryFiltered && (
                      <button
                        type="button"
                        className="kl-reveal-btn"
                        title="Show in full graph"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRevealInFullGraph(commit.sha);
                        }}
                      >
                        <LocateFixed size={12} />
                      </button>
                    )}
                  </div>

                  <div className="kl-col-author kl-hide-compact" title={commit.authorName}>
                    <span
                      className="kl-row-author-avatar"
                      style={{ background: softAvatarGradient(commit.authorName) }}
                    >
                      {commit.authorInitials.slice(0, 2)}
                    </span>
                    <span className="kl-row-author-name">{commit.authorName}</span>
                  </div>
                  <div className="kl-col-date tabular-nums">{commit.relativeTime}</div>
                  <div className="kl-col-sha">
                    {ciStatus && ciStatus !== 'unknown' && (
                      <span
                        title={`CI: ${ciStatus}`}
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          display: 'inline-block',
                          marginRight: 5,
                          background:
                            ciStatus === 'success'
                              ? '#22C55E'
                              : ciStatus === 'failure'
                              ? '#EF4444'
                              : '#F59E0B',
                        }}
                      />
                    )}
                    <button
                      type="button"
                      className="kl-sha-inline-pill"
                      title={`Copy SHA ${commit.sha}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopySha?.(commit.sha, commit.shortSha);
                      }}
                    >
                      {commit.shortSha}
                    </button>
                  </div>
                </div>
              );
            })}

            {hasMoreCommits && (
              <div
                style={{
                  position: 'absolute',
                  top: wipOffsetY + layout.nodes.length * rowHeight,
                  left: 0,
                  right: 0,
                  height: 34,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  fontSize: 11.5,
                  color: 'var(--text-muted)',
                  borderTop: '1px solid var(--border-subtle)',
                }}
              >
                <span>Loaded {allCommits.length} commits</span>
                {onLoadMoreCommits && (
                  <button
                    type="button"
                    className="kl-btn-secondary"
                    style={{ padding: '2px 8px', fontSize: 11 }}
                    disabled={loadingMoreCommits}
                    onClick={onLoadMoreCommits}
                  >
                    {loadingMoreCommits ? 'Loading...' : 'Load +400'}
                  </button>
                )}
                {onLoadAllCommits && (
                  <button
                    type="button"
                    className="kl-btn-secondary"
                    style={{ padding: '2px 8px', fontSize: 11 }}
                    disabled={loadingMoreCommits}
                    onClick={onLoadAllCommits}
                  >
                    Load all
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
