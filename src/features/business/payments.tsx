'use client';
import { useState } from 'react';
import { change, useRead, type Data } from './api';
import { useReview } from './review';
import { Party, PartyFilter, Lookup } from './selectors';
import { Reversal } from './reversal';
import { allocationBalance, positive, type Target } from './finance';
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
  Read,
  Denied,
  Cash,
  grid,
  bar,
  useBook,
  useList,
} from './ui';
type DataPage = { page: number; total: number; totalPages: number };
type Payment = Data<'payments/{id}'>;
type Picked = Record<string, { target: Target; value: string }>;
function AllocationEditor({
  incoming,
  partyId,
  date,
  picked,
  set,
}: {
  incoming: boolean;
  partyId: string;
  date: string;
  picked: Picked;
  set: (s: Picked) => void;
}) {
  const list = useList(),
    { t } = useBook();
  const invoices = useRead('invoices', { ...list.f, partyId }, '', incoming),
    expenses = useRead(
      'expenses',
      { ...list.f, supplierId: partyId, settlementType: 'CREDIT' },
      '',
      !incoming,
    );
  const targets: Target[] = incoming
    ? (invoices.data?.data ?? [])
        .filter((x) => ['ISSUED', 'PARTIAL'].includes(x.status))
        .map((x) => ({ ...x, label: x.formattedNumber ?? x.id }))
    : (expenses.data?.data ?? [])
        .filter((x) => x.status === 'POSTED')
        .map((x) => ({ ...x, partyId: x.supplierId ?? '', label: x.description }));
  const q = incoming ? invoices : expenses;
  return (
    <Panel title={t('Allocate to open documents', 'واجب الادا دستاویزات میں تقسیم')}>
      <Read<{ meta: DataPage }> q={q}>
        {({ meta }) => (
          <>
            <Table
              heads={[
                t('Reference', 'حوالہ'),
                t('Date', 'تاریخ'),
                t('Outstanding', 'بقایا'),
                t('Action', 'عمل'),
              ]}
              rows={targets
                .filter((x) => x.partyId === partyId && positive(x.outstanding))
                .map((x) => [
                  x.label,
                  x.bookDate,
                  <Cash key="v" v={x.outstanding} />,
                  <Minor
                    key={x.id}
                    disabled={
                      !!picked[x.id] || date < x.bookDate || Object.keys(picked).length >= 100
                    }
                    onClick={() => set({ ...picked, [x.id]: { target: x, value: x.outstanding } })}
                  >
                    {t('Allocate', 'مختص کریں')}
                  </Minor>,
                ])}
            />
            <Pager list={list} meta={meta} />
          </>
        )}
      </Read>
      {Object.entries(picked).map(([id, { target, value }]) => (
        <div key={id} className={bar}>
          <Field
            label={t('Allocation', 'تقسیم') + ' · ' + target.label}
            decimal="positive"
            value={value}
            on={(v) => set({ ...picked, [id]: { target, value: v } })}
            required
          />
          <Cash v={target.outstanding} />
          <Minor
            onClick={() => {
              const next = { ...picked };
              delete next[id];
              set(next);
            }}
          >
            {t('Remove', 'ہٹائیں')}
          </Minor>
        </div>
      ))}
    </Panel>
  );
}
export function PaymentForm({ payment, done }: { payment?: Payment; done: (id: string) => void }) {
  const { can, t, today } = useBook(),
    review = useReview();
  const [direction, dir] = useState<'IN' | 'OUT'>(
    payment?.direction ?? (can('customers.read') ? 'IN' : 'OUT'),
  );
  const [partyId, party] = useState(payment?.partyId ?? ''),
    [methodId, method] = useState(payment?.methodId ?? ''),
    [bookDate, date] = useState(today),
    [inputAmount, set] = useState(''),
    [reference, ref] = useState('');
  const amount = payment?.unappliedAmount ?? inputAmount;
  const [picked, pick] = useState<Picked>({});
  const incoming = direction === 'IN',
    canAllocate = can('payments.allocate', incoming ? 'invoices.read' : 'expenses.read');
  const values = Object.fromEntries(Object.entries(picked).map(([id, x]) => [id, x.value]));
  const remain = allocationBalance(
    amount,
    partyId,
    bookDate,
    values,
    Object.values(picked).map((x) => x.target),
  );
  const allocations = Object.entries(values).map(([id, amount]) =>
    incoming ? { invoiceId: id, amount } : { expenseId: id, amount },
  );
  const ready =
    partyId &&
    methodId &&
    remain !== null &&
    (!allocations.length || canAllocate) &&
    (!payment || (bookDate >= payment.bookDate && allocations.length > 0));
  const title = payment
    ? t('Apply advance', 'پیشگی مختص کریں')
    : incoming
      ? t('Record collection', 'وصولی درج کریں')
      : t('Record disbursement', 'ادائیگی درج کریں');
  return (
    <Panel title={title}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          const payload = payment
            ? change('post', 'payments/{id}/allocations', { bookDate, allocations }, payment.id)
            : change('post', 'payments', {
                partyId,
                methodId,
                direction,
                bookDate,
                amount,
                reference: reference || null,
                allocations,
              });
          review(
            payload,
            title,
            [
              partyId,
              reference || payment?.id,
              bookDate,
              amount,
              ...Object.values(picked).map((x) => x.target.label + ' · ' + x.value),
              t('Remaining advance', 'باقی پیشگی') + ' ' + remain,
            ]
              .filter(Boolean)
              .join(' · '),
            (id) => {
              pick({});
              done(payment?.id ?? id);
            },
          );
        }}
      >
        <div className={grid}>
          {!payment && (
            <>
              <Select
                label={t('Direction', 'سمت')}
                options={[
                  ...(can('customers.read') ? ['IN'] : []),
                  ...(can('suppliers.read') ? ['OUT'] : []),
                ]}
                value={direction}
                on={(v) => {
                  dir(v === 'IN' ? 'IN' : 'OUT');
                  party('');
                  pick({});
                }}
              />
              <Party
                key={direction}
                archived
                supplier={!incoming}
                required
                value={partyId}
                on={(v) => {
                  party(v);
                  pick({});
                }}
              />
              <Lookup value={methodId} on={method} required />
              <Field
                label={t('Amount', 'رقم')}
                decimal="positive"
                value={amount}
                required
                on={set}
              />
              <Field label={t('Reference', 'حوالہ')} value={reference} on={ref} maxLength={120} />
            </>
          )}
          <Field
            label={
              payment
                ? t('Allocation date', 'تقسیم کی تاریخ')
                : t('Payment date', 'ادائیگی کی تاریخ')
            }
            type="date"
            min={payment?.bookDate ?? '1970-01-01'}
            required
            value={bookDate}
            on={date}
          />
        </div>
        {partyId && canAllocate && (
          <AllocationEditor
            key={partyId}
            date={bookDate}
            partyId={partyId}
            incoming={incoming}
            picked={picked}
            set={pick}
          />
        )}
        {remain !== null ? (
          <p>
            {t('Unapplied preview', 'غیر مختص تخمینہ')} · <Cash v={remain} />
          </p>
        ) : (
          amount && (
            <p role="alert">
              {t('Check dates, amounts and open balances.', 'تاریخیں، رقم اور بقایا دیکھیں۔')}
            </p>
          )
        )}
        <Button type="submit" disabled={!ready}>
          {title}
        </Button>
      </form>
    </Panel>
  );
}
function PaymentDetail({ id }: { id: string }) {
  const q = useRead('payments/{id}', {}, id),
    { can, t } = useBook();
  const [editor, set] = useState(false);
  return (
    <Read q={q}>
      {({ data: x }) => (
        <>
          <Panel title={x.reference ?? x.id}>
            <p>
              {x.bookDate} · {x.direction} · {x.methodName} · {x.partyId} · {x.journalId}
            </p>
            <Metrics
              rows={[
                [t('Amount', 'رقم'), x.amount],
                [t('Allocated', 'مختص'), x.allocatedTotal],
                [t('Unapplied', 'غیر مختص'), x.unappliedAmount],
              ]}
            />
            <Table
              heads={[
                t('Target', 'منزل'),
                t('Amount', 'رقم'),
                t('Journal', 'جرنل'),
                t('Undo of', 'واپسی'),
              ]}
              rows={x.allocations.map((a) => [
                a.invoiceId ?? a.expenseId,
                <Cash key="a" v={a.amount} />,
                a.journalId,
                a.undoOfId,
              ])}
            />
            {x.reversed ? (
              <p>
                {t('Reversed', 'واپسی')} · {x.reversedById}
              </p>
            ) : (
              !editor && (
                <>
                  {can(
                    'payments.allocate',
                    x.direction === 'IN' ? 'invoices.read' : 'expenses.read',
                  ) &&
                    positive(x.unappliedAmount) && (
                      <Minor onClick={() => set(true)}>
                        {t('Allocate advance', 'پیشگی تقسیم کریں')}
                      </Minor>
                    )}
                  {can('payments.reverse') && (
                    <Reversal
                      source="payments"
                      id={id}
                      reference={x.partyId + ' · ' + x.reference}
                      date={x.bookDate}
                      amount={x.amount}
                    />
                  )}
                </>
              )
            )}
          </Panel>
          {editor && !x.reversed && <PaymentForm payment={x} done={() => set(false)} />}
        </>
      )}
    </Read>
  );
}
export function Payments() {
  const { can, t, dirty } = useBook(),
    allowed = can('payments.read'),
    list = useList(),
    q = useRead('payments', list.f, '', allowed && list.valid);
  const [id, select] = useState('');
  if (!allowed) return <Denied />;
  return (
    <Page
      num={17}
      title={t('Payments', 'ادائیگیاں')}
      actions={
        id ? (
          <Minor
            onClick={() => {
              dirty(false);
              select('');
            }}
          >
            {t('Close', 'بند کریں')}
          </Minor>
        ) : (
          can('payments.record') &&
          (can('customers.read') || can('suppliers.read')) && (
            <Button onClick={() => select('new')}>{t('New payment', 'نئی ادائیگی')}</Button>
          )
        )
      }
    >
      {id === 'new' ? (
        <PaymentForm done={select} />
      ) : id ? (
        <PaymentDetail id={id} />
      ) : (
        <Panel>
          <FiltersBar list={list}>
            <PartyFilter {...list.bind('partyId')} />
            <Select
              label={t('Direction', 'سمت')}
              blank
              options={['IN', 'OUT']}
              {...list.bind('direction')}
            />
          </FiltersBar>
          {list.valid && (
            <Read q={q}>
              {({ data, meta }) => (
                <>
                  <Table
                    heads={[
                      t('Reference', 'حوالہ'),
                      t('Date', 'تاریخ'),
                      t('Direction', 'سمت'),
                      t('Method', 'ذریعہ'),
                      t('Amount', 'رقم'),
                      t('Unapplied', 'غیر مختص'),
                      t('Status', 'حالت'),
                    ]}
                    rows={data.map((x) => [
                      <Minor key={x.id} onClick={() => select(x.id)}>
                        {x.reference ?? x.id}
                      </Minor>,
                      x.bookDate,
                      x.direction,
                      x.methodName,
                      <Cash key="a" v={x.amount} />,
                      <Cash key="u" v={x.unappliedAmount} />,
                      x.reversed ? 'REVERSED' : 'POSTED',
                    ])}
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
