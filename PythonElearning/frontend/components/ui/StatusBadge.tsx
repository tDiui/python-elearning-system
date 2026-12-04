import React from 'react';

export type UiTone = 'info' | 'success' | 'warning' | 'danger' | 'violet' | 'cyan' | 'neutral';

export const toneBadgeClass: Record<UiTone, string> = {
  info: 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] ring-1 ring-[var(--color-accent-line)]',
  success: 'bg-[var(--color-success-soft)] text-[var(--color-success)] ring-1 ring-[var(--color-success-line)]',
  warning: 'bg-[var(--color-warning-soft)] text-[var(--color-warning)] ring-1 ring-[var(--color-warning-line)]',
  danger: 'bg-[var(--color-danger-soft)] text-[var(--color-danger)] ring-1 ring-[var(--color-danger-line)]',
  violet: 'bg-[var(--color-violet-soft)] text-[var(--color-violet)] ring-1 ring-[var(--color-violet-line)]',
  cyan: 'bg-[var(--color-cyan-soft)] text-[var(--color-cyan)] ring-1 ring-[var(--color-cyan-line)]',
  neutral: 'bg-[var(--color-surface-hover)] text-[var(--color-secondary)] ring-1 ring-[var(--color-line)]'
};

export const toneTextClass: Record<UiTone, string> = {
  info: 'text-[var(--color-accent)]',
  success: 'text-[var(--color-success)]',
  warning: 'text-[var(--color-warning)]',
  danger: 'text-[var(--color-danger)]',
  violet: 'text-[var(--color-violet)]',
  cyan: 'text-[var(--color-cyan)]',
  neutral: 'text-[var(--color-secondary)]'
};

export const toneBarClass: Record<UiTone, string> = {
  info: 'bg-[var(--color-accent)]',
  success: 'bg-[var(--color-success)]',
  warning: 'bg-[var(--color-warning)]',
  danger: 'bg-[var(--color-danger)]',
  violet: 'bg-[var(--color-violet)]',
  cyan: 'bg-[var(--color-cyan)]',
  neutral: 'bg-[var(--color-muted)]'
};

export const toneDotClass: Record<UiTone, string> = {
  info: 'bg-[var(--color-accent)]',
  success: 'bg-[var(--color-success)]',
  warning: 'bg-[var(--color-warning)]',
  danger: 'bg-[var(--color-danger)]',
  violet: 'bg-[var(--color-violet)]',
  cyan: 'bg-[var(--color-cyan)]',
  neutral: 'bg-[var(--color-muted)]'
};

interface StatusBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: UiTone;
  withDot?: boolean;
}

export function StatusBadge({ tone = 'neutral', withDot = true, className = '', children, ...props }: StatusBadgeProps) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-medium ${toneBadgeClass[tone]} ${className}`} {...props}>
      {withDot && <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${toneDotClass[tone]}`} />}
      {children}
    </span>
  );
}
