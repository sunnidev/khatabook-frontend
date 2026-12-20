'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { change, useRead, type Data } from './api';
import { useReview } from './review';
import { Party } from './selectors';
import { Reversal } from './reversal';
import { positive, preview, validRange } from './finance';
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

export function Invoices() {
  const { can, t } = useBook(),
    allowed = can('invoices.read');
  const list = useList(),
    q = useRead('invoices', list.f, '', allowed && list.valid);
  if (!allowed) return <Denied />;
  return (
    <Page
      num={14}
      title={t('Invoices', 'بل')}
      actions={
        can('invoices.create', 'customers.read') && (
          <Go to="invoices/new">{t('New invoice', 'نیا بل')}</Go>
        )
      }
    >
      <Panel>
        <FiltersBar list={list}>
          <Party archived {...list.bind('partyId')} />
          <Select
            label={t('Status', 'حالت')}
            options={['DRAFT', 'ISSUED', 'PARTIAL', 'PAID', 'CANCELLED']}
            blank
            {...list.bind('status')}
          />
          <Select
            label={t('Overdue only', 'صرف زائد المیعاد')}
            options={['true', 'false']}
            blank
            {...list.bind('overdueOnly')}
          />
        </FiltersBar>
        {list.valid && (
          <Read q={q}>
            {({ data, meta }) => (
              <>
                <Table
                  heads={[
                    t('Invoice', 'بل'),
                    t('Invoice date', 'تاریخ'),
                    t('Due', 'آخری تاریخ'),
                    t('Total', 'کل'),
                    t('Outstanding', 'بقایا'),
                    t('Status', 'حالت'),
                  ]}
                  rows={data.map((x) => [
                    <Go key={x.id} to={'invoices/' + x.id}>
                      {x.formattedNumber ?? t('Draft', 'مسودہ') + ' · ' + x.id.slice(0, 8)}
                    </Go>,
                    x.bookDate,
                    x.dueDate,
                    <Cash key="total" v={x.total} />,
                    <Cash key="due" v={x.outstanding} />,
                    <Tag key="status">
                      {x.status}
                      {x.overdue && ' · ' + t('Overdue', 'میعاد گزر گئی')}
                    </Tag>,
                  ])}
                />
                <Pager list={list} meta={meta} />
              </>
            )}
          </Read>
        )}
      </Panel>
    </Page>
  );
}
type Invoice = Data<'invoices/{id}'>;
const blank = {
  description: '',
  quantity: '1',
  unitPrice: '',
  discount: '0',
  mode: 'rate',
  value: '0',
};
export function InvoiceEditor({ item }: { item?: Invoice }) {
  const { can, t, today, url } = useBook(),
    router = useRouter(),
    review = useReview();
  const [partyId, party] = useState(item?.partyId ?? ''),
    [bookDate, date] = useState(item?.bookDate ?? today),
    [dueDate, due] = useState(item?.dueDate ?? ''),
    [address, bill] = useState(item?.billingAddress ?? '');
  const [rows, set] = useState(
    () =>
      item?.lines.map((l) => ({
        key: l.id,
        description: l.description,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        discount: l.discount,
        mode: 'tax',
        value: l.tax,
      })) ?? [{ ...blank, key: 'first' }],
  );
  const lines = rows.map(({ description, quantity, unitPrice, discount, mode, value }) => ({
    description,
    quantity,
    unitPrice,
    discount,
    ...(mode === 'tax' ? { tax: value } : { taxRate: value }),
  }));
  const [revision] = useState(item?.version);
  const stale = revision !== item?.version;
  const totals = preview(lines);
  if (
    !can('invoices.read', 'customers.read', item ? 'invoices.update' : 'invoices.create') ||
    (item && item.status !== 'DRAFT')
  )
    return <Denied />;
  const title = item ? t('Update draft', 'مسودہ بدلیں') : t('Save draft', 'مسودہ محفوظ کریں');
  return (
    <Page
      num={15}
      title={item ? t('Edit invoice', 'بل میں ترمیم') : t('New invoice', 'نیا بل')}
      actions={<Go to="invoices">{t('Invoices', 'بل')}</Go>}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (stale) return;
          if (!totals || !positive(totals.total) || !validRange(bookDate, dueDate)) return;
          const payload = {
            partyId,
            bookDate,
            dueDate: dueDate || null,
            billingAddress: address || null,
            lines,
          };
          review(
            item
              ? change('patch', 'invoices/{id}', { ...payload, version: item.version }, item.id)
              : change('post', 'invoices', payload),
            title,
            [
              partyId,
              bookDate,
              totals.total,
              t('Draft only. No posting.', 'صرف مسودہ۔ کھاتے پر اثر نہیں۔'),
            ].join(' · '),
            (id) => router.push(url('invoices/' + id)),
          );
        }}
      >
        <Panel>
          <div className={grid}>
            <Party value={partyId} on={party} required />
            <Field
              label={t('Invoice date', 'بل کی تاریخ')}
              type="date"
              required
              value={bookDate}
              on={date}
            />
            <Field
              label={t('Due date', 'آخری تاریخ')}
              type="date"
              min={bookDate}
              value={dueDate}
              on={due}
            />
            <Field
              label={t('Billing address', 'بل کا پتہ')}
              value={address}
              on={bill}
              maxLength={500}
            />
          </div>
          {!validRange(bookDate, dueDate) && (
            <p role="alert">{t('Due date precedes invoice.', 'آخری تاریخ بل سے پہلے ہے۔')}</p>
          )}
        </Panel>
        <Panel title={t('Invoice lines', 'بل کی اشیا')}>
          {rows.map((r, i) => {
            const bind = (k: keyof typeof blank) => ({
              value: r[k],
              on: (v: string) => set(rows.map((x) => (x === r ? { ...x, [k]: v } : x))),
            });
            return (
              <fieldset key={r.key} className="min-w-0 space-y-3 border-b border-border pb-4">
                <legend className="font-semibold">
                  {t('Line', 'مد')} {i + 1}
                </legend>
                <div className={grid}>
                  <Field
                    label={t('Description', 'تفصیل')}
                    required
                    {...bind('description')}
                    maxLength={300}
                  />
                  <Field
                    label={t('Quantity', 'مقدار')}
                    decimal="qty"
                    required
                    {...bind('quantity')}
                  />
                  <Field
                    label={t('Unit price', 'فی اکائی قیمت')}
                    decimal="price"
                    required
                    {...bind('unitPrice')}
                  />
                  <Field
                    label={t('Discount', 'رعایت')}
                    decimal="money"
                    required
                    {...bind('discount')}
                  />
                  <Select
                    label={t('Tax basis', 'ٹیکس کی بنیاد')}
                    options={[
                      ['rate', t('Rate (%)', 'شرح')],
                      ['tax', t('Fixed tax', 'مقررہ ٹیکس')],
                    ]}
                    value={r.mode}
                    on={(mode) => set(rows.map((x) => (x === r ? { ...x, mode, value: '0' } : x)))}
                  />
                  <Field
                    label={
                      r.mode === 'tax'
                        ? t('Tax amount', 'ٹیکس کی رقم')
                        : t('Tax rate', 'ٹیکس کی شرح')
                    }
                    decimal={r.mode === 'tax' ? 'money' : 'rate'}
                    required
                    {...bind('value')}
                  />
                </div>
                <div className={bar + ' justify-between'}>
                  <Minor
                    disabled={rows.length === 1}
                    onClick={() => set(rows.filter((x) => x !== r))}
                  >
                    {t('Remove line', 'مد ہٹائیں')}
                  </Minor>
                  {totals && <Cash v={totals.totals[i]!} />}
                </div>
              </fieldset>
            );
          })}
          <Minor
            disabled={rows.length >= 200}
            onClick={() => set([...rows, { ...blank, key: crypto.randomUUID() }])}
          >
            {t('Add line', 'مد شامل کریں')}
          </Minor>
        </Panel>
        <Panel title={t('Preview · verified on save', 'تخمینہ · محفوظ کرتے وقت تصدیق')}>
          {totals ? (
            <Metrics
              rows={[
                [t('Subtotal', 'ذیلی کل'), totals.subtotal],
                [t('Discount', 'رعایت'), totals.discount],
                [t('Tax', 'ٹیکس'), totals.tax],
                [t('Total', 'کل'), totals.total],
              ]}
            />
          ) : (
            <p role="status">
              {t('Complete each line and check discounts.', 'ہر مد مکمل کریں اور رعایت چیک کریں۔')}
            </p>
          )}
          {stale && (
            <p role="alert">
              {t(
                'This record changed. Copy any edits you need, then reopen the latest revision.',
                'ریکارڈ بدل گیا ہے۔ تبدیلیاں نقل کرکے تازہ ریکارڈ دوبارہ کھولیں۔',
              )}
            </p>
          )}
          <Button
            type="submit"
            disabled={stale || !totals || !positive(totals.total) || !validRange(bookDate, dueDate)}
          >
            {title}
          </Button>
        </Panel>
      </form>
    </Page>
  );
}
function snapshot(x: Invoice) {
  if (!x.customerSnapshot) return x.partyId;
  try {
    const { name, code, phone, email } = JSON.parse(x.customerSnapshot);
    return [name, code, phone, email].filter(Boolean).join(' · ');
  } catch {
    return x.customerSnapshot;
  }
}
export function InvoiceDetail({ id, edit }: { id: string; edit: boolean }) {
  const { can, t, url } = useBook(),
    review = useReview(),
    router = useRouter(),
    allowed = can('invoices.read');
  const q = useRead('invoices/{id}', {}, id, allowed);
  if (!allowed) return <Denied />;
  return (
    <Read q={q}>
      {({ data: x }) => {
        if (edit) return <InvoiceEditor item={x} />;
        const draft = x.status === 'DRAFT';
        const summary = [snapshot(x), x.formattedNumber ?? id, x.bookDate, x.total].join(' · ');
        return (
          <Page
            num={16}
            title={x.formattedNumber ?? t('Draft invoice', 'بل کا مسودہ')}
            actions={<Go to="invoices">{t('Invoices', 'بل')}</Go>}
          >
            <Panel>
              <Tag>
                {x.status}
                {x.overdue && ' · ' + t('Overdue', 'میعاد گزر گئی')}
              </Tag>
              <p>
                <bdi>{snapshot(x)}</bdi> · {x.billingAddress}
              </p>
              <p>
                {t('Invoice date', 'بل کی تاریخ')} <bdi>{x.bookDate}</bdi> ·{' '}
                {t('Due', 'آخری تاریخ')} <bdi>{x.dueDate ?? '—'}</bdi>
              </p>
              <Table
                heads={[
                  t('Description', 'تفصیل'),
                  t('Quantity', 'مقدار'),
                  t('Unit price', 'فی اکائی قیمت'),
                  t('Discount', 'رعایت'),
                  t('Tax', 'ٹیکس'),
                  t('Total', 'کل'),
                ]}
                rows={x.lines.map((l) => [
                  l.description,
                  l.quantity,
                  l.unitPrice,
                  ...[l.discount, l.tax, l.lineTotal].map((v, i) => <Cash key={i} v={v} />),
                ])}
              />
              <Metrics
                rows={[
                  [t('Subtotal', 'ذیلی کل'), x.subtotal],
                  [t('Discount', 'رعایت'), x.discountTotal],
                  [t('Tax', 'ٹیکس'), x.taxTotal],
                  [t('Total', 'کل'), x.total],
                  [t('Allocated', 'مختص'), x.allocatedTotal],
                  [t('Outstanding', 'بقایا'), x.outstanding],
                ]}
              />
              <p className="text-xs text-muted">
                {t('Creator', 'تخلیق کار')} · {x.creatorId} · v{x.version} · {x.issuedAt} ·{' '}
                {x.journalId}
              </p>
              {draft ? (
                <div className={bar}>
                  {can('invoices.update', 'customers.read') && (
                    <Go to={'invoices/' + id + '?edit=1'}>{t('Edit draft', 'مسودہ بدلیں')}</Go>
                  )}
                  {can('invoices.issue') && (
                    <Button
                      onClick={() =>
                        review(
                          change('post', 'invoices/{id}/issue', { version: x.version }, id),
                          t('Issue invoice', 'بل جاری کریں'),
                          summary +
                            ' · ' +
                            t(
                              'Post receivable and freeze invoice.',
                              'وصولی درج کرکے بل حتمی کریں۔',
                            ),
                        )
                      }
                    >
                      {t('Issue invoice', 'بل جاری کریں')}
                    </Button>
                  )}
                  {can('invoices.deleteDraft') && (
                    <Minor
                      onClick={() =>
                        review(
                          change('delete', 'invoices/{id}', undefined, id, {
                            version: String(x.version),
                          }),
                          t('Delete draft', 'مسودہ حذف کریں'),
                          summary,
                          () => router.replace(url('invoices')),
                        )
                      }
                    >
                      {t('Delete draft', 'مسودہ حذف کریں')}
                    </Minor>
                  )}
                </div>
              ) : (
                x.status !== 'CANCELLED' &&
                can('invoices.reverse') && (
                  <Reversal
                    source="invoices"
                    id={id}
                    date={x.bookDate}
                    amount={x.total}
                    reference={snapshot(x)}
                  />
                )
              )}
            </Panel>
            {!draft && (
              <Panel title={t('Allocations', 'تقسیم')}>
                <Table
                  heads={[
                    t('Payment', 'ادائیگی'),
                    t('Amount', 'رقم'),
                    t('Journal', 'جرنل'),
                    t('Undo of', 'واپسی'),
                  ]}
                  rows={x.allocations.map((a) => [
                    a.paymentId,
                    <Cash key="v" v={a.amount} />,
                    a.journalId,
                    a.undoOfId,
                  ])}
                />
              </Panel>
            )}
          </Page>
        );
      }}
    </Read>
  );
}
