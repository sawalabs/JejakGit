export type CommitStyleMode = 'conventional' | 'concise' | 'detailed';

export type ConventionalCommitType =
  | 'feat'
  | 'fix'
  | 'refactor'
  | 'perf'
  | 'style'
  | 'test'
  | 'docs'
  | 'build'
  | 'ci'
  | 'chore';

export interface CommitContextFile {
  path: string;
  status: string;
  additions: number;
  deletions: number;
}

export interface CommitGenerationContext {
  source: 'staged' | 'unstaged' | 'empty';
  branchName: string;
  recentCommits: string[];
  files: CommitContextFile[];
  diffText: string;
  gitUserName?: string;
  gitUserEmail?: string;
}

export const COMMIT_SKILL = {
  id: 'jejakgit-commit-skill-v1',
  version: '1.0.0',
  name: 'Conventional Commits Skill',
  badge: 'Built-in',
  rules: [
    'Output ONLY the raw commit message (no markdown fences, no commentary).',
    'Line 1: <type>(<scope>): <imperative summary> (<= 72 chars, lowercase type/scope, no trailing period).',
    'Types: feat, fix, refactor, perf, style, test, docs, build, ci, chore.',
    'Infer <scope> from changed module/file paths; omit scope if changes span unrelated root modules.',
    'Use strong imperative verbs (add, fix, remove, update, refactor, wire, prevent, support).',
    'After one blank line, include 2–5 concise "- " bullets explaining what & why for non-trivial changes (omit in Concise mode).',
    'Add BREAKING CHANGE: <reason> footer only when public APIs, schemas, or required inputs break.',
  ],
  prompt: `You are a Principal Engineer generating a Git commit message.

OUTPUT CONTRACT:
- Output ONLY the raw commit message text.
- Do NOT wrap in markdown code fences (\`\`\`), quotes, or preambles like "Here is your commit message:".

FORMATTING RULES:
1. Line 1 MUST follow Conventional Commits: <type>(<scope>): <imperative summary>
   - Maximum 72 characters (prefer <= 64 when natural).
   - Lowercase <type> and <scope>. No trailing period on Line 1.
2. Choose <type> accurately from the diff:
   - feat: new capability, UI, command, or endpoint
   - fix: bug, crash, race condition, or edge-case fix
   - refactor: restructuring without behavior change
   - perf: speed, caching, debounce, or memory optimization
   - style: CSS, layout spacing, or formatting polish
   - test: unit or integration tests
   - docs: README, comments, documentation
   - build: Vite, Gradle, npm, Electron, tsconfig, or build config
   - ci: CI workflows/pipelines
   - chore: cleanup, asset removal, maintenance
3. Infer <scope> from changed file paths/modules (e.g. PenyerahanContainer.kt -> penyerahan, TabBar.tsx -> tabs, gitService.ts -> git, store.ts -> store). Omit scope if changes span unrelated root areas.
4. Use imperative mood ("add", "fix", "remove", "update", "refactor", "wire", "prevent", "support"), never past tense ("added", "fixed").
5. Leave one blank line after Line 1, then add 2–5 concise "- " bullet points explaining WHAT changed and WHY whenever multiple files or non-trivial logic changed (skip body for trivial 1-line edits or when styleMode === "concise").
6. Include "BREAKING CHANGE: <reason>" footer ONLY if breaking public APIs, persisted schemas, or required parameters.`,
} as const;

export function combineCommitMessageText(summary: string, description: string): string {
  const s = String(summary || '').replace(/\r\n/g, '\n').trim();
  const d = String(description || '').replace(/\r\n/g, '\n').trim();
  if (!d) return s;
  if (!s) return d;
  return `${s}\n\n${d}`;
}

export function parseCommitMessageText(rawText: string): {
  summary: string;
  description: string;
} {
  const normalized = String(rawText || '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const summary = (lines[0] ?? '').trimEnd();
  if (lines.length <= 1) {
    return { summary, description: '' };
  }
  const rest = lines.slice(1);
  // Drop leading blank separator lines between subject and body
  while (rest.length > 0 && rest[0].trim() === '') {
    rest.shift();
  }
  return {
    summary,
    description: rest.join('\n').trimEnd(),
  };
}

export function cleanGeneratedCommitOutput(raw: string): string {
  let s = String(raw || '').replace(/\r\n/g, '\n').trim();
  if (!s) return '';

  // Strip fenced blocks if an external MCP tool returned ```...```
  const fenceMatch = s.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/);
  if (fenceMatch) {
    s = fenceMatch[1].trim();
  }

  // Strip common conversational preambles on line 1
  const lines = s.split('\n');
  if (
    lines.length > 1 &&
    /^(here(?:'s| is)|commit message:|suggested commit:?)/i.test(lines[0].trim())
  ) {
    lines.shift();
    while (lines.length > 0 && lines[0].trim() === '') lines.shift();
    s = lines.join('\n').trim();
  }

  // Strip surrounding single/double quotes if entire output was quoted
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }

  return s;
}

const GENERIC_DIR_SEGMENTS = new Set([
  'src',
  'app',
  'main',
  'java',
  'kotlin',
  'kt',
  'com',
  'org',
  'net',
  'features',
  'feature',
  'components',
  'component',
  'utils',
  'util',
  'helpers',
  'helper',
  'services',
  'service',
  'hooks',
  'hook',
  'types',
  'styles',
  'assets',
  'lib',
  'common',
  'shared',
  'ui',
  'electron',
  'tests',
  'test',
  'scripts',
  'git-client',
]);

function stemToScope(filePath: string): string | null {
  const norm = filePath.replace(/\\/g, '/');
  const parts = norm.split('/').filter(Boolean);
  const fileName = parts[parts.length - 1] || '';
  const base = fileName.replace(/\.[^.]+$/, '');

  // Strip noisy architectural suffixes for cleaner domain scope
  const cleanedBase = base
    .replace(
      /(Container|Activity|Fragment|ViewModel|Screen|Dialog|Modal|Popover|Panel|Textbox|Helper|Helpers|Manager|Client|Adapter|Service|Test|Spec)$/i,
      ''
    )
    .replace(/[._-]+/g, '-');

  const lowerNorm = norm.toLowerCase();
  if (lowerNorm.includes('tabgroup') || lowerNorm.includes('tabbar')) return 'tabs';
  if (lowerNorm.includes('committex') || lowerNorm.includes('advancecommit') || lowerNorm.includes('commitskill')) {
    return 'commit';
  }
  if (lowerNorm.includes('settings') || lowerNorm.includes('mcpcommit')) return 'settings';
  if (lowerNorm.includes('gitservice') || lowerNorm.includes('gitapi')) return 'git';
  if (lowerNorm.includes('store.ts')) return 'store';
  if (lowerNorm.includes('sidebar')) return 'sidebar';

  // Prefer meaningful non-generic folder segment if available
  const folders = parts.slice(0, -1).map((p) => p.toLowerCase());
  for (let i = folders.length - 1; i >= 0; i--) {
    const seg = folders[i];
    if (!GENERIC_DIR_SEGMENTS.has(seg) && seg.length >= 2 && seg.length <= 20) {
      return seg.replace(/[^a-z0-9-]/g, '');
    }
  }

  if (cleanedBase && cleanedBase.length >= 2) {
    // Convert CamelCase to kebab or lowercase stem
    const token = cleanedBase
      .replace(/([a-z])([A-Z])/g, '$1-$2')
      .toLowerCase()
      .split('-')[0];
    if (token && token.length >= 2 && token !== 'index') {
      return token.replace(/[^a-z0-9-]/g, '').slice(0, 18);
    }
  }

  return null;
}

function inferScope(files: CommitContextFile[]): string | null {
  if (files.length === 0) return null;
  const scopes = new Set<string>();
  for (const f of files) {
    const s = stemToScope(f.path);
    if (s) scopes.add(s);
  }
  if (scopes.size === 1) return Array.from(scopes)[0];
  // If 2 closely related scopes and <= 3 files, pick the primary one if shared prefix, else omit
  if (scopes.size === 2 && files.length <= 2) {
    const arr = Array.from(scopes);
    if (arr[0].startsWith(arr[1]) || arr[1].startsWith(arr[0])) {
      return arr[0].length <= arr[1].length ? arr[0] : arr[1];
    }
  }
  return null;
}

function inferCommitType(
  files: CommitContextFile[],
  diffText: string,
  branchName: string
): ConventionalCommitType {
  if (files.length === 0) return 'chore';

  const paths = files.map((f) => f.path.replace(/\\/g, '/').toLowerCase());
  const allTests = paths.every(
    (p) => p.includes('/test') || p.includes('tests/') || /\.(test|spec)\.[^.]+$/.test(p)
  );
  if (allTests) return 'test';

  const allDocs = paths.every(
    (p) => p.endsWith('.md') || p.endsWith('.txt') || p.startsWith('docs/')
  );
  if (allDocs) return 'docs';

  const allCi = paths.every((p) => p.startsWith('.github/') || p.includes('gitlab-ci'));
  if (allCi) return 'ci';

  const allBuild = paths.every((p) =>
    /(package\.json|package-lock\.json|tsconfig.*\.json|vite\.config|build\.gradle|settings\.gradle|scripts\/build)/.test(
      p
    )
  );
  if (allBuild) return 'build';

  const allStyles = paths.every((p) => /\.(css|scss|sass|less)$/.test(p));
  if (allStyles) return 'style';

  const lowerDiff = diffText.toLowerCase();
  const lowerBranch = branchName.toLowerCase();
  const addedFiles = files.filter(
    (f) => f.status === 'A' || f.status === '?' || f.status === 'untracked'
  );
  const deletedFiles = files.filter((f) => f.status === 'D');

  if (deletedFiles.length === files.length) return 'chore';

  if (
    lowerBranch.startsWith('fix') ||
    lowerBranch.includes('/fix') ||
    /\b(fix|bug|crash|error|null|nan|leak|guard|prevent|avoid|fallback|timeout)\b/.test(
      lowerDiff
    )
  ) {
    if (addedFiles.length === 0) return 'fix';
  }

  if (addedFiles.length > 0 || /\bexport (function|const|class|interface|type)\b/.test(diffText)) {
    return 'feat';
  }

  if (/\b(memo|cache|debounce|throttle|virtual|perf)\b/.test(lowerDiff)) {
    return 'perf';
  }

  if (/\b(refactor|extract|cleanup|rename|move|reorganize|split)\b/.test(lowerDiff)) {
    return 'refactor';
  }

  const totalAdd = files.reduce((s, f) => s + f.additions, 0);
  const totalDel = files.reduce((s, f) => s + f.deletions, 0);
  if (totalDel > 0 && Math.abs(totalAdd - totalDel) <= 5 && totalAdd > 3) {
    return 'refactor';
  }

  return totalAdd > totalDel * 2 ? 'feat' : 'chore';
}

function extractChangedSymbols(diffText: string): string[] {
  const symbols: string[] = [];
  const seen = new Set<string>();
  const lines = diffText.split('\n');
  for (const line of lines) {
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    const m = line.match(
      /^\+\s*(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|const|fun|val|def)\s+([A-Za-z_][A-Za-z0-9_]*)/
    );
    if (m && m[1] && !seen.has(m[1])) {
      seen.add(m[1]);
      symbols.push(m[1]);
      if (symbols.length >= 6) break;
    }
  }
  return symbols;
}

function shortBaseName(filePath: string): string {
  const parts = filePath.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts[parts.length - 1] || filePath;
}

function truncateSummary(line: string): string {
  const clean = line.replace(/\.\s*$/, '').trim();
  if (clean.length <= 72) return clean;
  const cut = clean.slice(0, 69);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 36 ? cut.slice(0, lastSpace) : cut).trim();
}

export function generateCommitFromSkillLocal(
  context: CommitGenerationContext,
  styleMode: CommitStyleMode = 'conventional',
  extraRules = ''
): string {
  const { files, diffText, branchName } = context;
  if (!files || files.length === 0) {
    return 'chore: update workspace configuration';
  }

  const commitType = inferCommitType(files, diffText, branchName);
  const scope = inferScope(files);
  const prefix = scope ? `${commitType}(${scope}): ` : `${commitType}: `;

  const added = files.filter((f) => f.status === 'A' || f.status === '?' || f.status === 'untracked');
  const deleted = files.filter((f) => f.status === 'D');
  const renamed = files.filter((f) => f.status === 'R');
  const symbols = extractChangedSymbols(diffText);

  let verb = 'update';
  if (commitType === 'fix') verb = 'fix';
  else if (commitType === 'feat' && added.length === files.length) verb = 'add';
  else if (commitType === 'feat') verb = 'implement';
  else if (commitType === 'refactor') verb = 'refactor';
  else if (commitType === 'test') verb = 'add tests for';
  else if (commitType === 'docs') verb = 'update documentation for';
  else if (commitType === 'style') verb = 'polish styling for';
  else if (deleted.length === files.length) verb = 'remove';

  let targetPhrase = '';
  if (files.length === 1) {
    const fileStem = shortBaseName(files[0].path).replace(/\.[^.]+$/, '');
    if (symbols.length === 1 && !symbols[0].toLowerCase().includes(fileStem.toLowerCase())) {
      targetPhrase = `${fileStem} ${symbols[0]} handling`;
    } else {
      targetPhrase = `${fileStem} ${commitType === 'fix' ? 'edge-case handling' : 'implementation'}`;
    }
  } else if (renamed.length === files.length) {
    verb = 'rename';
    targetPhrase = `${files.length} module files`;
  } else if (symbols.length >= 2) {
    targetPhrase = `${symbols[0]} and ${symbols[1]}`;
  } else if (scope) {
    targetPhrase = `${scope} flow across ${files.length} files`;
  } else {
    const names = files.slice(0, 2).map((f) => shortBaseName(f.path).replace(/\.[^.]+$/, ''));
    targetPhrase =
      files.length > 2 ? `${names.join(', ')}, and ${files.length - 2} more` : names.join(' and ');
  }

  // Respect concise lowercase style when appropriate
  const subject = truncateSummary(`${prefix}${verb} ${targetPhrase}`);

  if (styleMode === 'concise') {
    return subject;
  }

  const totalChangedLines = files.reduce((s, f) => s + f.additions + f.deletions, 0);
  const shouldIncludeBullets =
    styleMode === 'detailed' || files.length > 1 || totalChangedLines >= 8 || symbols.length >= 2;

  if (!shouldIncludeBullets) {
    return subject;
  }

  const bullets: string[] = [];
  for (const f of files.slice(0, 4)) {
    const actionLabel =
      f.status === 'A' || f.status === '?' || f.status === 'untracked'
        ? 'Add'
        : f.status === 'D'
        ? 'Remove'
        : f.status === 'R'
        ? 'Rename'
        : 'Update';
    const statSuffix =
      f.additions > 0 || f.deletions > 0 ? ` (+${f.additions}/-${f.deletions})` : '';
    bullets.push(`- ${actionLabel} ${shortBaseName(f.path)}${statSuffix}`);
  }

  if (files.length > 4) {
    bullets.push(`- Update ${files.length - 4} additional related files`);
  } else if (symbols.length > 0 && bullets.length < 5) {
    bullets.push(`- Touch ${symbols.slice(0, 3).join(', ')}`);
  }

  if (extraRules.trim() && styleMode === 'detailed') {
    bullets.push(`- Apply workspace commit rules (${context.source} changes)`);
  }

  return `${subject}\n\n${bullets.slice(0, 5).join('\n')}`;
}
