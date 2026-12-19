'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  LayoutDashboard,
  Building2,
  Users,
  ShieldCheck,
  ChartNoAxesCombined,
  ScrollText,
  Megaphone,
  Activity,
  Settings2,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  UserRound,
  LockKeyhole,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/ui/brand-mark';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { ThemeToggle, LanguageToggle } from '@/components/layout/controls';
import { usePlatform } from '@/lib/platform/provider';
import { OperatorAccount } from './account';
const links = [
  ['registry', 'overview', 'analytics.read', LayoutDashboard],
  ['registry', 'businesses', 'tenants.read', Building2],
  ['registry', 'analytics', 'analytics.read', ChartNoAxesCombined],
  ['identity', 'users', 'users.read', Users],
  ['identity', 'roles', 'roles.read', ShieldCheck],
  ['operations', 'announcements', 'announcements.read', Megaphone],
  ['operations', 'audit', 'audit.read', ScrollText],
  ['operations', 'health', 'health.read', Activity],
  ['operations', 'settings', 'settings.read', Settings2],
] as const;
export function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations('operator'),
    path = usePathname(),
    { profile, can } = usePlatform();
  const [collapsed, setCollapsed] = useState(false),
    [drawer, setDrawer] = useState(false),
    [account, setAccount] = useState(false);
  const page = path.split('/')[2] || 'overview';
  const active = links.find(([, name]) => name === page);
  function navigation(small: boolean) {
    return (
      <nav className="flex-1 space-y-6 overflow-y-auto p-3" aria-label={t('navigation')}>
        {['registry', 'identity', 'operations'].map((group) => {
          const items = links.filter(
            ([category, , permission]) => category === group && can(permission),
          );
          return items.length ? (
            <div key={group} className="space-y-1">
              {!small && (
                <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-[#bacddd]">
                  {t(group)}
                </p>
              )}
              {items.map(([, name, , Icon]) => (
                <Link
                  key={name}
                  href={name === 'overview' ? '/platform' : '/platform/' + name}
                  onClick={() => setDrawer(false)}
                  aria-current={name === page ? 'page' : undefined}
                  title={t(name)}
                  className={
                    'flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-white/10 ' +
                    (name === page ? 'bg-accent text-on-accent hover:!bg-accent' : '')
                  }
                >
                  <Icon size={19} aria-hidden />
                  <span className={small ? 'sr-only' : ''}>{t(name)}</span>
                </Link>
              ))}
            </div>
          ) : null;
        })}
      </nav>
    );
  }
  if (!profile) return null;
  return (
    <div className="flex min-h-dvh">
      <a href="#main-content" className="skip-link">
        {t('skip')}
      </a>
      <aside
        className={
          'sticky top-0 hidden h-dvh shrink-0 flex-col bg-platform text-platform-foreground lg:flex ' +
          (collapsed ? 'w-[76px]' : 'w-64')
        }
      >
        <div className="flex h-20 items-center px-5">
          <BrandMark compact={collapsed} inverted />
        </div>
        {navigation(collapsed)}
        <button
          className="m-3 flex min-h-11 items-center gap-3 rounded-lg border border-white/30 px-3 text-sm"
          onClick={() => setCollapsed(!collapsed)}
          aria-label={t(collapsed ? 'expand' : 'collapse')}
        >
          {collapsed ? (
            <PanelLeftOpen size={18} />
          ) : (
            <>
              <PanelLeftClose size={18} />
              {t('collapse')}
            </>
          )}
        </button>
      </aside>
      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent closeLabel={t('close')} className="bg-platform text-platform-foreground">
          <SheetTitle className="px-6 pt-6 font-bold">{t('navigation')}</SheetTitle>
          <SheetDescription className="sr-only">{t('console')}</SheetDescription>
          {navigation(false)}
        </SheetContent>
      </Sheet>
      <div className="min-w-0 flex-1">
        <header className="flex min-h-20 flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-3 sm:px-7">
          <div className="flex items-center gap-2">
            <Button
              className="lg:hidden"
              variant="ghost"
              size="icon"
              aria-label={t('navigation')}
              onClick={() => setDrawer(true)}
            >
              <Menu size={20} />
            </Button>
            <div className="flex items-center gap-2 text-sm font-semibold text-secondary">
              <ShieldCheck size={20} aria-hidden />
              {t('console')}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
            <Button
              variant="ghost"
              aria-label={t('profile') + ' · ' + profile.email}
              onClick={() => setAccount(true)}
            >
              <UserRound size={19} />
              <span className="hidden max-w-48 truncate xl:block">{profile.email}</span>
            </Button>
          </div>
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-[1500px] space-y-6 p-4 [overflow-wrap:anywhere] sm:p-7 xl:p-9"
        >
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {t(path.split('/')[3] ? 'business' : page)}
          </h1>
          {active && can(active[2]) ? (
            children
          ) : (
            <p role="alert" className="flex items-center gap-2">
              <LockKeyhole size={18} />
              {t('denied')}
            </p>
          )}
        </main>
        {account && <OperatorAccount close={() => setAccount(false)} />}
      </div>
    </div>
  );
}
