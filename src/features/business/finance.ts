import {
  validateAccountingDate,
  validateMoneyString,
  validateQuantityString,
  validateTaxRateString,
  validateUnitPriceString,
  parseMoneyToMinorUnits as minor,
  formatBigIntFixed,
} from '@/lib/money/decimal';
import type { Body } from './api';
export const money = (n: bigint) => formatBigIntFixed(n, 2);
export function positive(value: string) {
  return validateMoneyString(value, { allowZero: false }).ok;
}
export function todayIn(timeZone: string, now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
export function validRange(from = '', to = '') {
  return (
    (!from || validateAccountingDate(from)) &&
    (!to || validateAccountingDate(to)) &&
    (!from || !to || from <= to)
  );
}
type Line = Body<'invoices'>['lines'][number];
function units(normalized: string) {
  return BigInt(normalized.replace('.', ''));
}
export function preview(lines: Line[]) {
  let subtotal = 0n,
    discount = 0n,
    tax = 0n;
  const totals: string[] = [];
  for (const row of lines) {
    const q = validateQuantityString(row.quantity).normalized,
      p = validateUnitPriceString(row.unitPrice).normalized;
    const d = validateMoneyString(row.discount ?? '0').normalized;
    const rate = validateTaxRateString(row.taxRate ?? '0').normalized;
    const explicit = validateMoneyString(row.tax ?? '0').normalized;
    if (
      !q ||
      !p ||
      !d ||
      !rate ||
      !explicit ||
      (row.tax !== undefined && row.taxRate !== undefined)
    )
      return null;
    const gross = (units(q) * units(p) + 50000000n) / 100000000n;
    const base = gross - minor(d);
    if (base < 0n) return null;
    const vat =
      row.taxRate === undefined ? minor(explicit) : (base * units(rate) + 500000n) / 1000000n;
    subtotal += gross;
    discount += minor(d);
    tax += vat;
    totals.push(money(base + vat));
  }
  const total = money(subtotal - discount + tax);
  if (!validateMoneyString(total).ok || !validateMoneyString(money(subtotal)).ok) return null;
  return { subtotal: money(subtotal), discount: money(discount), tax: money(tax), total, totals };
}
export type Target = {
  id: string;
  partyId: string;
  bookDate: string;
  outstanding: string;
  label: string;
};
export function allocationBalance(
  amount: string,
  party: string,
  date: string,
  allocations: Record<string, string>,
  targets: Target[],
) {
  if (!positive(amount)) return null;
  let remaining = minor(amount);
  for (const [id, value] of Object.entries(allocations)) {
    const target = targets.find((x) => x.id === id);
    if (
      !target ||
      target.partyId !== party ||
      target.bookDate > date ||
      !positive(value) ||
      minor(value) > minor(target.outstanding)
    )
      return null;
    remaining -= minor(value);
  }
  return remaining < 0n ? null : money(remaining);
}
