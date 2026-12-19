'use client';
import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { ShieldCheck } from 'lucide-react';
import { usePlatform, useResource, errorKey } from '@/lib/platform/provider';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Feedback, Field, Proof, Data, Confirm, textOf, stamp } from './widgets';

export function OperatorLogin() {
  const { client, accept } = usePlatform(),
    t = useTranslations('operator');
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      accept(
        await client.login({
          email: textOf(form, 'email'),
          password: String(form.get('password')),
          code: textOf(form, 'code'),
        }),
      );
    } catch (e) {
      setError(errorKey(e) === 'unknown' ? 'error' : errorKey(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card data-screen-id="WEB-P-001" className="mx-auto grid w-full max-w-md gap-5 p-6 sm:p-8">
      <span className="grid size-12 place-content-center rounded-xl bg-platform text-platform-foreground">
        <ShieldCheck aria-hidden />
      </span>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">{t('signIn')}</h1>
        <p className="text-sm text-muted">{t('secure')}</p>
      </div>
      <form className="grid gap-4" onSubmit={(e) => void submit(e)}>
        <Field caption={t('email')}>
          <Input
            type="email"
            autoComplete="username"
            dir="ltr"
            name="email"
            required
            maxLength={254}
          />
        </Field>
        <Proof />
        <Feedback error={error} />
        <Button type="submit" disabled={busy}>
          {t(busy ? 'loading' : 'login')}
        </Button>
      </form>
    </Card>
  );
}

export function OperatorAccount({ close }: { close: () => void }) {
  const { client, end, profile } = usePlatform(),
    t = useTranslations('operator');
  const sessions = useResource('sessions');
  const [target, setTarget] = useState(''),
    [error, setError] = useState('');
  return (
    <Sheet
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <SheetContent side="end" className="gap-5 overflow-y-auto p-6 pt-14" closeLabel={t('close')}>
        <SheetTitle className="text-xl font-semibold">{t('profile')}</SheetTitle>
        <SheetDescription className="break-all">
          {profile?.email} · {profile?.roles.join(', ')}
        </SheetDescription>
        <Button
          onClick={() => {
            void client
              .write('post', 'logout', {})
              .then(end)
              .catch((e: unknown) => setError(errorKey(e)));
          }}
        >
          {t('signOut')}
        </Button>
        <Feedback error={error} />
        <h2 className="font-semibold">{t('sessions')}</h2>
        <Data query={sessions}>
          {(rows) =>
            rows.map((row) => (
              <div className="space-y-2 border-t border-border pt-3 text-sm" key={row.id}>
                <p>{row.current ? t('current') : row.id.slice(0, 8)}</p>
                <time dir="ltr">{stamp(row.createdAt)}</time>
                <div>
                  <Button variant="secondary" onClick={() => setTarget(row.id)}>
                    {t('revoke')}
                  </Button>
                </div>
              </div>
            ))
          }
        </Data>
        {target && (
          <Confirm
            title={t('revoke')}
            description={target}
            reason={false}
            sensitive={profile?.sessionId !== target}
            close={() => setTarget('')}
            act={async () => {
              const result = await client.write('delete', 'sessions/{id}', undefined, target);
              if (result.current) end();
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
