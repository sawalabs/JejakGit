import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  X,
  Columns2,
  AlignJustify,
  Check,
  Minus,
  RotateCcw,
  Maximize2,
  Loader2,
  FileCode2,
  AlertTriangle,
} from 'lucide-react';
import { Button, Modal } from '../../../components/ui';
import { buildLinePatch } from '../utils/buildLinePatch';

interface DiffViewerProps {
  title: string;
  diffText: string;
  mode: 'unified' | 'split';
  onModeChange: (mode: 'unified' | 'split') => void;
  workingFileState?: 'unstaged' | 'staged' | null;
  onHunkAction?: (patchText: string, action: 'stage' | 'unstage' | 'discard') => Promise<void>;
  onApplyStashPatch?: (patchText: string) => Promise<void>;
  inline?: boolean;
  loading?: boolean;
  error?: string | null;
  additions?: number;
  deletions?: number;
  onExpand?: () => void;
  onClose?: () => void;
}

interface ParsedLine {
  type: 'add' | 'del' | 'ctx';
  oldNum: number | null;
  newNum: number | null;
  text: string;
}

interface ParsedHunk {
  header: string;
  rawLines: string[];
  lines: ParsedLine[];
  fileHeaders: string[];
  filePath: string;
}

function parseUnifiedDiff(diffText: string, ignoreWhitespace: boolean) {
  const rawLines = diffText.split('\n');
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') {
    rawLines.pop();
  }
  const fileHeaders: string[] = [];
  let currentFileHeaders: string[] = [];
  let currentFilePath = '';
  const hunks: ParsedHunk[] = [];
  let currentHunk: ParsedHunk | null = null;
  let oldLine = 0;
  let newLine = 0;

  for (const line of rawLines) {
    if (line.startsWith('diff ')) {
      currentHunk = null;
      currentFileHeaders = [line];
      const m = /^diff --git a\/.+ b\/(.+)$/.exec(line.trim());
      if (m) currentFilePath = m[1];
      fileHeaders.push(line);
    } else if (line.startsWith('@@')) {
      const m = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      oldLine = m ? Number(m[1]) : 1;
      newLine = m ? Number(m[2]) : 1;
      currentHunk = {
        header: line,
        rawLines: [line],
        lines: [],
        fileHeaders: [...currentFileHeaders],
        filePath: currentFilePath,
      };
      hunks.push(currentHunk);
    } else if (!currentHunk) {
      if (
        line.startsWith('index ') ||
        line.startsWith('--- ') ||
        line.startsWith('+++ ') ||
        line.startsWith('new file') ||
        line.startsWith('deleted file')
      ) {
        if (line.startsWith('+++ b/')) {
          currentFilePath = line.slice(6).trim();
        }
        currentFileHeaders.push(line);
        fileHeaders.push(line);
      }
    } else {
      currentHunk.rawLines.push(line);
      if (line.startsWith('+')) {
        const text = line.slice(1);
        currentHunk.lines.push({
          type: 'add',
          oldNum: null,
          newNum: newLine++,
          text: ignoreWhitespace ? text.trimStart() : text,
        });
      } else if (line.startsWith('-')) {
        const text = line.slice(1);
        currentHunk.lines.push({
          type: 'del',
          oldNum: oldLine++,
          newNum: null,
          text: ignoreWhitespace ? text.trimStart() : text,
        });
      } else if (line.startsWith('\\')) {
        // "\ No newline at end of file"
      } else {
        const text = line.startsWith(' ') ? line.slice(1) : line;
        currentHunk.lines.push({
          type: 'ctx',
          oldNum: oldLine++,
          newNum: newLine++,
          text: ignoreWhitespace ? text.trimStart() : text,
        });
      }
    }
  }

  return { fileHeaders, hunks };
}

interface UnifiedDiffRowProps {
  ln: ParsedLine;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (e: React.MouseEvent) => void;
}

const UnifiedDiffRow = React.memo<UnifiedDiffRowProps>(
  ({ ln, selectable = false, selected = false, onToggleSelect }) => {
    const canSelect = selectable && (ln.type === 'add' || ln.type === 'del');
    return (
      <div
        className={`kl-diff-line-num${ln.type === 'add' ? ' kl-diff-add' : ln.type === 'del' ? ' kl-diff-del' : ''}${canSelect ? ' kl-diff-line-selectable' : ''}${selected ? ' kl-diff-line-selected' : ''}`}
        onClick={canSelect ? onToggleSelect : undefined}
        title={canSelect ? 'Click to select line (Shift+Click for range)' : undefined}
      >
        <span className="kl-lnum">{ln.oldNum ?? ''}</span>
        <span className="kl-lnum">{ln.newNum ?? ''}</span>
        <span className="kl-lsign">
          {selected ? '✓' : ln.type === 'add' ? '+' : ln.type === 'del' ? '-' : ' '}
        </span>
        <span className="kl-lcode">{ln.text}</span>
      </div>
    );
  }
);
UnifiedDiffRow.displayName = 'UnifiedDiffRow';

const SplitDiffRow = React.memo<{ ln: ParsedLine }>(({ ln }) => (
  <>
    <div className={`kl-split-cell${ln.type === 'del' ? ' kl-diff-del' : ''}`}>
      <span className="kl-lnum">{ln.type !== 'add' ? ln.oldNum ?? '' : ''}</span>
      <span className="kl-lcode">{ln.type !== 'add' ? ln.text : ''}</span>
    </div>
    <div className={`kl-split-cell${ln.type === 'add' ? ' kl-diff-add' : ''}`}>
      <span className="kl-lnum">{ln.type !== 'del' ? ln.newNum ?? '' : ''}</span>
      <span className="kl-lcode">{ln.type !== 'del' ? ln.text : ''}</span>
    </div>
  </>
));
SplitDiffRow.displayName = 'SplitDiffRow';

export const DiffViewer: React.FC<DiffViewerProps> = ({
  title,
  diffText,
  mode,
  onModeChange,
  workingFileState = null,
  onHunkAction,
  onApplyStashPatch,
  inline = false,
  loading = false,
  error = null,
  additions,
  deletions,
  onExpand,
  onClose,
}) => {
  const [ignoreWs, setIgnoreWs] = useState(false);
  const [busyHunk, setBusyHunk] = useState<number | null>(null);
  const [busyLines, setBusyLines] = useState(false);
  const [selectedLinesByHunk, setSelectedLinesByHunk] = useState<Record<number, Set<number>>>({});
  const [lastAnchor, setLastAnchor] = useState<{ hunkIdx: number; lineIdx: number } | null>(null);
  const [confirmDiscardCount, setConfirmDiscardCount] = useState<number | null>(null);
  const [confirmDiscardHunk, setConfirmDiscardHunk] = useState<{ idx: number; hunk: ParsedHunk } | null>(null);
  const [showDelayedSpinner, setShowDelayedSpinner] = useState(false);

  useEffect(() => {
    if (!loading || Boolean(diffText) || Boolean(error)) {
      setShowDelayedSpinner(false);
      return;
    }
    const timer = window.setTimeout(() => setShowDelayedSpinner(true), 150);
    return () => window.clearTimeout(timer);
  }, [loading, diffText, error]);

  useEffect(() => {
    setSelectedLinesByHunk({});
    setLastAnchor(null);
    setConfirmDiscardCount(null);
    setConfirmDiscardHunk(null);
  }, [diffText, title]);

  const { fileHeaders, hunks } = useMemo(
    () => parseUnifiedDiff(diffText || '', ignoreWs),
    [diffText, ignoreWs]
  );

  const lineSelectable = Boolean(workingFileState && onHunkAction && mode === 'unified');

  const totalSelectedLines = useMemo(
    () =>
      Object.values(selectedLinesByHunk).reduce((sum, set) => sum + (set ? set.size : 0), 0),
    [selectedLinesByHunk]
  );

  const handleToggleLine = useCallback(
    (hunkIdx: number, lineIdx: number, e: React.MouseEvent) => {
      if (!lineSelectable) return;
      const hunk = hunks[hunkIdx];
      if (!hunk) return;
      const clickedLine = hunk.lines[lineIdx];
      if (!clickedLine || (clickedLine.type !== 'add' && clickedLine.type !== 'del')) return;

      setSelectedLinesByHunk((prev) => {
        const next: Record<number, Set<number>> = { ...prev };
        const currentSet = new Set(next[hunkIdx] || []);

        if (e.shiftKey && lastAnchor && lastAnchor.hunkIdx === hunkIdx) {
          const start = Math.min(lastAnchor.lineIdx, lineIdx);
          const end = Math.max(lastAnchor.lineIdx, lineIdx);
          for (let i = start; i <= end; i++) {
            const ln = hunk.lines[i];
            if (ln && (ln.type === 'add' || ln.type === 'del')) {
              currentSet.add(i);
            }
          }
        } else {
          if (currentSet.has(lineIdx)) {
            currentSet.delete(lineIdx);
          } else {
            currentSet.add(lineIdx);
          }
        }

        if (currentSet.size === 0) {
          delete next[hunkIdx];
        } else {
          next[hunkIdx] = currentSet;
        }
        return next;
      });
      setLastAnchor({ hunkIdx, lineIdx });
    },
    [hunks, lastAnchor, lineSelectable]
  );

  const buildSelectedPatch = useCallback(
    (action: 'stage' | 'unstage' | 'discard'): string | null => {
      const patches: string[] = [];
      for (const [key, set] of Object.entries(selectedLinesByHunk)) {
        const hunkIdx = Number(key);
        const hunk = hunks[hunkIdx];
        if (!hunk || !set || set.size === 0) continue;
        const p = buildLinePatch({
          fileHeaders,
          hunkHeader: hunk.header,
          rawLines: hunk.rawLines,
          selectedIndices: set,
          action,
          fallbackFilePath: title,
        });
        if (p) patches.push(p);
      }
      if (patches.length === 0) return null;
      if (patches.length === 1) return patches[0];
      // Combine multiple hunk patches under shared file headers
      const firstAt = patches[0].indexOf('@@');
      const headerBlock = firstAt >= 0 ? patches[0].slice(0, firstAt) : '';
      const hunkBodies = patches.map((p) => {
        const idx = p.indexOf('@@');
        return idx >= 0 ? p.slice(idx) : p;
      });
      return `${headerBlock}${hunkBodies.join('')}`;
    },
    [fileHeaders, hunks, selectedLinesByHunk, title]
  );

  const executeSelectedLines = useCallback(
    async (action: 'stage' | 'unstage' | 'discard') => {
      if (!onHunkAction) return;
      const patch = buildSelectedPatch(action);
      if (!patch) return;
      setBusyLines(true);
      try {
        await onHunkAction(patch, action);
        setSelectedLinesByHunk({});
        setLastAnchor(null);
      } finally {
        setBusyLines(false);
        setConfirmDiscardCount(null);
      }
    },
    [buildSelectedPatch, onHunkAction]
  );

  const computedStats = useMemo(() => {
    if (typeof additions === 'number' || typeof deletions === 'number') {
      return { add: additions ?? 0, del: deletions ?? 0 };
    }
    let add = 0;
    let del = 0;
    for (const h of hunks) {
      for (const ln of h.lines) {
        if (ln.type === 'add') add++;
        else if (ln.type === 'del') del++;
      }
    }
    return { add, del };
  }, [additions, deletions, hunks]);

  const buildHunkPatch = (hunk: ParsedHunk) => {
    const hdrs =
      hunk.fileHeaders.length > 0
        ? hunk.fileHeaders
        : fileHeaders.length > 0
        ? fileHeaders
        : [`--- a/${title}`, `+++ b/${title}`];
    return `${hdrs.join('\n')}\n${hunk.rawLines.join('\n')}\n`;
  };

  const buildFilePatch = (targetFilePath: string) => {
    const matching = hunks.filter((h) => h.filePath === targetFilePath);
    if (matching.length === 0) return '';
    const hdrs =
      matching[0].fileHeaders.length > 0
        ? matching[0].fileHeaders
        : [`--- a/${targetFilePath || title}`, `+++ b/${targetFilePath || title}`];
    return `${hdrs.join('\n')}\n${matching.map((h) => h.rawLines.join('\n')).join('\n')}\n`;
  };

  const triggerStashPatch = async (idx: number, patchText: string) => {
    if (!onApplyStashPatch || !patchText) return;
    setBusyHunk(idx);
    try {
      await onApplyStashPatch(patchText);
    } finally {
      setBusyHunk(null);
    }
  };

  const triggerHunk = async (idx: number, hunk: ParsedHunk, action: 'stage' | 'unstage' | 'discard') => {
    if (!onHunkAction) return;
    setBusyHunk(idx);
    try {
      await onHunkAction(buildHunkPatch(hunk), action);
    } finally {
      setBusyHunk(null);
    }
  };

  const surface = (
    <div
      className={inline ? 'kl-inline-diff-pane' : 'kl-modal'}
      style={
        inline
          ? undefined
          : { width: mode === 'split' ? 980 : 760, maxHeight: 'calc(100vh - 48px)' }
      }
    >
      <div className={inline ? 'kl-inline-diff-hdr' : 'kl-modal-hdr'}>
        <div className="kl-diff-title-wrap">
          {inline && <FileCode2 size={13} color="var(--accent-text)" style={{ flexShrink: 0 }} />}
          <span className="kl-diff-title-mono" title={title}>
            {title}
          </span>
          {(computedStats.add > 0 || computedStats.del > 0) && (
            <span className="kl-diff-hdr-stats tabular-nums">
              {computedStats.add > 0 && (
                <span className="kl-delta-add">+{computedStats.add}</span>
              )}
              {computedStats.del > 0 && (
                <span className="kl-delta-del">-{computedStats.del}</span>
              )}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {loading && Boolean(diffText) && (
            <Loader2 size={12} className="kl-spin" color="var(--text-muted)" />
          )}
          <button
            type="button"
            className={`kl-insp-all-pill${ignoreWs ? ' active' : ''}`}
            onClick={() => setIgnoreWs((v) => !v)}
            title="Ignore leading whitespace / indentation"
          >
            Trim ws
          </button>

          <div className="kl-insp-seg" role="group" aria-label="Diff layout">
            <button
              type="button"
              className={`kl-insp-seg-btn${mode === 'unified' ? ' active' : ''}`}
              onClick={() => onModeChange('unified')}
            >
              <AlignJustify size={11} />
              <span>Unified</span>
            </button>
            <button
              type="button"
              className={`kl-insp-seg-btn${mode === 'split' ? ' active' : ''}`}
              onClick={() => onModeChange('split')}
            >
              <Columns2 size={11} />
              <span>Split</span>
            </button>
          </div>

          {inline && onExpand && (
            <button
              type="button"
              className="kl-icon-btn"
              onClick={onExpand}
              title="Expand diff in modal"
            >
              <Maximize2 size={13} />
            </button>
          )}

          {!inline && onClose && (
            <button type="button" className="kl-icon-btn" onClick={onClose} title="Close (Esc)">
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      <div className="kl-diff-body" style={{ flex: 1 }}>
        {loading && !diffText && !error ? (
          showDelayedSpinner ? (
            <div style={{ padding: 18, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)' }}>
              <Loader2 size={14} className="kl-spin" />
              <span>Loading diff...</span>
            </div>
          ) : null
        ) : error ? (
          <div style={{ padding: 16, color: 'var(--error-text)' }}>{error}</div>
        ) : hunks.length === 0 ? (
          <div style={{ padding: 16, color: 'var(--text-muted)' }}>
            {diffText || '(no diff content)'}
          </div>
        ) : (
          hunks.map((hunk, idx) => {
            const isFirstHunkOfFile =
              idx === 0 || hunks[idx - 1]?.filePath !== hunk.filePath;
            return (
            <div key={idx} style={{ marginBottom: 10 }}>
              <div className="kl-diff-hunk-bar">
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>
                  {onApplyStashPatch && hunk.filePath && isFirstHunkOfFile
                    ? `${hunk.filePath} · ${hunk.header}`
                    : hunk.header}
                </span>
                {onApplyStashPatch && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {isFirstHunkOfFile && (
                      <Button
                        size="xs"
                        variant="secondary"
                        className="whitespace-nowrap shrink-0"
                        loading={busyHunk === idx}
                        leftIcon={<Check size={11} color="var(--accent-primary)" />}
                        onClick={() =>
                          void triggerStashPatch(idx, buildFilePatch(hunk.filePath))
                        }
                      >
                        Apply File
                      </Button>
                    )}
                    <Button
                      size="xs"
                      variant="secondary"
                      className="whitespace-nowrap shrink-0"
                      loading={busyHunk === idx}
                      leftIcon={<Check size={11} color="var(--accent-primary)" />}
                      onClick={() => void triggerStashPatch(idx, buildHunkPatch(hunk))}
                    >
                      Apply Hunk
                    </Button>
                  </div>
                )}
                {!onApplyStashPatch && workingFileState && onHunkAction && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {workingFileState === 'unstaged' ? (
                      <>
                        <Button
                          size="xs"
                          variant="secondary"
                          className="whitespace-nowrap shrink-0"
                          loading={busyHunk === idx}
                          leftIcon={<Check size={11} color="var(--accent-primary)" />}
                          onClick={() => void triggerHunk(idx, hunk, 'stage')}
                        >
                          Stage Hunk
                        </Button>
                        <Button
                          size="xs"
                          variant="secondary"
                          className="whitespace-nowrap shrink-0"
                          style={{ color: 'var(--error-text)' }}
                          disabled={busyHunk === idx}
                          leftIcon={<RotateCcw size={11} />}
                          onClick={() => setConfirmDiscardHunk({ idx, hunk })}
                        >
                          Discard
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="xs"
                        variant="secondary"
                        className="whitespace-nowrap shrink-0"
                        loading={busyHunk === idx}
                        leftIcon={<Minus size={11} />}
                        onClick={() => void triggerHunk(idx, hunk, 'unstage')}
                      >
                        Unstage Hunk
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {mode === 'unified' ? (
                <div>
                  {hunk.lines.map((ln, li) => (
                    <UnifiedDiffRow
                      key={li}
                      ln={ln}
                      selectable={lineSelectable}
                      selected={Boolean(selectedLinesByHunk[idx]?.has(li))}
                      onToggleSelect={(e) => handleToggleLine(idx, li, e)}
                    />
                  ))}
                </div>
              ) : (
                <div className="kl-split-grid">
                  {hunk.lines.map((ln, li) => (
                    <SplitDiffRow key={li} ln={ln} />
                  ))}
                </div>
              )}
            </div>
            );
          })
        )}
      </div>

      {lineSelectable && totalSelectedLines > 0 && (
        <div className="kl-diff-line-toolbar">
          <span className="kl-diff-line-count tabular-nums">
            {totalSelectedLines} line{totalSelectedLines === 1 ? '' : 's'} selected
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Button
              size="xs"
              variant="ghost"
              disabled={busyLines}
              onClick={() => {
                setSelectedLinesByHunk({});
                setLastAnchor(null);
              }}
            >
              Clear
            </Button>
            {workingFileState === 'unstaged' ? (
              <>
                <Button
                  size="xs"
                  variant="danger"
                  disabled={busyLines}
                  leftIcon={<RotateCcw size={11} />}
                  onClick={() => setConfirmDiscardCount(totalSelectedLines)}
                >
                  Discard {totalSelectedLines} {totalSelectedLines === 1 ? 'line' : 'lines'}
                </Button>
                <Button
                  size="xs"
                  variant="primary"
                  loading={busyLines}
                  leftIcon={<Check size={11} />}
                  onClick={() => void executeSelectedLines('stage')}
                >
                  Stage {totalSelectedLines} {totalSelectedLines === 1 ? 'line' : 'lines'}
                </Button>
              </>
            ) : (
              <Button
                size="xs"
                variant="secondary"
                loading={busyLines}
                leftIcon={<Minus size={11} />}
                onClick={() => void executeSelectedLines('unstage')}
              >
                Unstage {totalSelectedLines} {totalSelectedLines === 1 ? 'line' : 'lines'}
              </Button>
            )}
          </div>
        </div>
      )}

      <Modal
        isOpen={confirmDiscardCount !== null}
        title="Discard Selected Lines"
        icon={<AlertTriangle size={16} color="var(--accent-warning)" />}
        onClose={() => !busyLines && setConfirmDiscardCount(null)}
        maxWidth={420}
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={busyLines}
              onClick={() => setConfirmDiscardCount(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={busyLines}
              onClick={() => void executeSelectedLines('discard')}
            >
              Discard {confirmDiscardCount} {confirmDiscardCount === 1 ? 'Line' : 'Lines'}
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Are you sure you want to permanently discard the{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            {confirmDiscardCount} selected {confirmDiscardCount === 1 ? 'line' : 'lines'}
          </strong>{' '}
          in <code style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{title}</code>?
        </p>
        <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
          This modifies your working tree and cannot be undone.
        </p>
      </Modal>

      <Modal
        isOpen={confirmDiscardHunk !== null}
        title="Discard Hunk"
        icon={<AlertTriangle size={16} color="var(--accent-warning)" />}
        onClose={() => busyHunk === null && setConfirmDiscardHunk(null)}
        maxWidth={420}
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={busyHunk !== null}
              onClick={() => setConfirmDiscardHunk(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={busyHunk !== null}
              onClick={async () => {
                if (!confirmDiscardHunk) return;
                await triggerHunk(confirmDiscardHunk.idx, confirmDiscardHunk.hunk, 'discard');
                setConfirmDiscardHunk(null);
              }}
            >
              Discard Hunk
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Are you sure you want to permanently discard this hunk in{' '}
          <code style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{title}</code>?
        </p>
        <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
          This modifies your working tree and cannot be undone.
        </p>
      </Modal>
    </div>
  );

  if (inline) {
    return surface;
  }

  return (
    <div
      className="kl-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      {surface}
    </div>
  );
};
