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
import { FormField } from '@/components/forms/form-field';
import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { forgotPasswordSchema } from '@/lib/auth/schemas';

type ForgotValues = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const t = useTranslations('auth.forgot');
  const tErrors = useTranslations('errors');
  const [submitted, setSubmitted] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ForgotValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (values: ForgotValues) => {
    setFormError(null);
    try {
      await apiClient.requestRecovery({ email: values.email });
      setSubmitted(true);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields.some((f) => f.field === 'email')) {
          const msg = err.fields.find((f) => f.field === 'email')?.message;
          setError('email', { message: msg ?? tErrors('INVALID_REQUEST') });
          return;
        }
        if (err.status === 429) {
          setFormError(
            err.retryAfterSeconds !== null
              ? tErrors('RATE_LIMITED', { seconds: err.retryAfterSeconds })
              : tErrors('RATE_LIMITED_GENERIC'),
          );
          return;
        }
        setFormError(err.isUnavailable ? tErrors('DEPENDENCY_UNAVAILABLE') : err.detail);
        return;
      }
      setFormError(tErrors('NETWORK_ERROR'));
    }
  };

  return (
    <Card data-screen-id="WEB-B-003">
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
              <Link href="/reset-password">{t('goToReset')}</Link>
            </Button>
          </div>
        ) : (
          <>
            {formError ? <Alert variant="error">{formError}</Alert> : null}
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
              <FormField
                id="forgot-email"
                label={t('emailLabel')}
                error={errors.email?.message}
                required
              >
                <Input
                  id="forgot-email"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  placeholder="owner@business.pk"
                  aria-invalid={errors.email ? 'true' : undefined}
                  aria-describedby={errors.email ? 'forgot-email-error' : undefined}
                  className="ltr-isolate"
                  {...register('email')}
                />
              </FormField>

              <Button type="submit" size="prominent" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? t('submitting') : t('submit')}
              </Button>
            </form>
          </>
        )}
      </CardContent>
      <CardFooter className="justify-center border-t border-border pt-4 text-sm">
        <Link
          href="/login"
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          {t('backToLogin')}
        </Link>
      </CardFooter>
    </Card>
  );
}
