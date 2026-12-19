'use client';

import PlatformDisabled from '@/app/(platform)/platform/login/page';
import { usePathname } from 'next/navigation';
import { PlatformProvider } from '@/lib/platform/provider';
import { ConsoleLayout } from '@/components/platform/shell';
import { OperatorLogin } from '@/components/platform/account';
import type * as React from 'react';
import { useTranslations } from 'next-intl';
import { ShieldAlert } from 'lucide-react';
import { BrandMark } from '@/components/ui/brand-mark';
import { LanguageToggle, ThemeToggle } from './controls';

/**
 * Completely separate Super Admin / Platform Layout Scope (§10).
 * Uses distinct platform chrome so operators never confuse platform and business workspaces.
 * Never authenticates platform operators via ordinary TENANT-audience sessions (disabled unless explicitly configured).
 */
export function PlatformShell({
  children,
  enabled = false,
}: {
  readonly children: React.ReactNode;
  enabled?: boolean;
}) {
  const path = usePathname();
  if (!enabled)
    return (
      <PublicShell>{path === '/platform/login' ? children : <PlatformDisabled />}</PublicShell>
    );
  return (
    <PlatformProvider>
      {path === '/platform/login' ? (
        <PublicShell>
          <OperatorLogin />
        </PublicShell>
      ) : (
        <ConsoleLayout>{children}</ConsoleLayout>
      )}
    </PlatformProvider>
  );
}
function PublicShell({ children }: { readonly children: React.ReactNode }) {
  const tBrand = useTranslations('brand');
  const tPlatform = useTranslations('platform');

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a href="#main-content" className="skip-link">
        {tBrand('skipToContent')}
      </a>

      <header className="border-b border-border bg-surface">
        <div className="bg-platform px-4 py-2 text-xs font-semibold text-platform-foreground lg:px-8">
          <div className="mx-auto flex max-w-[1440px] items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{tPlatform('badge')}</span>
          </div>
        </div>

        <div className="flex min-h-[64px] items-center justify-between gap-3 px-4 py-2 lg:px-8">
          <BrandMark />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-10 outline-none"
      >
        {children}
      </main>
    </div>
  );
}
