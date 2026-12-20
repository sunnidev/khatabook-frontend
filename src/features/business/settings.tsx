'use client';
import { useState } from 'react';
import { compositePermissions } from '@/lib/permissions/catalog';
import { change, useRead, type Data } from './api';
import { useReview } from './review';
import { Accounts, type Account } from './selectors';
import {
  Page,
  Panel,
  Table,
  FiltersBar,
  Field,
  Button,
  Minor,
  Select,
  Pager,
  Read,
  Denied,
  grid,
  bar,
  useBook,
  useList,
} from './ui';
function Profile({ item }: { item: Data<'business'> }) {
  const { can, t } = useBook(),
    review = useReview();
  const [name, edit] = useState(item.name),
    [timezone, set] = useState(item.timezone);
  const [revision, accept] = useState(item.version);
  const stale = revision !== item.version;
  const title = t('Update business', 'کاروبار بدلیں');
  return (
    <Panel title={t('Business profile', 'کاروبار کی معلومات')}>
      <p>
        {item.slug} · {item.currency} · {item.status} · v{item.version}
      </p>
      {can('business.update') && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (stale) return;
            review(
              change('patch', 'business', { version: item.version, name, timezone }),
              title,
              name + ' · ' + timezone,
              () => accept(item.version + 1),
            );
          }}
        >
          <div className={grid}>
            <Field label={t('Business name', 'کاروبار کا نام')} required value={name} on={edit} />
            <Field label={t('Timezone', 'ٹائم زون')} required value={timezone} on={set} />
          </div>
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
        </form>
      )}
    </Panel>
  );
}
function AccountForm({ item, close }: { item?: Account; close: () => void }) {
  const { t } = useBook(),
    review = useReview();
  const [code, set] = useState(''),
    [name, edit] = useState(item?.name ?? ''),
    [kind, type] = useState<Account['kind']>('ASSET'),
    [control, pick] = useState<Account['control']>('GENERAL');
  const title = item
    ? t('Rename account', 'کھاتے کا نام بدلیں')
    : t('Create account', 'کھاتہ بنائیں');
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        review(
          item
            ? change('patch', 'accounts/{id}', { name }, item.id)
            : change('post', 'accounts', { name, code, kind, control }),
          title,
          [item?.code ?? code, name].join(' · '),
          close,
        );
      }}
    >
      <div className={grid}>
        <Field label={t('Account name', 'کھاتے کا نام')} value={name} on={edit} required />
        {!item && (
          <>
            <Field label={t('Code', 'کوڈ')} value={code} on={set} required />
            <Select
              label={t('Kind', 'قسم')}
              options={['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE']}
              value={kind}
              on={(v) => {
                type(v as Account['kind']);
                pick('GENERAL');
              }}
            />
            <Select
              label={t('Control', 'کنٹرول')}
              options={kind === 'ASSET' ? ['GENERAL', 'CASH', 'BANK'] : ['GENERAL']}
              value={control}
              on={(v) => pick(v as Account['control'])}
            />
          </>
        )}
      </div>
      <div className={bar}>
        <Button type="submit">{title}</Button>
        <Minor onClick={close}>{t('Back', 'واپس')}</Minor>
      </div>
    </form>
  );
}
function Config({ category, accounts }: { category: boolean; accounts: Account[] }) {
  const { can, t } = useBook(),
    review = useReview(),
    path = category ? 'expense-categories' : 'payment-methods';
  const q = useRead(path, { includeArchived: 'true' });
  const [name, set] = useState(''),
    [accountId, pick] = useState('');
  const title = category
    ? t('Add category', 'زمرہ بنائیں')
    : t('Add payment method', 'ادائیگی کا ذریعہ بنائیں');
  return (
    <Panel
      title={
        category ? t('Expense categories', 'خرچ کے زمرے') : t('Payment methods', 'ادائیگی کے ذرائع')
      }
    >
      <Read q={q}>
        {({ data }) => (
          <Table
            heads={[
              category ? t('Category', 'زمرہ') : t('Method', 'ذریعہ'),
              t('Account', 'کھاتہ'),
              t('Status', 'حالت'),
            ]}
            rows={data.map((x) => [
              x.name,
              x.accountCode + ' · ' + x.accountName,
              x.archivedAt ? 'ARCHIVED' : 'ACTIVE',
            ])}
          />
        )}
      </Read>
      {can('business.update', 'ledger.read') && (
        <form
          className={grid}
          onSubmit={(e) => {
            e.preventDefault();
            review(
              change('post', path, { name, accountId }),
              title,
              name + ' · ' + accountId,
              () => {
                set('');
                pick('');
              },
            );
          }}
        >
          <Field
            label={category ? t('Category name', 'زمرے کا نام') : t('Method name', 'ذریعے کا نام')}
            required
            value={name}
            on={set}
          />
          <Accounts
            label={
              category ? t('Expense account', 'خرچ کا کھاتہ') : t('Cash or bank', 'نقد یا بینک')
            }
            required
            items={accounts.filter(
              (a) =>
                !a.archivedAt &&
                (category ? a.kind === 'EXPENSE' : ['CASH', 'BANK'].includes(a.control)),
            )}
            value={accountId}
            on={pick}
          />
          <Button type="submit">{title}</Button>
        </form>
      )}
    </Panel>
  );
}
function Audit() {
  const { t } = useBook(),
    list = useList(),
    q = useRead('audit', list.f, '', list.valid);
  return (
    <Panel title={t('Audit history', 'آڈٹ کی تاریخ')}>
      <FiltersBar list={list} search sort={['occurredAt', 'action', 'id']}>
        <Select
          label={t('Outcome', 'نتیجہ')}
          options={['SUCCESS', 'DENIED']}
          blank
          {...list.bind('outcome')}
        />
      </FiltersBar>
      {list.valid && (
        <Read q={q}>
          {({ data, meta }) => (
            <>
              <Table
                heads={[
                  t('When', 'وقت'),
                  t('Action', 'عمل'),
                  t('Outcome', 'نتیجہ'),
                  t('Resource', 'ریکارڈ'),
                  t('Actor', 'صارف'),
                  t('Request', 'درخواست'),
                ]}
                rows={data.map((x) => [
                  x.occurredAt,
                  x.action,
                  x.outcome,
                  x.resource + ' · ' + x.resourceId,
                  x.actorId,
                  x.requestId,
                ])}
              />
              <Pager list={list} meta={meta} />
            </>
          )}
        </Read>
      )}
    </Panel>
  );
}
export function Settings() {
  const { t, can, permissions, dirty } = useBook(),
    review = useReview();
  const profile = useRead('business', {}, '', can('business.read')),
    accounts = useRead('accounts', { includeArchived: 'true' }, '', can('ledger.read'));
  const [editing, set] = useState<Account | 'new'>(),
    close = () => {
      set(undefined);
      dirty(false);
    };
  if (!['business.read', 'business.update', 'audit.read', 'ledger.read'].some((c) => can(c)))
    return <Denied />;
  return (
    <Page num={24} title={t('Business settings', 'کاروباری ترتیبات')}>
      {can('business.read') && <Read q={profile}>{({ data }) => <Profile item={data} />}</Read>}
      {can('ledger.read') && (
        <Panel title={t('Chart of accounts', 'کھاتوں کی فہرست')}>
          <Read q={accounts}>
            {({ data }) => (
              <>
                {can('business.update') && !data.length && (
                  <Button
                    onClick={() =>
                      review(
                        change('post', 'accounting/initialize', undefined),
                        t('Initialize accounting', 'کھاتے شروع کریں'),
                        t(
                          'Create default accounts for this business.',
                          'کاروبار کے بنیادی کھاتے بنائیں۔',
                        ),
                      )
                    }
                  >
                    {t('Initialize accounting', 'کھاتے شروع کریں')}
                  </Button>
                )}
                {can('ledger.post') &&
                  (editing ? (
                    <AccountForm item={editing === 'new' ? undefined : editing} close={close} />
                  ) : (
                    <Minor onClick={() => set('new')}>{t('New account', 'نیا کھاتہ')}</Minor>
                  ))}
                <Table
                  heads={[
                    t('Code', 'کوڈ'),
                    t('Account', 'کھاتہ'),
                    t('Kind', 'قسم'),
                    t('Control', 'کنٹرول'),
                    t('Status', 'حالت'),
                    t('Actions', 'عمل'),
                  ]}
                  rows={data.map((x) => [
                    x.code,
                    x.name,
                    x.kind,
                    x.control,
                    x.archivedAt ? 'ARCHIVED' : x.system ? 'SYSTEM' : 'ACTIVE',
                    !editing && !x.system && can('ledger.post') ? (
                      <div key={x.id} className={bar}>
                        <Minor onClick={() => set(x)}>{t('Rename', 'نام بدلیں')}</Minor>
                        <Minor
                          onClick={() =>
                            review(
                              change('patch', 'accounts/{id}', { archived: !x.archivedAt }, x.id),
                              t('Change account status', 'کھاتے کی حالت بدلیں'),
                              x.name,
                            )
                          }
                        >
                          {x.archivedAt ? t('Restore', 'بحال') : t('Archive', 'محفوظ')}
                        </Minor>
                      </div>
                    ) : null,
                  ])}
                />
              </>
            )}
          </Read>
        </Panel>
      )}
      {compositePermissions.canReadPaymentMethods(permissions) && (
        <Config accounts={accounts.data?.data ?? []} category={false} />
      )}
      {can('expenses.read') && <Config accounts={accounts.data?.data ?? []} category />}
      {can('audit.read') && <Audit />}
    </Page>
  );
}
