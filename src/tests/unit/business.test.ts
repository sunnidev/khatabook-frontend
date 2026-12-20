import { describe, it, expect } from 'vitest';
import {
  preview,
  allocationBalance,
  validRange,
  todayIn,
  positive,
} from '@/features/business/finance';
import { scope, change, endpoint } from '@/features/business/api';
import { formatPkr } from '@/lib/money/decimal';
import { resolveIdempotentIntent } from '@/lib/api/idempotency';
import { compositePermissions as grants } from '@/lib/permissions/catalog';
describe('Phase 12 exact previews', () => {
  const line = {
    description: 'Service',
    quantity: '2.0000',
    unitPrice: '15.555000',
    discount: '1.11',
    taxRate: '10',
  };
  it('reproduces the two approved lines and half-up totals', () => {
    expect(preview([line, { ...line, quantity: '3', unitPrice: '10.005', discount: '0' }])).toEqual(
      {
        subtotal: '61.13',
        discount: '1.11',
        tax: '6.00',
        total: '66.02',
        totals: ['33.00', '33.02'],
      },
    );
  });
  it('rounds the tax tie on the discounted base', () => {
    expect(preview([{ ...line, discount: '1.06' }])?.tax).toBe('3.01');
    expect(preview([{ ...line, discount: '1.07' }])?.tax).toBe('3.00');
  });
  it('excludes conflicting taxes, excess scales, and negative bases', () => {
    for (const changes of [
      { tax: '5' },
      { quantity: '0.00001' },
      { unitPrice: '0.1234567' },
      { taxRate: '10.00001' },
      { discount: '31.12' },
    ])
      expect(preview([{ ...line, ...changes }])).toBeNull();
  });
  it('uses explicit tax and retains large values beyond safe integer precision', () => {
    expect(preview([{ ...line, taxRate: undefined, tax: '1.23' }])?.total).toBe('31.23');
    expect(formatPkr('9007199254740993.01')).toBe('PKR 9,007,199,254,740,993.01');
    for (const v of ['0', '-1', '1.001', '1e3']) expect(positive(v)).toBe(false);
  });
  it('uses the tenant day and rejects invalid ranges', () => {
    expect(todayIn('Asia/Karachi', new Date('2026-12-01T21:00:00Z'))).toBe('2026-12-02');
    expect(validRange('2026-02-29')).toBe(false);
    expect(validRange('2026-12-04', '2026-12-03')).toBe(false);
    expect(validRange('2026-12-03', '2026-12-03')).toBe(true);
  });
  const target = {
    id: 'a',
    label: 'INV',
    partyId: 'c',
    bookDate: '2026-12-03',
    outstanding: '700',
  };
  it('shows residual advances after partial and full allocations', () => {
    expect(allocationBalance('800', 'c', target.bookDate, { a: '700' }, [target])).toBe('100.00');
    expect(
      allocationBalance('800', 'c', target.bookDate, { a: '700', b: '100' }, [
        target,
        { ...target, id: 'b' },
      ]),
    ).toBe('0.00');
  });
  it('rejects stale, foreign, premature, negative and oversized allocations', () => {
    for (const amount of ['0', '-1', '700.01', '1.123'])
      expect(allocationBalance('800', 'c', target.bookDate, { a: amount }, [target])).toBeNull();
    for (const row of [[], [{ ...target, partyId: 'b' }], [{ ...target, bookDate: '2026-12-04' }]])
      expect(allocationBalance('800', 'c', target.bookDate, { a: '1' }, row)).toBeNull();
    expect(allocationBalance('400', 'c', target.bookDate, { a: '401' }, [target])).toBeNull();
  });
});
describe('Phase 12 scope and intent', () => {
  it('separates users, grants and tenants in query keys', () => {
    const g = new Set(['customers.read']);
    const key = scope('A', 'one', g);
    for (const k of [scope('B', 'one', g), scope('A', 'two', g), scope('A', 'one', new Set())])
      expect(k).not.toEqual(key);
  });
  it('encodes identifiers, supported filters and revision queries', () => {
    expect(endpoint('A', 'customers/{id}', 'x/y', { search: 'a&b', page: '2', from: '' })).toBe(
      '/api/v1/tenants/A/customers/x%2Fy?search=a%26b&page=2',
    );
    expect(change('delete', 'invoices/{id}', undefined, 'id', { version: '3' }).filters).toEqual({
      version: '3',
    });
  });
  it('binds issue keys to operation, target and version', () => {
    const r = change('post', 'invoices/{id}/issue', { version: 4 }, 'a');
    expect(r.operation).toBe('invoices.issue');
    const intent = resolveIdempotentIntent(null, r);
    expect(resolveIdempotentIntent(intent, r)).toBe(intent);
    for (const edit of [{ id: 'b' }, { operation: 'expenses.post' }, { body: { version: 5 } }])
      expect(resolveIdempotentIntent(intent, { ...r, ...edit }).key).not.toBe(intent.key);
  });
  it('requires all grants on cash transfers and inline allocations', () => {
    const g = new Set(['transactions.post', 'ledger.post']);
    expect(grants.canPostTransfer(g)).toBe(false);
    g.add('payments.record');
    expect(grants.canPostTransfer(g)).toBe(true);
    expect(grants.canAllocateInlinePayment(g)).toBe(false);
    g.add('payments.allocate');
    expect(grants.canAllocateInlinePayment(g)).toBe(true);
  });
});
