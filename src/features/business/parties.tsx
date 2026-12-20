'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { change, useRead, type Data } from './api';
import { useReview } from './review';
import {
  Page,
  Panel,
  Table,
  FiltersBar,
  Field,
  Button,
  Minor,
  Select,
  Metrics,
  Pager,
  Go,
  Tag,
  Read,
  Denied,
  Cash,
  grid,
  bar,
  useBook,
  useList,
} from './ui';
import { validRange } from './finance';

type Path = 'customers' | 'suppliers';
type Detail = Data<'customers/{id}'>;
function PartyForm({ path, item, close }: { path: Path; item?: Detail; close: () => void }) {
  const { t, url } = useBook(),
    review = useReview(),
    router = useRouter();
  const [addresses, set] = useState(
    (item?.addresses ?? [])
      .filter((a) => !a.archivedAt)
      .map(({ purpose, addressText, isDefault, id }) => ({ purpose, addressText, isDefault, id })),
  );
  const [revision] = useState(item?.version);
  const stale = revision !== item?.version;
  const title = item
    ? t('Save changes', 'تبدیلیاں محفوظ کریں')
    : path === 'customers'
      ? t('Create customer', 'گاہک بنائیں')
      : t('Create supplier', 'سپلائر بنائیں');
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (stale) return;
        const f = new FormData(e.currentTarget),
          get = (k: string) => String(f.get(k) ?? '').trim();
        const values = {
          name: get('name'),
          phone: get('phone') || null,
          email: get('email') || null,
          addresses: addresses.map(({ purpose, addressText, isDefault }) => ({
            purpose,
            addressText,
            isDefault,
          })),
        };
        review(
          item
            ? change(
                'patch',
                path === 'customers' ? 'customers/{id}' : 'suppliers/{id}',
                { ...values, version: item.version },
                item.id,
              )
            : change('post', path, { ...values, code: get('code') }),
          title,
          values.name,
          (id) => {
            close();
            if (!item) router.push(url(path + '/' + id));
          },
        );
      }}
    >
      <div className={grid}>
        {!item && <Field required name="code" label={t('Code', 'کوڈ')} maxLength={40} />}
        <Field
          required
          name="name"
          label={t('Name', 'نام')}
          defaultValue={item?.name}
          maxLength={160}
        />
        <Field name="phone" type="tel" label={t('Phone', 'فون')} defaultValue={item?.phone ?? ''} />
        <Field
          name="email"
          type="email"
          label={t('Email', 'ای میل')}
          defaultValue={item?.email ?? ''}
        />
      </div>
      {addresses.map((a, i) => (
        <div key={a.id} className={grid}>
          <Field
            label={t('Purpose', 'مقصد')}
            required
            maxLength={40}
            value={a.purpose}
            on={(purpose) => set(addresses.map((x) => (x === a ? { ...x, purpose } : x)))}
          />
          <Field
            label={t('Address', 'پتہ')}
            required
            maxLength={500}
            value={a.addressText}
            on={(addressText) => set(addresses.map((x) => (x === a ? { ...x, addressText } : x)))}
          />
          <div className={bar}>
            <label>
              <input
                type="checkbox"
                checked={a.isDefault}
                onChange={() =>
                  set(addresses.map((x, j) => ({ ...x, isDefault: j === i && !a.isDefault })))
                }
              />{' '}
              {t('Default', 'بنیادی')}
            </label>
            <Minor onClick={() => set(addresses.filter((x) => x !== a))}>
              {t('Remove', 'ہٹائیں')}
            </Minor>
          </div>
        </div>
      ))}
      <div className={bar}>
        <Minor
          disabled={addresses.length >= 20}
          onClick={() =>
            set([
              ...addresses,
              {
                id: crypto.randomUUID(),
                purpose: 'Billing',
                addressText: '',
                isDefault: !addresses.length,
              },
            ])
          }
        >
          {t('Add address', 'پتہ شامل کریں')}
        </Minor>
        {stale && (
          <p role="alert">
            {t(
              'This record changed. Copy any edits you need, then reopen the latest revision.',
              'ریکارڈ بدل گیا ہے۔ تبدیلیاں نقل کرکے تازہ ریکارڈ دوبارہ کھولیں۔',
            )}
          </p>
        )}
        <Button disabled={stale} type="submit">
          {title}
        </Button>
        <Minor onClick={close}>{t('Cancel', 'منسوخ')}</Minor>
      </div>
    </form>
  );
}
export function Directory({ path }: { path: Path }) {
  const { can, t, dirty } = useBook(),
    customers = path === 'customers',
    allowed = can(path + '.read');
  const list = useList({ sortBy: 'name', sortOrder: 'asc' }),
    q = useRead(path, list.f, '', allowed);
  const [adding, set] = useState(false);
  if (!allowed) return <Denied />;
  return (
    <Page
      num={customers ? 8 : 10}
      title={customers ? t('Customers', 'گاہک') : t('Suppliers', 'سپلائر')}
      actions={
        !adding &&
        can(path + '.create') && (
          <Button onClick={() => set(true)}>
            {customers ? t('New customer', 'نیا گاہک') : t('New supplier', 'نیا سپلائر')}
          </Button>
        )
      }
    >
      {adding && (
        <Panel>
          <PartyForm
            path={path}
            close={() => {
              dirty(false);
              set(false);
            }}
          />
        </Panel>
      )}
      <Panel>
        <FiltersBar list={list} search dates={false} sort={['name', 'code', 'id']}>
          <Select
            label={t('Include archived', 'محفوظ شدہ بھی')}
            options={['false', 'true']}
            {...list.bind('includeArchived')}
          />
        </FiltersBar>
        <Read q={q}>
          {({ data, meta }) => (
            <>
              <Table
                heads={[
                  t('Name', 'نام'),
                  t('Code', 'کوڈ'),
                  t('Phone', 'فون'),
                  t('Email', 'ای میل'),
                  t('Status', 'حالت'),
                ]}
                rows={data.map((p) => [
                  <Go key={p.id} to={path + '/' + p.id}>
                    {p.name}
                  </Go>,
                  p.code,
                  p.phone,
                  p.email,
                  <Tag key="status">
                    {p.archivedAt ? t('Archived', 'محفوظ') : t('Active', 'فعال')}
                  </Tag>,
                ])}
              />
              <Pager list={list} meta={meta} />
            </>
          )}
        </Read>
      </Panel>
    </Page>
  );
}
function Statement({ id, path }: { id: string; path: Path }) {
  const { t, today } = useBook();
  const [from, start] = useState('1970-01-01'),
    [to, end] = useState(today),
    valid = validRange(from, to);
  const q = useRead(
    path === 'customers' ? 'customers/{id}/statement' : 'suppliers/{id}/statement',
    { from, to },
    id,
    valid,
  );
  return (
    <Panel title={t('Statement', 'کھاتے کی تفصیل')}>
      <div className={grid}>
        <Field type="date" label={t('From', 'سے')} value={from} on={start} />
        <Field type="date" label={t('To', 'تک')} value={to} on={end} />
      </div>
      {!valid ? (
        <p role="alert">{t('Check dates', 'تاریخیں دیکھیں')}</p>
      ) : (
        <Read q={q}>
          {({ data: d }) => (
            <>
              <p dir="ltr">
                {d.from} – {d.to}
              </p>
              <Metrics
                rows={[
                  [t('Opening balance', 'ابتدائی بقایا'), d.openingBalance],
                  [t('Opening advance', 'ابتدائی پیشگی'), d.openingAdvance],
                ]}
              />
              <Table
                heads={[
                  t('Date', 'تاریخ'),
                  t('Description', 'تفصیل'),
                  t('Account', 'کھاتہ'),
                  t('Debit', 'ڈیبٹ'),
                  t('Credit', 'کریڈٹ'),
                  t('Balance', 'بقایا'),
                  t('Advance', 'پیشگی'),
                  t('Journal', 'جرنل'),
                ]}
                rows={d.lines.map((l) => [
                  l.bookDate,
                  (l.isReversal ? '↩ ' : '') + l.description,
                  l.accountCode,
                  ...[l.debit, l.credit, l.runningBalance, l.runningAdvance].map((v, i) => (
                    <Cash key={i} v={v} />
                  )),
                  l.journalId,
                ])}
              />
              <Metrics
                rows={[
                  [t('Closing balance', 'اختتامی بقایا'), d.closingBalance],
                  [t('Closing advance', 'اختتامی پیشگی'), d.closingAdvance],
                  [t('Closing net', 'اختتامی خالص'), d.closingNetPosition],
                ]}
              />
            </>
          )}
        </Read>
      )}
    </Panel>
  );
}
function Related({ id, kind }: { id: string; kind: 'payments' | 'expenses' | 'invoices' }) {
  const list = useList(),
    q = useRead(kind, { ...list.f, [kind === 'expenses' ? 'supplierId' : 'partyId']: id }),
    { t } = useBook();
  return (
    <Panel
      title={
        <Go to={kind}>
          {kind === 'payments'
            ? t('Payments', 'ادائیگیاں')
            : kind === 'expenses'
              ? t('Supplier expenses', 'سپلائر کے اخراجات')
              : t('Invoices', 'بل')}
        </Go>
      }
    >
      <Read q={q}>
        {({ data, meta }) => (
          <>
            <Table
              heads={[
                t('Date', 'تاریخ'),
                kind === 'invoices'
                  ? t('Invoice number', 'بل نمبر')
                  : kind === 'expenses'
                    ? t('Expense description', 'خرچ کی تفصیل')
                    : t('Payment reference', 'ادائیگی کا حوالہ'),
                t('Amount', 'رقم'),
                t('Status', 'حالت'),
              ]}
              rows={data.map((x) => [
                x.bookDate,
                'total' in x ? (
                  <Go key={x.id} to={'invoices/' + x.id}>
                    {x.formattedNumber ?? x.id}
                  </Go>
                ) : 'reference' in x ? (
                  (x.reference ?? x.id)
                ) : (
                  x.description
                ),
                <Cash key="v" v={'total' in x ? x.total : x.amount} />,
                'status' in x ? x.status : x.reversed ? 'REVERSED' : x.direction,
              ])}
            />
            <Pager list={list} meta={meta} />
          </>
        )}
      </Read>
    </Panel>
  );
}
export function PartyDetail({ path, id }: { path: Path; id: string }) {
  const { can, t, dirty } = useBook(),
    review = useReview(),
    customers = path === 'customers',
    allowed = can(path + '.read');
  const [editing, set] = useState(false),
    q = useRead(customers ? 'customers/{id}' : 'suppliers/{id}', {}, id, allowed);
  const related = customers ? 'invoices' : 'expenses';
  if (!allowed) return <Denied />;
  return (
    <Read q={q}>
      {({ data: p }) => (
        <Page
          num={customers ? 9 : 11}
          title={p.name}
          actions={
            <>
              <Go to={path}>{t('Directory', 'فہرست')}</Go>
              {p.archivedAt ? (
                <Tag>{t('Archived', 'محفوظ')}</Tag>
              ) : (
                !editing && (
                  <>
                    {can(path + '.update') && (
                      <Minor onClick={() => set(true)}>{t('Edit', 'ترمیم')}</Minor>
                    )}
                    {can(path + '.archive') && (
                      <Minor
                        onClick={() =>
                          review(
                            change(
                              'post',
                              customers ? 'customers/{id}/archive' : 'suppliers/{id}/archive',
                              undefined,
                              id,
                            ),
                            t('Archive party', 'فریق محفوظ کریں'),
                            p.name +
                              ' · ' +
                              t(
                                'Keep history and allow existing debt settlement only.',
                                'ریکارڈ برقرار رہے گا، صرف بقایا ادا ہو سکے گا۔',
                              ),
                          )
                        }
                      >
                        {t('Archive', 'محفوظ کریں')}
                      </Minor>
                    )}
                  </>
                )
              )}
            </>
          }
        >
          <Panel>
            <p>{[p.code, p.phone, p.email].filter(Boolean).join(' · ')}</p>
            {p.addresses
              .filter((a) => !a.archivedAt)
              .map((a) => (
                <p key={a.id}>
                  {a.purpose} · {a.addressText}
                </p>
              ))}
            {editing && !p.archivedAt && (
              <PartyForm
                path={path}
                item={p}
                close={() => {
                  dirty(false);
                  set(false);
                }}
              />
            )}
          </Panel>
          <Metrics
            rows={[
              [
                customers ? t('Receivable', 'وصول طلب') : t('Payable', 'واجب الادا'),
                customers ? p.balance.receivable : p.balance.payable,
              ],
              [t('Advance', 'پیشگی'), p.balance.advance],
              [t('Net position', 'خالص بقایا'), p.balance.netPosition],
            ]}
          />
          {can('ledger.read') && <Statement path={path} id={id} />}
          {can(related + '.read') && <Related id={id} kind={related} />}
          {can('payments.read') && <Related id={id} kind="payments" />}
        </Page>
      )}
    </Read>
  );
}
