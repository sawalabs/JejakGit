import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '../../../components/ui';

export type PaletteCategory =
  | 'Recent'
  | 'Workspaces'
  | 'Tabs'
  | 'Repositories'
  | 'Branches'
  | 'Sync'
  | 'Working Directory'
  | 'Navigation'
  | 'Theme';

export interface PaletteCommand {
  id: string;
  category: PaletteCategory;
  label: string;
  shortcut?: string;
  quickOpen?: boolean;
  run: () => void;
}

export type CommandPaletteMode = 'commands' | 'quick-open';

interface CommandPaletteProps {
  isOpen: boolean;
  mode?: CommandPaletteMode;
  commands: PaletteCommand[];
  recentCommandIds: string[];
  onRecordRecent: (id: string) => void;
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  mode = 'commands',
  commands,
  recentCommandIds,
  onRecordRecent,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIdx(0);
    }
  }, [isOpen, mode]);

  const scopedCommands = useMemo(() => {
    if (mode !== 'quick-open') return commands;
    return commands.filter(
      (c) =>
        c.quickOpen ||
        c.category === 'Workspaces' ||
        c.category === 'Tabs' ||
        c.category === 'Repositories' ||
        c.category === 'Branches'
    );
  }, [commands, mode]);

  const ordered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = scopedCommands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)
    );
    if (q) return matches;

    const recentSet = new Set(recentCommandIds);
    const recents = recentCommandIds
      .map((id) => matches.find((c) => c.id === id))
      .filter((x): x is PaletteCommand => Boolean(x))
      .map((c) => ({ ...c, category: 'Recent' as const }));
    const rest = matches.filter((c) => !recentSet.has(c.id));
    return [...recents, ...rest];
  }, [scopedCommands, recentCommandIds, query]);

  useEffect(() => {
    if (!isOpen) return;
    itemRefs.current[activeIdx]?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, isOpen, ordered.length]);

  if (!isOpen) return null;

  const trigger = (cmd: PaletteCommand) => {
    onRecordRecent(cmd.id);
    onClose();
    cmd.run();
  };

  let lastCategory = '';
  const placeholder =
    mode === 'quick-open'
      ? 'Jump to tab, repository, or branch...'
      : 'Type a command or search...';

  return (
    <div
      className="jg-modal-backdrop"
      style={{ alignItems: 'flex-start', paddingTop: 72 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="jg-modal-panel"
        style={{
          width: 'min(560px, 92vw)',
          padding: 0,
          gap: 0,
          overflow: 'hidden',
        }}
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'quick-open' ? 'Quick Open' : 'Command Palette'}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: 'var(--space-2) var(--space-3)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <Input
            autoFocus
            size="sm"
            leftIcon={<Search size={14} style={{ color: 'var(--text-muted)' }} />}
            placeholder={placeholder}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && ordered.length > 0) {
                e.preventDefault();
                setActiveIdx((i) => (i + 1) % ordered.length);
              } else if (e.key === 'ArrowUp' && ordered.length > 0) {
                e.preventDefault();
                setActiveIdx((i) => (i - 1 + ordered.length) % ordered.length);
              } else if (e.key === 'Enter' && ordered[activeIdx]) {
                e.preventDefault();
                trigger(ordered[activeIdx]);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
          />
        </div>

        <div style={{ maxHeight: 340, overflowY: 'auto', padding: 'var(--space-1)' }}>
          {ordered.length === 0 ? (
            <div style={{ padding: 14, color: 'var(--text-muted)', fontSize: 12.5 }}>
              No matching commands found.
            </div>
          ) : (
            ordered.map((c, idx) => {
              const showHeader = c.category !== lastCategory;
              lastCategory = c.category;
              return (
                <React.Fragment key={`${c.category}:${c.id}`}>
                  {showHeader && (
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        textTransform: 'uppercase',
                        color: 'var(--text-muted)',
                        padding: '6px 10px 3px',
                      }}
                    >
                      {c.category}
                    </div>
                  )}
                  <button
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`kl-palette-item${idx === activeIdx ? ' active' : ''}`}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => trigger(c)}
                  >
                    <span>{c.label}</span>
                    {c.shortcut && <kbd className="kl-kbd">{c.shortcut}</kbd>}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
