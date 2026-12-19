'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Building2,
  Users,
  ShieldCheck,
  PauseCircle,
  Archive,
  UserCheck,
  Activity,
  ArrowUpRight,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePlatform, useResource } from '@/lib/platform/provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Block, Table, Tag, Data, selectStyle, stamp } from './widgets';

export function Trend({ filter = false }: { filter?: boolean }) {
  const t = useTranslations('operator');
  const [months, setMonths] = useState('');
  const query = useResource('analytics', { months });
  return (
    <Block
      title={t('trend')}
      action={
        filter ? (
          <select
            aria-label={t('months')}
            className={selectStyle}
            value={months}
            onChange={(e) => setMonths(e.target.value)}
          >
            <option value="">{t('settings')}</option>
            {[3, 6, 12].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        ) : null
      }
    >
      <p className="text-sm text-muted">{t('period')}</p>
      <Data query={query}>
        {(rows) => {
          const max = Math.max(1, ...rows.flatMap((r) => [r.businesses, r.users]));
          return (
            <>
              <div className="flex gap-5 text-xs font-medium">
                <span className="flex items-center gap-2">
                  <i className="size-3 rounded-sm bg-primary" />
                  {t('businesses')}
                </span>
                <span className="flex items-center gap-2">
                  <i className="size-3 rounded-sm bg-info" />
                  {t('users')}
                </span>
              </div>
              <div
                className="flex h-40 items-end gap-2 border-b border-border bg-[repeating-linear-gradient(to_top,transparent_0,transparent_39px,var(--kf-soft)_39px,var(--kf-soft)_40px)]"
                aria-hidden
              >
                {rows.map((r) => (
                  <div
                    key={r.month}
                    title={r.month}
                    className="flex h-full flex-1 items-end justify-center gap-0.5"
                  >
                    <div
                      className="w-1/3 max-w-8 rounded-t bg-primary"
                      style={{ height: (95 * r.businesses) / max + '%' }}
                    />
                    <div
                      className="w-1/3 max-w-8 rounded-t bg-info"
                      style={{ height: (95 * r.users) / max + '%' }}
                    />
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-xs text-muted">
                <span>{rows[0]?.month}</span>
                <span>{rows.at(-1)?.month}</span>
              </div>
              <Table
                columns={[t('month'), t('businesses'), t('users')]}
                rows={rows.map((r) => [r.month, r.businesses, r.users])}
              />
            </>
          );
        }}
      </Data>
    </Block>
  );
}
export function Health() {
  const t = useTranslations('operator'),
    health = useResource('health');
  const [now, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  return (
    <Block
      title={t('health')}
      action={
        <Button variant="secondary" onClick={() => void health.refetch()}>
          {t('refresh')}
        </Button>
      }
    >
      <Data query={health}>
        {(h) => (
          <>
            <p className="text-xs text-muted">
              {t('checked')} · <bdi>{stamp(h.checkedAt)}</bdi>
            </p>
            {h.signals.map((s) => (
              <div
                key={s.service}
                className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3"
              >
                <span className="text-sm font-semibold uppercase">{s.service}</span>
                <Tag value={now - Date.parse(h.checkedAt) > 60000 ? 'stale' : s.status} />
              </div>
            ))}
          </>
        )}
      </Data>
    </Block>
  );
}
export function Overview() {
  const { can } = usePlatform(),
    t = useTranslations('operator'),
    stats = useResource('dashboard'),
    tenants = useResource('tenants', { size: 10 }, can('tenants.read')),
    events = useResource('audit', { size: 10 }, can('audit.read')),
    news = useResource(
      'announcements',
      { size: 10, status: 'PUBLISHED' },
      can('announcements.read'),
    );
  const icons = {
    businesses: Building2,
    active: ShieldCheck,
    suspended: PauseCircle,
    archived: Archive,
    users: Users,
    operators: UserCheck,
    activeOperators: Activity,
  };
  return (
    <>
      <Data query={stats}>
        {(counts) => (
          <div className="grid grid-cols-1 gap-3 min-[390px]:grid-cols-2 md:grid-cols-4">
            {(Object.keys(icons) as (keyof typeof icons)[]).map((k, i) => {
              const Icon = icons[k];
              return (
                <Card
                  key={k}
                  className={
                    'flex flex-col justify-between gap-3 p-4 ' +
                    (!i ? 'bg-platform text-platform-foreground' : i === 4 ? 'md:col-span-2' : '')
                  }
                >
                  <div className="flex items-start justify-between gap-2 text-sm font-medium">
                    <span>
                      {t(k === 'businesses' ? 'registered' : k === 'users' ? 'registeredUsers' : k)}
                    </span>
                    <Icon className="shrink-0" aria-hidden size={18} />
                  </div>
                  <strong className="text-3xl font-semibold tabular-nums">
                    {counts[k].toLocaleString('en')}
                  </strong>
                </Card>
              );
            })}
          </div>
        )}
      </Data>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-5">
          <Trend />
          {can('tenants.read') && (
            <Block
              title={t('recent')}
              action={
                <Link className="text-sm text-primary underline" href="/platform/businesses">
                  {t('viewAll')}
                </Link>
              }
            >
              <Data query={tenants}>
                {(r) => (
                  <Table
                    columns={[t('name'), t('status'), t('created')]}
                    rows={r.items.slice(0, 5).map((x) => [
                      <Link
                        className="font-semibold text-primary underline"
                        key={x.id}
                        href={'/platform/businesses/' + x.id}
                      >
                        {x.name}
                      </Link>,
                      <Tag key={x.id} value={x.status} />,
                      stamp(x.createdAt),
                    ])}
                  />
                )}
              </Data>
            </Block>
          )}
        </div>
        <div className="grid min-w-0 gap-5">
          {can('health.read') && <Health />}
          {can('audit.read') && (
            <Block
              title={t('activity')}
              action={
                <Link aria-label={t('audit')} href="/platform/audit">
                  <ArrowUpRight size={20} />
                </Link>
              }
            >
              <Data query={events}>
                {(r) =>
                  r.items.length
                    ? r.items.slice(0, 5).map((e) => (
                        <div className="border-t border-border pt-2 text-sm" key={e.id}>
                          <p className="font-medium">{e.action.replaceAll('_', ' ')}</p>
                          <time className="text-xs text-muted">{stamp(e.occurredAt)}</time>
                        </div>
                      ))
                    : t('none')
                }
              </Data>
            </Block>
          )}
          {can('announcements.read') && (
            <Block title={t('announcements')}>
              <Data query={news}>
                {(r) =>
                  r.items.length
                    ? r.items.slice(0, 3).map((x) => <p key={x.id}>{x.title}</p>)
                    : t('none')
                }
              </Data>
            </Block>
          )}
        </div>
      </div>
    </>
  );
}
