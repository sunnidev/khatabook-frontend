'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ShieldOff } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card';

/**
 * Super Admin / Platform Login Route (/platform/login, WEB-P-001).
 * Platform authentication API-006 is explicitly disabled in Phase 10 (§10, §11).
 * Never authenticates platform operators via ordinary TENANT-audience sessions.
 */
export default function PlatformLoginPage() {
  const t = useTranslations('platform');

  return (
    <Card data-screen-id="WEB-P-001">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-platform text-platform-foreground">
            <ShieldOff className="h-5 w-5" aria-hidden="true" />
          </div>
          <Badge variant="warning">API-006 Disabled</Badge>
        </div>
        <h1 className="mt-2 text-2xl font-semibold leading-tight tracking-tight text-foreground">
          {t('loginTitle')}
        </h1>
        <CardDescription>{t('loginSubtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        <Alert variant="warning">{t('unavailableDetail')}</Alert>
      </CardContent>
      <CardFooter className="border-t border-border pt-4">
        <Button asChild variant="primary">
          <Link href="/login">{t('returnToBusiness')}</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
