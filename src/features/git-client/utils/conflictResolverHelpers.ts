export interface ConflictHunk {
  index: number;
  startOffset: number;
  endOffset: number;
  startLine: number;
  oursLabel: string;
  theirsLabel: string;
  oursText: string;
  baseText: string | null;
  theirsText: string;
}

export type ConflictResolutionKind =
  | 'unresolved'
  | 'ours'
  | 'theirs'
  | 'both'
  | 'edited'
  | 'ignored';

export interface HunkResolution {
  kind: ConflictResolutionKind;
  customText?: string;
}

export type ConflictSegment =
  | {
      kind: 'common';
      id: string;
      startLine: number;
      lines: string[];
    }
  | {
      kind: 'conflict';
      id: string;
      hunkIndex: number;
      startLine: number;
      oursLabel: string;
      theirsLabel: string;
      oursLines: string[];
      baseLines: string[] | null;
      theirsLines: string[];
      rawBlock: string;
    };

export function parseConflictMarkers(rawText: string): ConflictHunk[] {
  const text = rawText.replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  const hunks: ConflictHunk[] = [];

  let offset = 0;
  const lineOffsets: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    lineOffsets.push(offset);
    offset += lines[i].length + 1;
  }

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.startsWith('<<<<<<<')) {
      i++;
      continue;
    }

    const startLine = i;
    const startOffset = lineOffsets[i];
    const oursLabel = line.slice(7).trim() || 'HEAD';
    const oursLines: string[] = [];
    const baseLines: string[] = [];
    const theirsLines: string[] = [];
    let section: 'ours' | 'base' | 'theirs' = 'ours';
    let hasBase = false;
    let endLine = -1;
    let theirsLabel = 'Incoming';

    i++;
    while (i < lines.length) {
      const cur = lines[i];
      if (cur.startsWith('|||||||')) {
        section = 'base';
        hasBase = true;
      } else if (cur.startsWith('=======')) {
        section = 'theirs';
      } else if (cur.startsWith('>>>>>>>')) {
        theirsLabel = cur.slice(7).trim() || 'Incoming';
        endLine = i;
        break;
      } else if (section === 'ours') {
        oursLines.push(cur);
      } else if (section === 'base') {
        baseLines.push(cur);
      } else {
        theirsLines.push(cur);
      }
      i++;
    }

    if (endLine >= 0) {
      const endOffset = lineOffsets[endLine] + lines[endLine].length;
      hunks.push({
        index: hunks.length,
        startOffset,
        endOffset,
        startLine: startLine + 1,
        oursLabel,
        theirsLabel,
        oursText: oursLines.join('\n'),
        baseText: hasBase ? baseLines.join('\n') : null,
        theirsText: theirsLines.join('\n'),
      });
    }
    i++;
  }

  return hunks;
}

export function parseConflictSegments(rawText: string): ConflictSegment[] {
  const text = rawText.replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  const segments: ConflictSegment[] = [];

  let commonBuf: string[] = [];
  let commonStart = 1;
  let hunkIndex = 0;

  const flushCommon = () => {
    if (commonBuf.length === 0) return;
    segments.push({
      kind: 'common',
      id: `common-${commonStart}-${segments.length}`,
      startLine: commonStart,
      lines: commonBuf,
    });
    commonBuf = [];
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.startsWith('<<<<<<<')) {
      if (commonBuf.length === 0) commonStart = i + 1;
      commonBuf.push(line);
      i++;
      continue;
    }

    const startIdx = i;
    const oursLabel = line.slice(7).trim() || 'HEAD';
    const oursLines: string[] = [];
    const baseLines: string[] = [];
    const theirsLines: string[] = [];
    let section: 'ours' | 'base' | 'theirs' = 'ours';
    let hasBase = false;
    let endIdx = -1;
    let theirsLabel = 'Incoming';

    let j = i + 1;
    while (j < lines.length) {
      const cur = lines[j];
      if (cur.startsWith('|||||||')) {
        section = 'base';
        hasBase = true;
      } else if (cur.startsWith('=======')) {
        section = 'theirs';
      } else if (cur.startsWith('>>>>>>>')) {
        theirsLabel = cur.slice(7).trim() || 'Incoming';
        endIdx = j;
        break;
      } else if (section === 'ours') {
        oursLines.push(cur);
      } else if (section === 'base') {
        baseLines.push(cur);
      } else {
        theirsLines.push(cur);
      }
      j++;
    }

    if (endIdx < 0) {
      // Unclosed marker — treat as normal lines
      if (commonBuf.length === 0) commonStart = i + 1;
      commonBuf.push(line);
      i++;
      continue;
    }

    flushCommon();
    segments.push({
      kind: 'conflict',
      id: `conflict-${hunkIndex}-${startIdx + 1}`,
      hunkIndex,
      startLine: startIdx + 1,
      oursLabel,
      theirsLabel,
      oursLines,
      baseLines: hasBase ? baseLines : null,
      theirsLines,
      rawBlock: lines.slice(startIdx, endIdx + 1).join('\n'),
    });
    hunkIndex++;
    i = endIdx + 1;
    commonStart = i + 1;
  }

  flushCommon();
  return segments;
}

export function resolveHunkText(
  seg: Extract<ConflictSegment, { kind: 'conflict' }>,
  res: HunkResolution | undefined
): string {
  const kind = res?.kind ?? 'unresolved';
  if (kind === 'ours') return seg.oursLines.join('\n');
  if (kind === 'theirs') return seg.theirsLines.join('\n');
  if (kind === 'both') return [...seg.oursLines, ...seg.theirsLines].join('\n');
  if (kind === 'edited') return res?.customText ?? '';
  if (kind === 'ignored') return '';
  return seg.rawBlock;
}

export function serializeConflictSegments(
  segments: ConflictSegment[],
  resolutions: Record<string, HunkResolution>
): string {
  const parts: string[] = [];
  for (const seg of segments) {
    if (seg.kind === 'common') {
      parts.push(seg.lines.join('\n'));
    } else if (resolutions[seg.id]?.kind === 'ignored') {
      continue;
    } else {
      parts.push(resolveHunkText(seg, resolutions[seg.id]));
    }
  }
  return parts.join('\n');
}

export interface WordSpan {
  text: string;
  changed: boolean;
}

export function computeWordDiffSpans(
  lineA: string,
  lineB: string
): { aSpans: WordSpan[]; bSpans: WordSpan[] } {
  if (lineA === lineB) {
    return {
      aSpans: [{ text: lineA, changed: false }],
      bSpans: [{ text: lineB, changed: false }],
    };
  }
  const tokRegex = /(\s+|[A-Za-z0-9_]+|.)/g;
  const aTokens = lineA.match(tokRegex) ?? [];
  const bTokens = lineB.match(tokRegex) ?? [];

  let prefix = 0;
  while (
    prefix < aTokens.length &&
    prefix < bTokens.length &&
    aTokens[prefix] === bTokens[prefix]
  ) {
    prefix++;
  }

  let aEnd = aTokens.length - 1;
  let bEnd = bTokens.length - 1;
  while (aEnd >= prefix && bEnd >= prefix && aTokens[aEnd] === bTokens[bEnd]) {
    aEnd--;
    bEnd--;
  }

  const buildSpans = (tokens: string[], midEnd: number): WordSpan[] => {
    const out: WordSpan[] = [];
    if (prefix > 0) out.push({ text: tokens.slice(0, prefix).join(''), changed: false });
    if (midEnd >= prefix) out.push({ text: tokens.slice(prefix, midEnd + 1).join(''), changed: true });
    if (midEnd + 1 < tokens.length) {
      out.push({ text: tokens.slice(midEnd + 1).join(''), changed: false });
    }
    return out.length > 0 ? out : [{ text: '', changed: false }];
  };

  return {
    aSpans: buildSpans(aTokens, aEnd),
    bSpans: buildSpans(bTokens, bEnd),
  };
}

export type SyntaxKind = 'plain' | 'keyword' | 'string' | 'comment' | 'number' | 'type';

export interface SyntaxToken {
  text: string;
  kind: SyntaxKind;
}

const KEYWORD_SET = new Set([
  'import',
  'package',
  'export',
  'from',
  'const',
  'let',
  'var',
  'val',
  'fun',
  'function',
  'private',
  'public',
  'protected',
  'internal',
  'override',
  'class',
  'interface',
  'object',
  'type',
  'enum',
  'if',
  'else',
  'for',
  'while',
  'return',
  'when',
  'switch',
  'case',
  'break',
  'continue',
  'try',
  'catch',
  'finally',
  'throw',
  'async',
  'await',
  'true',
  'false',
  'null',
  'undefined',
  'this',
  'super',
  'new',
  'def',
  'fn',
  'pub',
  'struct',
  'impl',
  'use',
  'mod',
  'in',
  'as',
  'is',
]);

export function tokenizeCodeLine(line: string): SyntaxToken[] {
  if (!line) return [{ text: '', kind: 'plain' }];
  const tokens: SyntaxToken[] = [];
  const regex =
    /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ text: line.slice(lastIdx, match.index), kind: 'plain' });
    }
    const word = match[0];
    let kind: SyntaxKind = 'plain';
    if (word.startsWith('//') || word.startsWith('#')) {
      kind = 'comment';
    } else if (word.startsWith('"') || word.startsWith("'") || word.startsWith('`')) {
      kind = 'string';
    } else if (/^\d/.test(word)) {
      kind = 'number';
    } else if (KEYWORD_SET.has(word)) {
      kind = 'keyword';
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word)) {
      kind = 'type';
    }
    tokens.push({ text: word, kind });
    lastIdx = match.index + word.length;
  }
  if (lastIdx < line.length) {
    tokens.push({ text: line.slice(lastIdx), kind: 'plain' });
  }
  return tokens;
}

export function detectFileLanguage(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'kt':
    case 'kts':
      return 'Kotlin';
    case 'java':
      return 'Java';
    case 'ts':
    case 'tsx':
      return 'TypeScript';
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return 'JavaScript';
    case 'json':
      return 'JSON';
    case 'md':
      return 'Markdown';
    case 'css':
    case 'scss':
      return 'CSS';
    case 'html':
    case 'xml':
      return ext.toUpperCase();
    case 'py':
      return 'Python';
    case 'rs':
      return 'Rust';
    case 'go':
      return 'Go';
    case 'yml':
    case 'yaml':
      return 'YAML';
    default:
      return 'Plain Text';
  }
}

export function splitBreadcrumb(filePath: string): { dirParts: string[]; fileName: string } {
  const normalized = filePath.replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length <= 1) return { dirParts: [], fileName: normalized || filePath };
  return {
    dirParts: parts.slice(0, -1),
    fileName: parts[parts.length - 1],
  };
}
