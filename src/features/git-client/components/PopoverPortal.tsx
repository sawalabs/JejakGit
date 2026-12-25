import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface PopoverPortalProps {
  isOpen: boolean;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  align?: 'left' | 'right';
  width?: number;
  className?: string;
  children: React.ReactNode;
}

const MARGIN = 8;

export const PopoverPortal: React.FC<PopoverPortalProps> = ({
  isOpen,
  anchorEl,
  onClose,
  align = 'left',
  width,
  className = 'kl-popover',
  children,
}) => {
  const popRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!isOpen || !anchorEl || !popRef.current) return;
    const aRect = anchorEl.getBoundingClientRect();
    const pRect = popRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = align === 'right' ? aRect.right - pRect.width : aRect.left;
    if (left + pRect.width > vw - MARGIN) {
      left = Math.max(MARGIN, vw - pRect.width - MARGIN);
    }
    if (left < MARGIN) left = MARGIN;

    let top = aRect.bottom + 6;
    if (top + pRect.height > vh - MARGIN) {
      const above = aRect.top - pRect.height - 6;
      top = above >= MARGIN ? above : Math.max(MARGIN, vh - pRect.height - MARGIN);
    }
    setCoords({ left, top });
  }, [isOpen, anchorEl, align, children]);

  useEffect(() => {
    if (!isOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || anchorEl?.contains(t)) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    const onResize = () => onClose();

    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
    };
  }, [isOpen, anchorEl, onClose]);

  if (!isOpen || !anchorEl) return null;

  return createPortal(
    <div
      ref={popRef}
      className={className}
      style={{
        position: 'fixed',
        left: coords.left,
        top: coords.top,
        width: width ? `${width}px` : undefined,
        zIndex: 9998,
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>,
    document.body
  );
};
