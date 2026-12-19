'use client';

import { usePathname } from 'next/navigation';
import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster } from '@/components/ui/toast';
import { AuthProvider } from '@/lib/auth/provider';
import { makeQueryClient } from '@/lib/query/client';

/**
 * Root client provider tree.
 * - Default theme strictly 'light' even on dark OS (enableSystem={false}, D-015 & §12).
 * - Request-isolated QueryClient created once per browser tree (never persisted to storage).
 */
export function AppProviders({ children }: { readonly children: React.ReactNode }) {
  const path = usePathname();
  const [queryClient] = React.useState(() => makeQueryClient());

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem={false}
      storageKey="kf_theme"
      disableTransitionOnChange
    >
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={250}>
          {path === '/platform' || path.startsWith('/platform/') ? (
            children
          ) : (
            <AuthProvider>{children}</AuthProvider>
          )}
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
