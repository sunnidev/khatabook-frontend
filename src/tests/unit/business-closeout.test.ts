import { describe, it, expect } from 'vitest';
import { preview, allocationBalance, validRange, todayIn } from '@/features/business/finance';
import { change, scope } from '@/features/business/api';
import { resolveIdempotentIntent } from '@/lib/api/idempotency';
import { compositePermissions as grants } from '@/lib/permissions/catalog';

describe('Phase 12 closeout · calendar boundaries and decimal invariants', () => {
  it('distinguishes UTC instants from tenant-local business dates across midnight boundaries', () => {
    // 2026-12-19 18:30 UTC is 23:30 PKT (still Dec 19 in both UTC and Asia/Karachi)
    const beforeKarachiMidnight = new Date('2026-12-19T18:30:00.000Z');
    expect(todayIn('UTC', beforeKarachiMidnight)).toBe('2026-12-19');
    expect(todayIn('Asia/Karachi', beforeKarachiMidnight)).toBe('2026-12-19');

    // 2026-12-19 19:00 UTC is exact Asia/Karachi midnight (Dec 20 PKT, still Dec 19 UTC)
    const karachiMidnight = new Date('2026-12-19T19:00:00.000Z');
    expect(todayIn('UTC', karachiMidnight)).toBe('2026-12-19');
    expect(todayIn('Asia/Karachi', karachiMidnight)).toBe('2026-12-20');
    expect(todayIn('America/New_York', karachiMidnight)).toBe('2026-12-19');

    // 2026-12-20 00:00 UTC is 05:00 PKT Dec 20 and 19:00 EST Dec 19
    const utcMidnight = new Date('2026-12-20T00:00:00.000Z');
    expect(todayIn('UTC', utcMidnight)).toBe('2026-12-20');
    expect(todayIn('Asia/Karachi', utcMidnight)).toBe('2026-12-20');
    expect(todayIn('America/New_York', utcMidnight)).toBe('2026-12-19');
  });

  it('enforces open accounting date bounds (1970-01-01..2100-12-31) and leap days', () => {
    expect(validRange('1970-01-01', '2100-12-31')).toBe(true);
    expect(validRange('2028-02-29', '2028-02-29')).toBe(true);
    expect(validRange('1969-12-31', '2026-12-19')).toBe(false);
    expect(validRange('2026-12-19', '2101-01-01')).toBe(false);
    expect(validRange('2026-02-29', '2026-03-01')).toBe(false);
  });

  it('supports mixed rate-tax and explicit-tax invoice lines with lossless rounding', () => {
    const res = preview([
      {
        description: 'Rate taxed',
        quantity: '1.5000',
        unitPrice: '33.333333',
        discount: '0.00',
        taxRate: '17.0000',
      },
      {
        description: 'Fixed taxed',
        quantity: '2',
        unitPrice: '100',
        discount: '25.50',
        tax: '12.25',
      },
    ]);
    // Line 1: 1.5 * 33.333333 = 49.9999995 -> half-up 50.00; tax 17% = 8.50; total 58.50
    // Line 2: 200.00 - 25.50 = 174.50; tax 12.25; total 186.75
    expect(res).toEqual({
      subtotal: '250.00',
      discount: '25.50',
      tax: '20.75',
      total: '245.25',
      totals: ['58.50', '186.75'],
    });
  });

  it('calculates exact partial allocation residuals and rejects multi-target over-allocation', () => {
    const targets = [
      { id: 'inv-1', label: 'INV-1', partyId: 'c1', bookDate: '2026-12-01', outstanding: '300.00' },
      { id: 'inv-2', label: 'INV-2', partyId: 'c1', bookDate: '2026-12-05', outstanding: '500.00' },
    ];
    expect(
      allocationBalance(
        '600.00',
        'c1',
        '2026-12-05',
        { 'inv-1': '300.00', 'inv-2': '250.00' },
        targets,
      ),
    ).toBe('50.00');
    // Allocation date preceding second target's bookDate is rejected
    expect(
      allocationBalance(
        '600.00',
        'c1',
        '2026-12-04',
        { 'inv-1': '300.00', 'inv-2': '250.00' },
        targets,
      ),
    ).toBeNull();
    // Combined allocations exceeding payment amount are rejected
    expect(
      allocationBalance(
        '600.00',
        'c1',
        '2026-12-05',
        { 'inv-1': '300.00', 'inv-2': '300.01' },
        targets,
      ),
    ).toBeNull();
  });

  it('tracks idempotency keys across lifecycle operations and composite financial grants', () => {
    const cancelOp = change(
      'post',
      'invoices/{id}/cancellations',
      { bookDate: '2026-12-10', reason: 'Duplicate issue' },
      'inv-1',
    );
    expect(cancelOp.operation).toBe('invoices.cancel');
    const intent = resolveIdempotentIntent(null, cancelOp);
    expect(resolveIdempotentIntent(intent, cancelOp)).toBe(intent);
    expect(
      resolveIdempotentIntent(intent, {
        ...cancelOp,
        body: { bookDate: '2026-12-10', reason: 'Changed reason' },
      }).key,
    ).not.toBe(intent.key);

    expect(change('post', 'expenses/{id}/post', { version: 1 }, 'e1').operation).toBe(
      'expenses.post',
    );
    expect(
      change('post', 'expenses/{id}/reversals', { bookDate: '2026-12-10', reason: 'Err' }, 'e1')
        .operation,
    ).toBe('expenses.reverse');
    expect(
      change('post', 'payments/{id}/reversals', { bookDate: '2026-12-10', reason: 'Err' }, 'p1')
        .operation,
    ).toBe('payments.reverse');

    // Permission sorting in query scope stays deterministic regardless of insertion order
    expect(scope('t1', 'u1', new Set(['b', 'a']))).toEqual(scope('t1', 'u1', new Set(['a', 'b'])));

    // Composite grants
    expect(grants.canViewCustomerStatement(new Set(['customers.read']))).toBe(false);
    expect(grants.canViewCustomerStatement(new Set(['customers.read', 'ledger.read']))).toBe(true);
    expect(grants.canViewSupplierStatement(new Set(['suppliers.read', 'ledger.read']))).toBe(true);
    expect(grants.canPostCashKhataOrManual(new Set(['ledger.post']))).toBe(false);
    expect(grants.canPostCashKhataOrManual(new Set(['ledger.post', 'payments.record']))).toBe(true);
    expect(grants.canPostDirectExpense(new Set(['transactions.post', 'payments.record']))).toBe(
      false,
    );
    expect(
      grants.canPostDirectExpense(
        new Set(['transactions.post', 'payments.record', 'expenses.post']),
      ),
    ).toBe(true);
    expect(grants.canReverseInvoice(new Set(['invoices.reverse']))).toBe(true);
    expect(grants.canReversePayment(new Set(['payments.reverse']))).toBe(true);
    expect(grants.canReverseLedgerOrExpense(new Set(['ledger.reverse']))).toBe(true);
  });
});
