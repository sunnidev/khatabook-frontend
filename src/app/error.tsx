'use client';

import { useTranslations } from 'next-intl';
import { AuthShell } from '@/components/layout/auth-shell';
import { ErrorState } from '@/components/states';

export default function RootError({
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  const tCommon = useTranslations('common');
  const tStates = useTranslations('states');
  return (
    <AuthShell>
      <ErrorState
        title={tStates('errorTitle')}
        description={tStates('backendUnavailable')}
        action={{ label: tCommon('retry'), onClick: reset }}
        secondaryAction={{ label: tStates('returnToLogin'), href: '/login' }}
      />
    </AuthShell>
  );
}
