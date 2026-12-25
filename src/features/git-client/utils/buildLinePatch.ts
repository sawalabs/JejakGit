export interface LinePatchInput {
  fileHeaders: string[];
  hunkHeader: string;
  rawLines: string[];
  selectedIndices: Set<number>;
  action: 'stage' | 'unstage' | 'discard';
  fallbackFilePath?: string;
}

/**
 * Build a strictly valid unified diff patch containing only the selected `+` / `-` lines
 * from a hunk.
 *
 * - When `action === 'stage'`:
 *   - Selected `-` lines remain `-` (removed in index).
 *   - Unselected `-` lines become context `' '` (stay in index).
 *   - Selected `+` lines remain `+` (added to index).
 *   - Unselected `+` lines are dropped (not in index).
 *
 * - When `action === 'unstage'` or `'discard'` (to be applied with `git apply --reverse`):
 *   - Selected `-` lines remain `-` (reversed back into index/worktree).
 *   - Unselected `-` lines are dropped (weren't in new side).
 *   - Selected `+` lines remain `+` (reversed/removed).
 *   - Unselected `+` lines become context `' '` (kept in target).
 */
export function buildLinePatch({
  fileHeaders,
  hunkHeader,
  rawLines,
  selectedIndices,
  action,
  fallbackFilePath = 'file',
}: LinePatchInput): string | null {
  if (selectedIndices.size === 0) return null;

  const hdrMatch = /^@@\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?\s+@@(.*)$/.exec(hunkHeader);
  if (!hdrMatch) return null;

  const oldStart = Number.parseInt(hdrMatch[1], 10);
  const newStart = Number.parseInt(hdrMatch[3], 10);
  const trailing = hdrMatch[5] || '';

  const outLines: string[] = [];
  let oldCount = 0;
  let newCount = 0;
  let hasChangedLine = false;

  // Iterate rawLines (excluding the @@ header line at index 0 if included)
  let lineIdx = -1;
  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    if (raw.startsWith('@@')) continue;
    if (raw === '') continue;
    lineIdx++;

    if (raw.startsWith('\\')) {
      // Preserve "\ No newline at end of file" only if the preceding line was emitted
      if (outLines.length > 0) {
        outLines.push(raw);
      }
      continue;
    }

    const prefix = raw[0];
    const body = raw.slice(1);
    const isSelected = selectedIndices.has(lineIdx);

    if (prefix === '+') {
      if (action === 'stage') {
        if (isSelected) {
          outLines.push(`+${body}`);
          newCount++;
          hasChangedLine = true;
        }
      } else {
        // unstage or discard (--reverse)
        if (isSelected) {
          outLines.push(`+${body}`);
          newCount++;
          hasChangedLine = true;
        } else {
          outLines.push(` ${body}`);
          oldCount++;
          newCount++;
        }
      }
    } else if (prefix === '-') {
      if (action === 'stage') {
        if (isSelected) {
          outLines.push(`-${body}`);
          oldCount++;
          hasChangedLine = true;
        } else {
          outLines.push(` ${body}`);
          oldCount++;
          newCount++;
        }
      } else {
        // unstage or discard (--reverse)
        if (isSelected) {
          outLines.push(`-${body}`);
          oldCount++;
          hasChangedLine = true;
        }
      }
    } else {
      // Context line
      outLines.push(` ${body}`);
      oldCount++;
      newCount++;
    }
  }

  if (!hasChangedLine) return null;

  const hdrs =
    fileHeaders.length > 0
      ? fileHeaders
      : [`--- a/${fallbackFilePath}`, `+++ b/${fallbackFilePath}`];
  const startBase = action === 'stage' ? oldStart : oldStart;
  const newHdr = `@@ -${startBase},${oldCount} +${newStart},${newCount} @@${trailing}`;
  return `${hdrs.join('\n')}\n${newHdr}\n${outLines.join('\n')}\n`;
}
