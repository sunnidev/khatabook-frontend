'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FormField, PasswordInput } from '@/components/forms/form-field';
import { RedirectIfAuthenticated } from '@/components/auth/route-guards';
import { ApiError } from '@/lib/api/errors';
import { useAuth } from '@/lib/auth/provider';
import { sanitizeNextPath } from '@/lib/auth/redirect';
import { loginSchema } from '@/lib/auth/schemas';

type LoginValues = z.infer<typeof loginSchema>;

function LoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations('auth.login');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const { login, sessionExpired, dismissSessionExpired } = useAuth();
  const [formError, setFormError] = React.useState<{
    readonly message: string;
    readonly requestId?: string | null;
  } | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginValues) => {
    setFormError(null);
    dismissSessionExpired();
    try {
      await login(values.email, values.password);
      const destination = sanitizeNextPath(searchParams.get('next'), '/business/select');
      router.replace(destination);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields.length > 0) {
          for (const f of err.fields) {
            if (f.field === 'email' || f.field === 'password') {
              setError(f.field, { message: f.message });
            }
          }
          return;
        }
        if (err.status === 401) {
          setFormError({ message: t('invalidCredentials'), requestId: err.requestId });
          return;
        }
        if (err.status === 429) {
          setFormError({
            message:
              err.retryAfterSeconds !== null
                ? tErrors('RATE_LIMITED', { seconds: err.retryAfterSeconds })
                : t('rateLimited'),
            requestId: err.requestId,
          });
          return;
        }
        if (err.isUnavailable) {
          setFormError({ message: tErrors('DEPENDENCY_UNAVAILABLE'), requestId: err.requestId });
          return;
        }
        setFormError({
          message: err.detail || tErrors('INTERNAL_ERROR'),
          requestId: err.requestId,
        });
        return;
      }
      setFormError({ message: tErrors('NETWORK_ERROR') });
    }
  };

  return (
    <RedirectIfAuthenticated>
      <Card data-screen-id="WEB-B-001">
        <CardHeader>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight text-foreground">
            {t('title')}
          </h1>
          <CardDescription>{t('subtitle')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {sessionExpired ? <Alert variant="warning">{t('sessionExpiredNotice')}</Alert> : null}
          {formError ? (
            <Alert variant="error">
              <p>{formError.message}</p>
              {formError.requestId ? (
                <p className="mt-1 text-xs text-muted">
                  {tCommon('requestId')}:{' '}
                  <span className="ltr-isolate font-mono">{formError.requestId}</span>
                </p>
              ) : null}
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            <FormField
              id="login-email"
              label={t('emailLabel')}
              error={errors.email?.message}
              required
            >
              <Input
                id="login-email"
                type="email"
                dir="ltr"
                autoComplete="email"
                placeholder={t('emailPlaceholder')}
                aria-invalid={errors.email ? 'true' : undefined}
                aria-describedby={errors.email ? 'login-email-error' : undefined}
                className="ltr-isolate"
                {...register('email')}
              />
            </FormField>

            <FormField
              id="login-password"
              label={t('passwordLabel')}
              error={errors.password?.message}
              required
            >
              <PasswordInput
                id="login-password"
                autoComplete="current-password"
                showLabel={tCommon('showPassword')}
                hideLabel={tCommon('hidePassword')}
                aria-invalid={errors.password ? 'true' : undefined}
                aria-describedby={errors.password ? 'login-password-error' : undefined}
                {...register('password')}
              />
            </FormField>

            <div className="flex items-center justify-between text-sm">
              <Link
                href="/forgot-password"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                {t('forgotLink')}
              </Link>
              <Link
                href="/verify-email"
                className="font-medium text-muted underline-offset-4 hover:text-primary hover:underline"
              >
                {t('verifyLink')}
              </Link>
            </div>

            <Button type="submit" size="prominent" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? t('submitting') : t('submit')}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="justify-center border-t border-border pt-4 text-sm text-muted">
          <span>{t('noAccount')}</span>
          <Link
            href="/register"
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t('registerLink')}
          </Link>
        </CardFooter>
      </Card>
    </RedirectIfAuthenticated>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={null}>
      <LoginView />
    </React.Suspense>
  );
}
