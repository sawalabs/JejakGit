import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  combineCommitMessageText,
  parseCommitMessageText,
  type CommitStyleMode,
} from '../../../skills/commitSkill';
import type { CommitOptions } from '../../../services/platformAdapter';

const CC_TYPES = [
  'none',
  'feat',
  'fix',
  'refactor',
  'chore',
  'docs',
  'test',
  'perf',
  'style',
  'ci',
  'build',
] as const;

interface CoAuthorEntry {
  id: string;
  name: string;
  email: string;
}

interface AdvanceCommitModalProps {
  isOpen: boolean;
  repoName: string;
  branchName: string;
  stagedCount: number;
  hasAnyWorkingChanges: boolean;
  lastCommitTitle?: string;
  lastCommitBody?: string;
  isAheadZeroAndHasRemote: boolean;
  summary: string;
  description: string;
  amendChecked: boolean;
  defaultSignoff: boolean;
  defaultGpgSign: boolean;
  onSummaryChange: (val: string) => void;
  onDescriptionChange: (val: string) => void;
  onAmendChange: (checked: boolean) => void;
  onGenerateAi: (styleMode: CommitStyleMode) => Promise<void>;
  onClose: () => void;
  onSubmitCommit: (
    summary: string,
    description: string,
    options: CommitOptions,
    alsoPush: boolean
  ) => Promise<void>;
}

function parseLeadingConventional(line1: string): {
  type: string;
  scope: string;
  breaking: boolean;
  rest: string;
} {
  const m = line1.match(/^([a-z]+)(?:\(([^)]*)\))?(!)?:\s*(.*)$/);
  if (!m) return { type: 'none', scope: '', breaking: false, rest: line1 };
  const candidateType = m[1];
  if (!CC_TYPES.includes(candidateType as (typeof CC_TYPES)[number])) {
    return { type: 'none', scope: '', breaking: false, rest: line1 };
  }
  return {
    type: candidateType,
    scope: m[2] || '',
    breaking: Boolean(m[3]),
    rest: m[4] || '',
  };
}

export const AdvanceCommitModal: React.FC<AdvanceCommitModalProps> = ({
  isOpen,
  repoName,
  branchName,
  stagedCount,
  hasAnyWorkingChanges,
  lastCommitTitle = '',
  lastCommitBody = '',
  isAheadZeroAndHasRemote,
  summary,
  description,
  amendChecked,
  defaultSignoff,
  defaultGpgSign,
  onSummaryChange,
  onDescriptionChange,
  onAmendChange,
  onGenerateAi,
  onClose,
  onSubmitCommit,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [rawText, setRawText] = useState('');
  const [ccType, setCcType] = useState<string>('none');
  const [ccScope, setCcScope] = useState<string>('');
  const [ccBreaking, setCcBreaking] = useState<boolean>(false);

  const [signoff, setSignoff] = useState(defaultSignoff);
  const [gpgSign, setGpgSign] = useState(defaultGpgSign);
  const [noVerify, setNoVerify] = useState(false);
  const [allowEmpty, setAllowEmpty] = useState(false);

  const [authorOpen, setAuthorOpen] = useState(false);
  const [authorName, setAuthorName] = useState('');
  const [authorEmail, setAuthorEmail] = useState('');
  const [coAuthors, setCoAuthors] = useState<CoAuthorEntry[]>([]);

  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Hydrate when opening
  useEffect(() => {
    if (!isOpen) return;
    const combined = combineCommitMessageText(summary, description);
    setRawText(combined);
    const parsedLine = parseLeadingConventional(combined.split('\n')[0] || '');
    setCcType(parsedLine.type);
    setCcScope(parsedLine.scope);
    setCcBreaking(parsedLine.breaking);
    setSignoff(defaultSignoff);
    setGpgSign(defaultGpgSign);
    setNoVerify(false);
    setAllowEmpty(false);
    setError(null);
    setTimeout(() => textareaRef.current?.focus(), 20);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Keep synced if AI updates summary/description while open
  useEffect(() => {
    if (!isOpen) return;
    const parsed = parseCommitMessageText(rawText);
    if (parsed.summary !== summary || parsed.description !== description) {
      const next = combineCommitMessageText(summary, description);
      setRawText(next);
      const parsedLine = parseLeadingConventional(next.split('\n')[0] || '');
      setCcType(parsedLine.type);
      setCcScope(parsedLine.scope);
      setCcBreaking(parsedLine.breaking);
    }
  }, [isOpen, summary, description, rawText]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, busy, onClose]);

  if (!isOpen) return null;

  const syncDraft = (nextRaw: string) => {
    setRawText(nextRaw);
    const p = parseCommitMessageText(nextRaw);
    onSummaryChange(p.summary);
    onDescriptionChange(p.description);
    const leading = parseLeadingConventional(nextRaw.split('\n')[0] || '');
    setCcType(leading.type);
    setCcScope(leading.scope);
    setCcBreaking(leading.breaking);
  };

  const applyConventionalBuilder = (nextType: string, nextScope: string, nextBreaking: boolean) => {
    setCcType(nextType);
    setCcScope(nextScope);
    setCcBreaking(nextBreaking);
    const lines = rawText.replace(/\r\n/g, '\n').split('\n');
    const parsed = parseLeadingConventional(lines[0] || '');
    if (nextType === 'none') {
      lines[0] = parsed.rest;
    } else {
      const cleanScope = nextScope.replace(/\s+/g, '-').trim();
      const scopePart = cleanScope ? `(${cleanScope})` : '';
      const bang = nextBreaking ? '!' : '';
      lines[0] = `${nextType}${scopePart}${bang}: ${parsed.rest}`;
    }
    const nextRaw = lines.join('\n');
    setRawText(nextRaw);
    const p = parseCommitMessageText(nextRaw);
    onSummaryChange(p.summary);
    onDescriptionChange(p.description);
  };

  const firstLine = rawText.split('\n')[0] || '';
  const subjLen = firstLine.length;
  const subjColor = subjLen > 72 ? '#EF4444' : subjLen > 50 ? '#F59E0B' : '#94A3B8';
  const canSubmit =
    firstLine.trim().length > 0 &&
    (stagedCount > 0 || amendChecked || allowEmpty) &&
    !busy;

  const handleSubmit = async (alsoPush: boolean) => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const parsed = parseCommitMessageText(rawText);
      const validCoAuthors = coAuthors
        .filter((c) => c.name.trim() && c.email.trim())
        .map((c) => `Co-authored-by: ${c.name.trim()} <${c.email.trim()}>`);
      const finalDescription = [parsed.description.trim(), validCoAuthors.join('\n')]
        .filter(Boolean)
        .join('\n\n');

      const authorOverride =
        authorName.trim() && authorEmail.trim()
          ? `${authorName.trim()} <${authorEmail.trim()}>`
          : undefined;

      await onSubmitCommit(
        parsed.summary.trim(),
        finalDescription,
        {
          amend: amendChecked,
          signoff,
          gpgSign,
          noVerify,
          allowEmpty,
          authorOverride,
        },
        alsoPush
      );

      onSummaryChange('');
      onDescriptionChange('');
      onAmendChange(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Commit failed');
    } finally {
      setBusy(false);
    }
  };

  const handleAiClick = async () => {
    if (aiBusy || !hasAnyWorkingChanges) return;
    setAiBusy(true);
    setError(null);
    try {
      await onGenerateAi('conventional');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI generation failed');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="kl-modal-backdrop" onClick={() => !busy && onClose()}>
      <div
        className="kl-modal kl-adv-commit-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Advance Commit"
      >
        <div className="kl-modal-hdr">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <GitCommitHorizontal size={16} color="var(--accent-text)" />
            <span>Advance Commit</span>
            <span className="kl-adv-repo-pill">
              <GitBranch size={11} />
              <span>
                {repoName} • {branchName}
              </span>
            </span>
            <span className="kl-counter-pill tabular-nums">{stagedCount} staged</span>
          </div>
          <button type="button" className="kl-icon-btn" onClick={() => !busy && onClose()}>
            <X size={15} />
          </button>
        </div>

        <div className="kl-adv-body">
          {/* Conventional Commit Builder Bar */}
          <div className="kl-adv-cc-bar">
            <label className="kl-adv-cc-field">
              <span>Type</span>
              <select
                className="kl-chip-select"
                value={ccType}
                onChange={(e) => applyConventionalBuilder(e.target.value, ccScope, ccBreaking)}
              >
                {CC_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t === 'none' ? 'Plain (none)' : t}
                  </option>
                ))}
              </select>
            </label>

            <label className="kl-adv-cc-field" style={{ flex: 1 }}>
              <span>Scope</span>
              <input
                type="text"
                className="kl-input"
                style={{ height: 26, fontSize: 12 }}
                placeholder="e.g. penyerahan, auth, api"
                value={ccScope}
                disabled={ccType === 'none'}
                onChange={(e) => applyConventionalBuilder(ccType, e.target.value, ccBreaking)}
              />
            </label>

            <button
              type="button"
              className={`kl-chip-btn${ccBreaking ? ' active' : ''}`}
              disabled={ccType === 'none'}
              onClick={() => applyConventionalBuilder(ccType, ccScope, !ccBreaking)}
              title="Toggle breaking change (!)"
            >
              <span>Breaking !</span>
            </button>
          </div>

          {/* Full Commit Message Editor */}
          <div className="kl-adv-editor-box">
            <div className="kl-adv-editor-hdr">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="kl-adv-section-label">COMMIT MESSAGE</span>
                <span
                  className="tabular-nums"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    color: subjColor,
                  }}
                >
                  Subject: {subjLen}/72 {subjLen > 72 ? '(over 72)' : subjLen > 50 ? '(>50)' : ''}
                </span>
              </div>
              <button
                type="button"
                className="kl-commit-ai-btn"
                style={{ borderRadius: 5 }}
                disabled={aiBusy || !hasAnyWorkingChanges}
                onClick={() => void handleAiClick()}
                title="Generate commit message using AI Skill"
              >
                {aiBusy ? (
                  <Loader2 size={11} className="kl-spin" color="var(--accent-text)" />
                ) : (
                  <Sparkles size={11} color="var(--accent-text)" />
                )}
                <span>Auto-Generate with AI</span>
              </button>
            </div>
            <textarea
              ref={textareaRef}
              rows={6}
              className="kl-adv-textarea"
              placeholder="feat(scope): imperative summary&#10;&#10;- Explain what changed and why"
              value={rawText}
              onChange={(e) => syncDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleSubmit(false);
                }
              }}
            />
          </div>

          {/* Git Commit Options Grid */}
          <div className="kl-adv-options-grid">
            <div className="kl-adv-opt-row">
              <div className="kl-adv-opt-info">
                <div className="kl-adv-opt-title">
                  <span>Amend previous commit</span>
                  <code>--amend</code>
                  {amendChecked && isAheadZeroAndHasRemote && (
                    <span className="kl-adv-warn-badge">
                      <AlertTriangle size={11} /> Rewrites pushed history
                    </span>
                  )}
                </div>
                {lastCommitTitle && (
                  <button
                    type="button"
                    className="kl-show-all"
                    style={{ padding: 0, textAlign: 'left', marginTop: 2 }}
                    onClick={() =>
                      syncDraft(combineCommitMessageText(lastCommitTitle, lastCommitBody))
                    }
                  >
                    Load HEAD message
                  </button>
                )}
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={amendChecked}
                className={`kl-switch${amendChecked ? ' on' : ''}`}
                onClick={() => onAmendChange(!amendChecked)}
              >
                <span className="kl-switch-thumb" />
              </button>
            </div>

            <div className="kl-adv-opt-row">
              <div className="kl-adv-opt-info">
                <div className="kl-adv-opt-title">
                  <span>Add Signed-off-by trailer</span>
                  <code>-s</code>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={signoff}
                className={`kl-switch${signoff ? ' on' : ''}`}
                onClick={() => setSignoff((v) => !v)}
              >
                <span className="kl-switch-thumb" />
              </button>
            </div>

            <div className="kl-adv-opt-row">
              <div className="kl-adv-opt-info">
                <div className="kl-adv-opt-title">
                  <span>GPG / SSH Sign commit</span>
                  <code>-S</code>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={gpgSign}
                className={`kl-switch${gpgSign ? ' on' : ''}`}
                onClick={() => setGpgSign((v) => !v)}
              >
                <span className="kl-switch-thumb" />
              </button>
            </div>

            <div className="kl-adv-opt-row">
              <div className="kl-adv-opt-info">
                <div className="kl-adv-opt-title">
                  <span>Bypass Git hooks</span>
                  <code>--no-verify</code>
                  {noVerify && <span className="kl-adv-warn-badge">Skips hooks</span>}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={noVerify}
                className={`kl-switch${noVerify ? ' on' : ''}`}
                onClick={() => setNoVerify((v) => !v)}
              >
                <span className="kl-switch-thumb" />
              </button>
            </div>

            <div className="kl-adv-opt-row">
              <div className="kl-adv-opt-info">
                <div className="kl-adv-opt-title">
                  <span>Allow empty commit</span>
                  <code>--allow-empty</code>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={allowEmpty}
                className={`kl-switch${allowEmpty ? ' on' : ''}`}
                onClick={() => setAllowEmpty((v) => !v)}
              >
                <span className="kl-switch-thumb" />
              </button>
            </div>
          </div>

          {/* Collapsible Author & Co-Authors */}
          <div className="kl-adv-coauthor-box">
            <button
              type="button"
              className="kl-adv-coauthor-toggle"
              onClick={() => setAuthorOpen((v) => !v)}
            >
              {authorOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <UserPlus size={13} color="var(--accent-text)" />
              <span>Author &amp; Co-Authors</span>
              {coAuthors.length > 0 && (
                <span className="kl-counter-pill">{coAuthors.length}</span>
              )}
            </button>

            {authorOpen && (
              <div className="kl-adv-coauthor-body">
                <div className="kl-adv-author-grid">
                  <input
                    type="text"
                    className="kl-input"
                    style={{ height: 28, fontSize: 12 }}
                    placeholder="Override Author Name (optional)"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                  />
                  <input
                    type="email"
                    className="kl-input"
                    style={{ height: 28, fontSize: 12 }}
                    placeholder="Override Author Email"
                    value={authorEmail}
                    onChange={(e) => setAuthorEmail(e.target.value)}
                  />
                </div>

                {coAuthors.map((ca) => (
                  <div key={ca.id} className="kl-adv-coauthor-row">
                    <input
                      type="text"
                      className="kl-input"
                      style={{ height: 28, fontSize: 12 }}
                      placeholder="Co-author Name"
                      value={ca.name}
                      onChange={(e) =>
                        setCoAuthors((prev) =>
                          prev.map((x) => (x.id === ca.id ? { ...x, name: e.target.value } : x))
                        )
                      }
                    />
                    <input
                      type="email"
                      className="kl-input"
                      style={{ height: 28, fontSize: 12 }}
                      placeholder="co-author@example.com"
                      value={ca.email}
                      onChange={(e) =>
                        setCoAuthors((prev) =>
                          prev.map((x) => (x.id === ca.id ? { ...x, email: e.target.value } : x))
                        )
                      }
                    />
                    <button
                      type="button"
                      className="kl-icon-btn"
                      onClick={() =>
                        setCoAuthors((prev) => prev.filter((x) => x.id !== ca.id))
                      }
                      title="Remove co-author"
                    >
                      <Trash2 size={13} color="#F87171" />
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  className="kl-btn-secondary"
                  style={{ alignSelf: 'flex-start', padding: '4px 9px', fontSize: 11.5 }}
                  onClick={() =>
                    setCoAuthors((prev) => [
                      ...prev,
                      { id: `${Date.now()}-${Math.random()}`, name: '', email: '' },
                    ])
                  }
                >
                  <Plus size={12} />
                  <span>Add Co-Author</span>
                </button>
              </div>
            )}
          </div>

          {error && <div className="kl-error-banner">{error}</div>}
        </div>

        <div className="kl-adv-footer">
          <span style={{ fontSize: 11.5, color: '#94A3B8' }}>
            Staged: <strong style={{ color: '#E2E8F0' }}>{stagedCount}</strong> file
            {stagedCount === 1 ? '' : 's'}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="kl-btn-secondary"
              disabled={busy}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              className="kl-btn-secondary"
              disabled={!canSubmit}
              onClick={() => void handleSubmit(true)}
            >
              Commit &amp; Push
            </button>
            <button
              type="button"
              className="kl-btn-primary"
              style={{ background: '#16A34A' }}
              disabled={!canSubmit}
              onClick={() => void handleSubmit(false)}
            >
              {busy && <Loader2 size={12} className="kl-spin" />}
              <span>{amendChecked ? 'Amend Commit' : 'Commit'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
