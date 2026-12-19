'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import {
  FUNCTIONAL_CURRENCY,
  MAX_BOOK_DATE,
  MIN_BOOK_DATE,
  formatPkr,
  validateAccountingDate,
  validateMoneyString,
  validateQuantityString,
  validateTaxRateString,
  validateUnitPriceString,
} from '@/lib/money/decimal';
import { Input, type InputProps } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export type FinancialSemanticKind =
  'neutral' | 'receivable' | 'payable' | 'credit' | 'debit' | 'advance';

const KIND_CLASS: Readonly<Record<FinancialSemanticKind, string>> = {
  neutral: 'text-foreground',
  receivable: 'text-receivable',
  payable: 'text-payable',
  credit: 'text-credit',
  debit: 'text-debit',
  advance: 'text-info',
};

export interface MoneyDisplayProps {
  /** Lossless base-10 PKR decimal string from backend (e.g. "1250.00"). Never a JS Number. */
  readonly amount: string;
  readonly kind?: FinancialSemanticKind;
  readonly label?: string;
  readonly showCurrency?: boolean;
  readonly showPlusSign?: boolean;
  readonly size?: 'sm' | 'md' | 'lg' | 'hero';
  readonly className?: string;
}

/**
 * Isolated LTR tabular-numerals PKR monetary display (§13, §28).
 */
export function MoneyDisplay({
  amount,
  kind = 'neutral',
  label,
  showCurrency = true,
  showPlusSign = false,
  size = 'md',
  className,
}: MoneyDisplayProps) {
  const formatted = formatPkr(amount, { showCurrency, showPlusSign });
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-1.5', className)}>
      {label ? <span className="text-xs font-medium text-muted">{label}</span> : null}
      <span
        dir="ltr"
        className={cn(
          'ltr-isolate font-semibold',
          KIND_CLASS[kind],
          size === 'sm' && 'text-sm',
          size === 'md' && 'text-base',
          size === 'lg' && 'text-2xl tracking-tight',
          size === 'hero' && 'text-3xl sm:text-4xl tracking-tight text-hero-figure',
        )}
      >
        {formatted}
      </span>
    </span>
  );
}

export function AdvanceIndicator({
  label,
  amount,
}: {
  readonly label: string;
  readonly amount: string;
}) {
  return (
    <Badge variant="info" className="gap-1.5 px-3 py-1 text-xs">
      <span>{label}:</span>
      <span dir="ltr" className="ltr-isolate font-semibold">
        {formatPkr(amount)}
      </span>
    </Badge>
  );
}

export interface DecimalInputProps extends Omit<InputProps, 'type' | 'inputMode'> {
  readonly precisionKind: 'money' | 'quantity' | 'unitPrice' | 'taxRate';
  readonly prefixText?: string;
  readonly suffixText?: string;
}

/**
 * Lossless decimal-string input preserving exact user string without Number conversion (§28).
 */
export const DecimalInput = React.forwardRef<HTMLInputElement, DecimalInputProps>(
  ({ precisionKind, prefixText, suffixText, className, onChange, ...props }, ref) => {
    const resolvedPrefix =
      prefixText ??
      (precisionKind === 'money' || precisionKind === 'unitPrice'
        ? FUNCTIONAL_CURRENCY
        : undefined);
    const resolvedSuffix = suffixText ?? (precisionKind === 'taxRate' ? '%' : undefined);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      onChange?.(e);
    };

    return (
      <div className="relative flex items-center">
        {resolvedPrefix ? (
          <span
            dir="ltr"
            aria-hidden="true"
            className="ltr-isolate pointer-events-none absolute start-3 text-xs font-semibold text-muted"
          >
            {resolvedPrefix}
          </span>
        ) : null}
        <Input
          ref={ref}
          type="text"
          inputMode="decimal"
          dir="ltr"
          spellCheck={false}
          autoComplete="off"
          onChange={handleChange}
          className={cn(
            'ltr-isolate text-start',
            resolvedPrefix && 'ps-14',
            resolvedSuffix && 'pe-10',
            className,
          )}
          {...props}
        />
        {resolvedSuffix ? (
          <span
            dir="ltr"
            aria-hidden="true"
            className="ltr-isolate pointer-events-none absolute end-3 text-xs font-semibold text-muted"
          >
            {resolvedSuffix}
          </span>
        ) : null}
      </div>
    );
  },
);
DecimalInput.displayName = 'DecimalInput';

export function validateDecimalField(
  precisionKind: DecimalInputProps['precisionKind'],
  value: string,
) {
  switch (precisionKind) {
    case 'money':
      return validateMoneyString(value, { allowNegative: false, allowZero: false });
    case 'quantity':
      return validateQuantityString(value);
    case 'unitPrice':
      return validateUnitPriceString(value);
    case 'taxRate':
      return validateTaxRateString(value);
  }
}

export type AccountingDateInputProps = Omit<InputProps, 'type' | 'min' | 'max'>;

export const AccountingDateInput = React.forwardRef<HTMLInputElement, AccountingDateInputProps>(
  ({ className, ...props }, ref) => (
    <Input
      ref={ref}
      type="date"
      dir="ltr"
      min={MIN_BOOK_DATE}
      max={MAX_BOOK_DATE}
      className={cn('ltr-isolate', className)}
      {...props}
    />
  ),
);
AccountingDateInput.displayName = 'AccountingDateInput';

export { validateAccountingDate };
