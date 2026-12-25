import React, { useRef } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { PopoverPortal } from './PopoverPortal';

export interface SplitMenuItem {
  id: string;
  label: string;
  description?: string;
  destructive?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onSelect: () => void;
}

interface SplitActionButtonProps {
  label: string;
  icon: React.ReactNode;
  badge?: string | null;
  badgeTone?: 'ahead' | 'behind' | 'neutral';
  disabled?: boolean;
  busy?: boolean;
  title?: string;
  isMenuOpen: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onPrimaryClick: () => void;
  items: SplitMenuItem[];
}

export const SplitActionButton: React.FC<SplitActionButtonProps> = ({
  label,
  icon,
  badge,
  badgeTone = 'neutral',
  disabled,
  busy,
  title,
  isMenuOpen,
  onToggleMenu,
  onCloseMenu,
  onPrimaryClick,
  items,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);

  return (
    <div ref={wrapRef} className={`kl-split-btn kl-seg-item${disabled ? ' disabled' : ''}`}>
      <button
        type="button"
        className="kl-seg-btn kl-split-main"
        disabled={disabled || busy}
        title={disabled ? 'Open a repository first' : title || label}
        onClick={onPrimaryClick}
      >
        {busy ? <Loader2 size={13} className="kl-spin" color="var(--accent-text)" /> : icon}
        <span className="kl-seg-label">{label}</span>
        {badge && (
          <span className={`kl-seg-badge ${badgeTone} tabular-nums`}>{badge}</span>
        )}
      </button>

      <button
        type="button"
        className="kl-seg-caret"
        disabled={disabled || busy}
        title={`${label} options`}
        onClick={(e) => {
          e.stopPropagation();
          onToggleMenu();
        }}
      >
        <ChevronDown size={11} />
      </button>

      <PopoverPortal
        isOpen={isMenuOpen && !disabled}
        anchorEl={wrapRef.current}
        onClose={onCloseMenu}
        width={245}
      >
        <div className="kl-pop-body" style={{ padding: 4 }}>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              title={item.disabled ? item.disabledReason : item.description}
              className={`kl-ctx-item${item.destructive ? ' destructive' : ''}${item.disabled ? ' disabled' : ''}`}
              onClick={() => {
                if (item.disabled) return;
                onCloseMenu();
                item.onSelect();
              }}
            >
              <span className="kl-ctx-label">{item.label}</span>
            </button>
          ))}
        </div>
      </PopoverPortal>
    </div>
  );
};
