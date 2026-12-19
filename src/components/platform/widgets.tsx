'use client';
import { useState, useRef, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { errorKey, usePlatform } from '@/lib/platform/provider';
import { toast } from 'sonner';
export function Field({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-2 text-sm font-medium">
      {caption}
      {children}
    </label>
  );
}
export function Proof() {
  const t = useTranslations('operator');
  return (
    <>
      <Field caption={t('password')}>
        <Input
          type="password"
          name="password"
          dir="ltr"
          autoComplete="current-password"
          maxLength={512}
          required
        />
      </Field>
      <Field caption={t('otp')}>
        <Input
          type="text"
          name="code"
          dir="ltr"
          className="tracking-[.35em]"
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          required
        />
      </Field>
    </>
  );
}
export function textOf(f: FormData, name: string) {
  return String(f.get(name) ?? '').trim();
}
export function Feedback({ error }: { error: string }) {
  const t = useTranslations('operator');
  return error ? (
    <p className="rounded-lg border border-error p-3 text-sm font-medium text-error" role="alert">
      {t(error)}
    </p>
  ) : null;
}
export function Confirm({
  title,
  description,
  children,
  reason = true,
  sensitive = true,
  close,
  act,
}: {
  title: string;
  description: string;
  children?: ReactNode;
  reason?: boolean;
  sensitive?: boolean;
  close: () => void;
  act: (form: FormData, key: string) => Promise<unknown>;
}) {
  const t = useTranslations('operator'),
    { client, profile } = usePlatform(),
    cache = useQueryClient();
  const [error, setError] = useState(''),
    [pending, setPending] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const lock = useRef(false);
  const [step, setStep] = useState(
    () => sensitive && Date.now() - Date.parse(profile?.authenticatedAt ?? '') > 285000,
  );
  const blocked = ['unknown', 'conflict'].includes(error);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current || blocked) return;
    lock.current = true;
    setPending(true);
    setError('');
    const form = new FormData(e.currentTarget);
    try {
      if (step)
        await client.write('post', 'sessions/step-up', {
          password: String(form.get('password')),
          code: textOf(form, 'code'),
        });
      await act(form, key);
      await cache.invalidateQueries({ queryKey: ['platform'] });
      toast.success(t('saved'));
      close();
    } catch (err) {
      const message = errorKey(err);
      setError(message);
      if (message === 'denied' && sensitive) setStep(true);
      if (['unknown', 'conflict'].includes(message))
        void cache.invalidateQueries({ queryKey: ['platform'] });
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !pending) close();
      }}
    >
      <DialogContent closeLabel={t('close')}>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">{description}</DialogDescription>
        <form className="grid gap-4" onSubmit={(e) => void submit(e)}>
          {children}
          {reason && (
            <Field caption={t('reason')}>
              <Input name="reason" minLength={5} maxLength={240} required />
            </Field>
          )}
          {step && (
            <>
              <p>{t('safe')}</p>
              <Proof />
            </>
          )}
          <Feedback error={error} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={close} disabled={pending}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={pending || blocked}>
              {t(pending ? 'loading' : 'confirm')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export function Block({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card className="min-w-0 space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </Card>
  );
}
export function Data<T>({
  query,
  children,
}: {
  query: { data: T | undefined; isError: boolean; refetch: () => Promise<unknown> };
  children: (data: T) => ReactNode;
}) {
  const t = useTranslations('operator');
  if (query.isError)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 py-6 text-error">
        {t('error')}
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  if (query.data === undefined)
    return (
      <div role="status" className="animate-pulse rounded-xl bg-soft p-6">
        {t('loading')}
      </div>
    );
  return children(query.data);
}
export function Table({ columns, rows }: { columns: string[]; rows: ReactNode[][] }) {
  const t = useTranslations('operator');
  if (!rows.length) return <p className="py-8 text-center text-sm text-muted">{t('none')}</p>;
  return (
    <div
      className="overflow-x-auto rounded-lg border border-border"
      role="region"
      tabIndex={0}
      aria-label={columns.join(' · ')}
    >
      <table className="w-full text-start text-sm">
        <thead className="bg-soft text-muted">
          <tr>
            {columns.map((col) => (
              <th
                key={col}
                className="whitespace-nowrap px-4 py-3 text-start text-xs font-semibold"
                scope="col"
              >
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i} className="border-t border-border hover:bg-soft/50">
              {cells.map((cell, j) => (
                <td key={j} className="min-w-24 max-w-96 px-4 py-3 align-middle">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Tag({ value }: { value: string }) {
  const t = useTranslations('operator');
  return (
    <span
      className={
        'inline-flex items-center gap-2 rounded-full bg-soft px-2.5 py-1 text-xs font-semibold ' +
        (['ACTIVE', 'ALLOWED', 'ready', 'PUBLISHED'].includes(value)
          ? 'text-success'
          : 'text-foreground')
      }
    >
      <span className="size-1.5 rounded-full bg-current" />
      {t(value === 'DENIED' ? 'deniedStatus' : value.toLowerCase())}
    </span>
  );
}
export function Pager({
  page,
  more,
  go,
}: {
  page: number;
  more: boolean;
  go: (page: number) => void;
}) {
  const t = useTranslations('operator');
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
      <span>
        {t('page')} {page}
      </span>
      <Button variant="secondary" disabled={page === 1} onClick={() => go(page - 1)}>
        {t('prev')}
      </Button>
      <Button variant="secondary" disabled={!more} onClick={() => go(page + 1)}>
        {t('next')}
      </Button>
    </div>
  );
}
export const selectStyle =
  'min-h-11 max-w-full rounded-lg border border-control-border bg-surface px-3 text-sm';
export const stamp = (iso: string) =>
  new Date(iso).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
