import * as React from 'react';
import { cn } from '@/lib/utils';

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[96px] w-full min-w-0 rounded-[8px] border border-control-border bg-surface px-3 py-2 text-base text-foreground placeholder:text-muted/80 transition-colors focus-visible:outline-[3px] focus-visible:outline-focus focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55 aria-[invalid=true]:border-error',
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';
