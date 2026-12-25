import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  surface?: 'surface' | 'elevated';
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export const Card: React.FC<CardProps> = ({
  surface = 'elevated',
  padding = 'md',
  className,
  children,
  ...rest
}) => {
  const cls = [
    'jg-card',
    `jg-card-${surface}`,
    `jg-card-pad-${padding}`,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cls} {...rest}>
      {children}
    </div>
  );
};
