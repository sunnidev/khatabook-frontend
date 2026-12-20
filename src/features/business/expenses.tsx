'use client';
import { useState } from 'react';
import { change, useRead, type Data } from './api';
import { useReview } from './review';
import { Party, Lookup } from './selectors';
import { Reversal } from './reversal';
import { positive } from './finance';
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
  bar,
  useBook,
  useList,
} from './ui';
type Expense = Data<'expenses/{id}'>;
export function ExpenseEditor({ item, close }: { item?: Expense; close: (id: string) => void }) {
  const { today, t, can } = useBook(),
    review = useReview();
  const [mode, type] = useState<string>(item?.settlementType ?? 'PAID'),
    [categoryId, category] = useState(item?.categoryId ?? ''),
    [supplierId, supplier] = useState(item?.supplierId ?? ''),
    [methodId, method] = useState(item?.methodId ?? '');
  const [amount, set] = useState(item?.amount ?? ''),
    [bookDate, date] = useState(item?.bookDate ?? today),
    [description, edit] = useState(item?.description ?? '');
  const [revision] = useState(item?.version);
  const stale = revision !== item?.version;
  const credit = mode === 'CREDIT',
    title = item ? t('Update draft', 'مسودہ بدلیں') : t('Save draft', 'مسودہ محفوظ کریں');
  const ready = positive(amount) && categoryId && (credit ? supplierId : methodId);
  return (
    <Panel
      title={
        credit
          ? t('Supplier bill · Credit expense', 'سپلائر بل · ادھار خرچ')
          : t('Paid expense', 'ادا شدہ خرچ')
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (stale) return;
          if (!ready) return;
          const values = {
            bookDate,
            description,
            amount,
            supplierId: credit ? supplierId : null,
            methodId: credit ? null : methodId,
            categoryId,
          };
          review(
            item
              ? change('patch', 'expenses/{id}', { ...values, version: item.version }, item.id)
              : change('post', 'expenses', values),
            title,
            [mode, description, amount, bookDate, credit ? supplierId : methodId].join(' · '),
            close,
          );
        }}
      >
        <div className={grid}>
          <Select
            label={t('Settlement', 'ادائیگی')}
            value={mode}
            on={type}
            options={can('suppliers.read') ? ['PAID', 'CREDIT'] : ['PAID']}
          />
          <Lookup category required value={categoryId} on={category} />
          {credit ? (
            <Party supplier required value={supplierId} on={supplier} />
          ) : (
            <Lookup required value={methodId} on={method} />
          )}
          <Field
            label={t('Expense date', 'خرچ کی تاریخ')}
            type="date"
            required
            value={bookDate}
            on={date}
          />
          <Field
            label={t('Description', 'تفصیل')}
            maxLength={300}
            required
            value={description}
            on={edit}
          />
          <Field label={t('Amount', 'رقم')} decimal="positive" required value={amount} on={set} />
        </div>
        {stale && (
          <p role="alert">
            {t(
              'This record changed. Copy any edits you need, then reopen the latest revision.',
              'ریکارڈ بدل گیا ہے۔ تبدیلیاں نقل کرکے تازہ ریکارڈ دوبارہ کھولیں۔',
            )}
          </p>
        )}
        <Button disabled={stale || !ready} type="submit">
          {title}
        </Button>
      </form>
    </Panel>
  );
}
function ExpenseDetail({ id, select }: { id: string; select: (id: string) => void }) {
  const q = useRead('expenses/{id}', {}, id),
    methods = useRead('payment-methods', { includeArchived: 'true' }),
    { t, can } = useBook(),
    review = useReview();
  const [edit, set] = useState(false);
  return (
    <Read q={q}>
      {({ data: x }) => {
        const paid = x.settlementType === 'PAID',
          party =
            x.supplierId ??
            methods.data?.data.find((m) => m.id === x.methodId)?.name ??
            x.methodId ??
            '';
        if (edit && x.status === 'DRAFT')
          return (
            <ExpenseEditor
              item={x}
              close={(id) => {
                set(false);
                select(id);
              }}
            />
          );
        return (
          <Panel title={x.description}>
            <Tag>{x.status}</Tag>
            <p>
              {x.bookDate} · {x.categoryName} ·{' '}
              {paid
                ? t('Paid expense', 'ادا شدہ خرچ')
                : t('Supplier bill · Credit expense', 'سپلائر بل · ادھار خرچ')}{' '}
              · {party}
            </p>
            <Metrics
              rows={[
                [t('Amount', 'رقم'), x.amount],
                [t('Allocated', 'مختص'), x.allocatedTotal],
                [t('Outstanding', 'بقایا'), x.outstanding],
              ]}
            />
            <p>
              {x.id} · v{x.version} · {x.journalId}
            </p>
            {x.status === 'DRAFT' ? (
              <div className={bar}>
                {can('expenses.update') && (
                  <Minor onClick={() => set(true)}>{t('Edit draft', 'مسودہ بدلیں')}</Minor>
                )}
                {can('expenses.post') && (
                  <Button
                    onClick={() =>
                      review(
                        change('post', 'expenses/{id}/post', { version: x.version }, id),
                        t('Post expense', 'خرچ درج کریں'),
                        [
                          x.description,
                          x.amount,
                          x.bookDate,
                          party,
                          paid
                            ? t('Reduce cash or bank', 'نقد یا بینک کم ہوگا')
                            : t('Increase payable', 'واجب الادا بڑھے گا'),
                        ].join(' · '),
                      )
                    }
                  >
                    {t('Post expense', 'خرچ درج کریں')}
                  </Button>
                )}
              </div>
            ) : (
              x.status === 'POSTED' &&
              can('ledger.reverse') && (
                <Reversal
                  source="expenses"
                  id={id}
                  amount={x.amount}
                  date={x.bookDate}
                  reference={party + ' · ' + x.description}
                />
              )
            )}
          </Panel>
        );
      }}
    </Read>
  );
}
export function Expenses() {
  const { can, t, dirty } = useBook(),
    allowed = can('expenses.read'),
    list = useList(),
    q = useRead('expenses', list.f, '', allowed && list.valid);
  const [id, select] = useState('');
  if (!allowed) return <Denied />;
  return (
    <Page
      num={18}
      title={t('Expenses', 'اخراجات')}
      actions={
        id ? (
          <Minor
            onClick={() => {
              select('');
              dirty(false);
            }}
          >
            {t('Close', 'بند کریں')}
          </Minor>
        ) : (
          can('expenses.create') && (
            <Button onClick={() => select('new')}>{t('New expense', 'نیا خرچ')}</Button>
          )
        )
      }
    >
      {id === 'new' ? (
        <ExpenseEditor close={select} />
      ) : id ? (
        <ExpenseDetail key={id} id={id} select={select} />
      ) : null}
      {!id && (
        <Panel>
          <FiltersBar list={list}>
            <Party archived supplier {...list.bind('supplierId')} />
            <Lookup category {...list.bind('categoryId')} />
            <Select
              label={t('Settlement', 'ادائیگی')}
              options={['CREDIT', 'PAID']}
              blank
              {...list.bind('settlementType')}
            />
          </FiltersBar>
          {list.valid && (
            <Read q={q}>
              {({ data, meta }) => (
                <>
                  <Table
                    heads={[
                      t('Description', 'تفصیل'),
                      t('Date', 'تاریخ'),
                      t('Category', 'زمرہ'),
                      t('Settlement', 'ادائیگی'),
                      t('Amount', 'رقم'),
                      t('Outstanding', 'بقایا'),
                      t('Status', 'حالت'),
                    ]}
                    rows={data.map((x) => [
                      <Minor key={x.id} onClick={() => select(x.id)}>
                        {x.description}
                      </Minor>,
                      x.bookDate,
                      x.categoryName,
                      x.settlementType,
                      <Cash key="a" v={x.amount} />,
                      <Cash key="o" v={x.outstanding} />,
                      x.status,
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
