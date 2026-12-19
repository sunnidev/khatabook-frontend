import * as React from 'react';
import { Slot } from 'radix-ui';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[8px] font-semibold transition-colors duration-150 focus-visible:outline-[3px] focus-visible:outline-focus focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-55 cursor-pointer select-none',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-on-primary border border-primary hover:opacity-92',
        secondary: 'bg-surface text-foreground border border-control-border hover:bg-soft',
        ghost: 'bg-transparent text-foreground border border-transparent hover:bg-soft',
        destructive: 'bg-error text-on-primary border border-error hover:opacity-92',
        accent: 'bg-accent text-on-accent border border-accent hover:opacity-92',
        link: 'bg-transparent text-primary underline underline-offset-4 border-0 px-1 min-h-0 hover:opacity-80',
      },
      size: {
        compact: 'min-h-[44px] px-3 text-sm',
        default: 'min-h-[44px] px-4 py-2 text-sm',
        prominent: 'min-h-[48px] px-5 py-2.5 text-base',
        icon: 'h-[44px] w-[44px] p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  readonly asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type = 'button', ...props }, ref) => {
    const Comp = asChild ? Slot.Root : 'button';
    return (
      <Comp
        ref={ref}
        type={asChild ? undefined : type}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { buttonVariants };
