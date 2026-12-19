'use client';
import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import type { Result } from '@/lib/platform/client';
import { useResource, usePlatform } from '@/lib/platform/provider';
import {
  Data,
  Block,
  Tag,
  Field,
  Pager,
  Table,
  Confirm,
  selectStyle,
  textOf,
  stamp,
} from './widgets';
export function usePages() {
  const { can } = usePlatform();
  const settings = useResource('settings', {}, can('settings.read'));
  const [page, set] = useState(1);
  return { page, set, size: settings.data?.pageSize ?? 25 };
}
function Filters({
  options,
  apply,
  children,
}: {
  options: string[];
  apply: (data: FormData) => void;
  children?: ReactNode;
}) {
  const t = useTranslations('operator'),
    params = useSearchParams();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        apply(new FormData(e.currentTarget));
      }}
    >
      <div className="min-w-0 flex-1 basis-56">
        <Field caption={t('search')}>
          <Input type="search" name="q" maxLength={80} defaultValue={params.get('q') ?? ''} />
        </Field>
      </div>
      <Field caption={t('status')}>
        <select name="status" defaultValue={params.get('status') ?? ''} className={selectStyle}>
          <option value="">{t('all')}</option>
          {options.map((v) => (
            <option value={v} key={v}>
              {t(v.toLowerCase())}
            </option>
          ))}
        </select>
      </Field>
      {children}
      <Button type="submit">{t('filter')}</Button>
    </form>
  );
}
export function Businesses() {
  const t = useTranslations('operator'),
    p = useSearchParams(),
    router = useRouter(),
    { size } = usePages();
  const page = Math.min(10000, Math.max(1, Number(p.get('page')) || 1)),
    q = p.get('q') ?? '',
    status = p.get('status') ?? '',
    sort = p.get('sort') ?? 'newest';
  const rows = useResource('tenants', { q, page, size, status, sort });
  function go(n: number, form?: FormData) {
    const params = form
      ? new URLSearchParams({
          q: textOf(form, 'q'),
          status: textOf(form, 'status'),
          sort: textOf(form, 'sort'),
        })
      : new URLSearchParams(p);
    params.set('page', String(n));
    router.replace('/platform/businesses?' + params.toString());
  }
  return (
    <Block title={t('registry')}>
      <Filters options={['ACTIVE', 'SUSPENDED', 'ARCHIVED']} apply={(form) => go(1, form)}>
        <Field caption={t('sort')}>
          <select className={selectStyle} name="sort" defaultValue={sort}>
            <option value="newest">{t('newest')}</option>
            <option value="name">{t('name')}</option>
          </select>
        </Field>
      </Filters>
      <Data query={rows}>
        {(r) => (
          <>
            <Table
              columns={[t('name'), t('created'), t('currency'), t('status')]}
              rows={r.items.map((x) => [
                <div key={x.id}>
                  <Link
                    className="font-semibold text-primary underline underline-offset-4"
                    href={'/platform/businesses/' + x.id + '?' + p.toString()}
                  >
                    {x.name}
                  </Link>
                  <p className="mt-1 text-xs text-muted">{x.slug}</p>
                </div>,
                stamp(x.createdAt),
                x.currency ?? '—',
                <Tag key={x.id} value={x.status} />,
              ])}
            />
            <Pager page={page} more={r.more} go={go} />
          </>
        )}
      </Data>
    </Block>
  );
}
export function Business({ id }: { id: string }) {
  const t = useTranslations('operator'),
    params = useSearchParams(),
    { client, can } = usePlatform();
  const query = useResource('tenants/{id}', { id });
  const [show, set] = useState(false);
  return (
    <>
      <Link
        href={'/platform/businesses?' + params.toString()}
        className="text-sm font-semibold text-primary underline"
      >
        {t('businesses')}
      </Link>
      <Data query={query}>
        {(x) => {
          const active = x.status === 'ACTIVE',
            title = t(active ? 'suspend' : 'restore');
          return (
            <div className="space-y-5">
              <Block title={x.name} action={<Tag value={x.status} />}>
                <dl className="grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    [t('slug'), x.slug],
                    [t('created'), stamp(x.createdAt)],
                    [t('currency'), x.currency],
                    [t('timezone'), x.timezone],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-muted">{k}</dt>
                      <dd className="mt-2 font-semibold">{v ?? '—'}</dd>
                    </div>
                  ))}
                </dl>
                {can('tenants.manage') && x.status !== 'ARCHIVED' && (
                  <Button variant={active ? 'destructive' : 'primary'} onClick={() => set(true)}>
                    {title}
                  </Button>
                )}
                <p className="text-sm text-muted">{t('support')}</p>
              </Block>
              <div className="grid items-start gap-5 xl:grid-cols-2">
                <Block title={t('members')}>
                  <Table
                    columns={[t('role'), t('status'), t('count')]}
                    rows={x.members.map((m) => [m.role ?? t('all'), m.status, m.count])}
                  />
                </Block>
                <Block title={t('history')}>
                  <Table
                    columns={[t('action'), t('time')]}
                    rows={x.history.map((h) => [h.action, stamp(h.occurredAt)])}
                  />
                </Block>
              </div>
              {show && (
                <Confirm
                  title={title}
                  description={x.name + ' · ' + t(active ? 'stop' : 'resume')}
                  close={() => set(false)}
                  act={(f, key) =>
                    client.write(
                      'post',
                      'tenants/{id}/transitions',
                      {
                        expected: active ? 'ACTIVE' : 'SUSPENDED',
                        status: active ? 'SUSPENDED' : 'ACTIVE',
                        reason: textOf(f, 'reason'),
                      },
                      id,
                      key,
                    )
                  }
                />
              )}
            </div>
          );
        }}
      </Data>
    </>
  );
}

type Person = Result<'users'>['items'][number];
export function People() {
  const t = useTranslations('operator'),
    { client, can, profile } = usePlatform(),
    { page, set, size } = usePages();
  const [filters, filter] = useState({ q: '', status: '' });
  const [selected, select] = useState<Person>(),
    [confirm, ask] = useState(false);
  const users = useResource('users', { ...filters, page, size });
  return (
    <Block title={t('identity')}>
      <Filters
        options={['ACTIVE', 'DISABLED']}
        apply={(f) => {
          set(1);
          filter({ q: textOf(f, 'q'), status: textOf(f, 'status') });
        }}
      />
      <Data query={users}>
        {(r) => (
          <>
            <Table
              columns={[t('email'), t('verified'), t('role'), t('status')]}
              rows={r.items.map((x) => [
                <button
                  className="text-start font-semibold text-primary underline"
                  key={x.id}
                  onClick={() => select(x)}
                >
                  {x.email}
                </button>,
                t(x.verified ? 'verified' : 'pending'),
                x.roles.join(', ') || '—',
                <Tag key={x.id} value={x.disabled ? 'DISABLED' : 'ACTIVE'} />,
              ])}
            />
            <Pager page={page} more={r.more} go={set} />
          </>
        )}
      </Data>
      {selected && (
        <Sheet
          open
          onOpenChange={(v) => {
            if (!v) select(undefined);
          }}
        >
          <SheetContent
            side="end"
            closeLabel={t('close')}
            className="gap-4 overflow-auto p-6 pt-14"
          >
            <SheetTitle className="break-all font-semibold">{selected.email}</SheetTitle>
            <SheetDescription>{selected.roles.join(' · ') || t('users')}</SheetDescription>
            <p>{t(selected.verified ? 'verified' : 'pending')}</p>
            <p>{stamp(selected.createdAt)}</p>
            <p>
              {t('version')} {selected.version}
            </p>
            {can('users.manage') && selected.id !== profile?.id && (
              <Button variant="secondary" onClick={() => ask(true)}>
                {t(selected.disabled ? 'enable' : 'disable')}
              </Button>
            )}
            {confirm && (
              <Confirm
                title={t(selected.disabled ? 'enable' : 'disable')}
                description={selected.email + ' · ' + t('endSessions')}
                close={() => {
                  ask(false);
                  select(undefined);
                }}
                act={(f) =>
                  client.write(
                    'patch',
                    'users/{id}',
                    {
                      version: selected.version,
                      disabled: !selected.disabled,
                      reason: textOf(f, 'reason'),
                    },
                    selected.id,
                  )
                }
              />
            )}
          </SheetContent>
        </Sheet>
      )}
    </Block>
  );
}

export function Roles() {
  const t = useTranslations('operator'),
    { client, profile, can } = usePlatform(),
    { page, set, size } = usePages();
  const rows = useResource('roles', { page, size });
  const [role, choose] = useState<Result<'roles'>['items'][number]>();
  return (
    <Data query={rows}>
      {(r) => (
        <>
          {r.items.map((x) => (
            <Block
              key={x.id}
              title={x.name}
              action={
                x.immutable ? (
                  <span className="text-sm text-muted">{t('protected')}</span>
                ) : can('roles.manage') ? (
                  <Button variant="secondary" onClick={() => choose(x)}>
                    {t('manage')}
                    <ChevronRight size={16} />
                  </Button>
                ) : null
              }
            >
              <div className="flex flex-wrap gap-2">
                {x.permissions.map((p) => (
                  <code key={p} className="rounded bg-soft px-2 py-1 text-xs">
                    {p}
                  </code>
                ))}
              </div>
            </Block>
          ))}
          <Pager page={page} more={r.more} go={set} />
          {role && (
            <Confirm
              title={role.name}
              description={t('roleEffect')}
              close={() => choose(undefined)}
              act={(f) =>
                client.write(
                  'patch',
                  'roles/{id}',
                  {
                    version: role.version,
                    permissions: f.getAll('permission').map(String),
                    reason: textOf(f, 'reason'),
                  },
                  role.id,
                )
              }
            >
              <fieldset>
                <legend className="font-semibold">{t('permissions')}</legend>
                {profile?.permissions.map((p) => (
                  <label key={p} className="flex min-h-10 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="permission"
                      defaultChecked={role.permissions.includes(p)}
                      value={p}
                    />
                    {p}
                  </label>
                ))}
              </fieldset>
            </Confirm>
          )}
        </>
      )}
    </Data>
  );
}
