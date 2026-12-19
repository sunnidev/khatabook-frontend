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
import { Separator } from '@/components/ui/separator';
import { FormField } from '@/components/forms/form-field';
import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { forgotPasswordSchema, verifyEmailSchema } from '@/lib/auth/schemas';

type VerifyValues = z.infer<typeof verifyEmailSchema>;
type ResendValues = z.infer<typeof forgotPasswordSchema>;

function VerifyEmailView() {
  const searchParams = useSearchParams();
  const t = useTranslations('auth.verify');
  const tErrors = useTranslations('errors');
  const [verified, setVerified] = React.useState(false);
  const [verifyError, setVerifyError] = React.useState<string | null>(null);
  const [resendDone, setResendDone] = React.useState(false);
  const [resendError, setResendError] = React.useState<string | null>(null);

  const initialProof = searchParams.get('proof') ?? '';

  const verifyForm = useForm<VerifyValues>({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: { proof: initialProof },
  });

  const resendForm = useForm<ResendValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onVerify = async (values: VerifyValues) => {
    setVerifyError(null);
    try {
      await apiClient.verifyEmail({ proof: values.proof });
      setVerified(true);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 400 || err.status === 401 || err.status === 404) {
          setVerifyError(t('invalidProof'));
          return;
        }
        if (err.status === 429) {
          setVerifyError(
            err.retryAfterSeconds !== null
              ? tErrors('RATE_LIMITED', { seconds: err.retryAfterSeconds })
              : tErrors('RATE_LIMITED_GENERIC'),
          );
          return;
        }
        setVerifyError(err.isUnavailable ? tErrors('DEPENDENCY_UNAVAILABLE') : err.detail);
        return;
      }
      setVerifyError(tErrors('NETWORK_ERROR'));
    }
  };

  const onResend = async (values: ResendValues) => {
    setResendError(null);
    setResendDone(false);
    try {
      await apiClient.resendVerification({ email: values.email });
      setResendDone(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setResendError(
          err.status === 429
            ? err.retryAfterSeconds !== null
              ? tErrors('RATE_LIMITED', { seconds: err.retryAfterSeconds })
              : tErrors('RATE_LIMITED_GENERIC')
            : err.isUnavailable
              ? tErrors('DEPENDENCY_UNAVAILABLE')
              : err.detail,
        );
        return;
      }
      setResendError(tErrors('NETWORK_ERROR'));
    }
  };

  return (
    <Card>
      <CardHeader>
        <h1 className="text-2xl font-semibold leading-tight tracking-tight text-foreground">
          {t('title')}
        </h1>
        <CardDescription>{t('subtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {verified ? (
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
            {verifyError ? <Alert variant="error">{verifyError}</Alert> : null}
            <form onSubmit={verifyForm.handleSubmit(onVerify)} noValidate className="space-y-4">
              <FormField
                id="verify-proof"
                label={t('proofLabel')}
                error={verifyForm.formState.errors.proof?.message}
                required
              >
                <Input
                  id="verify-proof"
                  type="text"
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t('proofPlaceholder')}
                  aria-invalid={verifyForm.formState.errors.proof ? 'true' : undefined}
                  aria-describedby={
                    verifyForm.formState.errors.proof ? 'verify-proof-error' : undefined
                  }
                  className="ltr-isolate font-mono text-sm"
                  {...verifyForm.register('proof')}
                />
              </FormField>

              <Button
                type="submit"
                size="prominent"
                className="w-full"
                disabled={verifyForm.formState.isSubmitting}
              >
                {verifyForm.formState.isSubmitting ? t('submitting') : t('submit')}
              </Button>
            </form>

            <Separator />

            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-foreground">{t('resendTitle')}</h2>
              {resendDone ? <Alert variant="info">{t('resendDone')}</Alert> : null}
              {resendError ? <Alert variant="error">{resendError}</Alert> : null}
              <form onSubmit={resendForm.handleSubmit(onResend)} noValidate className="space-y-3">
                <FormField
                  id="resend-email"
                  label={t('resendEmailLabel')}
                  error={resendForm.formState.errors.email?.message}
                >
                  <Input
                    id="resend-email"
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    placeholder="owner@business.pk"
                    aria-invalid={resendForm.formState.errors.email ? 'true' : undefined}
                    className="ltr-isolate"
                    {...resendForm.register('email')}
                  />
                </FormField>
                <Button
                  type="submit"
                  variant="secondary"
                  className="w-full"
                  disabled={resendForm.formState.isSubmitting}
                >
                  {t('resendSubmit')}
                </Button>
              </form>
            </div>
          </>
        )}
      </CardContent>
      <CardFooter className="justify-center border-t border-border pt-4 text-sm">
        <Link
          href="/login"
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          {t('goToLogin')}
        </Link>
      </CardFooter>
    </Card>
  );
}

export default function VerifyEmailPage() {
  return (
    <React.Suspense fallback={null}>
      <VerifyEmailView />
    </React.Suspense>
  );
}
