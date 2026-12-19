'use client';

import type * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Building2,
  Clock,
  Inbox,
  Lock,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

interface StateAction {
  readonly label: string;
  readonly onClick?: () => void;
  readonly href?: string;
}

interface BaseStateProps {
  readonly title?: string;
  readonly description?: string;
  readonly requestId?: string | null;
  readonly action?: StateAction;
  readonly secondaryAction?: StateAction;
  readonly className?: string;
  readonly children?: React.ReactNode;
}

function ActionButton({
  action,
  variant,
}: {
  readonly action: StateAction;
  readonly variant: 'primary' | 'secondary';
}) {
  if (action.href) {
    return (
      <Button asChild variant={variant}>
        <Link href={action.href}>{action.label}</Link>
      </Button>
    );
  }
  return (
    <Button variant={variant} onClick={action.onClick}>
      {action.label}
    </Button>
  );
}

function StateShell({
  icon,
  tone,
  title,
  description,
  requestId,
  action,
  secondaryAction,
  role = 'status',
  className,
  children,
}: {
  readonly icon: React.ReactNode;
  readonly tone: 'neutral' | 'error' | 'warning' | 'info';
  readonly title: string;
  readonly description?: string;
  readonly requestId?: string | null;
  readonly action?: StateAction;
  readonly secondaryAction?: StateAction;
  readonly role?: 'status' | 'alert';
  readonly className?: string;
  readonly children?: React.ReactNode;
}) {
  const t = useTranslations('common');
  return (
    <Card className={cn('mx-auto w-full max-w-xl', className)}>
      <CardContent className="flex flex-col items-start gap-4 p-6" role={role}>
        <div
          className={cn(
            'flex h-11 w-11 items-center justify-center rounded-[12px] border border-border bg-soft',
            tone === 'error' && 'text-error',
            tone === 'warning' && 'text-warning',
            tone === 'info' && 'text-info',
            tone === 'neutral' && 'text-primary',
          )}
          aria-hidden="true"
        >
          {icon}
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          {description ? <p className="text-sm leading-6 text-muted">{description}</p> : null}
          {requestId ? (
            <p className="text-xs text-muted">
              {t('requestId')}: <span className="ltr-isolate font-mono">{requestId}</span>
            </p>
          ) : null}
        </div>
        {children}
        {action || secondaryAction ? (
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {action ? <ActionButton action={action} variant="primary" /> : null}
            {secondaryAction ? <ActionButton action={secondaryAction} variant="secondary" /> : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function LoadingState({
  title,
  description,
  className,
}: {
  readonly title?: string;
  readonly description?: string;
  readonly className?: string;
}) {
  const t = useTranslations('states');
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn('mx-auto w-full max-w-3xl space-y-4', className)}
    >
      <div className="space-y-1">
        <p className="text-base font-semibold text-foreground">{title ?? t('loadingTitle')}</p>
        <p className="text-sm text-muted">{description ?? t('loadingDesc')}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-28 w-full rounded-[16px]" />
        <Skeleton className="h-28 w-full rounded-[16px]" />
        <Skeleton className="h-28 w-full rounded-[16px]" />
      </div>
      <Skeleton className="h-44 w-full rounded-[16px]" />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  secondaryAction,
  className,
}: BaseStateProps) {
  const t = useTranslations('states');
  return (
    <StateShell
      icon={<Inbox className="h-5 w-5" />}
      tone="neutral"
      title={title ?? t('emptyTitle')}
      description={description}
      action={action}
      secondaryAction={secondaryAction}
      className={className}
    />
  );
}

export function ErrorState({
  title,
  description,
  requestId,
  action,
  secondaryAction,
  className,
}: BaseStateProps) {
  const t = useTranslations('states');
  return (
    <StateShell
      icon={<XCircle className="h-5 w-5" />}
      tone="error"
      role="alert"
      title={title ?? t('errorTitle')}
      description={description ?? t('backendUnavailable')}
      requestId={requestId}
      action={action}
      secondaryAction={secondaryAction}
      className={className}
    />
  );
}

export function PermissionDenied({
  title,
  description,
  action,
  secondaryAction,
  className,
}: BaseStateProps) {
  const t = useTranslations('states');
  return (
    <StateShell
      icon={<ShieldAlert className="h-5 w-5" />}
      tone="error"
      role="alert"
      title={title ?? t('permissionDeniedTitle')}
      description={description ?? t('permissionDeniedDesc')}
      action={action ?? { label: t('returnToSelection'), href: '/business/select' }}
      secondaryAction={secondaryAction}
      className={className}
    />
  );
}

export function SessionExpired({ title, description, action, className }: BaseStateProps) {
  const t = useTranslations('states');
  return (
    <StateShell
      icon={<Clock className="h-5 w-5" />}
      tone="warning"
      role="alert"
      title={title ?? t('sessionExpiredTitle')}
      description={description ?? t('sessionExpiredDesc')}
      action={action ?? { label: t('returnToLogin'), href: '/login' }}
      className={className}
    />
  );
}

export function ConflictState({
  title,
  description,
  requestId,
  action,
  secondaryAction,
  className,
}: BaseStateProps) {
  const t = useTranslations('states');
  return (
    <StateShell
      icon={<RefreshCw className="h-5 w-5" />}
      tone="warning"
      role="alert"
      title={title ?? t('conflictTitle')}
      description={description ?? t('conflictDesc')}
      requestId={requestId}
      action={action}
      secondaryAction={secondaryAction}
      className={className}
    />
  );
}

export function BusinessUnavailable({
  title,
  description,
  action,
  secondaryAction,
  className,
}: BaseStateProps) {
  const t = useTranslations('states');
  return (
    <StateShell
      icon={<Building2 className="h-5 w-5" />}
      tone="warning"
      role="alert"
      title={title ?? t('businessUnavailableTitle')}
      description={description ?? t('businessUnavailableDesc')}
      action={action ?? { label: t('returnToSelection'), href: '/business/select' }}
      secondaryAction={secondaryAction}
      className={className}
    />
  );
}

export function FeatureUnavailable({
  title,
  description,
  action,
  secondaryAction,
  className,
}: BaseStateProps) {
  const t = useTranslations('states');
  return (
    <StateShell
      icon={<Sparkles className="h-5 w-5" />}
      tone="info"
      title={title ?? t('featureUnavailableTitle')}
      description={description ?? t('featureUnavailableDesc')}
      action={action}
      secondaryAction={secondaryAction}
      className={className}
    />
  );
}

export function ReadOnlyState({ title, description, className }: BaseStateProps) {
  const t = useTranslations('states');
  return (
    <StateShell
      icon={<Lock className="h-5 w-5" />}
      tone="neutral"
      title={title ?? t('readOnlyTitle')}
      description={description ?? t('readOnlyDesc')}
      className={className}
    />
  );
}

export function DisconnectedBanner({
  message,
  onRetry,
}: {
  readonly message: string;
  readonly onRetry?: () => void;
}) {
  const t = useTranslations('common');
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-warning/40 bg-soft px-4 py-3 text-sm text-foreground"
    >
      <div className="flex items-center gap-2.5">
        <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="compact" onClick={onRetry}>
          {t('retry')}
        </Button>
      ) : null}
    </div>
  );
}
