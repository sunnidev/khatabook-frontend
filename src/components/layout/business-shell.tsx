'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  ArrowLeftRight,
  Banknote,
  BarChart3,
  BookOpen,
  FileText,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Settings,
  Shield,
  Truck,
  UserCog,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  BUSINESS_NAV_GROUPS,
  getAuthorizedNavItems,
  type BusinessNavItem,
  type NavIconName,
} from '@/lib/permissions/catalog';
import { useTenant } from '@/lib/tenant/provider';
import { Badge } from '@/components/ui/badge';
import { BrandMark } from '@/components/ui/brand-mark';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { BusinessSwitcher } from './business-switcher';
import { LanguageToggle, ThemeToggle, UserMenu } from './controls';

const ICON_MAP: Readonly<Record<NavIconName, React.ComponentType<{ className?: string }>>> = {
  'layout-dashboard': LayoutDashboard,
  users: Users,
  truck: Truck,
  'book-open': BookOpen,
  'arrow-left-right': ArrowLeftRight,
  'file-text': FileText,
  banknote: Banknote,
  receipt: Receipt,
  'bar-chart-3': BarChart3,
  'user-cog': UserCog,
  shield: Shield,
  settings: Settings,
};

function SidebarNavigation({
  tenantId,
  permissions,
  collapsed,
  onNavigate,
}: {
  readonly tenantId: string;
  readonly permissions: readonly string[];
  readonly collapsed: boolean;
  readonly onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const t = useTranslations();
  const authorized = React.useMemo(() => getAuthorizedNavItems(permissions), [permissions]);

  const grouped = React.useMemo(() => {
    const map = new Map<string, BusinessNavItem[]>();
    for (const item of authorized) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return BUSINESS_NAV_GROUPS.map((g) => ({
      ...g,
      items: map.get(g.id) ?? [],
    })).filter((g) => g.items.length > 0);
  }, [authorized]);

  return (
    <nav
      aria-label={t('nav.businessRegion')}
      className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4"
    >
      {grouped.map((group) => (
        <div key={group.id} className="space-y-1">
          {!collapsed ? (
            <p className="px-3 text-[11px] font-semibold tracking-wider text-rail-muted uppercase">
              {t(group.labelKey)}
            </p>
          ) : null}
          <ul className="space-y-1">
            {group.items.map((item) => {
              const Icon = ICON_MAP[item.icon];
              const href = `/b/${tenantId}${item.pathSuffix}`;
              const active = pathname === href;
              const label = t(item.labelKey);

              if (item.implementedInPhase10) {
                const link = (
                  <Link
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    onClick={onNavigate}
                    className={cn(
                      'flex min-h-[44px] items-center gap-3 rounded-[8px] px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-[3px] focus-visible:outline-focus',
                      active
                        ? 'bg-rail-active text-rail-active-foreground'
                        : 'text-rail-foreground hover:bg-rail-active/70',
                      collapsed && 'justify-center px-2',
                    )}
                  >
                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    {!collapsed ? <span className="truncate">{label}</span> : null}
                    {collapsed ? <span className="sr-only">{label}</span> : null}
                  </Link>
                );

                return (
                  <li key={item.id}>
                    {collapsed ? (
                      <Tooltip>
                        <TooltipTrigger asChild>{link}</TooltipTrigger>
                        <TooltipContent side="right">{label}</TooltipContent>
                      </Tooltip>
                    ) : (
                      link
                    )}
                  </li>
                );
              }

              // Deferred Phase 12 route: clearly labeled & non-broken (§11, §26)
              const deferredRow = (
                <div
                  aria-disabled="true"
                  title={`${label} — ${t('nav.deferredHint')}`}
                  className={cn(
                    'flex min-h-[44px] cursor-not-allowed items-center justify-between gap-2 rounded-[8px] px-3 py-2 text-sm text-rail-muted/85',
                    collapsed && 'justify-center px-2',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Icon className="h-5 w-5 shrink-0 opacity-75" aria-hidden="true" />
                    {!collapsed ? <span className="truncate">{label}</span> : null}
                  </span>
                  {!collapsed ? (
                    <Badge
                      variant="muted"
                      className="border-rail-muted/30 bg-rail-active/40 px-1.5 py-0 text-[10px] text-rail-muted"
                    >
                      {t('common.comingSoonPhase12')}
                    </Badge>
                  ) : null}
                </div>
              );

              return (
                <li key={item.id}>
                  {collapsed ? (
                    <Tooltip>
                      <TooltipTrigger asChild>{deferredRow}</TooltipTrigger>
                      <TooltipContent side="right">
                        {label} ({t('common.comingSoonPhase12')})
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    deferredRow
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/**
 * Approved Business Admin Layout Shell (§10):
 *  - Expanded sidebar: 232px; Collapsed sidebar: 72px; Header height: 64px
 *  - Mobile margin: 16px (px-4); Desktop margin: 32px (lg:px-8); Content max: 1440px
 *  - Logical-start drawer for <1024px viewports (mirrors automatically in Urdu RTL)
 */
export function BusinessShell({ children }: { readonly children: React.ReactNode }) {
  const tCommon = useTranslations('common');
  const tBrand = useTranslations('brand');
  const tNav = useTranslations('nav');
  const { tenantId, context } = useTenant();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const permissions = context?.permissions ?? [];
  const businessName = context?.business.name ?? tenantId;

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      <a href="#main-content" className="skip-link">
        {tBrand('skipToContent')}
      </a>

      {/* Desktop persistent collapsible evergreen rail (232px / 72px) */}
      <aside
        data-testid="business-sidebar"
        data-collapsed={collapsed ? 'true' : 'false'}
        className={cn(
          'hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:shrink-0 lg:flex-col border-e border-border bg-rail text-rail-foreground transition-[width] duration-150',
          collapsed ? 'lg:w-[72px]' : 'lg:w-[232px]',
        )}
      >
        <div
          className={cn(
            'flex h-[64px] shrink-0 items-center border-b border-rail-active/70 px-3',
            collapsed ? 'justify-center' : 'justify-between',
          )}
        >
          <Link
            href={`/b/${tenantId}`}
            aria-label={collapsed ? tBrand('name') : undefined}
            className="min-w-0 focus-visible:outline-[3px] focus-visible:outline-focus rounded-[8px]"
          >
            <BrandMark compact={collapsed} inverted />
          </Link>
        </div>

        <SidebarNavigation tenantId={tenantId} permissions={permissions} collapsed={collapsed} />

        <div className="border-t border-rail-active/70 p-2.5">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? tCommon('expandSidebar') : tCommon('collapseSidebar')}
            aria-expanded={!collapsed}
            data-testid="sidebar-collapse-toggle"
            className={cn(
              'flex min-h-[44px] w-full cursor-pointer items-center gap-2 rounded-[8px] px-3 text-sm font-medium text-rail-foreground hover:bg-rail-active/70 focus-visible:outline-[3px] focus-visible:outline-focus',
              collapsed && 'justify-center px-2',
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-5 w-5 shrink-0 rtl:rotate-180" aria-hidden="true" />
            ) : (
              <>
                <PanelLeftClose className="h-5 w-5 shrink-0 rtl:rotate-180" aria-hidden="true" />
                <span className="truncate">{tCommon('collapseSidebar')}</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile logical-start navigation drawer (<1024px) */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="start"
          closeLabel={tCommon('close')}
          className="bg-rail p-0 text-rail-foreground border-e-0"
          data-testid="mobile-nav-drawer"
        >
          <SheetTitle className="sr-only">{tNav('businessRegion')}</SheetTitle>
          <SheetDescription className="sr-only">{businessName}</SheetDescription>
          <div className="flex h-[64px] items-center border-b border-rail-active/70 px-4 pe-12">
            <BrandMark inverted />
          </div>
          <SidebarNavigation
            tenantId={tenantId}
            permissions={permissions}
            collapsed={false}
            onNavigate={() => setMobileOpen(false)}
          />
        </SheetContent>
      </Sheet>

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-surface">
          <div className="flex min-h-[64px] flex-wrap items-center justify-between gap-2 px-4 py-2 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <Button
                variant="secondary"
                size="icon"
                className="lg:hidden"
                aria-label={tCommon('openMenu')}
                onClick={() => setMobileOpen(true)}
                data-testid="mobile-menu-trigger"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </Button>
              <BusinessSwitcher />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <ThemeToggle />
              <LanguageToggle />
              <UserMenu />
            </div>
          </div>

          <div className="border-t border-border/70 bg-surface/60 px-4 py-2.5 lg:px-8">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
              <Breadcrumb
                ariaLabel={tNav('breadcrumb')}
                items={[
                  { label: tCommon('allBusinesses'), href: '/business/select' },
                  { label: businessName, href: `/b/${tenantId}` },
                  { label: tNav('items.dashboard') },
                ]}
              />
              {context ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {context.membership.roles.map((r) => (
                    <Badge key={r.id} variant="default">
                      {r.name}
                    </Badge>
                  ))}
                  <Badge variant="secondary" dir="ltr" className="ltr-isolate">
                    {context.business.currency}
                  </Badge>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 outline-none lg:px-8 lg:py-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
