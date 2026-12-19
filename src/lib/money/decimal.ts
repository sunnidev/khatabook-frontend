/**
 * Lossless financial decimal & accounting-date utilities aligned with Phase 09 D-032 / D-034.
 *
 * Rules:
 *  - Never use IEEE-754 floating-point Number / parseFloat / toFixed for money, quantities, or tax rates.
 *  - Server (Fastify) remains sole authority for invoice totals, taxes, and ledger balances.
 *  - Supplier bills are represented as credit expenses (Option A, D-033).
 *  - Allocations require bookDate >= max(payment.bookDate, target.bookDate);
 *    reversals require bookDate >= max(original.bookDate, latestExternalAllocOrUndo.bookDate).
 */

export const FUNCTIONAL_CURRENCY = 'PKR' as const;

export const MIN_BOOK_DATE = '1970-01-01';
export const MAX_BOOK_DATE = '2100-12-31';

// DECIMAL(20,2): max 18 integer digits + 2 fractional digits
const MAX_MONEY_MINOR = 10n ** 20n - 1n;
// DECIMAL(18,4): max 14 integer digits + 4 fractional digits
const MAX_QTY_UNITS = 10n ** 18n - 1n;
// DECIMAL(20,6): max 14 integer digits + 6 fractional digits
const MAX_PRICE_UNITS = 10n ** 20n - 1n;
// Tax rate: 0.0000% to 100.0000% (scale 4)
const MAX_TAX_RATE_UNITS = 100_0000n;

const MONEY_REGEX = /^(-)?(?:0|[1-9]\d{0,17})(?:\.(\d{1,2}))?$/;
const UNSIGNED_MONEY_REGEX = /^(?:0|[1-9]\d{0,17})(?:\.(\d{1,2}))?$/;
const QUANTITY_REGEX = /^(?:0|[1-9]\d{0,13})(?:\.(\d{1,4}))?$/;
const UNIT_PRICE_REGEX = /^(?:0|[1-9]\d{0,13})(?:\.(\d{1,6}))?$/;
const TAX_RATE_REGEX = /^(?:0|[1-9]\d{0,2})(?:\.(\d{1,4}))?$/;
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface DecimalValidationResult {
  readonly ok: boolean;
  readonly normalized?: string;
  readonly error?: 'FORMAT' | 'NEGATIVE' | 'ZERO' | 'OVERFLOW' | 'RANGE';
}

function toFixedBigInt(raw: string, scale: number): bigint {
  const negative = raw.startsWith('-');
  const unsigned = negative ? raw.slice(1) : raw;
  const [intPart = '0', fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(scale, '0');
  const magnitude = BigInt(intPart + paddedFrac);
  return negative ? -magnitude : magnitude;
}

export function formatBigIntFixed(units: bigint, scale: number): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const raw = abs.toString().padStart(scale + 1, '0');
  const intPart = raw.slice(0, raw.length - scale);
  const fracPart = raw.slice(raw.length - scale);
  const prefix = negative && abs !== 0n ? '-' : '';
  return scale > 0 ? `${prefix}${intPart}.${fracPart}` : `${prefix}${intPart}`;
}

export function validateMoneyString(
  input: string,
  options: { allowNegative?: boolean; allowZero?: boolean } = {},
): DecimalValidationResult {
  const { allowNegative = false, allowZero = true } = options;
  if (!input || input !== input.trim()) return { ok: false, error: 'FORMAT' };
  const regex = allowNegative ? MONEY_REGEX : UNSIGNED_MONEY_REGEX;
  if (!regex.test(input)) {
    if (!allowNegative && input.startsWith('-')) return { ok: false, error: 'NEGATIVE' };
    return { ok: false, error: 'FORMAT' };
  }
  const units = toFixedBigInt(input, 2);
  if (units === 0n && input.startsWith('-')) return { ok: false, error: 'FORMAT' };
  if (!allowZero && units === 0n) return { ok: false, error: 'ZERO' };
  const abs = units < 0n ? -units : units;
  if (abs > MAX_MONEY_MINOR) return { ok: false, error: 'OVERFLOW' };
  return { ok: true, normalized: formatBigIntFixed(units, 2) };
}

export function parseMoneyToMinorUnits(input: string, allowNegative = true): bigint {
  const check = validateMoneyString(input, { allowNegative, allowZero: true });
  if (!check.ok || !check.normalized) {
    throw new RangeError(`Invalid PKR decimal string: ${input}`);
  }
  return toFixedBigInt(check.normalized, 2);
}

export function formatMinorUnitsToMoney(minorUnits: bigint): string {
  const abs = minorUnits < 0n ? -minorUnits : minorUnits;
  if (abs > MAX_MONEY_MINOR) throw new RangeError('PKR amount exceeds DECIMAL(20,2) bounds');
  return formatBigIntFixed(minorUnits, 2);
}

export function validateQuantityString(input: string): DecimalValidationResult {
  if (!input || input !== input.trim() || !QUANTITY_REGEX.test(input)) {
    return { ok: false, error: 'FORMAT' };
  }
  const units = toFixedBigInt(input, 4);
  if (units <= 0n) return { ok: false, error: 'ZERO' };
  if (units > MAX_QTY_UNITS) return { ok: false, error: 'OVERFLOW' };
  return { ok: true, normalized: formatBigIntFixed(units, 4) };
}

export function validateUnitPriceString(input: string): DecimalValidationResult {
  if (!input || input !== input.trim() || !UNIT_PRICE_REGEX.test(input)) {
    return { ok: false, error: 'FORMAT' };
  }
  const units = toFixedBigInt(input, 6);
  if (units > MAX_PRICE_UNITS) return { ok: false, error: 'OVERFLOW' };
  return { ok: true, normalized: formatBigIntFixed(units, 6) };
}

export function validateTaxRateString(input: string): DecimalValidationResult {
  if (!input || input !== input.trim() || !TAX_RATE_REGEX.test(input)) {
    return { ok: false, error: 'FORMAT' };
  }
  const units = toFixedBigInt(input, 4);
  if (units < 0n || units > MAX_TAX_RATE_UNITS) return { ok: false, error: 'RANGE' };
  return { ok: true, normalized: formatBigIntFixed(units, 4) };
}

export function validateAccountingDate(input: string): boolean {
  const match = ISO_DATE_REGEX.exec(input);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return false;
  }
  return input >= MIN_BOOK_DATE && input <= MAX_BOOK_DATE;
}

export function addThousandsSeparators(intDigits: string): string {
  return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Formats a lossless base-10 PKR decimal string (e.g. "12500.50") as "PKR 12,500.50"
 * without ever passing through JavaScript floating-point Number.
 */
export function formatPkr(
  value: string,
  options: { showCurrency?: boolean; showPlusSign?: boolean } = {},
): string {
  const { showCurrency = true, showPlusSign = false } = options;
  const check = validateMoneyString(value, { allowNegative: true, allowZero: true });
  if (!check.ok || !check.normalized) {
    return showCurrency ? `${FUNCTIONAL_CURRENCY} —` : '—';
  }
  const normalized = check.normalized;
  const negative = normalized.startsWith('-');
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [intPart = '0', fracPart = '00'] = unsigned.split('.');
  const formatted = `${addThousandsSeparators(intPart)}.${fracPart}`;
  const isZero = intPart === '0' && fracPart === '00';
  const sign = negative ? '-' : showPlusSign && !isZero ? '+' : '';
  return showCurrency ? `${sign}${FUNCTIONAL_CURRENCY} ${formatted}` : `${sign}${formatted}`;
}

export function compareIsoDates(a: string, b: string): -1 | 0 | 1 {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function isAllocationDateValid(
  allocationDate: string,
  paymentDate: string,
  targetDate: string,
): boolean {
  if (
    !validateAccountingDate(allocationDate) ||
    !validateAccountingDate(paymentDate) ||
    !validateAccountingDate(targetDate)
  ) {
    return false;
  }
  const floor = paymentDate >= targetDate ? paymentDate : targetDate;
  return allocationDate >= floor;
}

export function isReversalDateValid(
  reversalDate: string,
  originalDate: string,
  latestExternalDate?: string | null,
): boolean {
  if (!validateAccountingDate(reversalDate) || !validateAccountingDate(originalDate)) {
    return false;
  }
  let floor = originalDate;
  if (latestExternalDate) {
    if (!validateAccountingDate(latestExternalDate)) return false;
    if (latestExternalDate > floor) floor = latestExternalDate;
  }
  return reversalDate >= floor;
}
