'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth/provider';
import { AuthShell } from '@/components/layout/auth-shell';
import { ErrorState, LoadingState } from '@/components/states';

/**
 * Session-aware entry point (/).
 * Resolves authoritative GET /api/v1/me (with coordinated refresh if needed)
 * before routing to /business/select (authenticated) or /login (anonymous).
 */
export default function EntryPage() {
  const router = useRouter();
  const tCommon = useTranslations('common');
  const tStates = useTranslations('states');
  const { status, revalidate } = useAuth();

  React.useEffect(() => {
    if (status === 'authenticated') {
      router.replace('/business/select');
    } else if (status === 'unauthenticated') {
      router.replace('/login');
    }
  }, [router, status]);

  if (status === 'unavailable') {
    return (
      <AuthShell>
        <ErrorState
          description={tStates('backendUnavailable')}
          action={{ label: tCommon('retry'), onClick: () => void revalidate() }}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <LoadingState />
    </AuthShell>
  );
}
