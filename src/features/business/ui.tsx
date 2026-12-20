'use client';
import { useState, useId, type ReactNode, type InputHTMLAttributes } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useTenant } from '@/lib/tenant/provider';
import { ApiError } from '@/lib/api/errors';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  validateMoneyString,
  validateQuantityString,
  validateTaxRateString,
  validateUnitPriceString,
  formatPkr,
} from '@/lib/money/decimal';
import { todayIn, validRange } from './finance';
import type { Filters } from './api';
export { Button };
type Children = { children?: ReactNode };
export function useBook() {
  const { tenantId, context, permissions, setHasUnsavedChanges } = useTenant();
  const locale = useLocale();
  const business = context!.business;
  return {
    tenantId,
    business,
    permissions,
    dirty: setHasUnsavedChanges,
    today: todayIn(business.timezone),
    can: (...codes: string[]) => codes.every((c) => permissions.has(c)),
    url: (path: string) => '/b/' + tenantId + '/' + path,
    t: (en: string, ur: string) => (locale === 'ur' ? ur : en),
  };
}
export const grid = 'grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3';
export const bar = 'flex flex-wrap items-center gap-3';
export function Page({
  num,
  title,
  actions,
  children,
}: Children & { num: number; title: string; actions?: ReactNode }) {
  const { tenantId, business } = useBook();
  return (
    <div
      data-screen-id={'WEB-B-' + String(num).padStart(3, '0')}
      data-tenant-id={tenantId}
      className="min-w-0 space-y-5 wrap-anywhere"
    >
      <div className={bar + ' justify-between'}>
        <div>
          <p className="text-xs font-medium text-muted">
            <bdi>{business.name}</bdi> · <bdi dir="ltr">{business.timezone} · PKR</bdi>
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        </div>
        <div className={bar}>{actions}</div>
      </div>
      {children}
    </div>
  );
}
export function Panel({ title, children }: Children & { title?: ReactNode }) {
  return (
    <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-surface p-4 shadow-card sm:p-5">
      {title && <h2 className="text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  );
}
export function Denied() {
  const { t } = useBook();
  return (
    <p role="alert">
      {t('Access unavailable for this membership.', 'اس رکنیت کو رسائی حاصل نہیں ہے۔')}
    </p>
  );
}
export function Go({ to, children, action = false }: Children & { to: string; action?: boolean }) {
  const { url } = useBook();
  return (
    <Link
      href={url(to)}
      className={
        action
          ? 'inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-primary hover:bg-soft focus-visible:outline-2'
          : 'inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4 focus-visible:outline-2'
      }
    >
      {children}
    </Link>
  );
}
export function Minor({
  onClick,
  children,
  disabled = false,
}: Children & { onClick: () => void; disabled?: boolean }) {
  return (
    <Button type="button" variant="secondary" disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  );
}
export function Cash({ v }: { v: string }) {
  return (
    <bdi dir="ltr" className="inline-block font-semibold tabular-nums">
      {formatPkr(v)}
    </bdi>
  );
}
export function Metrics({ rows }: { rows: [string, string][] }) {
  return (
    <dl
      className={
        'grid gap-3 sm:grid-cols-2 ' + (rows.length === 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-3')
      }
    >
      {rows.map(([k, v]) => (
        <div key={k} className="rounded-xl border border-border bg-surface p-4">
          <dt className="text-sm text-muted">{k}</dt>
          <dd className="mt-2 text-lg">
            <Cash v={v} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function Tag({ children }: Children) {
  return (
    <bdi className="inline-block rounded-md bg-soft px-2 py-1 text-xs font-semibold">
      {children}
    </bdi>
  );
}
export function Table({ heads, rows }: { heads: string[]; rows: ReactNode[][] }) {
  const { t } = useBook();
  if (!rows.length)
    return (
      <p role="status" className="p-4 text-sm text-muted">
        {t('No records to display.', 'کوئی ریکارڈ نہیں ملا۔')}
      </p>
    );
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={heads.join(' · ')}
      className="overflow-x-auto rounded-xl border border-border focus-visible:outline-2"
    >
      <table className="w-full text-start text-sm">
        <thead className="bg-soft">
          <tr>
            {heads.map((h, i) => (
              <th key={i} scope="col" className="px-4 py-3 text-start whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border hover:bg-soft">
              {r.map((v, j) => (
                <td
                  key={j}
                  className="min-w-max px-4 py-3 whitespace-nowrap tabular-nums has-[.tabular-nums]:text-end"
                >
                  <bdi>{v ?? '—'}</bdi>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Problem({ error }: { error: unknown }) {
  const { t } = useBook();
  return (
    <div role="alert" className="wrap-anywhere text-sm font-medium text-error">
      {error instanceof ApiError ? (
        <>
          {error.status === 409 && (
            <p>
              {t(
                'Conflict. Review fresh records before retrying.',
                'تضاد۔ دوبارہ کوشش سے پہلے تازہ ریکارڈ دیکھیں۔',
              )}
            </p>
          )}
          {error.detail}{' '}
          {error.fields.map((f) => (
            <p key={f.field}>
              {f.field} · {f.message}
            </p>
          ))}{' '}
          <bdi>{error.requestId}</bdi>
        </>
      ) : (
        t('Service unavailable.', 'سروس دستیاب نہیں۔')
      )}
    </div>
  );
}
export function Read<T>({
  q,
  children,
}: {
  q: { data?: T; error: unknown; refetch: () => unknown };
  children: (d: T) => ReactNode;
}) {
  const { t } = useBook();
  if (q.error)
    return (
      <Panel>
        <Problem error={q.error} />
        <Minor onClick={() => void q.refetch()}>{t('Retry', 'دوبارہ کوشش')}</Minor>
      </Panel>
    );
  return q.data ? (
    children(q.data)
  ) : (
    <p role="status" className="min-h-16 rounded-xl bg-soft p-4 motion-safe:animate-pulse">
      {t('Loading…', 'لوڈ ہو رہا ہے…')}
    </p>
  );
}
const checks = {
  money: validateMoneyString,
  positive: (v: string) => validateMoneyString(v, { allowZero: false }),
  qty: validateQuantityString,
  price: validateUnitPriceString,
  rate: validateTaxRateString,
};
export function Field({
  label,
  decimal,
  value,
  on,
  type,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
  label: string;
  decimal?: keyof typeof checks;
  value?: string;
  on?: (v: string) => void;
}) {
  const { t } = useBook(),
    id = useId();
  const date = type === 'date';
  const invalid = !!decimal && !!value && !checks[decimal](value).ok;
  return (
    <div className="min-w-0 space-y-1 text-sm font-medium">
      <label htmlFor={id}>
        {label}
        {rest.required && <span aria-hidden> *</span>}
      </label>
      <Input
        id={id}
        aria-invalid={invalid}
        aria-describedby={invalid ? id + '-err' : undefined}
        type={type}
        dir={date || decimal ? 'ltr' : 'auto'}
        min={date ? '1970-01-01' : undefined}
        max={date ? '2100-12-31' : undefined}
        inputMode={decimal ? 'decimal' : undefined}
        value={value}
        onChange={on ? (e) => on(e.target.value) : undefined}
        {...rest}
      />
      {invalid && (
        <p role="alert" id={id + '-err'} className="text-error">
          {t('Check sign, range and precision', 'علامت، حد اور اعشاریہ چیک کریں')}
        </p>
      )}
    </div>
  );
}
export type Choice = string | [string, string];
export function Select({
  label,
  value,
  on,
  options,
  required = false,
  blank = false,
}: {
  label: string;
  value: string;
  on: (v: string) => void;
  options: Choice[];
  required?: boolean;
  blank?: boolean;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1 text-sm font-medium">
      <label htmlFor={id}>
        {label}
        {required && <span aria-hidden> *</span>}
      </label>
      <select
        id={id}
        className="block min-h-11 w-full rounded-lg border border-control-border bg-surface px-3 focus-visible:outline-2"
        value={value}
        required={required}
        onChange={(e) => on(e.target.value)}
      >
        {(blank || !value) && <option value="">—</option>}
        {options.map((o) => {
          const [v, l] = typeof o === 'string' ? [o, o] : o;
          return (
            <option key={v} value={v}>
              {l}
            </option>
          );
        })}
        {value && !options.some((o) => (typeof o === 'string' ? o : o[0]) === value) && (
          <option value={value}>{value}</option>
        )}
      </select>
    </div>
  );
}
export function useList(initial: Filters = {}) {
  const [f, set] = useState<Filters>({ page: '1', limit: '15', ...initial });
  return {
    f,
    bind: (key: string) => ({
      value: f[key] ?? '',
      on: (v: string) => set((old) => ({ ...old, page: '1', [key]: v })),
    }),
    valid: validRange(f.from, f.to),
  };
}
export type List = ReturnType<typeof useList>;
export function FiltersBar({
  list,
  search = false,
  dates = true,
  sort,
  children,
}: Children & { list: List; search?: boolean; dates?: boolean; sort?: string[] }) {
  const { t } = useBook(),
    { bind, valid } = list;
  return (
    <div className={grid}>
      {search && <Field label={t('Search', 'تلاش')} type="search" {...bind('search')} />}
      {dates && (
        <>
          <Field type="date" label={t('From', 'سے')} {...bind('from')} />
          <Field type="date" label={t('To', 'تک')} {...bind('to')} />
        </>
      )}
      {sort && <Select label={t('Sort by', 'ترتیب')} options={sort} {...bind('sortBy')} />}
      <Select label={t('Order', 'سمت')} options={['asc', 'desc']} {...bind('sortOrder')} />
      {children}
      {!valid && <p role="alert">{t('Check the date range.', 'تاریخوں کی حد چیک کریں۔')}</p>}
    </div>
  );
}
export function Pager({
  list,
  meta,
}: {
  list: List;
  meta: { page: number; total: number; totalPages: number };
}) {
  const { t } = useBook();
  const { page, total, totalPages } = meta;
  return (
    <div className={bar + ' justify-end text-sm'}>
      <bdi>
        {total} · {page} / {Math.max(1, totalPages)}
      </bdi>
      <Minor disabled={page <= 1} onClick={() => list.bind('page').on(String(page - 1))}>
        {t('Previous', 'پچھلا')}
      </Minor>
      <Minor disabled={page >= totalPages} onClick={() => list.bind('page').on(String(page + 1))}>
        {t('Next', 'اگلا')}
      </Minor>
    </div>
  );
}
