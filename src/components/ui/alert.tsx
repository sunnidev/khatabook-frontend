import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

const alertVariants = cva(
  'relative flex items-start gap-3 rounded-[10px] border border-border border-s-4 bg-soft p-4 text-sm text-foreground',
  {
    variants: {
      variant: {
        info: 'border-s-info',
        success: 'border-s-success',
        warning: 'border-s-warning',
        error: 'border-s-error',
      },
    },
    defaultVariants: {
      variant: 'info',
    },
  },
);

const ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: TriangleAlert,
  error: AlertCircle,
} as const;

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof alertVariants> {
  readonly title?: string;
}

export function Alert({ className, variant = 'info', title, children, ...props }: AlertProps) {
  const key = variant ?? 'info';
  const Icon = ICONS[key];
  return (
    <div
      role={key === 'error' || key === 'warning' ? 'alert' : 'status'}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      <Icon
        className={cn(
          'mt-0.5 h-5 w-5 shrink-0',
          key === 'error' && 'text-error',
          key === 'warning' && 'text-warning',
          key === 'success' && 'text-success',
          key === 'info' && 'text-info',
        )}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1 space-y-1">
        {title ? <p className="font-semibold text-foreground">{title}</p> : null}
        <div className="text-sm text-foreground/90">{children}</div>
      </div>
    </div>
  );
}
