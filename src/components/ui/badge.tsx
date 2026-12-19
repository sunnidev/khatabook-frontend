import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-[999px] border px-2.5 py-0.5 text-xs font-semibold leading-5 whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'border-border bg-soft text-primary',
        primary: 'border-primary bg-primary text-on-primary',
        secondary: 'border-border bg-surface text-secondary',
        accent: 'border-accent bg-accent text-on-accent',
        success: 'border-success/30 bg-soft text-success',
        warning: 'border-warning/35 bg-soft text-warning',
        error: 'border-error/35 bg-soft text-error',
        info: 'border-info/35 bg-soft text-info',
        muted: 'border-border bg-soft text-muted',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { badgeVariants };
