'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Controller, useForm } from 'react-hook-form';
import type { z } from 'zod';
import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { resolveIdempotentIntent, type IdempotentIntentState } from '@/lib/api/idempotency';
import { useAuth } from '@/lib/auth/provider';
import { COMMON_TIMEZONES, createBusinessSchema, slugifyBusinessName } from '@/lib/auth/schemas';
import { queryKeys } from '@/lib/query/keys';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from '@/components/ui/toast';
import { FormField } from '@/components/forms/form-field';

type CreateBusinessValues = z.infer<typeof createBusinessSchema>;

export default function BusinessOnboardingPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useTranslations('business.onboarding');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const { user } = useAuth();
  const [slugTouched, setSlugTouched] = React.useState(false);
  const [formError, setFormError] = React.useState<{
    readonly message: string;
    readonly isUnknownOutcome: boolean;
    readonly requestId?: string | null;
  } | null>(null);

  // Holds ONE durable Idempotency-Key per intentional payload so safe retries never duplicate (§23)
  const [activeIntent, setActiveIntent] = React.useState<IdempotentIntentState | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CreateBusinessValues>({
    resolver: zodResolver(createBusinessSchema),
    defaultValues: {
      name: '',
      slug: '',
      timezone: 'Asia/Karachi',
    },
  });

  const onSubmit = async (values: CreateBusinessValues) => {
    setFormError(null);
    const payload = {
      name: values.name.trim(),
      slug: values.slug.trim().toLowerCase(),
      timezone: values.timezone,
      currency: 'PKR' as const,
    };
    const intent = resolveIdempotentIntent(activeIntent, payload);
    setActiveIntent(intent);

    try {
      const res = await apiClient.createTenant(payload, intent.key);
      setActiveIntent(null);
      if (user) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.me.memberships(user.userId) });
      }
      toast.success(t('createdToast'));
      router.push(`/b/${res.data.data.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          // Conflict (duplicate slug or key reused with different body): reset intent so edited retry gets a fresh key
          setActiveIntent(null);
          setFormError({
            message: t('slugConflict'),
            isUnknownOutcome: false,
            requestId: err.requestId,
          });
          return;
        }
        if (err.isUnknownOutcome) {
          // Preserve intentRef.current so retrying reuses the exact same Idempotency-Key
          setFormError({
            message: t('unknownOutcome'),
            isUnknownOutcome: true,
            requestId: err.requestId,
          });
          return;
        }
        setFormError({
          message: err.detail || tErrors('INTERNAL_ERROR'),
          isUnknownOutcome: false,
          requestId: err.requestId,
        });
        return;
      }
      setFormError({ message: t('unknownOutcome'), isUnknownOutcome: true });
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6" data-screen-id="WEB-B-005">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('title')}</h1>
        <p className="text-sm text-muted">{t('subtitle')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('defaultsNotice')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {formError ? (
            <Alert variant={formError.isUnknownOutcome ? 'warning' : 'error'}>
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
            <FormField id="biz-name" label={t('nameLabel')} error={errors.name?.message} required>
              <Input
                id="biz-name"
                placeholder={t('namePlaceholder')}
                aria-invalid={errors.name ? 'true' : undefined}
                aria-describedby={errors.name ? 'biz-name-error' : undefined}
                {...register('name', {
                  onChange: (ev: React.ChangeEvent<HTMLInputElement>) => {
                    if (!slugTouched) {
                      setValue('slug', slugifyBusinessName(ev.target.value), {
                        shouldValidate: false,
                      });
                    }
                  },
                })}
              />
            </FormField>

            <FormField
              id="biz-slug"
              label={t('slugLabel')}
              hint={t('slugHint')}
              error={errors.slug?.message}
              required
            >
              <Input
                id="biz-slug"
                dir="ltr"
                spellCheck={false}
                placeholder="al-noor-hardware"
                aria-invalid={errors.slug ? 'true' : undefined}
                aria-describedby={errors.slug ? 'biz-slug-error' : 'biz-slug-hint'}
                className="ltr-isolate font-mono text-sm"
                {...register('slug', {
                  onChange: () => setSlugTouched(true),
                })}
              />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="biz-timezone"
                label={t('timezoneLabel')}
                error={errors.timezone?.message}
                required
              >
                <Controller
                  control={control}
                  name="timezone"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="biz-timezone" dir="ltr" className="ltr-isolate">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {COMMON_TIMEZONES.map((tz) => (
                          <SelectItem key={tz} value={tz}>
                            <span dir="ltr" className="ltr-isolate">
                              {tz}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </FormField>

              <FormField id="biz-currency" label={t('currencyLabel')} hint={t('currencyNotice')}>
                <Input
                  id="biz-currency"
                  dir="ltr"
                  value={tCommon('currencyPkr')}
                  readOnly
                  disabled
                  className="ltr-isolate bg-soft"
                />
              </FormField>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button type="submit" size="prominent" disabled={isSubmitting}>
                {isSubmitting
                  ? t('submitting')
                  : formError?.isUnknownOutcome
                    ? t('retrySameKey')
                    : t('submit')}
              </Button>
              <Button asChild variant="secondary">
                <Link href="/business/select">{tCommon('cancel')}</Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
