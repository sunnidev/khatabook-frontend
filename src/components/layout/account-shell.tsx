'use client';

import type * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Building2, MailCheck, PlusCircle, User } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BrandMark } from '@/components/ui/brand-mark';
import { LanguageToggle, ThemeToggle, UserMenu } from './controls';

/**
 * Authenticated Global Account Layout Scope (§10):
 *  /account, /business/select, /business/new, /invitations/accept (no tenant required).
 */
export function AccountShell({ children }: { readonly children: React.ReactNode }) {
  const pathname = usePathname();
  const tBrand = useTranslations('brand');
  const tCommon = useTranslations('common');
  const tNav = useTranslations('nav');

  const navLinks = [
    { href: '/business/select', label: tCommon('allBusinesses'), icon: Building2 },
    { href: '/business/new', label: tCommon('createBusiness'), icon: PlusCircle },
    { href: '/invitations/accept', label: tCommon('acceptInvitation'), icon: MailCheck },
    { href: '/account', label: tCommon('accountSettings'), icon: User },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a href="#main-content" className="skip-link">
        {tBrand('skipToContent')}
      </a>

      <header className="sticky top-0 z-20 border-b border-border bg-surface">
        <div className="mx-auto flex min-h-[64px] max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2 lg:px-8">
          <div className="flex items-center gap-4">
            <Link
              href="/business/select"
              className="rounded-[8px] focus-visible:outline-[3px] focus-visible:outline-focus"
            >
              <BrandMark />
            </Link>
            <nav aria-label={tNav('accountRegion')} className="hidden items-center gap-1 md:flex">
              {navLinks.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'inline-flex min-h-[40px] items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-sm font-medium transition-colors',
                      active
                        ? 'bg-soft text-primary font-semibold'
                        : 'text-muted hover:bg-soft hover:text-foreground',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
            <UserMenu />
          </div>
        </div>

        {/* Compact mobile account nav bar */}
        <nav
          aria-label={tNav('accountRegion')}
          className="flex items-center gap-1 overflow-x-auto border-t border-border/70 px-4 py-1.5 md:hidden"
        >
          {navLinks.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-[38px] shrink-0 items-center rounded-[8px] px-3 text-xs font-semibold',
                  active ? 'bg-soft text-primary' : 'text-muted hover:bg-soft',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1120px] flex-1 px-4 py-6 outline-none lg:px-8 lg:py-8"
      >
        {children}
      </main>
    </div>
  );
}
