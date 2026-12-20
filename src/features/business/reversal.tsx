'use client';
import { useState } from 'react';
import { change } from './api';
import { Field, Minor, Button, useBook, grid, bar } from './ui';
import { useReview } from './review';
export function Reversal({
  source,
  id,
  date,
  amount,
  reference,
}: {
  source: 'invoices' | 'payments' | 'expenses' | 'transactions';
  id: string;
  date: string;
  amount: string;
  reference: string;
}) {
  const { today, t, dirty } = useBook(),
    review = useReview();
  const [show, set] = useState(false),
    [bookDate, pick] = useState(today),
    [reason, edit] = useState('');
  const title =
    source === 'invoices'
      ? t('Cancel invoice', 'بل منسوخ کریں')
      : t('Reverse posting', 'اندراج واپس کریں');
  if (!show) return <Minor onClick={() => set(true)}>{title}</Minor>;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        review(
          change(
            'post',
            source === 'invoices'
              ? 'invoices/{id}/cancellations'
              : source === 'payments'
                ? 'payments/{id}/reversals'
                : source === 'expenses'
                  ? 'expenses/{id}/reversals'
                  : 'transactions/{id}/reversals',
            { bookDate, reason },
            id,
          ),
          title,
          [
            reference,
            id,
            amount,
            bookDate,
            reason,
            t(
              'Post a linked reversal. Keep the original record.',
              'اصل اندراج برقرار رکھ کر الٹ اندراج کریں۔',
            ),
          ].join(' · '),
          () => set(false),
        );
      }}
    >
      <div className={grid}>
        <Field
          label={t('Reversal date', 'واپسی کی تاریخ')}
          type="date"
          min={date}
          value={bookDate}
          on={pick}
          required
        />
        <Field label={t('Reason', 'وجہ')} value={reason} on={edit} required maxLength={300} />
      </div>
      {bookDate < date && (
        <p role="alert">
          {t('Cannot precede original posting.', 'اصل اندراج سے پہلے کی تاریخ نہیں ہو سکتی۔')}
        </p>
      )}
      <div className={bar}>
        <Button type="submit" disabled={bookDate < date || !reason.trim()}>
          {title}
        </Button>
        <Minor
          onClick={() => {
            dirty(false);
            set(false);
          }}
        >
          {t('Back', 'واپس')}
        </Minor>
      </div>
    </form>
  );
}
