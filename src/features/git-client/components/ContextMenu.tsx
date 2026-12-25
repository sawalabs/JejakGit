import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';

export type ContextMenuEntry =
  | {
      kind: 'header';
      id: string;
      label: string;
      badge?: string;
      icon?: React.ReactNode;
    }
  | {
      kind: 'divider';
      id: string;
    }
  | {
      kind: 'item';
      id: string;
      label: string;
      icon?: React.ReactNode;
      shortcut?: string;
      destructive?: boolean;
      disabled?: boolean;
      disabledReason?: string;
      onClick?: () => void;
      submenu?: ContextMenuEntry[];
    };

interface ContextMenuProps {
  isOpen: boolean;
  position: { x: number; y: number };
  items: ContextMenuEntry[];
  onClose: () => void;
}

const VIEWPORT_MARGIN = 8;

function clampPosition(
  anchorX: number,
  anchorY: number,
  width: number,
  height: number
): { left: number; top: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left = anchorX;
  let top = anchorY;

  if (left + width > vw - VIEWPORT_MARGIN) {
    left = Math.max(VIEWPORT_MARGIN, anchorX - width);
  }
  if (top + height > vh - VIEWPORT_MARGIN) {
    top = Math.max(VIEWPORT_MARGIN, anchorY - height);
  }
  left = Math.min(Math.max(VIEWPORT_MARGIN, left), Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN));
  top = Math.min(Math.max(VIEWPORT_MARGIN, top), Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN));
  return { left, top };
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  isOpen,
  position,
  items,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const submenuRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const [coords, setCoords] = useState<{ left: number; top: number }>({
    left: position.x,
    top: position.y,
  });
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [openSubmenuId, setOpenSubmenuId] = useState<string | null>(null);
  const [submenuCoords, setSubmenuCoords] = useState<{ left: number; top: number }>({
    left: 0,
    top: 0,
  });
  const [subFocusedId, setSubFocusedId] = useState<string | null>(null);

  // Reset focus/submenu when menu opens
  useEffect(() => {
    if (!isOpen) {
      setOpenSubmenuId(null);
      setFocusedId(null);
      setSubFocusedId(null);
      return;
    }
    const firstEnabled = items.find((i) => i.kind === 'item' && !i.disabled);
    setFocusedId(firstEnabled?.id ?? null);
    setOpenSubmenuId(null);
    setSubFocusedId(null);
  }, [isOpen, position.x, position.y, items]);

  // Viewport clamping for main menu
  useLayoutEffect(() => {
    if (!isOpen || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    setCoords(clampPosition(position.x, position.y, rect.width, rect.height));
  }, [isOpen, position.x, position.y, items]);

  // Viewport clamping for active submenu
  useLayoutEffect(() => {
    if (!isOpen || !openSubmenuId || !submenuRef.current) return;
    const parentEl = itemRefs.current.get(openSubmenuId);
    if (!parentEl) return;
    const pRect = parentEl.getBoundingClientRect();
    const sRect = submenuRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = pRect.right + 2;
    if (left + sRect.width > vw - VIEWPORT_MARGIN) {
      left = Math.max(VIEWPORT_MARGIN, pRect.left - sRect.width - 2);
    }
    let top = pRect.top - 4;
    if (top + sRect.height > vh - VIEWPORT_MARGIN) {
      top = Math.max(VIEWPORT_MARGIN, vh - sRect.height - VIEWPORT_MARGIN);
    }
    setSubmenuCoords({ left, top });
  }, [isOpen, openSubmenuId]);

  // Dismissal: outside click, scroll, resize, blur
  useEffect(() => {
    if (!isOpen) return;

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        submenuRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };

    const onScroll = () => onClose();
    const onResize = () => onClose();
    const onBlur = () => onClose();

    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onBlur);
    };
  }, [isOpen, onClose]);

  const activeSubmenuParent = items.find(
    (i): i is Extract<ContextMenuEntry, { kind: 'item' }> =>
      i.kind === 'item' && i.id === openSubmenuId && Boolean(i.submenu?.length)
  );

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const enabledMain = items.filter(
        (i): i is Extract<ContextMenuEntry, { kind: 'item' }> =>
          i.kind === 'item' && !i.disabled
      );

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      // When submenu is open and subFocusedId is active
      if (activeSubmenuParent?.submenu && subFocusedId) {
        const enabledSub = activeSubmenuParent.submenu.filter(
          (i): i is Extract<ContextMenuEntry, { kind: 'item' }> =>
            i.kind === 'item' && !i.disabled
        );
        const curIdx = enabledSub.findIndex((i) => i.id === subFocusedId);

        if (e.key === 'ArrowDown') {
          e.preventDefault();
          const next = enabledSub[(curIdx + 1) % enabledSub.length];
          if (next) setSubFocusedId(next.id);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          const prev = enabledSub[(curIdx - 1 + enabledSub.length) % enabledSub.length];
          if (prev) setSubFocusedId(prev.id);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setOpenSubmenuId(null);
          setSubFocusedId(null);
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const chosen = enabledSub[curIdx];
          if (chosen?.onClick) {
            onClose();
            chosen.onClick();
          }
          return;
        }
      }

      if (enabledMain.length === 0) return;
      const idx = enabledMain.findIndex((i) => i.id === focusedId);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = enabledMain[(idx + 1) % enabledMain.length];
        if (next) {
          setFocusedId(next.id);
          setOpenSubmenuId(null);
          setSubFocusedId(null);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = enabledMain[(idx - 1 + enabledMain.length) % enabledMain.length];
        if (prev) {
          setFocusedId(prev.id);
          setOpenSubmenuId(null);
          setSubFocusedId(null);
        }
      } else if (e.key === 'ArrowRight') {
        const cur = enabledMain[idx];
        if (cur?.submenu?.length) {
          e.preventDefault();
          setOpenSubmenuId(cur.id);
          const firstSub = cur.submenu.find((s) => s.kind === 'item' && !s.disabled);
          setSubFocusedId(firstSub?.id ?? null);
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const cur = enabledMain[idx];
        if (!cur) return;
        if (cur.submenu?.length) {
          setOpenSubmenuId(cur.id);
          const firstSub = cur.submenu.find((s) => s.kind === 'item' && !s.disabled);
          setSubFocusedId(firstSub?.id ?? null);
        } else if (cur.onClick) {
          onClose();
          cur.onClick();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, items, focusedId, activeSubmenuParent, subFocusedId, onClose]);

  if (!isOpen) return null;

  const renderEntryList = (
    list: ContextMenuEntry[],
    isSub: boolean
  ) =>
    list.map((entry) => {
      if (entry.kind === 'divider') {
        return <div key={entry.id} className="kl-ctx-divider" role="separator" />;
      }
      if (entry.kind === 'header') {
        return (
          <div key={entry.id} className="kl-ctx-header">
            {entry.icon && <span className="kl-ctx-icon">{entry.icon}</span>}
            {entry.badge && <span className="kl-ctx-badge">{entry.badge}</span>}
            <span className="kl-ctx-header-label">{entry.label}</span>
          </div>
        );
      }

      const isFocused = isSub ? subFocusedId === entry.id : focusedId === entry.id;
      const hasSub = Boolean(entry.submenu && entry.submenu.length > 0);

      return (
        <button
          key={entry.id}
          ref={(el) => {
            if (!isSub) {
              if (el) itemRefs.current.set(entry.id, el);
              else itemRefs.current.delete(entry.id);
            }
          }}
          type="button"
          role="menuitem"
          aria-disabled={entry.disabled || undefined}
          title={entry.disabled ? entry.disabledReason : undefined}
          className={`kl-ctx-item${entry.destructive ? ' destructive' : ''}${isFocused ? ' focused' : ''}${entry.disabled ? ' disabled' : ''}`}
          onMouseEnter={() => {
            if (entry.disabled) return;
            if (isSub) {
              setSubFocusedId(entry.id);
            } else {
              setFocusedId(entry.id);
              if (hasSub) {
                setOpenSubmenuId(entry.id);
                const firstSub = entry.submenu?.find((s) => s.kind === 'item' && !s.disabled);
                setSubFocusedId(firstSub?.id ?? null);
              } else {
                setOpenSubmenuId(null);
                setSubFocusedId(null);
              }
            }
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (entry.disabled) return;
            if (hasSub && !entry.onClick) {
              setOpenSubmenuId(entry.id);
              return;
            }
            onClose();
            entry.onClick?.();
          }}
        >
          <span className="kl-ctx-icon">{entry.icon}</span>
          <span className="kl-ctx-label">{entry.label}</span>
          {entry.shortcut && <span className="kl-ctx-shortcut">{entry.shortcut}</span>}
          {hasSub && <ChevronRight size={13} className="kl-ctx-chevron" />}
        </button>
      );
    });

  return createPortal(
    <>
      <div
        ref={menuRef}
        role="menu"
        className="kl-ctx-menu"
        style={{ left: coords.left, top: coords.top }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {renderEntryList(items, false)}
      </div>

      {activeSubmenuParent?.submenu && (
        <div
          ref={submenuRef}
          role="menu"
          className="kl-ctx-menu"
          style={{ left: submenuCoords.left, top: submenuCoords.top }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {renderEntryList(activeSubmenuParent.submenu, true)}
        </div>
      )}
    </>,
    document.body
  );
};
