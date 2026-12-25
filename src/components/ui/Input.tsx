import React from 'react';

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  size?: 'sm' | 'md';
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  containerClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ size = 'sm', leftIcon, rightSlot, containerClassName, className, ...rest }, ref) => {
    const wrapCls = ['jg-input-wrap', `jg-input-${size}`, containerClassName]
      .filter(Boolean)
      .join(' ');
    const inputCls = ['jg-input-field', className].filter(Boolean).join(' ');

    return (
      <div className={wrapCls}>
        {leftIcon}
        <input ref={ref} className={inputCls} {...rest} />
        {rightSlot}
      </div>
    );
  }
);

Input.displayName = 'Input';
