import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, Loader2, Sparkles, UserCheck } from 'lucide-react';
import {
  combineCommitMessageText,
  parseCommitMessageText,
  type CommitStyleMode,
} from '../../../skills/commitSkill';
import { Button } from '../../../components/ui';
import type { CommitPrefixRule } from '../../../services/platformAdapter';
import type { GitIdentityProfile } from '../types';
import { PopoverPortal } from './PopoverPortal';

interface CommitTextboxProps {
  stagedCount: number;
  hasAnyWorkingChanges: boolean;
  lastCommitTitle?: string;
  lastCommitBody?: string;
  isAheadZeroAndHasRemote: boolean;
  summary?: string;
  description?: string;
  onSummaryChange?: (val: string) => void;
  onDescriptionChange?: (val: string) => void;
  amendChecked: boolean;
  onAmendChange: (checked: boolean) => void;
  commitPrefixRule?: CommitPrefixRule | null;
  defaultStyleMode?: CommitStyleMode;
  aiSourceBadge?: string | null;
  identityStatus?: {
    effectiveName: string | null;
    effectiveEmail: string | null;
    assignedProfile: GitIdentityProfile | null;
    isMismatch: boolean;
  };
  onSwitchLocalIdentity?: (profile: GitIdentityProfile) => Promise<void>;
  onGenerateAi: (styleMode: CommitStyleMode) => Promise<void>;
  onOpenAdvanceCommit: () => void;
  onCommit: (
    summary: string,
    description: string,
    amend: boolean,
    alsoPush: boolean
  ) => Promise<void>;
}

const STYLE_OPTIONS: Array<{ id: CommitStyleMode; label: string; hint: string }> = [
  { id: 'conventional', label: 'Conventional (Default)', hint: 'Subject + concise bullets' },
  { id: 'concise', label: 'Concise 1-line', hint: 'Subject line only' },
  { id: 'detailed', label: 'Detailed bullets', hint: 'Subject + full breakdown' },
];

export const CommitTextbox: React.FC<CommitTextboxProps> = ({
  stagedCount,
  hasAnyWorkingChanges,
  lastCommitTitle = '',
  lastCommitBody = '',
  isAheadZeroAndHasRemote,
  summary: controlledSummary,
  description: controlledDescription,
  onSummaryChange,
  onDescriptionChange,
  amendChecked,
  onAmendChange,
  commitPrefixRule,
  defaultStyleMode = 'conventional',
  aiSourceBadge,
  identityStatus,
  onSwitchLocalIdentity,
  onGenerateAi,
  onOpenAdvanceCommit,
  onCommit,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const aiAnchorRef = useRef<HTMLDivElement | null>(null);
  const commitSplitRef = useRef<HTMLDivElement | null>(null);

  const [localSummary, setLocalSummary] = useState('');
  const [localDescription, setLocalDescription] = useState('');
  const summary = controlledSummary !== undefined ? controlledSummary : localSummary;
  const description =
    controlledDescription !== undefined ? controlledDescription : localDescription;

  const [rawText, setRawText] = useState(() =>
    combineCommitMessageText(summary, description)
  );
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [styleMode, setStyleMode] = useState<CommitStyleMode>(defaultStyleMode);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [commitMenuOpen, setCommitMenuOpen] = useState(false);

  useEffect(() => {
    setStyleMode(defaultStyleMode);
  }, [defaultStyleMode]);

  // Keep rawText synced when external callers (AI generate, Advance Commit, tab switch) update summary/description
  useEffect(() => {
    const parsed = parseCommitMessageText(rawText);
    if (parsed.summary !== summary || parsed.description !== description) {
      setRawText(combineCommitMessageText(summary, description));
    }
  }, [summary, description, rawText]);

  // Auto-grow multiline textarea smoothly (76px..180px)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextH = Math.min(180, Math.max(76, el.scrollHeight));
    el.style.height = `${nextH}px`;
  }, [rawText]);

  const setParsedMessage = (nextRaw: string) => {
    setRawText(nextRaw);
    const parsed = parseCommitMessageText(nextRaw);
    if (onSummaryChange) onSummaryChange(parsed.summary);
    else setLocalSummary(parsed.summary);
    if (onDescriptionChange) onDescriptionChange(parsed.description);
    else setLocalDescription(parsed.description);
  };

  const handleToggleAmend = () => {
    const next = !amendChecked;
    onAmendChange(next);
    if (next && !rawText.trim() && lastCommitTitle) {
      setParsedMessage(combineCommitMessageText(lastCommitTitle, lastCommitBody));
    }
  };

  const subjectLine = rawText.split('\n')[0] ?? '';
  const len = subjectLine.length;
  const counterColor = len > 72 ? '#EF4444' : len > 50 ? '#F59E0B' : '#64748B';

  const prefixCheck = React.useMemo(() => {
    if (!commitPrefixRule?.enabled) {
      return { active: false, matches: true, invalidRegex: false };
    }
    const pat = (commitPrefixRule.pattern || '').trim();
    if (!pat) {
      return { active: false, matches: true, invalidRegex: false };
    }
    try {
      const re = new RegExp(pat);
      const matches = summary.trim().length > 0 ? re.test(subjectLine) : false;
      return { active: true, matches, invalidRegex: false };
    } catch {
      return { active: true, matches: false, invalidRegex: true };
    }
  }, [commitPrefixRule, subjectLine, summary]);

  const prefixBlocked =
    Boolean(commitPrefixRule?.blockOnMismatch) && prefixCheck.active && !prefixCheck.matches;

  const canCommit =
    summary.trim().length > 0 && (stagedCount > 0 || amendChecked) && !busy && !prefixBlocked;

  const submit = async (alsoPush: boolean) => {
    if (!canCommit) return;
    setCommitMenuOpen(false);
    setBusy(true);
    try {
      await onCommit(summary.trim(), description, amendChecked, alsoPush);
      setRawText('');
      if (onSummaryChange) onSummaryChange('');
      else setLocalSummary('');
      if (onDescriptionChange) onDescriptionChange('');
      else setLocalDescription('');
      onAmendChange(false);
    } finally {
      setBusy(false);
    }
  };

  const triggerAi = async (modeOverride?: CommitStyleMode) => {
    if (aiBusy || !hasAnyWorkingChanges) return;
    setAiMenuOpen(false);
    setAiBusy(true);
    try {
      await onGenerateAi(modeOverride ?? styleMode);
      setTimeout(() => textareaRef.current?.focus(), 10);
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="kl-commit-textbox-shell">
      <div className="kl-commit-textarea-wrap">
        <textarea
          ref={textareaRef}
          className="kl-commit-textarea"
          placeholder="Write commit message (line 1: summary, blank line: details)..."
          value={rawText}
          onChange={(e) => setParsedMessage(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              void submit(false);
            } else if ((e.ctrlKey || e.altKey) && e.key.toLowerCase() === 'g') {
              e.preventDefault();
              void triggerAi();
            }
          }}
        />
        <span
          className="kl-commit-counter tabular-nums"
          style={{ color: counterColor }}
          title="Subject line character count (recommended <= 50, max 72)"
        >
          {len}/72
        </span>
      </div>

      {prefixCheck.active && !prefixCheck.matches && commitPrefixRule && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '5px 10px',
            borderTop: '1px solid var(--border-subtle)',
            background: 'var(--accent-warning-soft)',
            fontSize: 11.5,
            color: 'var(--accent-warning)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <AlertTriangle size={12} style={{ flexShrink: 0 }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {prefixCheck.invalidRegex
                ? 'Invalid prefix regex'
                : commitPrefixRule.blockOnMismatch
                ? 'Prefix required'
                : 'Prefix mismatch'}
            </span>
          </div>
          {commitPrefixRule.defaultPrefix && !prefixCheck.invalidRegex && (
            <Button
              size="xs"
              variant="secondary"
              className="whitespace-nowrap shrink-0"
              onClick={() => {
                const prefix = commitPrefixRule.defaultPrefix;
                setParsedMessage(`${prefix}${rawText}`);
                textareaRef.current?.focus();
              }}
            >
              + {commitPrefixRule.defaultPrefix.trim() || commitPrefixRule.defaultPrefix}
            </Button>
          )}
        </div>
      )}

      {identityStatus && (identityStatus.effectiveEmail || identityStatus.assignedProfile) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            padding: '4px 10px',
            borderTop: '1px solid rgba(255,255,255,0.05)',
            background: identityStatus.isMismatch
              ? 'rgba(245, 158, 11, 0.08)'
              : 'rgba(255, 255, 255, 0.015)',
            fontSize: 11,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
            {identityStatus.isMismatch ? (
              <AlertTriangle size={11} color="#F59E0B" style={{ flexShrink: 0 }} />
            ) : (
              <UserCheck size={11} color="var(--accent-text)" style={{ flexShrink: 0 }} />
            )}
            <span
              style={{
                color: identityStatus.isMismatch ? '#FCD34D' : 'var(--text-muted)',
                fontFamily: 'var(--font-mono)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={
                identityStatus.isMismatch && identityStatus.assignedProfile
                  ? `Repo uses ${identityStatus.effectiveEmail || 'unset'}, but Tab Group expects ${identityStatus.assignedProfile.gitUserEmail}`
                  : `Committing as ${identityStatus.effectiveName || ''} <${identityStatus.effectiveEmail || ''}>`
              }
            >
              {identityStatus.isMismatch && identityStatus.assignedProfile
                ? `Email mismatch (${identityStatus.effectiveEmail || 'unset'})`
                : identityStatus.effectiveEmail || identityStatus.effectiveName}
            </span>
          </div>
          {identityStatus.isMismatch &&
            identityStatus.assignedProfile &&
            onSwitchLocalIdentity && (
              <button
                type="button"
                className="kl-btn-secondary"
                style={{
                  padding: '1px 7px',
                  fontSize: 10.5,
                  color: '#FCD34D',
                  borderColor: 'rgba(245, 158, 11, 0.35)',
                  flexShrink: 0,
                }}
                onClick={() => void onSwitchLocalIdentity(identityStatus.assignedProfile!)}
              >
                Switch to {identityStatus.assignedProfile.name}
              </button>
            )}
        </div>
      )}

      {aiSourceBadge && rawText.trim().length > 0 && (
        <div className="kl-commit-ai-source">
          <Sparkles size={10} color="var(--accent-text)" />
          <span>{aiSourceBadge}</span>
        </div>
      )}

      <div className="kl-commit-action-strip">
        <div className="kl-commit-strip-left">
          <div ref={aiAnchorRef} className="kl-commit-ai-split">
            <button
              type="button"
              className="kl-commit-ai-btn"
              disabled={aiBusy || !hasAnyWorkingChanges}
              title={
                hasAnyWorkingChanges
                  ? 'Auto-generate commit message with AI Skill (Ctrl+G)'
                  : 'Modify or stage a file first to generate a commit message'
              }
              onClick={() => void triggerAi()}
            >
              {aiBusy ? (
                <Loader2 size={11} className="kl-spin" color="var(--accent-text)" />
              ) : (
                <Sparkles size={11} color="var(--accent-text)" />
              )}
              <span>AI</span>
            </button>
            <button
              type="button"
              className="kl-commit-ai-caret"
              disabled={aiBusy || !hasAnyWorkingChanges}
              title="Choose AI commit style"
              onClick={() => setAiMenuOpen((v) => !v)}
            >
              <ChevronDown size={10} />
            </button>
          </div>

          <button
            type="button"
            className={`kl-commit-amend-pill${amendChecked ? ' active' : ''}${
              amendChecked && isAheadZeroAndHasRemote ? ' warn' : ''
            }`}
            onClick={handleToggleAmend}
            title={
              amendChecked && isAheadZeroAndHasRemote
                ? 'Amend enabled (previous commit may already be pushed; amending rewrites history)'
                : 'Amend previous commit (--amend)'
            }
          >
            <span>Amend</span>
          </button>
        </div>

        <div className="kl-commit-strip-right">
          <button
            type="button"
            className="kl-commit-advance-link"
            onClick={onOpenAdvanceCommit}
            title="Open Advance Commit dialog (--signoff, --gpg-sign, --no-verify, co-authors)"
          >
            Advance Commit
          </button>

          <div
            ref={commitSplitRef}
            className={`kl-commit-split-btn${!canCommit ? ' disabled' : ''}`}
          >
            <button
              type="button"
              className="kl-commit-primary-btn"
              disabled={!canCommit}
              onClick={() => void submit(false)}
              title={
                !canCommit
                  ? 'Stage at least one file (or enable Amend)'
                  : 'Commit staged changes (Ctrl+Enter)'
              }
            >
              {busy && <Loader2 size={11} className="kl-spin" />}
              <span>
                {amendChecked
                  ? 'Amend'
                  : stagedCount > 0
                  ? `Commit (${stagedCount})`
                  : 'Commit'}
              </span>
            </button>
            <button
              type="button"
              className="kl-commit-primary-caret"
              disabled={!canCommit}
              title="More commit options"
              onClick={() => setCommitMenuOpen((v) => !v)}
            >
              <ChevronDown size={11} />
            </button>
          </div>
        </div>
      </div>

      {/* AI Style Selector Popover */}
      <PopoverPortal
        isOpen={aiMenuOpen}
        anchorEl={aiAnchorRef.current}
        onClose={() => setAiMenuOpen(false)}
        width={210}
      >
        <div className="kl-pop-body" style={{ padding: 4 }}>
          <div className="kl-pop-sec-hdr" style={{ padding: '4px 8px' }}>
            <span>AI COMMIT STYLE</span>
          </div>
          {STYLE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`kl-ctx-item${styleMode === opt.id ? ' active' : ''}`}
              onClick={() => {
                setStyleMode(opt.id);
                void triggerAi(opt.id);
              }}
            >
              <span className="kl-ctx-label" style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: 12, fontWeight: styleMode === opt.id ? 600 : 400 }}>
                  {opt.label}
                </span>
                <span style={{ fontSize: 10.5, color: '#64748B' }}>{opt.hint}</span>
              </span>
            </button>
          ))}
        </div>
      </PopoverPortal>

      {/* Commit & Push Caret Menu */}
      <PopoverPortal
        isOpen={commitMenuOpen}
        anchorEl={commitSplitRef.current}
        align="right"
        onClose={() => setCommitMenuOpen(false)}
        width={175}
      >
        <div className="kl-pop-body" style={{ padding: 4 }}>
          <button
            type="button"
            className="kl-ctx-item"
            onClick={() => void submit(true)}
          >
            <span className="kl-ctx-label">Commit &amp; Push</span>
          </button>
        </div>
      </PopoverPortal>
    </div>
  );
};
