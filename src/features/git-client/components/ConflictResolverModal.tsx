import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronsLeft,
  ChevronsRight,
  FileWarning,
  Layers,
  Loader2,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { ConflictFileVersions } from '../types';
import { fetchConflictVersions, saveConflictResolutionClient } from '../api/gitApi';
import { JejakGitMark } from '../../../components/BrandMark';
import { Button, Input, Modal, SegmentedControl } from '../../../components/ui';
import {
  computeWordDiffSpans,
  detectFileLanguage,
  parseConflictMarkers,
  parseConflictSegments,
  resolveHunkText,
  serializeConflictSegments,
  splitBreadcrumb,
  tokenizeCodeLine,
  type ConflictResolutionKind,
  type ConflictSegment,
  type HunkResolution,
} from '../utils/conflictResolverHelpers';

export { parseConflictMarkers };

interface ConflictResolverModalProps {
  isOpen: boolean;
  repoPath: string;
  filePath: string;
  currentBranch?: string | null;
  incomingLabel?: string | null;
  onResolved: () => Promise<void> | void;
  onNotify: (msg: string, isError?: boolean) => void;
  onClose: () => void;
}

interface SnapshotState {
  rawText: string;
  resolutions: Record<string, HunkResolution>;
}

const ROW_H = 20;
const STRIP_H = 22;

const renderSearchHighlightedText = (text: string, query: string): React.ReactNode => {
  if (!query) return text;
  const lowerText = text.toLowerCase();
  const lowerQ = query.toLowerCase();
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let matchIdx = lowerText.indexOf(lowerQ, cursor);
  let k = 0;
  while (matchIdx !== -1) {
    if (matchIdx > cursor) parts.push(text.slice(cursor, matchIdx));
    parts.push(
      <mark key={k++} className="kl-cr-search-mark">
        {text.slice(matchIdx, matchIdx + query.length)}
      </mark>
    );
    cursor = matchIdx + query.length;
    matchIdx = lowerText.indexOf(lowerQ, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts.length > 0 ? parts : text;
};

const renderSyntaxLine = (line: string, query: string): React.ReactNode => {
  if (!line) return '\u00A0';
  const tokens = tokenizeCodeLine(line);
  return tokens.map((tok, i) => (
    <span key={i} className={`kl-syn-${tok.kind}`}>
      {query ? renderSearchHighlightedText(tok.text, query) : tok.text}
    </span>
  ));
};

const renderWordDiffLine = (
  line: string,
  otherLine: string | undefined,
  side: 'ours' | 'theirs',
  query: string
): React.ReactNode => {
  if (!line) return '\u00A0';
  if (otherLine === undefined) return renderSyntaxLine(line, query);
  const { aSpans } = computeWordDiffSpans(line, otherLine);
  return aSpans.map((sp, i) =>
    sp.changed ? (
      <span key={i} className={`kl-cr-wdiff ${side}`}>
        {query ? renderSearchHighlightedText(sp.text, query) : sp.text}
      </span>
    ) : (
      <span key={i}>{renderSyntaxLine(sp.text, query)}</span>
    )
  );
};

function makeRibbonPath(yL1: number, yL2: number, yR1: number, yR2: number, w = 26): string {
  const cx = w / 2;
  return `M 0,${yL1} C ${cx},${yL1} ${cx},${yR1} ${w},${yR1} L ${w},${yR2} C ${cx},${yR2} ${cx},${yL2} 0,${yL2} Z`;
}

export const ConflictResolverModal: React.FC<ConflictResolverModalProps> = ({
  isOpen,
  repoPath,
  filePath,
  currentBranch,
  incomingLabel,
  onResolved,
  onNotify,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [versions, setVersions] = useState<ConflictFileVersions | null>(null);

  const [initialText, setInitialText] = useState('');
  const [viewMode, setViewMode] = useState<'visual' | 'raw'>('visual');
  const [showBase, setShowBase] = useState(false);

  const [segments, setSegments] = useState<ConflictSegment[]>([]);
  const [resolutions, setResolutions] = useState<Record<string, HunkResolution>>({});
  const [rawText, setRawText] = useState('');
  const [editingHunkId, setEditingHunkId] = useState<string | null>(null);

  const [undoStack, setUndoStack] = useState<SnapshotState[]>([]);
  const [redoStack, setRedoStack] = useState<SnapshotState[]>([]);

  const [activeConflictIdx, setActiveConflictIdx] = useState(0);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });

  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const [confirmDiscardCloseOpen, setConfirmDiscardCloseOpen] = useState(false);
  const [confirmResetEditsOpen, setConfirmResetEditsOpen] = useState(false);
  const [confirmMarkersOpen, setConfirmMarkersOpen] = useState(false);
  const [viewportMetrics, setViewportMetrics] = useState({ topPct: 0, heightPct: 24 });

  const editorScrollRef = useRef<HTMLDivElement | null>(null);
  const hunkRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const rawTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOpen || !repoPath || !filePath) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setVersions(null);
    setConfirmDiscardCloseOpen(false);
    setConfirmResetEditsOpen(false);
    setConfirmMarkersOpen(false);
    setActiveConflictIdx(0);
    setEditingHunkId(null);
    setUndoStack([]);
    setRedoStack([]);
    setSearchQuery('');
    setViewMode('visual');
    setCursorPos({ line: 1, col: 1 });

    fetchConflictVersions(repoPath, filePath)
      .then((res) => {
        if (cancelled) return;
        setVersions(res);
        const normWorking = (res.workingText || '').replace(/\r\n/g, '\n');
        setInitialText(normWorking);
        setRawText(normWorking);
        setSegments(parseConflictSegments(normWorking));
        setResolutions({});
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to load conflict versions');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, repoPath, filePath]);

  const conflictSegments = useMemo(
    () =>
      segments.filter(
        (s): s is Extract<ConflictSegment, { kind: 'conflict' }> => s.kind === 'conflict'
      ),
    [segments]
  );

  const currentResultText = useMemo(() => {
    if (viewMode === 'raw') return rawText;
    return serializeConflictSegments(segments, resolutions);
  }, [viewMode, rawText, segments, resolutions]);

  const rawMarkerHunks = useMemo(
    () => parseConflictMarkers(currentResultText),
    [currentResultText]
  );

  const totalConflicts = conflictSegments.length;
  const unresolvedVisualCount = useMemo(
    () =>
      conflictSegments.filter(
        (seg) => (resolutions[seg.id]?.kind ?? 'unresolved') === 'unresolved'
      ).length,
    [conflictSegments, resolutions]
  );

  const remainingConflicts =
    viewMode === 'raw' ? rawMarkerHunks.length : Math.max(unresolvedVisualCount, rawMarkerHunks.length);
  const resolvedCount = Math.max(0, totalConflicts - unresolvedVisualCount);
  const isDirty = currentResultText !== initialText;

  const pushSnapshot = useCallback(
    (snapshot: SnapshotState) => {
      setUndoStack((prev) => [...prev.slice(-39), snapshot]);
      setRedoStack([]);
    },
    []
  );

  const handleResolveHunk = useCallback(
    (
      seg: Extract<ConflictSegment, { kind: 'conflict' }>,
      kind: ConflictResolutionKind,
      customText?: string
    ) => {
      pushSnapshot({ rawText: serializeConflictSegments(segments, resolutions), resolutions });
      setResolutions((prev) => ({
        ...prev,
        [seg.id]: {
          kind,
          customText: kind === 'edited' ? customText ?? resolveHunkText(seg, prev[seg.id]) : undefined,
        },
      }));
      if (kind !== 'edited') {
        setEditingHunkId((cur) => (cur === seg.id ? null : cur));
      }
      setCursorPos({ line: seg.startLine, col: 1 });
    },
    [pushSnapshot, segments, resolutions]
  );

  const handleApplyAll = useCallback(
    (side: 'ours' | 'theirs') => {
      if (!versions) return;
      if (viewMode === 'raw' || conflictSegments.length === 0) {
        pushSnapshot({ rawText: currentResultText, resolutions });
        if (conflictSegments.length > 0) {
          const nextRes: Record<string, HunkResolution> = {};
          for (const seg of conflictSegments) nextRes[seg.id] = { kind: side };
          setResolutions(nextRes);
          setRawText(serializeConflictSegments(segments, nextRes));
        } else {
          const fallback = ((side === 'ours' ? versions.ours : versions.theirs) ?? '').replace(
            /\r\n/g,
            '\n'
          );
          setRawText(fallback);
          setSegments(parseConflictSegments(fallback));
          setResolutions({});
        }
        return;
      }

      pushSnapshot({ rawText: serializeConflictSegments(segments, resolutions), resolutions });
      const next: Record<string, HunkResolution> = {};
      for (const seg of conflictSegments) {
        next[seg.id] = { kind: side };
      }
      setResolutions(next);
      setEditingHunkId(null);
    },
    [versions, viewMode, conflictSegments, currentResultText, pushSnapshot, resolutions, segments]
  );

  const handleDiscardAllEdits = useCallback(() => {
    pushSnapshot({ rawText: currentResultText, resolutions });
    setRawText(initialText);
    setSegments(parseConflictSegments(initialText));
    setResolutions({});
    setEditingHunkId(null);
    setActiveConflictIdx(0);
    setConfirmResetEditsOpen(false);
    onNotify(`Discarded unsaved resolution changes for ${filePath}`);
  }, [pushSnapshot, currentResultText, resolutions, initialText, filePath, onNotify]);

  const handleSwitchMode = (nextMode: 'visual' | 'raw') => {
    if (nextMode === viewMode) return;
    if (nextMode === 'raw') {
      setRawText(serializeConflictSegments(segments, resolutions));
      setEditingHunkId(null);
      setViewMode('raw');
    } else {
      const parsed = parseConflictSegments(rawText);
      setSegments(parsed);
      setResolutions({});
      setViewMode('visual');
      setActiveConflictIdx(0);
    }
  };

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    const currentSnap: SnapshotState = {
      rawText: currentResultText,
      resolutions,
    };
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, currentSnap]);
    setRawText(prev.rawText);
    if (viewMode === 'visual') {
      setResolutions(prev.resolutions);
    }
  }, [undoStack, currentResultText, resolutions, viewMode]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const currentSnap: SnapshotState = {
      rawText: currentResultText,
      resolutions,
    };
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, currentSnap]);
    setRawText(next.rawText);
    if (viewMode === 'visual') {
      setResolutions(next.resolutions);
    }
  }, [redoStack, currentResultText, resolutions, viewMode]);

  const jumpToConflict = useCallback(
    (targetIdx: number) => {
      if (conflictSegments.length === 0) return;
      const clamped = ((targetIdx % conflictSegments.length) + conflictSegments.length) % conflictSegments.length;
      setActiveConflictIdx(clamped);
      const seg = conflictSegments[clamped];
      setCursorPos({ line: seg.startLine, col: 1 });
      const el = hunkRefs.current[seg.id];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    [conflictSegments]
  );

  const syncViewportIndicator = useCallback(() => {
    const el = editorScrollRef.current;
    if (!el) return;
    const sh = Math.max(1, el.scrollHeight);
    const ch = el.clientHeight;
    const topPct = Math.min(96, Math.max(0, (el.scrollTop / sh) * 100));
    const heightPct = Math.min(100, Math.max(8, (ch / sh) * 100));
    setViewportMetrics({ topPct, heightPct });
  }, []);

  useEffect(() => {
    syncViewportIndicator();
  }, [segments, resolutions, showBase, viewMode, syncViewportIndicator]);

  // Search matches across visual lines
  const visualSearchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [] as Array<{ lineIdx: number; segId?: string }>;
    const matches: Array<{ lineIdx: number; segId?: string }> = [];
    for (const seg of segments) {
      if (seg.kind === 'common') {
        seg.lines.forEach((l, i) => {
          if (l.toLowerCase().includes(q)) {
            matches.push({ lineIdx: seg.startLine + i });
          }
        });
      } else {
        const anyMatch =
          seg.oursLines.some((l) => l.toLowerCase().includes(q)) ||
          seg.theirsLines.some((l) => l.toLowerCase().includes(q)) ||
          resolveHunkText(seg, resolutions[seg.id]).toLowerCase().includes(q);
        if (anyMatch) matches.push({ lineIdx: seg.startLine, segId: seg.id });
      }
    }
    return matches;
  }, [searchQuery, segments, resolutions]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (viewMode === 'raw' && rawTextareaRef.current && searchQuery.trim()) {
        const text = rawText.toLowerCase();
        const q = searchQuery.trim().toLowerCase();
        const startFrom = rawTextareaRef.current.selectionEnd || 0;
        let idx = text.indexOf(q, startFrom);
        if (idx === -1) idx = text.indexOf(q, 0);
        if (idx !== -1) {
          rawTextareaRef.current.focus();
          rawTextareaRef.current.setSelectionRange(idx, idx + q.length);
        }
        return;
      }
      if (visualSearchMatches.length > 0) {
        const nextIdx = (activeMatchIdx + (e.shiftKey ? -1 : 1) + visualSearchMatches.length) % visualSearchMatches.length;
        setActiveMatchIdx(nextIdx);
        const target = visualSearchMatches[nextIdx];
        if (target.segId && hunkRefs.current[target.segId]) {
          hunkRefs.current[target.segId]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
          const lineEl = editorScrollRef.current?.querySelector(
            `[data-line="${target.lineIdx}"]`
          ) as HTMLElement | null;
          lineEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }
  };

  const requestClose = useCallback(() => {
    if (saving) return;
    if (isDirty) {
      setConfirmDiscardCloseOpen(true);
      return;
    }
    onClose();
  }, [saving, isDirty, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmDiscardCloseOpen) setConfirmDiscardCloseOpen(false);
        else if (confirmResetEditsOpen) setConfirmResetEditsOpen(false);
        else if (confirmMarkersOpen) setConfirmMarkersOpen(false);
        else requestClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (document.activeElement?.tagName !== 'TEXTAREA') {
          e.preventDefault();
          handleUndo();
        }
      } else if (
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') ||
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y')
      ) {
        if (document.activeElement?.tagName !== 'TEXTAREA') {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    isOpen,
    confirmDiscardCloseOpen,
    confirmResetEditsOpen,
    confirmMarkersOpen,
    requestClose,
    handleUndo,
    handleRedo,
  ]);

  const performSave = async (markResolved: boolean, deleteFile = false) => {
    if (!versions) return;
    setSaving(true);
    try {
      await saveConflictResolutionClient(repoPath, filePath, {
        content: currentResultText,
        markResolved,
        deleteFile,
        lineEnding: versions.lineEnding,
      });
      setInitialText(currentResultText);
      await onResolved();
      if (markResolved || deleteFile) {
        onNotify(`Resolved conflict in ${filePath}`);
        onClose();
      } else {
        onNotify(`Saved draft to ${filePath}`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save resolution', true);
    } finally {
      setSaving(false);
    }
  };

  const handleMarkResolvedClick = () => {
    if (remainingConflicts > 0) {
      setConfirmMarkersOpen(true);
      return;
    }
    void performSave(true, false);
  };

  if (!isOpen) return null;

  const { dirParts, fileName } = splitBreadcrumb(filePath);
  const language = detectFileLanguage(filePath);
  const oursLineCount = versions?.ours ? versions.ours.replace(/\r\n/g, '\n').split('\n').length : 0;
  const theirsLineCount = versions?.theirs
    ? versions.theirs.replace(/\r\n/g, '\n').split('\n').length
    : 0;
  const firstConflict = conflictSegments[0];
  const displayCurrentBranch =
    currentBranch || (firstConflict?.oursLabel && firstConflict.oursLabel !== 'HEAD' ? firstConflict.oursLabel : 'HEAD');
  const displayIncomingBranch =
    incomingLabel ||
    (firstConflict?.theirsLabel && firstConflict.theirsLabel !== 'Incoming'
      ? firstConflict.theirsLabel
      : 'Incoming');

  const progressPct = totalConflicts > 0 ? Math.round((resolvedCount / totalConflicts) * 100) : 100;

  // Accurate independent line numbers for Left (Current), Center (Merged), and Right (Incoming)
  let oursLineCursor = 1;
  let mergedLineCursor = 1;
  let theirsLineCursor = 1;
  const oursLineStarts = new Map<string, number>();
  const mergedLineStarts = new Map<string, number>();
  const theirsLineStarts = new Map<string, number>();
  for (const seg of segments) {
    oursLineStarts.set(seg.id, oursLineCursor);
    mergedLineStarts.set(seg.id, mergedLineCursor);
    theirsLineStarts.set(seg.id, theirsLineCursor);
    if (seg.kind === 'common') {
      oursLineCursor += seg.lines.length;
      mergedLineCursor += seg.lines.length;
      theirsLineCursor += seg.lines.length;
    } else {
      oursLineCursor += seg.oursLines.length;
      theirsLineCursor += seg.theirsLines.length;
      const res = resolutions[seg.id];
      if (res?.kind === 'ignored') {
        mergedLineCursor += 0;
      } else {
        const txt = resolveHunkText(seg, res);
        mergedLineCursor += txt.split('\n').length;
      }
    }
  }

  // Minimap silhouette lines + conflict marker ticks
  const minimapLines = useMemo(() => {
    const out: Array<{ indentPct: number; widthPct: number; kind: 'code' | 'ours' | 'theirs' | 'amber' }> = [];
    for (const seg of segments) {
      if (seg.kind === 'common') {
        for (const line of seg.lines) {
          const trimmed = line.trim();
          if (!trimmed) {
            out.push({ indentPct: 0, widthPct: 0, kind: 'code' });
          } else {
            const lead = line.length - line.trimStart().length;
            out.push({
              indentPct: Math.min(35, (lead / 40) * 100),
              widthPct: Math.min(82, Math.max(14, (trimmed.length / 80) * 100)),
              kind: 'code',
            });
          }
        }
      } else {
        const res = resolutions[seg.id]?.kind ?? 'unresolved';
        const span = Math.max(2, seg.oursLines.length + seg.theirsLines.length);
        for (let k = 0; k < Math.min(span, 16); k++) {
          out.push({
            indentPct: 8,
            widthPct: 76,
            kind: res === 'unresolved' ? 'amber' : res === 'theirs' ? 'theirs' : 'ours',
          });
        }
      }
    }
    return out.slice(0, 180);
  }, [segments, resolutions]);

  const totalApproxLines = Math.max(
    1,
    segments.reduce((acc, seg) => {
      if (seg.kind === 'common') return acc + seg.lines.length;
      return acc + Math.max(seg.oursLines.length, seg.theirsLines.length, 4);
    }, 0)
  );

  const minimapTicks = segments
    .filter((s): s is Extract<ConflictSegment, { kind: 'conflict' }> => s.kind === 'conflict')
    .map((seg) => {
      const res = resolutions[seg.id]?.kind ?? 'unresolved';
      const topPct = Math.min(96, Math.max(1, ((seg.startLine - 1) / totalApproxLines) * 100));
      const spanLines = Math.max(2, Math.max(seg.oursLines.length, seg.theirsLines.length));
      const heightPct = Math.max(2, Math.min(18, (spanLines / totalApproxLines) * 100));
      return { seg, res, topPct, heightPct };
    });

  return createPortal(
    <div className="kl-modal-backdrop kl-cr-backdrop" onClick={requestClose}>
      <div
        className="kl-modal kl-conflict-modal kl-cr-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Resolve conflict: ${filePath}`}
      >
        {/* 1. Top File Header & Toolbar (#131817) */}
        <div className="kl-cr-topbar">
          <div className="kl-cr-top-left">
            <div className="kl-cr-logo-wrap">
              <JejakGitMark variant="glyph" size={19} />
            </div>
            <div className="kl-cr-title-stack">
              {dirParts.length > 0 && (
                <div className="kl-cr-breadcrumb" title={filePath}>
                  {dirParts.join(' / ')} /
                </div>
              )}
              <div className="kl-cr-file-row">
                <span className="kl-cr-filename">{fileName}</span>
                <span
                  className={`kl-cr-minimal-status tabular-nums ${
                    remainingConflicts > 0 ? 'warn' : 'ok'
                  }`}
                >
                  {remainingConflicts > 0
                    ? `${remainingConflicts} ${remainingConflicts === 1 ? 'conflict' : 'conflicts'} remaining`
                    : 'All conflicts resolved'}
                </span>
              </div>
            </div>
          </div>

          <div className="kl-cr-top-center">
            <SegmentedControl
              ariaLabel="Resolver view mode"
              value={viewMode}
              onChange={handleSwitchMode}
              options={[
                { value: 'visual', label: 'Visual' },
                { value: 'raw', label: 'Raw' },
              ]}
            />

            <Button
              variant={showBase ? 'incoming' : 'secondary'}
              size="sm"
              leftIcon={<Layers size={12} />}
              onClick={() => setShowBase((v) => !v)}
              title="Toggle Common Ancestor (Base :1:) preview"
            >
              Show Base
            </Button>

            <div className="kl-cr-undo-group">
              <Button
                variant="secondary"
                size="sm"
                className="kl-cr-icon-square"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                title="Undo (Ctrl+Z)"
                leftIcon={<Undo2 size={13} />}
              />
              <Button
                variant="secondary"
                size="sm"
                className="kl-cr-icon-square"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                title="Redo (Ctrl+Shift+Z)"
                leftIcon={<Redo2 size={13} />}
              />
            </div>

            <Input
              ref={searchInputRef}
              size="sm"
              containerClassName="kl-cr-search-box"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setActiveMatchIdx(0);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Find in file (Ctrl+F)"
              leftIcon={<Search size={12} color="var(--text-muted)" />}
              rightSlot={
                searchQuery ? (
                  <>
                    {viewMode === 'visual' && (
                      <span className="kl-cr-search-cnt tabular-nums">
                        {visualSearchMatches.length > 0
                          ? `${(activeMatchIdx % visualSearchMatches.length) + 1}/${visualSearchMatches.length}`
                          : '0'}
                      </span>
                    )}
                    <button
                      type="button"
                      className="kl-cr-search-clear"
                      onClick={() => setSearchQuery('')}
                      title="Clear search"
                    >
                      <X size={11} />
                    </button>
                  </>
                ) : null
              }
            />
          </div>

          <div className="kl-cr-top-right">
            {versions && !versions.isBinary && !versions.isDeleteConflict && (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={saving}
                  onClick={() => handleApplyAll('ours')}
                  title="Accept Current (HEAD) for all conflicts"
                >
                  All Current
                </Button>
                <Button
                  variant="incoming"
                  size="sm"
                  disabled={saving}
                  onClick={() => handleApplyAll('theirs')}
                  title="Accept Incoming for all conflicts"
                >
                  All Incoming
                </Button>
              </>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={requestClose}
              title="Close (Esc)"
              leftIcon={<X size={15} />}
            />
          </div>
        </div>

        {/* Body */}
        {loading ? (
          <div className="kl-conflict-center">
            <Loader2 size={18} className="kl-spin" color="var(--accent-primary)" />
            <span>Loading 3-way merge stages...</span>
          </div>
        ) : loadError ? (
          <div className="kl-conflict-center">
            <AlertTriangle size={18} color="#F87171" />
            <span style={{ color: 'var(--error-text)' }}>{loadError}</span>
          </div>
        ) : versions?.isBinary ? (
          <div className="kl-conflict-center" style={{ flexDirection: 'column', gap: 12 }}>
            <FileWarning size={24} color="#FBBF24" />
            <div style={{ fontWeight: 600, color: '#ECF3F0' }}>
              Binary or oversized file conflict ({versions.xy})
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="kl-btn-secondary"
                disabled={saving}
                onClick={() =>
                  void performSave(true, versions.ours === null && versions.theirs === null)
                }
              >
                Keep Current &amp; Resolve
              </button>
              <button
                type="button"
                className="kl-btn-danger-soft"
                style={{ padding: '6px 12px' }}
                disabled={saving}
                onClick={() => void performSave(true, true)}
              >
                Delete File &amp; Resolve
              </button>
            </div>
          </div>
        ) : versions ? (
          <div className="kl-cr-body">
            {versions.isDeleteConflict && (
              <div className="kl-conflict-delete-bar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={14} color="#FBBF24" />
                  <span>
                    Delete vs. Modify conflict (<code>{versions.xy}</code>) — choose whether to keep
                    this file or delete it from the repository.
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="kl-btn-primary"
                    style={{ padding: '4px 10px', fontSize: 11.5 }}
                    disabled={saving}
                    onClick={() => void performSave(true, false)}
                  >
                    <Check size={12} />
                    <span>Keep File &amp; Resolve</span>
                  </button>
                  <button
                    type="button"
                    className="kl-btn-danger"
                    style={{ padding: '4px 10px', fontSize: 11.5 }}
                    disabled={saving}
                    onClick={() => void performSave(true, true)}
                  >
                    <Trash2 size={12} />
                    <span>Delete File &amp; Resolve</span>
                  </button>
                </div>
              </div>
            )}

            {showBase && (
              <div className="kl-cr-base-drawer">
                <div className="kl-cr-base-hdr">
                  <span className="kl-cr-base-title">
                    <Layers size={12} />
                    Common Ancestor (Base :1:)
                  </span>
                  <span className="kl-cr-col-meta tabular-nums">
                    {versions.base === null
                      ? 'Absent in common ancestor'
                      : `${versions.base.replace(/\r\n/g, '\n').split('\n').length} lines`}
                  </span>
                </div>
                {versions.base !== null && (
                  <pre className="kl-cr-base-pre">{versions.base}</pre>
                )}
              </div>
            )}

            {viewMode === 'raw' ? (
              <div className="kl-cr-raw-wrap">
                <div className="kl-cr-raw-hdr">
                  <span>Raw Merged Output</span>
                  <span className="tabular-nums" style={{ color: rawMarkerHunks.length > 0 ? 'var(--accent-warning)' : 'var(--accent-current)' }}>
                    {rawMarkerHunks.length > 0
                      ? `${rawMarkerHunks.length} conflict marker block(s) remaining`
                      : 'No conflict markers'}
                  </span>
                </div>
                <textarea
                  ref={rawTextareaRef}
                  className="kl-cr-raw-textarea"
                  spellCheck={false}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  onClick={(e) => {
                    const pos = e.currentTarget.selectionStart;
                    const upTo = e.currentTarget.value.slice(0, pos).split('\n');
                    setCursorPos({ line: upTo.length, col: upTo[upTo.length - 1].length + 1 });
                  }}
                  onKeyUp={(e) => {
                    const pos = e.currentTarget.selectionStart;
                    const upTo = e.currentTarget.value.slice(0, pos).split('\n');
                    setCursorPos({ line: upTo.length, col: upTo[upTo.length - 1].length + 1 });
                  }}
                />
              </div>
            ) : (
              <>
                {/* 2. 5-Track Column Headers Row (Left | LeftGutter | Center | RightGutter | Right + Minimap) */}
                <div className="kl-cr-col-headers ribbon-layout">
                  <div className="kl-cr-col-hdr ours">
                    <div className="kl-cr-col-hdr-left">
                      <span className="kl-cr-dot ours" />
                      <span className="kl-cr-col-title">Current</span>
                      <span className="kl-cr-head-pill">HEAD</span>
                      <span className="kl-cr-branch-pill ours" title={displayCurrentBranch}>
                        {displayCurrentBranch}
                      </span>
                    </div>
                    <span className="kl-cr-col-meta tabular-nums">{oursLineCount} lines</span>
                  </div>

                  <div className="kl-cr-gutter-hdr" />

                  <div className="kl-cr-col-hdr result">
                    <div className="kl-cr-col-hdr-left">
                      <span className="kl-cr-col-title">Merged Result</span>
                      {totalConflicts > 0 ? (
                        <div
                          className="kl-cr-progress-wrap"
                          title={`${resolvedCount}/${totalConflicts} resolved`}
                        >
                          <div className="kl-cr-progress-track">
                            <div
                              className="kl-cr-progress-fill"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          <span
                            className={`kl-cr-progress-txt tabular-nums${
                              remainingConflicts === 0 ? ' ok' : ''
                            }`}
                          >
                            {resolvedCount}/{totalConflicts} · {remainingConflicts} left
                          </span>
                        </div>
                      ) : (
                        <span className="kl-cr-rem-pill ok">
                          <CheckCircle2 size={11} />
                          <span>Clean</span>
                        </span>
                      )}
                    </div>

                    {totalConflicts > 0 && (
                      <div className="kl-cr-nav-group">
                        <span className="kl-cr-nav-label tabular-nums">
                          {Math.min(activeConflictIdx + 1, totalConflicts)}/{totalConflicts}
                        </span>
                        <button
                          type="button"
                          className="kl-cr-nav-btn"
                          title="Previous conflict"
                          onClick={() => jumpToConflict(activeConflictIdx - 1)}
                        >
                          <ArrowUp size={11} />
                          <span className={`kl-cr-nav-dot ${remainingConflicts === 0 ? 'ok' : 'warn'}`} />
                        </button>
                        <button
                          type="button"
                          className="kl-cr-nav-btn"
                          title="Next conflict"
                          onClick={() => jumpToConflict(activeConflictIdx + 1)}
                        >
                          <ArrowDown size={11} />
                          <span className={`kl-cr-nav-dot ${remainingConflicts === 0 ? 'ok' : 'warn'}`} />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="kl-cr-gutter-hdr" />

                  <div className="kl-cr-col-hdr theirs">
                    <div className="kl-cr-col-hdr-left">
                      <span className="kl-cr-dot theirs" />
                      <span className="kl-cr-col-title">Incoming</span>
                      <span className="kl-cr-branch-pill theirs" title={displayIncomingBranch}>
                        {displayIncomingBranch}
                      </span>
                    </div>
                    <span className="kl-cr-col-meta tabular-nums">{theirsLineCount} lines</span>
                  </div>

                  <div className="kl-cr-minimap-hdr" title="Code & conflict minimap" />
                </div>

                {/* Synchronized 3-Column + JetBrains Curved Ribbon Gutters + Code Minimap */}
                <div className="kl-cr-editor-shell">
                  <div
                    ref={editorScrollRef}
                    className="kl-cr-scroll-viewport"
                    onScroll={syncViewportIndicator}
                  >
                    {segments.map((seg) => {
                      if (seg.kind === 'common') {
                        const oStart = oursLineStarts.get(seg.id) ?? seg.startLine;
                        const mStart = mergedLineStarts.get(seg.id) ?? seg.startLine;
                        const tStart = theirsLineStarts.get(seg.id) ?? seg.startLine;
                        return (
                          <div key={seg.id} className="kl-cr-grid-band ribbon-layout common">
                            <div className="kl-cr-cell ours">
                              {seg.lines.map((line, idx) => (
                                <div
                                  key={idx}
                                  className="kl-cr-code-line"
                                  data-line={oStart + idx}
                                  onClick={() => setCursorPos({ line: oStart + idx, col: 1 })}
                                >
                                  <span className="kl-cr-ln tabular-nums">{oStart + idx}</span>
                                  <span className="kl-cr-code">{renderSyntaxLine(line, searchQuery.trim())}</span>
                                </div>
                              ))}
                            </div>

                            <div className="kl-cr-gutter-col" />

                            <div className="kl-cr-cell result">
                              {seg.lines.map((line, idx) => (
                                <div
                                  key={idx}
                                  className="kl-cr-code-line"
                                  onClick={() => setCursorPos({ line: mStart + idx, col: 1 })}
                                >
                                  <span className="kl-cr-ln tabular-nums">{mStart + idx}</span>
                                  <span className="kl-cr-code">{renderSyntaxLine(line, searchQuery.trim())}</span>
                                </div>
                              ))}
                            </div>

                            <div className="kl-cr-gutter-col" />

                            <div className="kl-cr-cell theirs">
                              {seg.lines.map((line, idx) => (
                                <div
                                  key={idx}
                                  className="kl-cr-code-line"
                                  onClick={() => setCursorPos({ line: tStart + idx, col: 1 })}
                                >
                                  <span className="kl-cr-ln tabular-nums">{tStart + idx}</span>
                                  <span className="kl-cr-code">{renderSyntaxLine(line, searchQuery.trim())}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      }

                      // Conflict band with curved SVG connecting guidelines
                      const res = resolutions[seg.id];
                      const state: ConflictResolutionKind = res?.kind ?? 'unresolved';
                      const isActive = activeConflictIdx === seg.hunkIndex;
                      const isEditing = editingHunkId === seg.id;
                      const resolvedText = resolveHunkText(seg, res);
                      const resolvedLines = resolvedText.split('\n');
                      const oStart = oursLineStarts.get(seg.id) ?? seg.startLine;
                      const mStart = mergedLineStarts.get(seg.id) ?? seg.startLine;
                      const tStart = theirsLineStarts.get(seg.id) ?? seg.startLine;

                      const oursAccepted = state === 'ours' || state === 'both';
                      const theirsAccepted = state === 'theirs' || state === 'both';

                      // Exact vertical geometry for curved SVG ribbons
                      const oursSrcH = Math.max(1, seg.oursLines.length) * ROW_H;
                      const theirsSrcH = Math.max(1, seg.theirsLines.length) * ROW_H;
                      const centerOursTop =
                        state === 'unresolved' ? STRIP_H + ROW_H : STRIP_H;
                      const centerOursBot =
                        state === 'unresolved'
                          ? centerOursTop + oursSrcH
                          : state === 'ours'
                          ? STRIP_H + Math.max(1, resolvedLines.length) * ROW_H
                          : state === 'both'
                          ? STRIP_H + oursSrcH
                          : STRIP_H + ROW_H;

                      const centerTheirsTop =
                        state === 'unresolved'
                          ? STRIP_H + ROW_H + oursSrcH + ROW_H
                          : state === 'both'
                          ? STRIP_H + oursSrcH
                          : STRIP_H;
                      const centerTheirsBot =
                        state === 'unresolved'
                          ? centerTheirsTop + theirsSrcH
                          : state === 'theirs' || state === 'both'
                          ? centerTheirsTop + theirsSrcH
                          : STRIP_H + ROW_H;

                      const centerTotalH = isEditing
                        ? STRIP_H + 112
                        : state === 'unresolved'
                        ? STRIP_H + (seg.oursLines.length + seg.theirsLines.length + 3) * ROW_H
                        : STRIP_H + Math.max(1, resolvedLines.length) * ROW_H;
                      const bandH = Math.max(oursSrcH, theirsSrcH, centerTotalH);

                      return (
                        <div
                          key={seg.id}
                          ref={(el) => {
                            hunkRefs.current[seg.id] = el;
                          }}
                          className={`kl-cr-grid-band ribbon-layout conflict flat${isActive ? ' active' : ''}`}
                          onClick={() => setActiveConflictIdx(seg.hunkIndex)}
                        >
                          {/* Left: Current Hunk */}
                          <div
                            className={`kl-cr-cell kl-cr-flat-cell ours ${
                              state === 'unresolved'
                                ? 'unresolved'
                                : oursAccepted
                                ? 'accepted'
                                : 'dimmed'
                            }`}
                          >
                            <div className="kl-cr-flat-lines">
                              {seg.oursLines.length === 0 ? (
                                <div className="kl-cr-empty-side">(Empty on Current branch)</div>
                              ) : (
                                seg.oursLines.map((line, idx) => (
                                  <div
                                    key={idx}
                                    className="kl-cr-code-line kl-cr-tint-ours"
                                    onClick={() => setCursorPos({ line: oStart + idx, col: 1 })}
                                  >
                                    <span className="kl-cr-ln tabular-nums">{oStart + idx}</span>
                                    <span className="kl-cr-code">
                                      {renderWordDiffLine(
                                        line,
                                        seg.theirsLines[idx],
                                        'ours',
                                        searchQuery.trim()
                                      )}
                                    </span>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>

                          {/* Left Gutter: Curved Emerald SVG Ribbon + >> Button */}
                          <div className="kl-cr-gutter-col conflict">
                            {(state === 'unresolved' || oursAccepted) && (
                              <svg
                                className="kl-cr-ribbon-svg"
                                viewBox={`0 0 26 ${bandH}`}
                                preserveAspectRatio="none"
                                aria-hidden="true"
                              >
                                <path
                                  d={makeRibbonPath(0, oursSrcH, centerOursTop, centerOursBot)}
                                  fill="var(--accent-current-soft, rgba(16, 185, 129, 0.14))"
                                  stroke="var(--accent-current, rgba(16, 185, 129, 0.42))"
                                  strokeWidth="1"
                                  vectorEffect="non-scaling-stroke"
                                />
                              </svg>
                            )}
                            <button
                              type="button"
                              className={`kl-cr-gutter-circle ours${oursAccepted ? ' active' : ''}`}
                              style={{ top: Math.max(11, Math.min(bandH - 12, oursSrcH / 2)) }}
                              title="Accept Current (>>)"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleResolveHunk(seg, 'ours');
                              }}
                            >
                              <ChevronsRight size={12} />
                            </button>
                          </div>

                          {/* Center: Merged Result */}
                          <div
                            className={`kl-cr-cell kl-cr-flat-cell result ${
                              state === 'unresolved' ? 'unresolved' : 'accepted'
                            }`}
                          >
                            {isEditing ? (
                              <div className="kl-cr-flat-edit" onClick={(e) => e.stopPropagation()}>
                                <div className="kl-cr-action-strip">
                                  <span className="kl-cr-strip-status">
                                    Editing Conflict {seg.hunkIndex + 1} / {totalConflicts}
                                  </span>
                                  <span className="kl-cr-strip-links">
                                    <button
                                      type="button"
                                      className="kl-cr-strip-link ours"
                                      onClick={() => setEditingHunkId(null)}
                                    >
                                      Done
                                    </button>
                                    <span className="kl-cr-strip-sep">|</span>
                                    <button
                                      type="button"
                                      className="kl-cr-strip-link"
                                      onClick={() => handleResolveHunk(seg, 'unresolved')}
                                    >
                                      Reset
                                    </button>
                                  </span>
                                </div>
                                <textarea
                                  className="kl-cr-inline-textarea"
                                  spellCheck={false}
                                  autoFocus
                                  value={resolvedText}
                                  onChange={(e) => handleResolveHunk(seg, 'edited', e.target.value)}
                                />
                              </div>
                            ) : state === 'unresolved' ? (
                              <>
                                <div className="kl-cr-action-strip">
                                  <span
                                    className="kl-cr-strip-status warn"
                                    title={`Conflict ${seg.hunkIndex + 1} of ${totalConflicts} (${remainingConflicts} remaining)`}
                                  >
                                    <span className="kl-cr-strip-dot" />
                                    #{seg.hunkIndex + 1}/{totalConflicts}
                                  </span>
                                  <span className="kl-cr-strip-links">
                                    <button
                                      type="button"
                                      className="kl-cr-strip-link ours"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleResolveHunk(seg, 'ours');
                                      }}
                                    >
                                      Accept Current
                                    </button>
                                    <button
                                      type="button"
                                      className="kl-cr-strip-link theirs"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleResolveHunk(seg, 'theirs');
                                      }}
                                    >
                                      Accept Incoming
                                    </button>
                                    <button
                                      type="button"
                                      className="kl-cr-strip-link"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleResolveHunk(seg, 'both');
                                      }}
                                    >
                                      Both
                                    </button>
                                    <button
                                      type="button"
                                      className="kl-cr-strip-link"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleResolveHunk(seg, 'edited', seg.oursLines.join('\n'));
                                        setEditingHunkId(seg.id);
                                      }}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className="kl-cr-strip-link"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleResolveHunk(seg, 'ignored');
                                      }}
                                    >
                                      Ignore
                                    </button>
                                  </span>
                                </div>

                                <div className="kl-cr-flat-lines result">
                                  <div
                                    className="kl-cr-code-line kl-cr-marker-line"
                                    onClick={() => setCursorPos({ line: mStart, col: 1 })}
                                  >
                                    <span className="kl-cr-ln tabular-nums">{mStart}</span>
                                    <span className="kl-cr-marker-text">
                                      {`<<<<<<< ${seg.oursLabel}`}
                                    </span>
                                  </div>

                                  {seg.oursLines.map((line, idx) => (
                                    <div
                                      key={`o-${idx}`}
                                      className="kl-cr-code-line kl-cr-tint-ours"
                                      onClick={() => setCursorPos({ line: mStart + 1 + idx, col: 1 })}
                                    >
                                      <span className="kl-cr-ln tabular-nums">{mStart + 1 + idx}</span>
                                      <span className="kl-cr-code">
                                        {renderWordDiffLine(
                                          line,
                                          seg.theirsLines[idx],
                                          'ours',
                                          searchQuery.trim()
                                        )}
                                      </span>
                                    </div>
                                  ))}

                                  {showBase && seg.baseLines && (
                                    <>
                                      <div className="kl-cr-code-line kl-cr-marker-line base">
                                        <span className="kl-cr-ln tabular-nums">·</span>
                                        <span className="kl-cr-marker-text base">||||||| Base</span>
                                      </div>
                                      {seg.baseLines.map((line, idx) => (
                                        <div key={`b-${idx}`} className="kl-cr-code-line kl-cr-tint-base">
                                          <span className="kl-cr-ln tabular-nums">·</span>
                                          <span className="kl-cr-code">{renderSyntaxLine(line, searchQuery.trim())}</span>
                                        </div>
                                      ))}
                                    </>
                                  )}

                                  <div
                                    className="kl-cr-code-line kl-cr-marker-line"
                                    onClick={() =>
                                      setCursorPos({ line: mStart + 1 + seg.oursLines.length, col: 1 })
                                    }
                                  >
                                    <span className="kl-cr-ln tabular-nums">
                                      {mStart + 1 + seg.oursLines.length}
                                    </span>
                                    <span className="kl-cr-marker-text">=======</span>
                                  </div>

                                  {seg.theirsLines.map((line, idx) => {
                                    const ln = mStart + 2 + seg.oursLines.length + idx;
                                    return (
                                      <div
                                        key={`t-${idx}`}
                                        className="kl-cr-code-line kl-cr-tint-theirs"
                                        onClick={() => setCursorPos({ line: ln, col: 1 })}
                                      >
                                        <span className="kl-cr-ln tabular-nums">{ln}</span>
                                        <span className="kl-cr-code">
                                          {renderWordDiffLine(
                                            line,
                                            seg.oursLines[idx],
                                            'theirs',
                                            searchQuery.trim()
                                          )}
                                        </span>
                                      </div>
                                    );
                                  })}

                                  <div
                                    className="kl-cr-code-line kl-cr-marker-line"
                                    onClick={() =>
                                      setCursorPos({
                                        line:
                                          mStart +
                                          2 +
                                          seg.oursLines.length +
                                          seg.theirsLines.length,
                                        col: 1,
                                      })
                                    }
                                  >
                                    <span className="kl-cr-ln tabular-nums">
                                      {mStart +
                                        2 +
                                        seg.oursLines.length +
                                        seg.theirsLines.length}
                                    </span>
                                    <span className="kl-cr-marker-text">
                                      {`>>>>>>> ${seg.theirsLabel}`}
                                    </span>
                                  </div>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="kl-cr-action-strip resolved">
                                  <span className="kl-cr-strip-status ok">
                                    <Check size={10} />
                                    {state === 'ours'
                                      ? 'Accepted (Current)'
                                      : state === 'theirs'
                                      ? 'Accepted (Incoming)'
                                      : state === 'both'
                                      ? 'Accepted (Both)'
                                      : state === 'ignored'
                                      ? 'Ignored (Omitted)'
                                      : 'Custom Edit'}
                                  </span>
                                  <span className="kl-cr-strip-links">
                                    <button
                                      type="button"
                                      className="kl-cr-strip-link"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleResolveHunk(seg, 'edited', resolvedText);
                                        setEditingHunkId(seg.id);
                                      }}
                                    >
                                      Edit
                                    </button>
                                    <span className="kl-cr-strip-sep">|</span>
                                    <button
                                      type="button"
                                      className="kl-cr-strip-link"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleResolveHunk(seg, 'unresolved');
                                      }}
                                    >
                                      Reset
                                    </button>
                                  </span>
                                </div>

                                <div className="kl-cr-flat-lines result">
                                  {state === 'ignored' ? (
                                    <div className="kl-cr-empty-side">(Hunk ignored / omitted)</div>
                                  ) : (
                                    resolvedLines.map((line, idx) => (
                                      <div
                                        key={idx}
                                        className="kl-cr-code-line kl-cr-tint-ours"
                                        onClick={() => setCursorPos({ line: mStart + idx, col: 1 })}
                                      >
                                        <span className="kl-cr-ln tabular-nums">{mStart + idx}</span>
                                        <span className="kl-cr-code">
                                          {renderSyntaxLine(line, searchQuery.trim())}
                                        </span>
                                      </div>
                                    ))
                                  )}
                                </div>
                              </>
                            )}
                          </div>

                          {/* Right Gutter: Curved Sky-Blue SVG Ribbon + << Button */}
                          <div className="kl-cr-gutter-col conflict">
                            {(state === 'unresolved' || theirsAccepted) && (
                              <svg
                                className="kl-cr-ribbon-svg"
                                viewBox={`0 0 26 ${bandH}`}
                                preserveAspectRatio="none"
                                aria-hidden="true"
                              >
                                <path
                                  d={makeRibbonPath(centerTheirsTop, centerTheirsBot, 0, theirsSrcH)}
                                  fill="rgba(56, 189, 248, 0.14)"
                                  stroke="rgba(56, 189, 248, 0.42)"
                                  strokeWidth="1"
                                  vectorEffect="non-scaling-stroke"
                                />
                              </svg>
                            )}
                            <button
                              type="button"
                              className={`kl-cr-gutter-circle theirs${theirsAccepted ? ' active' : ''}`}
                              style={{ top: Math.max(11, Math.min(bandH - 12, theirsSrcH / 2)) }}
                              title="Accept Incoming (<<)"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleResolveHunk(seg, 'theirs');
                              }}
                            >
                              <ChevronsLeft size={12} />
                            </button>
                          </div>

                          {/* Right: Incoming Hunk */}
                          <div
                            className={`kl-cr-cell kl-cr-flat-cell theirs ${
                              state === 'unresolved'
                                ? 'unresolved'
                                : theirsAccepted
                                ? 'accepted'
                                : 'dimmed'
                            }`}
                          >
                            <div className="kl-cr-flat-lines">
                              {seg.theirsLines.length === 0 ? (
                                <div className="kl-cr-empty-side">(Empty on Incoming branch)</div>
                              ) : (
                                seg.theirsLines.map((line, idx) => (
                                  <div
                                    key={idx}
                                    className="kl-cr-code-line kl-cr-tint-theirs"
                                    onClick={() => setCursorPos({ line: tStart + idx, col: 1 })}
                                  >
                                    <span className="kl-cr-ln tabular-nums">{tStart + idx}</span>
                                    <span className="kl-cr-code">
                                      {renderWordDiffLine(
                                        line,
                                        seg.oursLines[idx],
                                        'theirs',
                                        searchQuery.trim()
                                      )}
                                    </span>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Far-Right Code Silhouette Minimap + Conflict Ticks + Viewport Lens */}
                  <div
                    className="kl-cr-minimap rich"
                    aria-label="Code and conflict minimap"
                    onClick={(e) => {
                      const el = editorScrollRef.current;
                      if (!el) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                      el.scrollTop = ratio * Math.max(0, el.scrollHeight - el.clientHeight);
                    }}
                  >
                    <div className="kl-cr-minimap-silhouette">
                      {minimapLines.map((ln, idx) => (
                        <div key={idx} className="kl-cr-mini-row">
                          {ln.widthPct > 0 && (
                            <span
                              className={`kl-cr-mini-bar ${ln.kind}`}
                              style={{ marginLeft: `${ln.indentPct}%`, width: `${ln.widthPct}%` }}
                            />
                          )}
                        </div>
                      ))}
                    </div>

                    <div
                      className="kl-cr-minimap-viewport"
                      style={{
                        top: `${viewportMetrics.topPct}%`,
                        height: `${viewportMetrics.heightPct}%`,
                      }}
                    />

                    {minimapTicks.map(({ seg, res, topPct, heightPct }) => (
                      <button
                        key={seg.id}
                        type="button"
                        className={`kl-cr-minimap-tick ${
                          res === 'unresolved'
                            ? 'amber'
                            : res === 'theirs'
                            ? 'blue'
                            : 'emerald'
                        }`}
                        style={{ top: `${topPct}%`, height: `${heightPct}%` }}
                        title={`Conflict #${seg.hunkIndex + 1} (${res})`}
                        onClick={(e) => {
                          e.stopPropagation();
                          jumpToConflict(seg.hunkIndex);
                        }}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* 3. Bottom Status & Action Bar (#131817) */}
            <div className="kl-cr-footer">
              <div className="kl-cr-footer-meta tabular-nums">
                <span>{versions.lineEnding === '\r\n' ? 'CRLF' : 'LF'}</span>
                <span>·</span>
                <span>UTF-8</span>
                <span>·</span>
                <span>{language}</span>
                <span>·</span>
                <span>
                  Line {cursorPos.line}, Col {cursorPos.col}
                </span>
                {totalConflicts > 0 && (
                  <>
                    <span>·</span>
                    <span>
                      Conflict {Math.min(activeConflictIdx + 1, totalConflicts)} of {totalConflicts}
                    </span>
                  </>
                )}
              </div>

              <div className="kl-cr-footer-actions">
                <Button
                  variant="ghost"
                  size="sm"
                  className="kl-cr-btn-discard"
                  disabled={saving || !isDirty}
                  title="Discard all unsaved merge resolution changes in this file"
                  onClick={() => setConfirmResetEditsOpen(true)}
                  leftIcon={<RotateCcw size={12} />}
                >
                  Discard Changes
                </Button>

                <span className="kl-cr-footer-sep" aria-hidden="true" />

                <Button
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={requestClose}
                >
                  Cancel
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={saving || !isDirty}
                  onClick={() => void performSave(false, false)}
                  leftIcon={<Save size={12} />}
                >
                  Save Draft
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={saving}
                  disabled={saving || (remainingConflicts > 0 && !versions.isDeleteConflict)}
                  title={
                    remainingConflicts > 0 && !versions.isDeleteConflict
                      ? `Resolve ${remainingConflicts} remaining conflict(s) first`
                      : 'Save changes and stage file as resolved'
                  }
                  onClick={handleMarkResolvedClick}
                  leftIcon={<Check size={12} />}
                >
                  Save &amp; Mark Resolved
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        <Modal
          isOpen={confirmResetEditsOpen}
          title="Discard Merge Edits"
          icon={<AlertTriangle size={16} color="var(--accent-warning)" />}
          onClose={() => setConfirmResetEditsOpen(false)}
          footer={
            <>
              <Button
                variant="secondary"
                size="md"
                onClick={() => setConfirmResetEditsOpen(false)}
              >
                Keep Working
              </Button>
              <Button variant="danger" size="md" onClick={handleDiscardAllEdits}>
                Discard Changes
              </Button>
            </>
          }
        >
          <p className="kl-cr-confirm-lead">
            Are you sure you want to reset all resolution edits to <code>{filePath}</code>?
          </p>
          <p className="kl-cr-confirm-sub">
            All choices made during this conflict resolution session will be reverted to the original conflicted state.
          </p>
        </Modal>

        <Modal
          isOpen={confirmDiscardCloseOpen}
          title="Discard Unsaved Merge Edits"
          icon={<AlertTriangle size={16} color="var(--accent-warning)" />}
          onClose={() => setConfirmDiscardCloseOpen(false)}
          footer={
            <>
              <Button
                variant="secondary"
                size="md"
                onClick={() => setConfirmDiscardCloseOpen(false)}
              >
                Keep Editing
              </Button>
              <Button
                variant="danger"
                size="md"
                onClick={() => {
                  setConfirmDiscardCloseOpen(false);
                  onClose();
                }}
              >
                Discard &amp; Close
              </Button>
            </>
          }
        >
          <p className="kl-cr-confirm-lead">
            Are you sure you want to discard your unsaved resolution edits to <code>{filePath}</code>?
          </p>
          <p className="kl-cr-confirm-sub">
            All changes made during this conflict resolution session will be lost.
          </p>
        </Modal>

        <Modal
          isOpen={confirmMarkersOpen}
          title="Unresolved Conflicts Remain"
          icon={<AlertTriangle size={16} color="var(--accent-warning)" />}
          onClose={() => setConfirmMarkersOpen(false)}
          footer={
            <>
              <Button
                variant="secondary"
                size="md"
                onClick={() => setConfirmMarkersOpen(false)}
              >
                Go Back
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={() => {
                  setConfirmMarkersOpen(false);
                  void performSave(true, false);
                }}
              >
                Save &amp; Mark Resolved
              </Button>
            </>
          }
        >
          <p className="kl-cr-confirm-lead">
            {remainingConflicts} unresolved conflict block{remainingConflicts === 1 ? '' : 's'} still remain in <code>{filePath}</code>.
          </p>
          <p className="kl-cr-confirm-sub">
            Stage this file with conflict markers anyway?
          </p>
        </Modal>
      </div>
    </div>,
    document.body
  );
};
