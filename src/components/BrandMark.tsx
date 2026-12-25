import React, { useId } from 'react';

interface JejakGitMarkProps {
  variant?: 'app' | 'glyph';
  size?: number;
  className?: string;
}

export const JejakGitMark: React.FC<JejakGitMarkProps> = ({
  variant = 'app',
  size = 24,
  className,
}) => {
  const uid = useId().replace(/:/g, '');
  const compact = size <= 20;
  const branchStroke = variant === 'glyph' ? (compact ? 6.2 : 5.2) : compact ? 5.2 : 4.5;
  const trailStroke = variant === 'glyph' ? (compact ? 6.6 : 5.6) : compact ? 5.6 : 5;

  if (variant === 'glyph') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="10 8 44 48"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M42 33 C42 24 22 27 22 17"
          stroke="var(--text-primary, #ECF3F0)"
          strokeOpacity="0.9"
          strokeWidth={branchStroke}
          strokeLinecap="round"
        />
        <path
          d="M42 17 L42 38 A10 10 0 0 1 22 38"
          stroke="var(--accent-primary, #10B981)"
          strokeWidth={trailStroke}
          strokeLinecap="round"
        />
        <circle
          cx="22"
          cy="38"
          r={compact ? 5.4 : 5}
          fill="var(--accent-primary, #10B981)"
          stroke="var(--bg-frame, #090C0C)"
          strokeWidth="2"
        />
        <circle
          cx="22"
          cy="17"
          r={compact ? 5.1 : 4.8}
          fill="var(--bg-frame, #090C0C)"
          stroke="var(--text-primary, #ECF3F0)"
          strokeWidth="3.2"
        />
        <circle
          cx="42"
          cy="17"
          r={compact ? 5.5 : 5.2}
          fill="var(--accent-text, #34D399)"
          stroke="var(--bg-frame, #090C0C)"
          strokeWidth="2"
        />
      </svg>
    );
  }

  const bgGradId = `jg-bg-${uid}`;
  const trailGradId = `jg-trail-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgGradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#15201D" />
          <stop offset="100%" stopColor="#090C0C" />
        </linearGradient>
        <linearGradient id={trailGradId} x1="22" y1="46" x2="42" y2="17" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#059669" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="15"
        fill={`url(#${bgGradId})`}
        stroke="#34D399"
        strokeOpacity="0.28"
        strokeWidth="1.5"
      />
      <path
        d="M42 33 C42 24 22 27 22 17"
        stroke="#ECF3F0"
        strokeOpacity="0.88"
        strokeWidth={branchStroke}
        strokeLinecap="round"
      />
      <path
        d="M42 17 L42 38 A10 10 0 0 1 22 38"
        stroke={`url(#${trailGradId})`}
        strokeWidth={trailStroke}
        strokeLinecap="round"
      />
      <circle cx="22" cy="38" r="5" fill="#10B981" stroke="#0D1110" strokeWidth="2" />
      <circle cx="22" cy="17" r="4.8" fill="#0D1110" stroke="#ECF3F0" strokeWidth="3.2" />
      <circle cx="42" cy="17" r="5.2" fill="#34D399" stroke="#0D1110" strokeWidth="2" />
    </svg>
  );
};

export const JejakGitWordmark: React.FC<{ fontSize?: number }> = ({ fontSize = 12.5 }) => (
  <span
    style={{
      fontSize,
      letterSpacing: '-0.02em',
      lineHeight: 1,
      display: 'inline-flex',
      alignItems: 'baseline',
    }}
  >
    <span style={{ fontWeight: 700, color: 'var(--text-primary, #ECF3F0)' }}>Jejak</span>
    <span style={{ fontWeight: 500, color: 'var(--accent-text, #34D399)' }}>Git</span>
  </span>
);
