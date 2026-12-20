'use client';
import { useState } from 'react';
import { useRead, type Data, type Filters } from './api';
import { PartyFilter, AccountFilter, Party } from './selectors';
import { Page, Panel, Table, Field, Select, Read, Denied, Cash, grid, useBook } from './ui';
import { validRange } from './finance';
import { parseMoneyToMinorUnits as minor } from '@/lib/money/decimal';
const kinds = [
  'trial-balance',
  'income-expense',
  'cash-flow',
  'receivables',
  'payables',
  'invoices',
  'payments',
  'general-ledger',
];
const labels: Record<string, string> = {
  totalDebit: 'کل ڈیبٹ',
  totalCredit: 'کل کریڈٹ',
  totalIncome: 'کل آمدنی',
  totalExpenses: 'کل اخراجات',
  operatingResult: 'کاروباری نتیجہ',
  grossInflow: 'آمد',
  grossOutflow: 'اخراج',
  netCashFlow: 'خالص نقد بہاؤ',
  totalBalance: 'کل بقایا',
  totalAdvance: 'کل پیشگی',
  totalNet: 'خالص کل',
  count: 'تعداد',
  lineCount: 'اندراجات',
  totalIssued: 'جاری کل',
  totalOutstanding: 'کل بقایا',
  overdueOutstanding: 'زائد المیعاد',
  totalReceipts: 'کل وصولی',
  totalDisbursements: 'کل ادائیگیاں',
  amount: 'رقم',
  balance: 'بقایا',
  advance: 'پیشگی',
  netPosition: 'خالص',
  allocated: 'مختص',
  outstanding: 'بقایا',
  total: 'کل',
  unapplied: 'غیر مختص',
  inflow: 'آمد',
  outflow: 'اخراج',
  debit: 'ڈیبٹ',
  credit: 'کریڈٹ',
  bookDate: 'تاریخ',
  description: 'تفصیل',
  name: 'نام',
  code: 'کوڈ',
  kind: 'قسم',
  status: 'حالت',
  direction: 'سمت',
  partyId: 'فریق',
  accountId: 'کھاتہ',
  journalId: 'جرنل',
};
const columns = new Set(
  'amount balance advance netPosition allocated outstanding total unapplied inflow outflow debit credit'.split(
    ' ',
  ),
);
export function Results({ d }: { d: Data<'reports/{kind}'> }) {
  const { t } = useBook();
  const label = (k: string) =>
    t(
      k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()),
      labels[k] ?? k,
    );
  const keys = Array.from(new Set(d.rows.flatMap((row) => Object.keys(row))));
  const entries = Object.entries(d.summary);
  const magnitude = (v: unknown) =>
    typeof v === 'string' && /^-?\d+\.\d{2}$/.test(v) ? minor(v.replace('-', '')) : 0n;
  const percent = (value: unknown) => Number((magnitude(value) * 100n) / max);
  const max = entries.reduce((m, [, v]) => (magnitude(v) > m ? magnitude(v) : m), 0n);
  return (
    <Panel title={[d.currency, d.from, d.to].filter(Boolean).join(' · ')}>
      <dl className={grid}>
        {entries.map(([k, v]) => (
          <div key={k} className="space-y-2">
            <dt className="text-sm text-muted">{label(k)}</dt>
            <dd>
              {typeof v === 'string' ? <Cash v={v} /> : String(v)}
              {max > 0n && typeof v === 'string' && (
                <meter
                  aria-label={label(k) + ' · ' + t('relative magnitude', 'نسبتی مقدار')}
                  className="w-full"
                  value={percent(v)}
                  min={0}
                  max={100}
                />
              )}
            </dd>
          </div>
        ))}
      </dl>
      <Table
        heads={keys.map(label)}
        rows={d.rows.map((x) =>
          keys.map((k) => {
            const v = x[k];
            return columns.has(k) && typeof v === 'string' ? (
              <Cash key={k} v={v} />
            ) : v == null ? (
              '—'
            ) : (
              String(v)
            );
          }),
        )}
      />
    </Panel>
  );
}
function Report({ kind }: { kind: string }) {
  const { t, today } = useBook();
  const asOf = ['trial-balance', 'receivables', 'payables'].includes(kind);
  const [f, set] = useState<Filters>(
    asOf ? { asOf: today } : { from: today.slice(0, 7) + '-01', to: today },
  );
  const bind = (k: string) => ({ value: f[k] ?? '', on: (v: string) => set({ ...f, [k]: v }) });
  const valid = asOf
    ? !!f.asOf && validRange('', f.asOf)
    : !!f.from && !!f.to && validRange(f.from, f.to);
  const q = useRead('reports/{kind}', f, kind, valid);
  return (
    <>
      <Panel>
        <div className={grid}>
          {asOf ? (
            <Field label={t('As of', 'تا تاریخ')} type="date" {...bind('asOf')} />
          ) : (
            <>
              <Field type="date" label={t('From', 'سے')} {...bind('from')} />
              <Field type="date" label={t('To', 'تک')} {...bind('to')} />
            </>
          )}
          {kind === 'general-ledger' && <AccountFilter {...bind('accountId')} />}
          {kind === 'invoices' ? (
            <Party archived {...bind('partyId')} />
          ) : (
            ['payments', 'general-ledger'].includes(kind) && <PartyFilter {...bind('partyId')} />
          )}
        </div>
      </Panel>
      {valid ? (
        <Read q={q}>{({ data }) => <Results d={data} />}</Read>
      ) : (
        <p role="alert">{t('Check the reporting dates.', 'تاریخیں چیک کریں۔')}</p>
      )}
    </>
  );
}
export function Reports() {
  const { can, t } = useBook(),
    [kind, set] = useState('trial-balance');
  if (!can('reports.read')) return <Denied />;
  return (
    <Page num={19} title={t('Reports', 'رپورٹس')}>
      <Select
        label={t('Report', 'رپورٹ')}
        options={kinds.map((k, i) => [
          k,
          t(
            k.replaceAll('-', ' '),
            [
              'آزمائشی میزان',
              'آمدنی اور خرچ',
              'نقد بہاؤ',
              'وصول طلب',
              'واجب الادا',
              'بل',
              'ادائیگیاں',
              'جنرل لیجر',
            ][i]!,
          ),
        ])}
        value={kind}
        on={set}
      />
      <Report key={kind} kind={kind} />
    </Page>
  );
}
