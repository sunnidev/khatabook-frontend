'use client';

import * as React from 'react';
import Link from 'next/link';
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
import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { registerSchema } from '@/lib/auth/schemas';

type RegisterValues = z.infer<typeof registerSchema>;

function RegisterView() {
  const t = useTranslations('auth.register');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const [submitted, setSubmitted] = React.useState(false);
  const [formError, setFormError] = React.useState<{
    readonly message: string;
    readonly requestId?: string | null;
  } | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: '', password: '', confirmPassword: '' },
  });

  const onSubmit = async (values: RegisterValues) => {
    setFormError(null);
    try {
      // Strictly send only approved backend fields { email, password } (§20)
      await apiClient.register({ email: values.email, password: values.password });
      setSubmitted(true);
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
        if (err.status === 429) {
          setFormError({
            message:
              err.retryAfterSeconds !== null
                ? tErrors('RATE_LIMITED', { seconds: err.retryAfterSeconds })
                : tErrors('RATE_LIMITED_GENERIC'),
            requestId: err.requestId,
          });
          return;
        }
        setFormError({
          message: err.isUnavailable
            ? tErrors('DEPENDENCY_UNAVAILABLE')
            : err.detail || tErrors('INTERNAL_ERROR'),
          requestId: err.requestId,
        });
        return;
      }
      setFormError({ message: tErrors('NETWORK_ERROR') });
    }
  };

  return (
    <RedirectIfAuthenticated>
      <Card data-screen-id="WEB-B-002">
        <CardHeader>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight text-foreground">
            {t('title')}
          </h1>
          <CardDescription>{t('subtitle')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {submitted ? (
            <div className="space-y-4">
              <Alert variant="success" title={t('successTitle')}>
                {t('successDetail')}
              </Alert>
              <Button asChild size="prominent" className="w-full">
                <Link href="/verify-email">{t('goToVerify')}</Link>
              </Button>
            </div>
          ) : (
            <>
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
                  id="register-email"
                  label={t('emailLabel')}
                  error={errors.email?.message}
                  required
                >
                  <Input
                    id="register-email"
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    placeholder="owner@business.pk"
                    aria-invalid={errors.email ? 'true' : undefined}
                    aria-describedby={errors.email ? 'register-email-error' : undefined}
                    className="ltr-isolate"
                    {...register('email')}
                  />
                </FormField>

                <FormField
                  id="register-password"
                  label={t('passwordLabel')}
                  hint={t('policyHint')}
                  error={errors.password?.message}
                  required
                >
                  <PasswordInput
                    id="register-password"
                    autoComplete="new-password"
                    showLabel={tCommon('showPassword')}
                    hideLabel={tCommon('hidePassword')}
                    aria-invalid={errors.password ? 'true' : undefined}
                    aria-describedby={
                      errors.password ? 'register-password-error' : 'register-password-hint'
                    }
                    {...register('password')}
                  />
                </FormField>

                <FormField
                  id="register-confirm-password"
                  label={t('confirmPasswordLabel')}
                  error={errors.confirmPassword?.message}
                  required
                >
                  <PasswordInput
                    id="register-confirm-password"
                    autoComplete="new-password"
                    showLabel={tCommon('showPassword')}
                    hideLabel={tCommon('hidePassword')}
                    aria-invalid={errors.confirmPassword ? 'true' : undefined}
                    aria-describedby={
                      errors.confirmPassword ? 'register-confirm-password-error' : undefined
                    }
                    {...register('confirmPassword')}
                  />
                </FormField>

                <Button type="submit" size="prominent" className="w-full" disabled={isSubmitting}>
                  {isSubmitting ? t('submitting') : t('submit')}
                </Button>
              </form>
            </>
          )}
        </CardContent>
        <CardFooter className="justify-center border-t border-border pt-4 text-sm text-muted">
          <span>{t('hasAccount')}</span>
          <Link
            href="/login"
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t('loginLink')}
          </Link>
        </CardFooter>
      </Card>
    </RedirectIfAuthenticated>
  );
}

export default function RegisterPage() {
  return (
    <React.Suspense fallback={null}>
      <RegisterView />
    </React.Suspense>
  );
}
