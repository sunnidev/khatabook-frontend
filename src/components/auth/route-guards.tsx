'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth/provider';
import { sanitizeNextPath } from '@/lib/auth/redirect';
import { useTenant } from '@/lib/tenant/provider';
import {
  BusinessUnavailable,
  ErrorState,
  LoadingState,
  PermissionDenied,
} from '@/components/states';

/**
 * Guard for authenticated account routes (/account, /business/select, /business/new).
 * Never displays protected content while authentication is unresolved (§17, §22).
 */
export function RequireAuth({ children }: { readonly children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const tCommon = useTranslations('common');
  const tStates = useTranslations('states');
  const { status, revalidate } = useAuth();

  React.useEffect(() => {
    if (status === 'unauthenticated') {
      const safeNext = sanitizeNextPath(pathname, '/business/select');
      router.replace(`/login?next=${encodeURIComponent(safeNext)}`);
    }
  }, [pathname, router, status]);

  if (status === 'loading' || status === 'unauthenticated') {
    return <LoadingState />;
  }

  if (status === 'unavailable') {
    return (
      <ErrorState
        description={tStates('backendUnavailable')}
        action={{ label: tCommon('retry'), onClick: () => void revalidate() }}
      />
    );
  }

  return <>{children}</>;
}

/**
 * Guard for public auth routes (/login, /register): redirects already-authenticated
 * users to their safe `next` destination or /business/select without redirect loops.
 */
export function RedirectIfAuthenticated({ children }: { readonly children: React.ReactNode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status } = useAuth();

  React.useEffect(() => {
    if (status === 'authenticated') {
      const next = sanitizeNextPath(searchParams.get('next'), '/business/select');
      router.replace(next);
    }
  }, [router, searchParams, status]);

  if (status === 'authenticated') {
    return <LoadingState />;
  }

  return <>{children}</>;
}

/**
 * Guard for tenant-scoped routes (/b/[tenant]/*).
 * Enforces authoritative GET /api/v1/tenants/{tenantId}/context resolution (§22).
 */
export function RequireTenantContext({ children }: { readonly children: React.ReactNode }) {
  const tCommon = useTranslations('common');
  const tStates = useTranslations('states');
  const { status, error, invalidateContext } = useTenant();

  if (status === 'loading') {
    return <LoadingState />;
  }

  if (status === 'unavailable') {
    return (
      <BusinessUnavailable
        description={tStates('businessUnavailableDesc')}
        action={{ label: tStates('returnToSelection'), href: '/business/select' }}
      />
    );
  }

  if (status === 'forbidden') {
    return (
      <PermissionDenied
        title={tStates('permissionDeniedTitle')}
        description={tStates('businessUnavailableDesc')}
        action={{ label: tStates('returnToSelection'), href: '/business/select' }}
      />
    );
  }

  if (status === 'error') {
    return (
      <ErrorState
        description={error?.detail ?? tStates('backendUnavailable')}
        requestId={error?.requestId}
        action={{ label: tCommon('retry'), onClick: () => void invalidateContext() }}
        secondaryAction={{ label: tStates('returnToSelection'), href: '/business/select' }}
      />
    );
  }

  return <>{children}</>;
}
