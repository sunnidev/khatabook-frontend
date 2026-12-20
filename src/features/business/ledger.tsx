'use client';
import { useState } from 'react';
import { parseMoneyToMinorUnits as minor } from '@/lib/money/decimal';
import { compositePermissions as guards } from '@/lib/permissions/catalog';
import { change, useRead, type Body } from './api';
import { useReview } from './review';
import { Party, PartyFilter, Accounts, AccountFilter, type Account } from './selectors';
import { Reversal } from './reversal';
import { positive, money } from './finance';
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
  Tag,
  Read,
  Denied,
  Cash,
  grid,
  useBook,
  useList,
} from './ui';
type Side = 'DEBIT' | 'CREDIT';
const cash = (a: Account) => ['CASH', 'BANK'].includes(a.control);
const general = (a: Account) => a.control === 'GENERAL' && a.code !== '2200';
const line = (key: string, side: Side) => ({ key, accountId: '', side, amount: '' });
function Posting({
  direct,
  accounts,
  done,
}: {
  direct: boolean;
  accounts: Account[];
  done: () => void;
}) {
  const { t, can, today, permissions: g } = useBook(),
    review = useReview();
  const kinds = direct
    ? [
        guards.canPostTransfer(g) && 'TRANSFER',
        guards.canPostDirectIncome(g) && 'INCOME',
        guards.canPostDirectExpense(g) && 'EXPENSE',
        guards.canPostAdjustment(g) && 'ADJUSTMENT',
      ].filter((k): k is string => !!k)
    : ['OPENING', 'KHATA', 'MANUAL'];
  const [kind, type] = useState(kinds[0] ?? ''),
    [description, edit] = useState(''),
    [bookDate, date] = useState(today),
    [amount, set] = useState('');
  const [side, choose] = useState<Side>('DEBIT'),
    [partyId, party] = useState(''),
    [a, first] = useState(''),
    [b, second] = useState('');
  const [rows, update] = useState([line('a', 'DEBIT'), line('b', 'CREDIT')]);
  const [target, pick] = useState(
    can('customers.read') ? 'CUSTOMER' : can('suppliers.read') ? 'SUPPLIER' : 'ACCOUNT',
  );
  const manual = kind === 'MANUAL',
    opening = kind === 'OPENING',
    supplier = target === 'SUPPLIER',
    useParty = !direct && !manual && target !== 'ACCOUNT';
  const available = accounts.filter((x) => general(x) || (cash(x) && can('payments.record')));
  const sum = (s: Side) =>
    rows.reduce((acc, x) => acc + (x.side === s && positive(x.amount) ? minor(x.amount) : 0n), 0n);
  const debit = sum('DEBIT'),
    credit = sum('CREDIT');
  const ready = manual
    ? debit === credit && rows.every((r) => r.accountId && positive(r.amount))
    : positive(amount) &&
      (direct ? a && b && a !== b : useParty ? partyId && (opening || a) : opening && a);
  const title = direct ? t('Post transaction', 'لین دین درج کریں') : t('Post entry', 'اندراج کریں');
  const source = direct ? accounts.filter(kind === 'ADJUSTMENT' ? general : cash) : available;
  const destination = accounts.filter((x) =>
    kind === 'TRANSFER' ? cash(x) : general(x) && (kind === 'ADJUSTMENT' || x.kind === kind),
  );
  if (!kinds.length) return <Denied />;
  return (
    <Panel title={title}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          const base = { description, bookDate },
            values = { ...base, amount };
          const transaction: Body<'transactions'> =
            kind === 'TRANSFER'
              ? { ...values, kind, fromAccountId: a, toAccountId: b }
              : kind === 'INCOME'
                ? { ...values, kind, cashAccountId: a, incomeAccountId: b }
                : kind === 'EXPENSE'
                  ? { ...values, kind, cashAccountId: a, expenseAccountId: b }
                  : { ...values, kind: 'ADJUSTMENT', debitAccountId: a, creditAccountId: b };
          const entry: Body<'ledger/entries'> = manual
            ? {
                ...base,
                kind: 'MANUAL',
                lines: rows.map(({ side, amount, accountId }) => ({ side, amount, accountId })),
              }
            : opening
              ? { ...values, kind: 'OPENING', side, ...(useParty ? { partyId } : { accountId: a }) }
              : { ...values, kind: 'KHATA', partyId, counterAccountId: a, side };
          const details = manual
            ? rows.map((x) => [x.side, x.accountId, x.amount].join(' '))
            : [useParty ? partyId : '', direct ? '' : side, a, b, amount];
          review(
            direct
              ? change('post', 'transactions', transaction)
              : change('post', 'ledger/entries', entry),
            title,
            [
              kind,
              description,
              bookDate,
              ...details,
              t(
                'Post a balanced journal. Corrections require reversal.',
                'متوازن اندراج ہوگا۔ تصحیح کے لیے واپسی ضروری ہے۔',
              ),
            ]
              .filter(Boolean)
              .join(' · '),
            done,
          );
        }}
      >
        <div className={grid}>
          <Select
            label={t('Entry type', 'اندراج کی قسم')}
            value={kind}
            on={(k) => {
              type(k);
              first('');
              second('');
              party('');
              if (k === 'KHATA') pick(can('customers.read') ? 'CUSTOMER' : 'SUPPLIER');
            }}
            options={kinds}
          />
          <Field
            label={t('Posting date', 'اندراج کی تاریخ')}
            type="date"
            required
            value={bookDate}
            on={date}
          />
          <Field
            label={t('Description', 'تفصیل')}
            required
            value={description}
            on={edit}
            maxLength={300}
          />
          {!direct && !manual && (
            <>
              <Select
                label={t('For', 'فریق')}
                options={[
                  ...(can('customers.read') ? ['CUSTOMER'] : []),
                  ...(can('suppliers.read') ? ['SUPPLIER'] : []),
                  ...(opening ? ['ACCOUNT'] : []),
                ]}
                value={target}
                on={(v) => {
                  pick(v);
                  party('');
                  first('');
                  choose(v === 'SUPPLIER' ? 'CREDIT' : 'DEBIT');
                }}
              />
              {useParty && (
                <Party key={target} supplier={supplier} value={partyId} on={party} required />
              )}
              <Select
                label={t('Side', 'سمت')}
                options={['DEBIT', 'CREDIT']}
                value={side}
                on={(v) => choose(v === 'DEBIT' ? 'DEBIT' : 'CREDIT')}
              />
            </>
          )}
          {!manual && (
            <>
              {(!opening || !useParty) && (
                <Accounts
                  items={source}
                  label={direct ? t('Source account', 'پہلا کھاتہ') : t('Account', 'کھاتہ')}
                  value={a}
                  on={first}
                  required
                />
              )}
              {direct && (
                <Accounts
                  items={destination.filter((x) => x.id !== a)}
                  label={t('Other account', 'دوسرا کھاتہ')}
                  value={b}
                  on={second}
                  required
                />
              )}
              <Field
                label={t('Amount', 'رقم')}
                required
                decimal="positive"
                value={amount}
                on={set}
              />
            </>
          )}
        </div>
        {manual ? (
          <>
            {rows.map((r, i) => (
              <fieldset key={r.key} className={grid}>
                <legend>
                  {t('Line', 'مد')} {i + 1}
                </legend>
                <Accounts
                  label={t('Account', 'کھاتہ')}
                  items={available}
                  required
                  value={r.accountId}
                  on={(accountId) => update(rows.map((x) => (x === r ? { ...x, accountId } : x)))}
                />
                <Select
                  label={t('Side', 'سمت')}
                  value={r.side}
                  options={['DEBIT', 'CREDIT']}
                  on={(v) =>
                    update(
                      rows.map((x) =>
                        x === r ? { ...x, side: v === 'CREDIT' ? 'CREDIT' : 'DEBIT' } : x,
                      ),
                    )
                  }
                />
                <Field
                  decimal="positive"
                  label={t('Amount', 'رقم')}
                  required
                  value={r.amount}
                  on={(amount) => update(rows.map((x) => (x === r ? { ...x, amount } : x)))}
                />
                <Minor
                  disabled={rows.length <= 2}
                  onClick={() => update(rows.filter((x) => x !== r))}
                >
                  {t('Remove', 'ہٹائیں')}
                </Minor>
              </fieldset>
            ))}
            <Minor onClick={() => update([...rows, line(crypto.randomUUID(), 'DEBIT')])}>
              {t('Add line', 'مد شامل کریں')}
            </Minor>
            <Metrics
              rows={[
                [t('Debit', 'ڈیبٹ'), money(debit)],
                [t('Credit', 'کریڈٹ'), money(credit)],
              ]}
            />
            {debit !== credit && (
              <p role="alert">
                {t('Debits and credits must match.', 'ڈیبٹ اور کریڈٹ برابر ہونے چاہئیں۔')}
              </p>
            )}
          </>
        ) : (
          <>
            {useParty && (
              <p>
                {(supplier ? side === 'CREDIT' : side === 'DEBIT')
                  ? supplier
                    ? t('Increase payable', 'واجب الادا بڑھائیں')
                    : t('Increase receivable', 'وصولی بڑھائیں')
                  : opening
                    ? t('Opening advance', 'ابتدائی پیشگی')
                    : t('Reduce balance', 'بقایا کم کریں')}
              </p>
            )}
            {positive(amount) && (
              <Metrics
                rows={[
                  [t('Debit preview', 'ڈیبٹ تخمینہ'), amount],
                  [t('Credit preview', 'کریڈٹ تخمینہ'), amount],
                ]}
              />
            )}
          </>
        )}
        <Button type="submit" disabled={!ready}>
          {title}
        </Button>
      </form>
    </Panel>
  );
}
function Detail({ id }: { id: string }) {
  const { can, t } = useBook(),
    q = useRead('transactions/{id}', {}, id);
  return (
    <Read q={q}>
      {({ data: x }) => {
        const permission =
          x.sourceType === 'INVOICE'
            ? 'invoices.reverse'
            : ['PAYMENT', 'ALLOCATION'].includes(x.sourceType)
              ? 'payments.reverse'
              : 'ledger.reverse';
        return (
          <Panel title={x.description}>
            <p>
              {x.bookDate} · {x.sourceType} · {x.sourceId} · {x.status}
            </p>
            <p>
              {t('Journal', 'جرنل')} · {id}
            </p>
            {x.reverseOfId && (
              <p>
                {t('Reversal of', 'واپسی')} · {x.reverseOfId} · {x.reason}
              </p>
            )}
            {x.reversedById && (
              <p>
                {t('Reversed by', 'الٹ اندراج')} · {x.reversedById}
              </p>
            )}
            <Table
              heads={[
                t('Account', 'کھاتہ'),
                t('Party', 'فریق'),
                t('Side', 'سمت'),
                t('Amount', 'رقم'),
              ]}
              rows={x.lines.map((l) => [
                l.accountCode + ' · ' + l.accountName,
                l.partyId,
                l.side,
                <Cash key={l.id} v={l.amount} />,
              ])}
            />
            <Metrics
              rows={[
                [t('Debit', 'ڈیبٹ'), x.totalDebit],
                [t('Credit', 'کریڈٹ'), x.totalCredit],
              ]}
            />
            {!x.reverseOfId && !x.reversedById && can(permission) && (
              <Reversal
                source="transactions"
                id={id}
                date={x.bookDate}
                amount={x.totalDebit}
                reference={[x.description, x.sourceId, ...x.lines.map((l) => l.partyId)]
                  .filter(Boolean)
                  .join(' · ')}
              />
            )}
          </Panel>
        );
      }}
    </Read>
  );
}
function History({ direct }: { direct: boolean }) {
  const { t, can, dirty, permissions } = useBook(),
    list = useList(),
    allowed = can(direct ? 'transactions.read' : 'ledger.read');
  const q = useRead(direct ? 'transactions' : 'ledger', list.f, '', allowed && list.valid);
  const [id, select] = useState('');
  const accounts = useRead('accounts', {}, '', id === 'new');
  if (!allowed) return <Denied />;
  const close = () => {
    select('');
    dirty(false);
  };
  return (
    <Page
      num={direct ? 13 : 12}
      title={direct ? t('Transactions', 'لین دین') : t('Digital Khata', 'ڈیجیٹل کھاتہ')}
      actions={
        id ? (
          <Minor onClick={close}>{t('Close', 'بند کریں')}</Minor>
        ) : (
          can('ledger.read', direct ? 'transactions.post' : 'ledger.post') &&
          (!direct ||
            guards.canPostTransfer(permissions) ||
            guards.canPostDirectIncome(permissions) ||
            guards.canPostDirectExpense(permissions) ||
            guards.canPostAdjustment(permissions)) && (
            <Button onClick={() => select('new')}>
              {direct ? t('New transaction', 'نیا لین دین') : t('New entry', 'نیا اندراج')}
            </Button>
          )
        )
      }
    >
      {id === 'new' ? (
        <Read q={accounts}>
          {({ data }) => <Posting direct={direct} accounts={data} done={close} />}
        </Read>
      ) : id ? (
        <Detail id={id} />
      ) : (
        <Panel>
          <FiltersBar list={list} search={direct}>
            <PartyFilter {...list.bind('partyId')} />
            {direct ? (
              <Select
                label={t('Source', 'ذریعہ')}
                options={['INVOICE', 'EXPENSE', 'PAYMENT', 'LEDGER', 'ALLOCATION', 'REVERSAL']}
                blank
                {...list.bind('sourceType')}
              />
            ) : (
              <AccountFilter {...list.bind('accountId')} />
            )}
          </FiltersBar>
          {list.valid && (
            <Read q={q}>
              {({ data, meta }) => (
                <>
                  <Table
                    heads={[
                      t('Date', 'تاریخ'),
                      t('Description', 'تفصیل'),
                      direct ? t('Source', 'ذریعہ') : t('Account', 'کھاتہ'),
                      t('Status', 'حالت'),
                      t('Amount', 'رقم'),
                    ]}
                    rows={data.map((x) => {
                      const ledger = 'journalId' in x;
                      return [
                        x.bookDate,
                        can('transactions.read') ? (
                          <Minor key={x.id} onClick={() => select(ledger ? x.journalId : x.id)}>
                            {x.description}
                          </Minor>
                        ) : (
                          x.description
                        ),
                        ledger ? x.accountCode + ' · ' + x.accountName : x.sourceType,
                        <Tag key="s">
                          {ledger
                            ? (x.isReversal ? '↩ ' : '') + x.side
                            : x.reverseOfId
                              ? 'REVERSAL'
                              : x.reversedById
                                ? 'REVERSED'
                                : 'ORIGINAL'}
                        </Tag>,
                        <Cash key="v" v={x.amount} />,
                      ];
                    })}
                  />
                  <Pager list={list} meta={meta} />
                </>
              )}
            </Read>
          )}
        </Panel>
      )}
    </Page>
  );
}
export function Khata() {
  return <History direct={false} />;
}
export function Transactions() {
  return <History direct />;
}
