import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  GitBranch,
  Tag,
  Terminal,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
} from 'lucide-react';
import type { CommitDetails, CommitItem } from '../types';
import { hashColor } from '../utils/buildFileTree';

interface CommitInfoPanelProps {
  commit: CommitItem;
  details: CommitDetails | null;
  loading: boolean;
  error: string | null;
  collapsed: boolean;
  height: number;
  onToggleCollapse: () => void;
  onJumpToParent: (parentSha: string) => void;
  onSelectBranch: (branchName: string) => void;
  onCopy: (text: string, label: string) => Promise<void> | void;
  onCreateBranchFromCommit: (commit: CommitItem) => void;
  onCheckoutCommit: (commit: CommitItem) => void;
}

function formatLocalDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function formatRelativeAge(iso: string, fallback: string): string {
  if (fallback) return fallback;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export const CommitInfoPanel: React.FC<CommitInfoPanelProps> = ({
  commit,
  details,
  loading,
  error,
  collapsed,
  height,
  onToggleCollapse,
  onJumpToParent,
  onSelectBranch,
  onCopy,
  onCreateBranchFromCommit,
  onCheckoutCommit,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showAllBranches, setShowAllBranches] = useState(false);

  const handleCopy = async (key: string, text: string, label: string) => {
    await onCopy(text, label);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((cur) => (cur === key ? null : cur));
    }, 1500);
  };

  // Merge known commit row data with fetched details ONLY when matching current commit.sha
  const activeDetails = details && details.sha === commit.sha ? details : null;

  const fullSha = activeDetails?.sha || commit.sha;
  const shortSha = activeDetails?.shortSha || commit.shortSha;
  const treeSha = activeDetails?.treeSha || '';
  const parents = activeDetails?.parents || commit.parents;

  const authorName = activeDetails?.author || commit.authorName;
  const authorEmail = activeDetails?.email || commit.authorEmail;
  const authoredAt = activeDetails?.authoredAt || commit.authoredAt;

  const committerName = activeDetails?.committer || commit.committerName;
  const committerEmail = activeDetails?.committerEmail || '';
  const committedAt = activeDetails?.committedAt || commit.committedAt;

  const sameAsAuthor =
    committerName === authorName &&
    (!committerEmail || committerEmail === authorEmail) &&
    (!committedAt || committedAt === authoredAt);

  const filesCount = (activeDetails?.files || commit.files).length;
  const totalAdd =
    activeDetails?.totalAdditions ??
    commit.files.reduce((s, f) => s + f.additions, 0);
  const totalDel =
    activeDetails?.totalDeletions ??
    commit.files.reduce((s, f) => s + f.deletions, 0);
  const totalLines = totalAdd + totalDel;
  const addPct = totalLines > 0 ? Math.round((totalAdd / totalLines) * 100) : 50;

  const branches =
    activeDetails?.containingBranches.length
      ? activeDetails.containingBranches
      : commit.refs.filter((r) => r.type !== 'tag').map((r) => r.name);

  const tags =
    activeDetails?.containingTags.length
      ? activeDetails.containingTags
      : commit.refs.filter((r) => r.type === 'tag').map((r) => r.name);

  const bodyText = activeDetails?.body ?? commit.body ?? '';
  const sig = activeDetails?.signatureStatus;
  const hasSigBadge = Boolean(sig && sig !== 'N');

  const visibleBranches = showAllBranches ? branches : branches.slice(0, 3);
  const hiddenBranchCount = Math.max(0, branches.length - visibleBranches.length);

  return (
    <section
      className="kl-commit-info-panel"
      style={{ height: collapsed ? 30 : height }}
      aria-label="Commit Info and Metadata"
    >
      {/* Sticky Mini Header (30px, #1A1D24) */}
      <div className="kl-ci-header" onClick={onToggleCollapse}>
        <div className="kl-ci-header-left">
          {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          <span>COMMIT INFO</span>
          {(totalAdd > 0 || totalDel > 0) && (
            <span className="kl-ci-stat-pill">
              <span style={{ color: '#22C55E' }}>+{totalAdd}</span>{' '}
              <span style={{ color: '#EF4444' }}>-{totalDel}</span>
            </span>
          )}
          {hasSigBadge && (
            <span
              className={`kl-ci-sig-badge ${
                sig === 'G' || sig === 'U' ? 'ok' : sig === 'B' ? 'bad' : 'warn'
              }`}
            >
              {sig === 'G' || sig === 'U' ? 'Signed' : sig === 'B' ? 'Bad Sig' : 'Sig Warn'}
            </span>
          )}
        </div>

        <button
          type="button"
          className="kl-icon-btn"
          style={{ width: 22, height: 22 }}
          title="Copy full SHA"
          onClick={(e) => {
            e.stopPropagation();
            void handleCopy('hdr-sha', fullSha, 'Full SHA copied');
          }}
        >
          {copiedKey === 'hdr-sha' ? (
            <Check size={12} color="#22C55E" />
          ) : (
            <Copy size={12} />
          )}
        </button>
      </div>

      {/* Collapsible Body */}
      {!collapsed && (
        <div className="kl-ci-scroll">
          {error && (
            <div className="kl-ci-error">
              <AlertTriangle size={13} color="#F59E0B" style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {loading && !activeDetails ? (
            <div className="kl-ci-skeleton-wrap" aria-busy="true">
              <div className="kl-skeleton-line" style={{ width: '88%' }} />
              <div className="kl-skeleton-line" style={{ width: '74%' }} />
              <div className="kl-skeleton-line" style={{ width: '62%' }} />
              <div className="kl-skeleton-line" style={{ width: '80%' }} />
            </div>
          ) : (
            <>
              {/* A. Identity & Hashes */}
              <div className="kl-ci-card">
                <div className="kl-ci-grid">
                  <div className="kl-ci-key">Commit</div>
                  <div className="kl-ci-val kl-ci-mono-row">
                    <span className="kl-ci-hash" title={fullSha}>
                      {fullSha}
                    </span>
                    <button
                      type="button"
                      className="kl-ci-copy-btn"
                      title="Copy full SHA"
                      onClick={() => handleCopy('commit', fullSha, 'Full SHA copied')}
                    >
                      {copiedKey === 'commit' ? (
                        <Check size={11} color="#22C55E" />
                      ) : (
                        <Copy size={11} />
                      )}
                    </button>
                  </div>

                  {treeSha && (
                    <>
                      <div className="kl-ci-key">Tree</div>
                      <div className="kl-ci-val kl-ci-mono-row">
                        <span className="kl-ci-hash" title={treeSha}>
                          {treeSha}
                        </span>
                        <button
                          type="button"
                          className="kl-ci-copy-btn"
                          title="Copy tree SHA"
                          onClick={() => handleCopy('tree', treeSha, 'Tree SHA copied')}
                        >
                          {copiedKey === 'tree' ? (
                            <Check size={11} color="#22C55E" />
                          ) : (
                            <Copy size={11} />
                          )}
                        </button>
                      </div>
                    </>
                  )}

                  <div className="kl-ci-key">
                    {parents.length > 1 ? 'Parents' : 'Parent'}
                  </div>
                  <div className="kl-ci-val">
                    {parents.length === 0 ? (
                      <span style={{ color: '#6B7280', fontStyle: 'italic' }}>
                        None — root commit
                      </span>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {parents.map((p, idx) => (
                          <button
                            key={p}
                            type="button"
                            className="kl-parent-link"
                            title={`Jump to parent ${p}`}
                            onClick={() => onJumpToParent(p)}
                          >
                            {parents.length > 1 ? `P${idx + 1}: ` : ''}
                            {p.slice(0, 7)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* B. User / Author & Committer */}
              <div className="kl-ci-card">
                <div className="kl-ci-grid">
                  <div className="kl-ci-key">Author</div>
                  <div className="kl-ci-val">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <span
                        className="kl-ci-avatar"
                        style={{ background: hashColor(authorName) }}
                      >
                        {commit.authorInitials}
                      </span>
                      <span style={{ fontWeight: 600, color: '#E6EDF3' }}>{authorName}</span>
                    </div>
                    {authorEmail && (
                      <button
                        type="button"
                        className="kl-ci-email-btn"
                        title="Click to copy author email"
                        onClick={() => handleCopy('email', authorEmail, 'Author email copied')}
                      >
                        <span>&lt;{authorEmail}&gt;</span>
                        {copiedKey === 'email' && <Check size={10} color="#22C55E" />}
                      </button>
                    )}
                    <div className="kl-ci-submeta">
                      {formatLocalDateTime(authoredAt)} ({formatRelativeAge(authoredAt, commit.relativeTime)})
                    </div>
                  </div>

                  <div className="kl-ci-key">Committer</div>
                  <div className="kl-ci-val">
                    {sameAsAuthor ? (
                      <span style={{ color: '#6B7280', fontSize: 11.5 }}>Same as author</span>
                    ) : (
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <span
                            className="kl-ci-avatar"
                            style={{ background: hashColor(committerName) }}
                          >
                            {commit.committerInitials}
                          </span>
                          <span style={{ fontWeight: 600, color: '#E6EDF3' }}>
                            {committerName}
                          </span>
                        </div>
                        {committerEmail && (
                          <div className="kl-ci-submeta" style={{ fontFamily: 'var(--font-mono)' }}>
                            &lt;{committerEmail}&gt;
                          </div>
                        )}
                        <div className="kl-ci-submeta">{formatLocalDateTime(committedAt)}</div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* C. Refs & Containment */}
              <div className="kl-ci-card">
                <div className="kl-ci-grid">
                  <div className="kl-ci-key">Branch</div>
                  <div className="kl-ci-val">
                    {branches.length === 0 ? (
                      <span style={{ color: '#6B7280' }}>—</span>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {visibleBranches.map((b) => (
                          <button
                            key={b}
                            type="button"
                            className="kl-ci-ref-pill branch"
                            title={`Jump / filter branch ${b}`}
                            onClick={() => onSelectBranch(b)}
                          >
                            <GitBranch size={10} />
                            <span>{b}</span>
                          </button>
                        ))}
                        {hiddenBranchCount > 0 && (
                          <button
                            type="button"
                            className="kl-ci-ref-pill more"
                            onClick={() => setShowAllBranches(true)}
                          >
                            +{hiddenBranchCount}
                          </button>
                        )}
                        {showAllBranches && branches.length > 3 && (
                          <button
                            type="button"
                            className="kl-ci-ref-pill more"
                            onClick={() => setShowAllBranches(false)}
                          >
                            Less
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="kl-ci-key">Tags</div>
                  <div className="kl-ci-val">
                    {tags.length === 0 ? (
                      <span style={{ color: '#6B7280' }}>—</span>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {tags.map((t) => (
                          <span key={t} className="kl-ci-ref-pill tag">
                            <Tag size={10} />
                            <span>{t}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* D. Stats, Message & Signature */}
              <div className="kl-ci-card">
                <div className="kl-ci-grid">
                  <div className="kl-ci-key">Changes</div>
                  <div className="kl-ci-val">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span>
                        {filesCount} file{filesCount === 1 ? '' : 's'} changed
                      </span>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>
                        <span style={{ color: '#22C55E' }}>+{totalAdd}</span>{' '}
                        <span style={{ color: '#EF4444' }}>-{totalDel}</span>
                      </span>
                    </div>
                    {totalLines > 0 && (
                      <div className="kl-ci-diffbar" title={`+${totalAdd} / -${totalDel}`}>
                        <div
                          className="kl-ci-diffbar-add"
                          style={{ width: `${addPct}%` }}
                        />
                        <div
                          className="kl-ci-diffbar-del"
                          style={{ width: `${100 - addPct}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {bodyText && (
                    <>
                      <div className="kl-ci-key">Message</div>
                      <div className="kl-ci-val">
                        <pre className="kl-ci-body-block">{bodyText}</pre>
                      </div>
                    </>
                  )}

                  {hasSigBadge && (
                    <>
                      <div className="kl-ci-key">Signature</div>
                      <div className="kl-ci-val">
                        <span
                          className={`kl-ci-sig-badge ${
                            sig === 'G' || sig === 'U' ? 'ok' : sig === 'B' ? 'bad' : 'warn'
                          }`}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          {sig === 'G' || sig === 'U' ? (
                            <ShieldCheck size={11} />
                          ) : (
                            <ShieldAlert size={11} />
                          )}
                          <span>
                            {sig === 'G'
                              ? 'Verified GPG'
                              : sig === 'U'
                              ? 'Valid (Untrusted)'
                              : sig === 'B'
                              ? 'Bad signature'
                              : 'Signature issue'}
                          </span>
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* E. Quick Actions Footer */}
              <div className="kl-ci-actions">
                <button
                  type="button"
                  className="kl-ci-action-pill"
                  onClick={() => handleCopy('act-sha', fullSha, 'Full SHA copied')}
                >
                  {copiedKey === 'act-sha' ? <Check size={11} color="#22C55E" /> : <Copy size={11} />}
                  <span>Copy SHA</span>
                </button>
                <button
                  type="button"
                  className="kl-ci-action-pill"
                  onClick={() =>
                    handleCopy(
                      'act-msg',
                      bodyText ? `${commit.title}\n\n${bodyText}` : commit.title,
                      'Commit message copied'
                    )
                  }
                >
                  {copiedKey === 'act-msg' ? <Check size={11} color="#22C55E" /> : <Copy size={11} />}
                  <span>Copy Message</span>
                </button>
                <button
                  type="button"
                  className="kl-ci-action-pill"
                  onClick={() =>
                    handleCopy('act-show', `git show ${shortSha}`, `Copied "git show ${shortSha}"`)
                  }
                >
                  <Terminal size={11} />
                  <span>git show</span>
                </button>
                <button
                  type="button"
                  className="kl-ci-action-pill"
                  onClick={() => onCreateBranchFromCommit(commit)}
                >
                  <GitBranch size={11} color="var(--accent-text)" />
                  <span>Create Branch</span>
                </button>
                <button
                  type="button"
                  className="kl-ci-action-pill"
                  onClick={() => onCheckoutCommit(commit)}
                >
                  <span>Checkout</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
