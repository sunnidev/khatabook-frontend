import * as React from 'react';
import { cn } from '@/lib/utils';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = 'text', ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          'flex min-h-[44px] w-full min-w-0 rounded-[8px] border border-control-border bg-surface px-3 py-2 text-base text-foreground placeholder:text-muted/80 transition-colors focus-visible:outline-[3px] focus-visible:outline-focus focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55 aria-[invalid=true]:border-error',
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = 'Input';
