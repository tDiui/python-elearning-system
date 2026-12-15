import React from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, className = '', ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = props.id ?? generatedId;

    return (
      <div className="flex min-w-0 w-full flex-col gap-2">
        {label && <label htmlFor={inputId} className="text-sm font-medium text-[var(--color-secondary)]">{label}</label>}
        <input
          id={inputId}
          ref={ref}
          className={`w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent-line)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent-line)] transition-colors ${className}`}
          {...props}
        />
      </div>
    );
  }
);
Input.displayName = 'Input';