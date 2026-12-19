'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FormField, PasswordInput } from '@/components/forms/form-field';
import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { resetPasswordSchema } from '@/lib/auth/schemas';

type ResetValues = z.infer<typeof resetPasswordSchema>;

function ResetPasswordView() {
  const searchParams = useSearchParams();
  const t = useTranslations('auth.reset');
  const tReg = useTranslations('auth.register');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const [done, setDone] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const initialProof = searchParams.get('proof') ?? '';

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { proof: initialProof, password: '', confirmPassword: '' },
  });

  const onSubmit = async (values: ResetValues) => {
    setFormError(null);
    try {
      await apiClient.resetPassword({ proof: values.proof, password: values.password });
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields.length > 0) {
          for (const f of err.fields) {
            if (f.field === 'proof' || f.field === 'password') {
              setError(f.field, { message: f.message });
            }
          }
          return;
        }
        if (err.status === 400 || err.status === 401 || err.status === 404) {
          setFormError(t('invalidProof'));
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
    <Card data-screen-id="WEB-B-004">
      <CardHeader>
        <h1 className="text-2xl font-semibold leading-tight tracking-tight text-foreground">
          {t('title')}
        </h1>
        <CardDescription>{t('subtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {done ? (
          <div className="space-y-4">
            <Alert variant="success" title={t('successTitle')}>
              {t('successDetail')}
            </Alert>
            <Button asChild size="prominent" className="w-full">
              <Link href="/login">{t('goToLogin')}</Link>
            </Button>
          </div>
        ) : (
          <>
            {formError ? <Alert variant="error">{formError}</Alert> : null}
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
              <FormField
                id="reset-proof"
                label={t('proofLabel')}
                error={errors.proof?.message}
                required
              >
                <Input
                  id="reset-proof"
                  type="text"
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t('proofPlaceholder')}
                  aria-invalid={errors.proof ? 'true' : undefined}
                  aria-describedby={errors.proof ? 'reset-proof-error' : undefined}
                  className="ltr-isolate font-mono text-sm"
                  {...register('proof')}
                />
              </FormField>

              <FormField
                id="reset-password"
                label={t('passwordLabel')}
                hint={tReg('policyHint')}
                error={errors.password?.message}
                required
              >
                <PasswordInput
                  id="reset-password"
                  autoComplete="new-password"
                  showLabel={tCommon('showPassword')}
                  hideLabel={tCommon('hidePassword')}
                  aria-invalid={errors.password ? 'true' : undefined}
                  aria-describedby={
                    errors.password ? 'reset-password-error' : 'reset-password-hint'
                  }
                  {...register('password')}
                />
              </FormField>

              <FormField
                id="reset-confirm-password"
                label={t('confirmPasswordLabel')}
                error={errors.confirmPassword?.message}
                required
              >
                <PasswordInput
                  id="reset-confirm-password"
                  autoComplete="new-password"
                  showLabel={tCommon('showPassword')}
                  hideLabel={tCommon('hidePassword')}
                  aria-invalid={errors.confirmPassword ? 'true' : undefined}
                  aria-describedby={
                    errors.confirmPassword ? 'reset-confirm-password-error' : undefined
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
      <CardFooter className="justify-between border-t border-border pt-4 text-sm">
        <Link
          href="/forgot-password"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          {t('requestNewLink')}
        </Link>
        <Link
          href="/login"
          className="font-medium text-muted underline-offset-4 hover:text-primary hover:underline"
        >
          {t('goToLogin')}
        </Link>
      </CardFooter>
    </Card>
  );
}

export default function ResetPasswordPage() {
  return (
    <React.Suspense fallback={null}>
      <ResetPasswordView />
    </React.Suspense>
  );
}
