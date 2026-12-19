'use client';

import { Toaster as SonnerToaster, toast } from 'sonner';

export function Toaster() {
  return (
    <SonnerToaster
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast:
            'rounded-[12px] border border-border bg-surface text-foreground shadow-dialog text-sm',
          title: 'font-semibold text-foreground',
          description: 'text-muted',
        },
      }}
    />
  );
}

export { toast };
