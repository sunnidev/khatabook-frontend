'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Building2, Clock, ShieldCheck, FilePlus2, Banknote, Users, BookOpen } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { useAuth } from '@/lib/auth/provider';
import { hasPermission } from '@/lib/permissions/catalog';
import { queryKeys } from '@/lib/query/keys';
import { useTenant } from '@/lib/tenant/provider';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { AdvanceIndicator, MoneyDisplay } from '@/components/money';
import { ErrorState, LoadingState } from '@/components/states';

import { Go, Metrics, Panel, bar } from '@/features/business/ui';
import { useLocale } from 'next-intl';
export default function BusinessLandingPage() {
  const ur = useLocale() === 'ur';
  const t = useTranslations('business.shell');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const { user } = useAuth();
  const { tenantId, context, permissions } = useTenant();

  const canReadDashboard = hasPermission(permissions, 'dashboard.read');

  const dashboardQuery = useQuery({
    queryKey: user
      ? queryKeys.tenant.dashboard(tenantId, user.userId)
      : ['tenant', tenantId, 'anonymous', 'dashboard'],
    queryFn: async ({ signal }) => (await apiClient.getDashboard(tenantId, {}, signal)).data.data,
    enabled: user !== null && context !== null && canReadDashboard,
    staleTime: 0,
  });

  if (!context) return <LoadingState />;

  const { business, membership } = context;

  return (
    <div className="space-y-6" data-screen-id="WEB-B-007" data-tenant-id={business.id}>
      {/* Workspace Heading */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold tracking-wider text-muted uppercase">
            {t('welcome')}
          </p>
          <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">
            {business.name}
          </h1>
          <p className="text-sm text-muted">
            <span dir="ltr" className="ltr-isolate font-mono">
              {business.slug}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success">{business.status}</Badge>
          <Badge variant="secondary" dir="ltr" className="ltr-isolate">
            {business.currency}
          </Badge>
          <Badge variant="muted" dir="ltr" className="ltr-isolate">
            {business.timezone}
          </Badge>
        </div>
      </div>
      <div className={bar}>
        {permissions.has('invoices.create') &&
          permissions.has('invoices.read') &&
          permissions.has('customers.read') && (
            <Go to="invoices/new" action>
              <FilePlus2 aria-hidden="true" size={18} />
              {ur ? 'نیا بل' : 'New invoice'}
            </Go>
          )}
        {permissions.has('payments.read') && (
          <Go to="payments" action>
            <Banknote aria-hidden="true" size={18} />
            {ur ? 'ادائیگیاں' : 'Payments'}
          </Go>
        )}
        {permissions.has('customers.read') && (
          <Go to="customers" action>
            <Users aria-hidden="true" size={18} />
            {ur ? 'گاہک' : 'Customers'}
          </Go>
        )}
        {permissions.has('ledger.read') && (
          <Go to="khata" action>
            <BookOpen aria-hidden="true" size={18} />
            {ur ? 'ڈیجیٹل کھاتہ' : 'Digital Khata'}
          </Go>
        )}
      </div>{' '}
      {/* Authorized Live Financial Summary (strictly gated on dashboard.read) */}
      {canReadDashboard ? (
        dashboardQuery.isLoading ? (
          <LoadingState />
        ) : dashboardQuery.isError ? (
          <ErrorState
            description={
              dashboardQuery.error instanceof ApiError
                ? dashboardQuery.error.detail
                : tErrors('DEPENDENCY_UNAVAILABLE')
            }
            requestId={
              dashboardQuery.error instanceof ApiError ? dashboardQuery.error.requestId : null
            }
            action={{ label: tCommon('retry'), onClick: () => void dashboardQuery.refetch() }}
          />
        ) : dashboardQuery.data ? (
          <section aria-labelledby="live-summary-heading" className="space-y-4">
            <div className="space-y-0.5">
              <h2 id="live-summary-heading" className="text-lg font-semibold text-foreground">
                {ur ? 'مالی خلاصہ' : 'Financial summary'}
              </h2>
              <p className="text-xs text-muted">
                {t('liveSummarySubtitle', {
                  today: dashboardQuery.data.today,
                  timezone: dashboardQuery.data.timezone,
                })}
              </p>
            </div>

            {/* Hero Ledger Green Balance + Core Position Cards */}
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="rounded-[16px] bg-hero p-6 text-rail-foreground shadow-card lg:col-span-5">
                <p className="text-xs font-semibold tracking-wider text-rail-muted uppercase">
                  {t('receivables')}
                </p>
                <div className="mt-3">
                  <MoneyDisplay amount={dashboardQuery.data.totalReceivables} size="hero" />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <AdvanceIndicator
                    label={t('customerAdvances')}
                    amount={dashboardQuery.data.customerAdvances}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>{t('payables')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <MoneyDisplay
                      amount={dashboardQuery.data.totalPayables}
                      kind="payable"
                      size="lg"
                    />
                    <div>
                      <AdvanceIndicator
                        label={t('supplierAdvances')}
                        amount={dashboardQuery.data.supplierAdvances}
                      />
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>{t('cashAndBank')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-muted">{ur ? 'نقد' : 'Cash'}</span>
                      <MoneyDisplay amount={dashboardQuery.data.cashBalance} size="md" />
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-muted">{ur ? 'بینک' : 'Bank'}</span>
                      <MoneyDisplay amount={dashboardQuery.data.bankBalance} size="md" />
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>{t('periodIncome')}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <MoneyDisplay
                      amount={dashboardQuery.data.periodIncome}
                      kind="receivable"
                      size="lg"
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription>{t('periodExpenses')}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <MoneyDisplay
                      amount={dashboardQuery.data.periodExpenses}
                      kind="debit"
                      size="lg"
                    />
                  </CardContent>
                </Card>
              </div>
            </div>

            <Panel title={(ur ? 'آج' : 'Today') + ' · ' + dashboardQuery.data.today}>
              <Metrics
                rows={[
                  [ur ? 'فروخت' : 'Sales', dashboardQuery.data.todaySales],
                  [ur ? 'وصولی' : 'Collections', dashboardQuery.data.todayCollections],
                  [ur ? 'ادائیگی' : 'Disbursements', dashboardQuery.data.todayDisbursements],
                  [ur ? 'اخراجات' : 'Expenses', dashboardQuery.data.todayExpenses],
                ]}
              />
            </Panel>
            <Panel title={dashboardQuery.data.from + ' – ' + dashboardQuery.data.to}>
              <Metrics
                rows={[
                  [
                    ur ? 'کاروباری نتیجہ' : 'Operating result',
                    dashboardQuery.data.periodOperatingResult,
                  ],
                  [ur ? 'نقد بہاؤ' : 'Net cash flow', dashboardQuery.data.periodNetCashFlow],
                  [
                    ur ? 'بقایا بل' : 'Open invoices outstanding',
                    dashboardQuery.data.invoiceSummary.openOutstanding,
                  ],
                ]}
              />
              <p>
                {ur ? 'میعاد گزر گئی' : 'Overdue'} ·{' '}
                {dashboardQuery.data.invoiceSummary.overdueCount} /{' '}
                {dashboardQuery.data.invoiceSummary.openCount}
              </p>
            </Panel>
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base">{t('recentActivity')}</CardTitle>
                  <Badge variant="default">
                    {t('openInvoices')}: {dashboardQuery.data.invoiceSummary.openCount}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                {dashboardQuery.data.recentTransactions.length === 0 ? (
                  <p className="text-sm text-muted">{t('noRecentActivity')}</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {dashboardQuery.data.recentTransactions.map((tx) => (
                      <li
                        key={tx.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{tx.description}</p>
                          <p dir="ltr" className="ltr-isolate text-xs text-muted">
                            {tx.bookDate}
                          </p>
                        </div>
                        <MoneyDisplay amount={tx.amount} size="sm" />
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </section>
        ) : null
      ) : (
        <Alert variant="warning">{t('noDashboardPermission')}</Alert>
      )}
      {/* Resolved Tenant Scope & Permissions Summary */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
              <CardTitle className="text-base">
                {t('permissionMatrixTitle', { count: context.permissions.length })}
              </CardTitle>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {membership.roles.map((r) => (
                <Badge key={r.id} variant="primary">
                  {r.name}
                </Badge>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 text-sm sm:grid-cols-3">
            <div className="flex items-center gap-2 text-muted">
              <Building2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>
                {t('bookCurrency')}:{' '}
                <strong className="text-foreground">{business.currency}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2 text-muted">
              <Clock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>
                {t('timezone')}:{' '}
                <strong dir="ltr" className="ltr-isolate text-foreground">
                  {business.timezone}
                </strong>
              </span>
            </div>
            <div className="text-muted">
              {t('activePermissions')}:{' '}
              <strong className="text-foreground">{context.permissions.length}</strong>
            </div>
          </div>

          <Separator />

          <details>
            <summary className="cursor-pointer py-2 font-medium">
              {ur ? 'تمام اختیارات' : 'View all permissions'}
            </summary>
            <div className="flex flex-wrap gap-1.5" data-testid="granted-permissions-list">
              {context.permissions.map((perm) => (
                <Badge
                  key={perm}
                  variant="muted"
                  dir="ltr"
                  className="ltr-isolate font-mono text-[11px]"
                >
                  {perm}
                </Badge>
              ))}
            </div>
          </details>
        </CardContent>
      </Card>
    </div>
  );
}
