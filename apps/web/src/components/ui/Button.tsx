import React, { forwardRef } from 'react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', loading, disabled, children, ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'bg-rose-600 text-white hover:bg-rose-500 active:bg-rose-700 border border-rose-500/40',
      secondary:
        'bg-[#18181b] text-zinc-100 hover:bg-[#222227] border border-[#27272a]',
      outline:
        'bg-transparent text-zinc-200 hover:bg-[#18181b] border border-[#27272a]',
      ghost:
        'bg-transparent text-zinc-400 hover:text-zinc-100 hover:bg-[#18181b] border border-transparent',
      danger:
        'bg-red-950/60 text-red-300 hover:bg-red-900/60 border border-red-800/60',
    };

    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'h-9 md:h-8 px-3 text-xs rounded-md',
      md: 'h-11 md:h-9 px-4 text-sm rounded-md',
      lg: 'h-12 md:h-10 px-5 text-sm rounded-lg',
    };

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          'inline-flex items-center justify-center gap-2 font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60 disabled:opacity-50 disabled:pointer-events-none cursor-pointer',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      >
        {loading && (
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
        )}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';
