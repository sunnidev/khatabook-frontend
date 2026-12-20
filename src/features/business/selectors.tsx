'use client';
import { useState } from 'react';
import { useRead, type Data } from './api';
import { Field, Select, Pager, useBook, useList, Read, Denied } from './ui';
type Binding = { value: string; on: (v: string) => void; required?: boolean };
export function Party({
  supplier = false,
  archived = false,
  value,
  on,
  required = false,
}: Binding & { supplier?: boolean; archived?: boolean }) {
  const { can, t } = useBook(),
    path = supplier ? 'suppliers' : 'customers',
    allowed = can(path + '.read');
  const list = useList({ includeArchived: String(archived), limit: '50' });
  const q = useRead(path, list.f, '', allowed);
  const [label, remember] = useState('');
  if (!allowed) return required ? <Denied /> : null;
  return (
    <div className="space-y-2">
      <Field
        label={
          supplier ? t('Find supplier', 'سپلائر تلاش کریں') : t('Find customer', 'گاہک تلاش کریں')
        }
        type="search"
        {...list.bind('search')}
      />
      <Select
        label={supplier ? t('Supplier', 'سپلائر') : t('Customer', 'گاہک')}
        blank
        required={required}
        value={value}
        on={(id) => {
          on(id);
          remember(q.data?.data.find((p) => p.id === id)?.name ?? '');
        }}
        options={(q.data?.data ?? []).map((p) => [
          p.id,
          p.name + ' · ' + p.code + (p.archivedAt ? ' · ' + t('Archived', 'محفوظ') : ''),
        ])}
      />
      {value && label && !q.data?.data.some((p) => p.id === value) && <bdi>{label}</bdi>}
      {q.error && <Read q={q}>{() => null}</Read>}
      {q.data && q.data.meta.totalPages > 1 && <Pager list={list} meta={q.data.meta} />}
    </div>
  );
}
export function PartyFilter({ value, on }: Binding) {
  const { t } = useBook();
  const [kind, set] = useState('CUSTOMER');
  return (
    <div className="space-y-2">
      <Select
        label={t('Party type', 'فریق کی قسم')}
        options={['CUSTOMER', 'SUPPLIER']}
        value={kind}
        on={(v) => {
          set(v);
          on('');
        }}
      />
      <Party archived key={kind} supplier={kind === 'SUPPLIER'} value={value} on={on} />
    </div>
  );
}
export function Lookup({ category = false, ...bind }: Binding & { category?: boolean }) {
  const { t } = useBook();
  const q = useRead(category ? 'expense-categories' : 'payment-methods');
  return (
    <Read q={q}>
      {({ data }) => (
        <Select
          {...bind}
          blank
          label={category ? t('Category', 'زمرہ') : t('Payment method', 'ادائیگی کا ذریعہ')}
          options={data.map((p) => [p.id, p.name + ' · ' + p.accountName])}
        />
      )}
    </Read>
  );
}
export type Account = Data<'accounts'>[number];
export function Accounts({ items, label, ...bind }: Binding & { items: Account[]; label: string }) {
  return (
    <Select
      {...bind}
      label={label}
      blank
      options={items.map((p) => [p.id, p.code + ' · ' + p.name])}
    />
  );
}
export function AccountFilter(bind: Binding) {
  const { can, t } = useBook();
  const q = useRead('accounts', { includeArchived: 'true' }, '', can('ledger.read'));
  return can('ledger.read') ? (
    <Read q={q}>
      {({ data }) => <Accounts items={data} label={t('Account', 'کھاتہ')} {...bind} />}
    </Read>
  ) : null;
}
