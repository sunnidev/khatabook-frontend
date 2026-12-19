'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { Building2, Globe, LogOut, Moon, Sun, User } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/lib/auth/provider';
import { LOCALE_COOKIE_NAME, type AppLocale } from '@/lib/i18n/config';

const emptySubscribe = () => () => {};

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const t = useTranslations('common');
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const isDark = mounted && resolvedTheme === 'dark';

  return (
    <Button
      variant="secondary"
      size="compact"
      aria-label={`${t('toggleTheme')}: ${isDark ? t('lightMode') : t('darkMode')}`}
      aria-pressed={isDark}
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      data-testid="theme-toggle"
    >
      {isDark ? (
        <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <span className="hidden sm:inline">{isDark ? t('lightMode') : t('darkMode')}</span>
    </Button>
  );
}

export function LanguageToggle() {
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const t = useTranslations('common');
  const nextLocale: AppLocale = locale === 'ur' ? 'en' : 'ur';

  const handleToggle = () => {
    // Store non-sensitive UI locale preference only (never auth credentials)
    const secure =
      typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${LOCALE_COOKIE_NAME}=${nextLocale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    document.documentElement.lang = nextLocale;
    document.documentElement.dir = nextLocale === 'ur' ? 'rtl' : 'ltr';
    router.refresh();
  };

  return (
    <Button
      variant="secondary"
      size="compact"
      aria-label={`${t('language')}: ${nextLocale === 'ur' ? t('urdu') : t('english')}`}
      onClick={handleToggle}
      data-testid="language-toggle"
    >
      <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{nextLocale === 'ur' ? t('urdu') : t('english')}</span>
    </Button>
  );
}

export function UserMenu() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const t = useTranslations('common');

  if (!user) return null;

  const initials = user.email.slice(0, 2).toUpperCase();

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="secondary"
          size="compact"
          className="gap-2 px-2.5"
          data-testid="user-menu-trigger"
        >
          <Avatar className="h-7 w-7" aria-hidden="true">
            <AvatarFallback aria-hidden="true">{initials}</AvatarFallback>
          </Avatar>
          <span className="sr-only">{t('accountSettings')} </span>
          <span dir="ltr" className="ltr-isolate hidden max-w-[160px] truncate text-sm md:inline">
            {user.email}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>
          <span dir="ltr" className="ltr-isolate block truncate font-medium text-foreground">
            {user.email}
          </span>
          <span className="text-xs font-normal text-success">{t('verified')}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/account">
            <User className="h-4 w-4" aria-hidden="true" />
            <span>{t('accountSettings')}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/business/select">
            <Building2 className="h-4 w-4" aria-hidden="true" />
            <span>{t('allBusinesses')}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={() => void handleLogout()}>
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{t('signOut')}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
