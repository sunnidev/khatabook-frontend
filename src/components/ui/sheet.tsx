'use client';

import * as React from 'react';
import { Dialog as RadixDialog } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Sheet = RadixDialog.Root;
export const SheetTrigger = RadixDialog.Trigger;
export const SheetClose = RadixDialog.Close;

interface SheetContentProps extends React.ComponentPropsWithoutRef<typeof RadixDialog.Content> {
  readonly side?: 'start' | 'end' | 'bottom';
  readonly closeLabel?: string;
}

/**
 * Logical-side drawer/sheet (start mirrors automatically between LTR and Urdu RTL).
 */
export const SheetContent = React.forwardRef<
  React.ComponentRef<typeof RadixDialog.Content>,
  SheetContentProps
>(({ className, side = 'start', closeLabel = 'Close', children, ...props }, ref) => (
  <RadixDialog.Portal>
    <RadixDialog.Overlay className="fixed inset-0 z-40 bg-[var(--kf-scrim)]" />
    <RadixDialog.Content
      ref={ref}
      className={cn(
        'fixed z-50 flex flex-col bg-surface text-foreground shadow-dialog focus-visible:outline-[3px] focus-visible:outline-focus',
        side === 'start' && 'inset-y-0 start-0 h-dvh w-[min(288px,86vw)] border-e border-border',
        side === 'end' && 'inset-y-0 end-0 h-dvh w-[min(360px,90vw)] border-s border-border',
        side === 'bottom' &&
          'inset-x-0 bottom-0 max-h-[85dvh] rounded-t-[16px] border-t border-border',
        className,
      )}
      {...props}
    >
      {children}
      <RadixDialog.Close
        aria-label={closeLabel}
        className="absolute end-3 top-3 inline-flex h-10 w-10 items-center justify-center rounded-[8px] text-current opacity-85 hover:opacity-100 focus-visible:outline-[3px] focus-visible:outline-focus"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </RadixDialog.Close>
    </RadixDialog.Content>
  </RadixDialog.Portal>
));
SheetContent.displayName = 'SheetContent';

export const SheetTitle = RadixDialog.Title;
export const SheetDescription = RadixDialog.Description;
