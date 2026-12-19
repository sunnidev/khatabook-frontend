'use client';

import { useTranslations } from 'next-intl';
import { AuthShell } from '@/components/layout/auth-shell';
import { EmptyState } from '@/components/states';

export default function NotFound() {
  const t = useTranslations('states');
  return (
    <AuthShell>
      <EmptyState
        title={t('notFoundTitle')}
        description={t('notFoundDesc')}
        action={{ label: t('returnToSelection'), href: '/business/select' }}
        secondaryAction={{ label: t('returnToLogin'), href: '/login' }}
      />
    </AuthShell>
  );
}
