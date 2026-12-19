'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { apiClient, type AcceptInvitationDto } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { useAuth } from '@/lib/auth/provider';
import { verifyEmailSchema } from '@/lib/auth/schemas';
import { queryKeys } from '@/lib/query/keys';
import { AccountShell } from '@/components/layout/account-shell';
import { AuthShell } from '@/components/layout/auth-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/forms/form-field';
import { LoadingState } from '@/components/states';

type AcceptValues = z.infer<typeof verifyEmailSchema>;

function AcceptInvitationContent() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const t = useTranslations('business.invitation');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const { status, user } = useAuth();
  const [accepted, setAccepted] = React.useState<AcceptInvitationDto | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);

  const initialProof = searchParams.get('proof') ?? '';

  const form = useForm<AcceptValues>({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: { proof: initialProof },
  });

  const onSubmit = async (values: AcceptValues) => {
    setFormError(null);
    try {
      const res = await apiClient.acceptInvitation({ proof: values.proof });
      setAccepted(res.data.data);
      if (user) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.me.memberships(user.userId) });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if ([400, 403, 404, 409].includes(err.status)) {
          setFormError(t('failedDetail'));
          return;
        }
        setFormError(err.isUnavailable ? tErrors('DEPENDENCY_UNAVAILABLE') : err.detail);
        return;
      }
      setFormError(tErrors('NETWORK_ERROR'));
    }
  };

  if (status === 'loading') {
    return (
      <AuthShell>
        <LoadingState />
      </AuthShell>
    );
  }

  if (status !== 'authenticated' || !user) {
    return (
      <AuthShell>
        <Card>
          <CardHeader>
            <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
            <CardDescription>{t('subtitle')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert variant="info">{t('signInRequired')}</Alert>
            <Button asChild size="prominent" className="w-full">
              <Link href="/login?next=%2Finvitations%2Faccept">{t('signInButton')}</Link>
            </Button>
          </CardContent>
        </Card>
      </AuthShell>
    );
  }

  return (
    <AccountShell>
      <div className="mx-auto max-w-xl space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('title')}</h1>
          <p className="text-sm text-muted">{t('subtitle')}</p>
        </div>

        <Card>
          <CardContent className="space-y-4 p-6">
            {accepted ? (
              <div className="space-y-4">
                <Alert variant="success" title={t('acceptedTitle')}>
                  {t('acceptedDesc', { business: accepted.tenantName })}
                </Alert>
                <div className="flex flex-wrap gap-1.5">
                  {accepted.roles.map((r) => (
                    <Badge key={r.id} variant="default">
                      {r.name}
                    </Badge>
                  ))}
                </div>
                <Button asChild size="prominent" className="w-full">
                  <Link href={`/b/${accepted.tenantId}`}>{t('openBusiness')}</Link>
                </Button>
              </div>
            ) : (
              <>
                {formError ? <Alert variant="error">{formError}</Alert> : null}
                <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-4">
                  <FormField
                    id="invite-proof"
                    label={t('proofLabel')}
                    error={form.formState.errors.proof?.message}
                    required
                  >
                    <Input
                      id="invite-proof"
                      type="text"
                      dir="ltr"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={t('proofPlaceholder')}
                      aria-invalid={form.formState.errors.proof ? 'true' : undefined}
                      className="ltr-isolate font-mono text-sm"
                      {...form.register('proof')}
                    />
                  </FormField>

                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="submit" size="prominent" disabled={form.formState.isSubmitting}>
                      {form.formState.isSubmitting ? t('submitting') : t('submit')}
                    </Button>
                    <Button asChild variant="secondary">
                      <Link href="/business/select">{tCommon('cancel')}</Link>
                    </Button>
                  </div>
                </form>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </AccountShell>
  );
}

export default function AcceptInvitationPage() {
  return (
    <React.Suspense fallback={null}>
      <AcceptInvitationContent />
    </React.Suspense>
  );
}
