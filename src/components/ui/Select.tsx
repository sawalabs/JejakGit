import React from 'react';

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  size?: 'sm' | 'md';
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ size = 'md', className, children, ...rest }, ref) => {
    const cls = ['jg-select', `jg-select-${size}`, className].filter(Boolean).join(' ');
    return (
      <select ref={ref} className={cls} {...rest}>
        {children}
      </select>
    );
  }
);

Select.displayName = 'Select';
