export type ConventionalTone = 'feat' | 'fix' | 'refactor' | 'neutral';

export interface ParsedCommitSubject {
  isConventional: boolean;
  type?: string;
  scope?: string;
  breaking?: boolean;
  summary: string;
  tone: ConventionalTone;
}

const CONVENTIONAL_RE =
  /^([a-zA-Z][a-zA-Z0-9_-]*)(?:\(([^)]+)\))?(!)?:\s*(.+)$/;

function mapTypeTone(type: string): ConventionalTone {
  const normalized = type.toLowerCase();
  if (normalized === 'feat' || normalized === 'add') return 'feat';
  if (normalized === 'fix' || normalized === 'hotfix' || normalized === 'revert') return 'fix';
  if (normalized === 'refactor' || normalized === 'perf') return 'refactor';
  return 'neutral';
}

/**
 * Parse a Conventional Commits subject like `fix(penyerahan): reset NFC reader`.
 * Falls back cleanly to the plain full subject when not conventional.
 */
export function parseConventionalCommit(subject: string): ParsedCommitSubject {
  const trimmed = (subject || '').trim();
  const match = trimmed.match(CONVENTIONAL_RE);
  if (!match) {
    return {
      isConventional: false,
      summary: trimmed,
      tone: 'neutral',
    };
  }

  const type = match[1].toLowerCase();
  const scope = match[2]?.trim() || undefined;
  const breaking = Boolean(match[3]);
  const summary = match[4].trim();

  return {
    isConventional: true,
    type,
    scope,
    breaking,
    summary,
    tone: mapTypeTone(type),
  };
}

export interface CompactDiffLine {
  kind: 'hunk' | 'add' | 'del' | 'ctx';
  oldNum: number | null;
  newNum: number | null;
  text: string;
}

/**
 * Lightweight unified diff parser for the Right Inspector Quick Diff preview.
 */
export function parseCompactDiffLines(diffText: string): CompactDiffLine[] {
  if (!diffText) return [];
  const rawLines = diffText.split('\n');
  const out: CompactDiffLine[] = [];
  let inHunk = false;
  let oldLine = 0;
  let newLine = 0;

  for (const line of rawLines) {
    if (line.startsWith('@@')) {
      const m = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/);
      oldLine = m ? Number(m[1]) : 1;
      newLine = m ? Number(m[2]) : 1;
      inHunk = true;
      out.push({ kind: 'hunk', oldNum: null, newNum: null, text: line });
      continue;
    }

    if (!inHunk) continue;

    if (line.startsWith('+')) {
      out.push({ kind: 'add', oldNum: null, newNum: newLine++, text: line.slice(1) });
    } else if (line.startsWith('-')) {
      out.push({ kind: 'del', oldNum: oldLine++, newNum: null, text: line.slice(1) });
    } else if (line.startsWith('\\')) {
      // "\ No newline at end of file"
    } else {
      out.push({
        kind: 'ctx',
        oldNum: oldLine++,
        newNum: newLine++,
        text: line.startsWith(' ') ? line.slice(1) : line,
      });
    }
  }

  return out;
}
