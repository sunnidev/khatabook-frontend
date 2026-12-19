'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowRight, Building2, MailCheck, PlusCircle, User } from 'lucide-react';
import { apiClient, type MembershipSummary } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { useAuth } from '@/lib/auth/provider';
import { queryKeys } from '@/lib/query/keys';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';

function statusBadgeVariant(status: string) {
  if (status === 'ACTIVE') return 'success' as const;
  if (status === 'SUSPENDED') return 'warning' as const;
  return 'error' as const;
}

export default function BusinessSelectPage() {
  const t = useTranslations('business.select');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const { user } = useAuth();

  const membershipsQuery = useQuery({
    queryKey: user ? queryKeys.me.memberships(user.userId) : ['me', 'anonymous', 'memberships'],
    queryFn: async ({ signal }) => (await apiClient.getMemberships(signal)).data.data,
    enabled: user !== null,
  });

  if (membershipsQuery.isLoading || !user) {
    return <LoadingState />;
  }

  if (membershipsQuery.isError) {
    return (
      <ErrorState
        description={
          membershipsQuery.error instanceof ApiError
            ? membershipsQuery.error.detail
            : tErrors('DEPENDENCY_UNAVAILABLE')
        }
        requestId={
          membershipsQuery.error instanceof ApiError ? membershipsQuery.error.requestId : null
        }
        action={{ label: tCommon('retry'), onClick: () => void membershipsQuery.refetch() }}
      />
    );
  }

  const memberships: readonly MembershipSummary[] = membershipsQuery.data ?? [];

  return (
    <div className="space-y-6" data-screen-id="WEB-B-006">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('title')}</h1>
          <p className="text-sm text-muted">{t('subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild>
            <Link href="/business/new">
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>{tCommon('createBusiness')}</span>
            </Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/invitations/accept">
              <MailCheck className="h-4 w-4" aria-hidden="true" />
              <span>{tCommon('acceptInvitation')}</span>
            </Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/account">
              <User className="h-4 w-4" aria-hidden="true" />
              <span>{tCommon('accountSettings')}</span>
            </Link>
          </Button>
        </div>
      </div>

      {memberships.length === 0 ? (
        <EmptyState
          title={t('emptyTitle')}
          description={t('emptyDesc')}
          action={{ label: tCommon('createBusiness'), href: '/business/new' }}
          secondaryAction={{ label: tCommon('acceptInvitation'), href: '/invitations/accept' }}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {memberships.map((m) => (
            <Card
              key={m.membershipId}
              data-testid={`membership-card-${m.slug}`}
              className="flex flex-col justify-between"
            >
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-soft text-primary">
                      <Building2 className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">{m.name}</CardTitle>
                      <CardDescription dir="ltr" className="ltr-isolate truncate font-mono text-xs">
                        {m.slug}
                      </CardDescription>
                    </div>
                  </div>
                  <Badge variant={statusBadgeVariant(m.businessStatus)}>{m.businessStatus}</Badge>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span>{t('membershipStatus')}</span>
                  <Badge variant={statusBadgeVariant(m.membershipStatus)}>
                    {m.membershipStatus}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted">{t('rolesLabel')}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {m.roles.map((role) => (
                      <Badge key={role} variant="default">
                        {role}
                      </Badge>
                    ))}
                  </div>
                </div>
                {!m.selectable ? (
                  <p className="text-xs font-medium text-warning">{t('unavailableReason')}</p>
                ) : null}
              </CardContent>

              <CardFooter className="border-t border-border pt-4">
                {m.selectable ? (
                  <Button asChild className="w-full justify-between">
                    <Link href={`/b/${m.tenantId}`}>
                      <span>{t('openWorkspace')}</span>
                      <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : (
                  <Button variant="secondary" disabled className="w-full">
                    {t('openWorkspace')}
                  </Button>
                )}
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
