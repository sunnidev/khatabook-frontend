'use client';

import type * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { BrandMark } from '@/components/ui/brand-mark';
import { Badge } from '@/components/ui/badge';
import { LanguageToggle, ThemeToggle } from './controls';

/**
 * Authentication Layout Scope (§10): login, registration, forgot/reset password, email verification.
 */
export function AuthShell({ children }: { readonly children: React.ReactNode }) {
  const tBrand = useTranslations('brand');
  const tCommon = useTranslations('common');

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a href="#main-content" className="skip-link">
        {tBrand('skipToContent')}
      </a>

      <header className="flex min-h-[64px] items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2 lg:px-8">
        <Link
          href="/login"
          className="rounded-[8px] focus-visible:outline-[3px] focus-visible:outline-focus"
        >
          <BrandMark />
        </Link>
        <div className="flex items-center gap-2">
          <Badge variant="muted" className="hidden md:inline-flex">
            {tCommon('devBaselineBadge')}
          </Badge>
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-8 outline-none sm:py-12"
      >
        {children}
      </main>
    </div>
  );
}
