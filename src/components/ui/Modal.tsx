import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

export type ModalSize = 'sm' | 'md' | 'lg';

export interface ModalProps {
  isOpen: boolean;
  title: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  onClose?: () => void;
  closeOnBackdrop?: boolean;
  size?: ModalSize;
  maxWidth?: number;
  className?: string;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  title,
  icon,
  children,
  footer,
  onClose,
  closeOnBackdrop = true,
  size = 'sm',
  maxWidth,
  className,
}) => {
  useEffect(() => {
    if (!isOpen || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="jg-modal-backdrop"
      onClick={() => {
        if (closeOnBackdrop) onClose?.();
      }}
    >
      <div
        className={['jg-modal-panel', className].filter(Boolean).join(' ')}
        style={{
          width: maxWidth
            ? `min(${maxWidth}px, 92vw)`
            : `min(var(--modal-w-${size}), 92vw)`,
        }}
        role="alertdialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="jg-modal-hdr">
          {icon}
          <span>{title}</span>
        </div>
        <div className="jg-modal-body">{children}</div>
        {footer && <div className="jg-modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body
  );
};
