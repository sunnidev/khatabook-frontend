'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Laptop, LogOut, ShieldCheck } from 'lucide-react';
import { apiClient, type SessionRecord } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { useAuth } from '@/lib/auth/provider';
import { changePasswordSchema } from '@/lib/auth/schemas';
import { queryKeys } from '@/lib/query/keys';
import { Alert } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from '@/components/ui/toast';
import { FormField, PasswordInput } from '@/components/forms/form-field';
import { ErrorState, LoadingState } from '@/components/states';

type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

function formatIso(value: string | number): string {
  const date = typeof value === 'number' ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export default function AccountPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useTranslations('account');
  const tCommon = useTranslations('common');
  const tReg = useTranslations('auth.register');
  const tErrors = useTranslations('errors');
  const { user, logout, logoutAll, changePassword, revokeSession } = useAuth();
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [passwordError, setPasswordError] = React.useState<string | null>(null);
  const [busySessionId, setBusySessionId] = React.useState<string | null>(null);
  const [logoutAllBusy, setLogoutAllBusy] = React.useState(false);

  const sessionsQuery = useQuery({
    queryKey: user ? queryKeys.me.sessions(user.userId) : ['me', 'anonymous', 'sessions'],
    queryFn: async ({ signal }) => (await apiClient.getSessions(signal)).data,
    enabled: user !== null,
  });

  const passwordForm = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmNewPassword: '' },
  });

  if (!user) return <LoadingState />;

  const handleRevokeSession = async (session: SessionRecord) => {
    setActionError(null);
    setBusySessionId(session.id);
    try {
      await revokeSession(session.id, session.current);
      toast.success(t('sessionRevoked'));
      if (session.current) {
        router.replace('/login');
        return;
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.me.sessions(user.userId) });
    } catch (err) {
      if (err instanceof ApiError) {
        setActionError(err.detail || tErrors('INTERNAL_ERROR'));
      } else {
        setActionError(tErrors('NETWORK_ERROR'));
      }
    } finally {
      setBusySessionId(null);
    }
  };

  const handleLogoutCurrent = async () => {
    setActionError(null);
    await logout();
    router.replace('/login');
  };

  const handleLogoutAll = async () => {
    setActionError(null);
    setLogoutAllBusy(true);
    try {
      await logoutAll();
      router.replace('/login');
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        // Verified in backend sessions.ts:181 — logout-all enforces 5-minute recent authentication
        setActionError(t('logoutAllRecentDenied'));
      } else if (err instanceof ApiError) {
        setActionError(err.detail || tErrors('INTERNAL_ERROR'));
      } else {
        setActionError(tErrors('NETWORK_ERROR'));
      }
    } finally {
      setLogoutAllBusy(false);
    }
  };

  const onChangePassword = async (values: ChangePasswordValues) => {
    setPasswordError(null);
    try {
      // Verified in backend sessions.ts:192 — verifies currentPassword (not 5-min recent-auth),
      // revokes all sessions, and clears web cookies
      await changePassword(values.currentPassword, values.newPassword);
      toast.success(t('passwordChanged'));
      router.replace('/login');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields.length > 0) {
          for (const f of err.fields) {
            if (f.field === 'currentPassword' || f.field === 'newPassword') {
              passwordForm.setError(f.field, { message: f.message });
            }
          }
          return;
        }
        if (err.status === 401) {
          setPasswordError(t('currentPasswordInvalid'));
          return;
        }
        if (err.status === 429) {
          setPasswordError(
            err.retryAfterSeconds !== null
              ? tErrors('RATE_LIMITED', { seconds: err.retryAfterSeconds })
              : tErrors('RATE_LIMITED_GENERIC'),
          );
          return;
        }
        setPasswordError(err.detail || tErrors('INTERNAL_ERROR'));
        return;
      }
      setPasswordError(tErrors('NETWORK_ERROR'));
    }
  };

  return (
    <div className="space-y-6" data-screen-id="WEB-B-023">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('title')}</h1>
        <p className="text-sm text-muted">{t('subtitle')}</p>
      </div>

      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      {/* Verified Identity Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
              <CardTitle>{t('identityCard')}</CardTitle>
            </div>
            <Badge variant="success">{tCommon('verified')}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs font-medium text-muted">{t('email')}</dt>
              <dd dir="ltr" className="ltr-isolate mt-1 text-sm font-semibold break-all">
                {user.email}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted">{t('status')}</dt>
              <dd className="mt-1 text-sm font-semibold text-success">
                {user.emailVerified ? tCommon('verified') : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted">{t('clientProfile')}</dt>
              <dd className="mt-1 text-sm font-semibold uppercase">{user.client}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted">{t('authenticatedAt')}</dt>
              <dd dir="ltr" className="ltr-isolate mt-1 text-sm font-semibold">
                {formatIso(user.authenticatedAt)}
              </dd>
            </div>
          </dl>

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => void handleLogoutCurrent()}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{t('logoutCurrent')}</span>
            </Button>

            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" disabled={logoutAllBusy}>
                  {t('logoutAll')}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t('logoutAllTitle')}</AlertDialogTitle>
                  <AlertDialogDescription>{t('logoutAllBody')}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{tCommon('cancel')}</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={() => void handleLogoutAll()}>
                    {tCommon('confirm')}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
          <p className="mt-2.5 text-xs text-muted">{t('logoutAllRecentHint')}</p>
        </CardContent>
      </Card>

      {/* Active Sessions Card */}
      <Card>
        <CardHeader>
          <CardTitle>{t('sessionsCard')}</CardTitle>
          <CardDescription>{t('sessionsDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          {sessionsQuery.isLoading ? (
            <LoadingState />
          ) : sessionsQuery.isError ? (
            <ErrorState
              description={
                sessionsQuery.error instanceof ApiError
                  ? sessionsQuery.error.detail
                  : tErrors('DEPENDENCY_UNAVAILABLE')
              }
              requestId={
                sessionsQuery.error instanceof ApiError ? sessionsQuery.error.requestId : null
              }
              action={{ label: tCommon('retry'), onClick: () => void sessionsQuery.refetch() }}
            />
          ) : (sessionsQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-muted">{t('noSessions')}</p>
          ) : (
            <div className="divide-y divide-border">
              {(sessionsQuery.data ?? []).map((session) => (
                <div
                  key={session.id}
                  data-testid={`session-row-${session.current ? 'current' : session.id}`}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-soft text-primary">
                      <Laptop className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">{session.device}</span>
                        {session.current ? (
                          <Badge variant="primary">{tCommon('current')}</Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted">
                        {t('created')}:{' '}
                        <span dir="ltr" className="ltr-isolate">
                          {formatIso(session.createdAt)}
                        </span>{' '}
                        · {t('lastActive')}:{' '}
                        <span dir="ltr" className="ltr-isolate">
                          {formatIso(session.lastActiveAt)}
                        </span>
                      </p>
                      <p className="text-xs text-muted">
                        {t('expires')}:{' '}
                        <span dir="ltr" className="ltr-isolate">
                          {formatIso(session.expiresAt)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant={session.current ? 'destructive' : 'secondary'}
                        size="compact"
                        disabled={busySessionId === session.id}
                      >
                        {t('revoke')}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>{t('revokeConfirmTitle')}</AlertDialogTitle>
                        <AlertDialogDescription>{t('revokeConfirmBody')}</AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>{tCommon('cancel')}</AlertDialogCancel>
                        <AlertDialogAction
                          variant="destructive"
                          onClick={() => void handleRevokeSession(session)}
                        >
                          {t('revoke')}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Change Passphrase Card */}
      <Card>
        <CardHeader>
          <CardTitle>{t('passwordCard')}</CardTitle>
          <CardDescription>{t('passwordDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="max-w-lg space-y-4">
          {passwordError ? <Alert variant="error">{passwordError}</Alert> : null}
          <form
            onSubmit={passwordForm.handleSubmit(onChangePassword)}
            noValidate
            className="space-y-4"
          >
            <FormField
              id="change-current-password"
              label={t('currentPassword')}
              error={passwordForm.formState.errors.currentPassword?.message}
              required
            >
              <PasswordInput
                id="change-current-password"
                autoComplete="current-password"
                showLabel={tCommon('showPassword')}
                hideLabel={tCommon('hidePassword')}
                aria-invalid={passwordForm.formState.errors.currentPassword ? 'true' : undefined}
                {...passwordForm.register('currentPassword')}
              />
            </FormField>

            <FormField
              id="change-new-password"
              label={t('newPassword')}
              hint={tReg('policyHint')}
              error={passwordForm.formState.errors.newPassword?.message}
              required
            >
              <PasswordInput
                id="change-new-password"
                autoComplete="new-password"
                showLabel={tCommon('showPassword')}
                hideLabel={tCommon('hidePassword')}
                aria-invalid={passwordForm.formState.errors.newPassword ? 'true' : undefined}
                {...passwordForm.register('newPassword')}
              />
            </FormField>

            <FormField
              id="change-confirm-password"
              label={t('confirmNewPassword')}
              error={passwordForm.formState.errors.confirmNewPassword?.message}
              required
            >
              <PasswordInput
                id="change-confirm-password"
                autoComplete="new-password"
                showLabel={tCommon('showPassword')}
                hideLabel={tCommon('hidePassword')}
                aria-invalid={passwordForm.formState.errors.confirmNewPassword ? 'true' : undefined}
                {...passwordForm.register('confirmNewPassword')}
              />
            </FormField>

            <Button type="submit" disabled={passwordForm.formState.isSubmitting}>
              {t('changePasswordSubmit')}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
