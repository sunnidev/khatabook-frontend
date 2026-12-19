import { describe, expect, it } from 'vitest';
import type { QueryClient } from '@tanstack/react-query';
import {
  ApiError,
  createNetworkError,
  parseProblemResponse,
  parseRetryAfter,
} from '@/lib/api/errors';
import {
  generateIdempotencyKey,
  resolveIdempotentIntent,
  stablePayloadSignature,
} from '@/lib/api/idempotency';
import { isValidTenantId, sanitizeNextPath } from '@/lib/auth/redirect';
import { slugifyBusinessName } from '@/lib/auth/schemas';
import { getServerEnv } from '@/lib/env';
import { DEFAULT_LOCALE, getDirection, isAppLocale, normalizeLocale } from '@/lib/i18n/config';
import {
  formatMinorUnitsToMoney,
  formatPkr,
  isAllocationDateValid,
  isReversalDateValid,
  parseMoneyToMinorUnits,
  validateAccountingDate,
  validateMoneyString,
  validateQuantityString,
  validateTaxRateString,
  validateUnitPriceString,
} from '@/lib/money/decimal';
import {
  ACTIVE_TENANT_PERMISSIONS,
  compositePermissions,
  getAuthorizedNavItems,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  toPermissionSet,
} from '@/lib/permissions/catalog';
import { clearPrivateCaches, evictTenantCache, makeQueryClient } from '@/lib/query/client';
import { queryKeys } from '@/lib/query/keys';

describe('API RFC 9457 error parser', () => {
  it('parses problem+json with field errors and Retry-After seconds', async () => {
    const res = new Response(
      JSON.stringify({
        type: 'urn:khataflow:invalid-input',
        code: 'INVALID_REQUEST',
        title: 'Invalid request',
        status: 400,
        detail: 'Check the request parameters.',
        instance: 'urn:uuid:11111111-1111-4111-8111-111111111111',
        requestId: '11111111-1111-4111-8111-111111111111',
        fields: [{ field: 'email', message: 'Enter a valid email address.' }],
      }),
      {
        status: 400,
        headers: { 'content-type': 'application/problem+json', 'retry-after': '45' },
      },
    );
    const err = await parseProblemResponse(res);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(err.code).toBe('INVALID_REQUEST');
    expect(err.requestId).toBe('11111111-1111-4111-8111-111111111111');
    expect(err.fields).toEqual([{ field: 'email', message: 'Enter a valid email address.' }]);
    expect(err.retryAfterSeconds).toBe(45);
  });

  it('handles non-JSON errors, status predicates, Retry-After dates, and network timeouts', async () => {
    const res = new Response('Service down', {
      status: 503,
      headers: { 'x-request-id': 'req-503' },
    });
    const err = await parseProblemResponse(res);
    expect(err.code).toBe('DEPENDENCY_UNAVAILABLE');
    expect(err.isUnavailable).toBe(true);
    expect(err.isUnknownOutcome).toBe(true);
    expect(err.requestId).toBe('req-503');

    const futureDate = new Date(Date.now() + 60_000).toUTCString();
    expect(parseRetryAfter(futureDate)).toBeGreaterThan(0);
    expect(parseRetryAfter('invalid')).toBeNull();

    const netErr = createNetworkError(new Error('offline'), true);
    expect(netErr.isNetworkError).toBe(true);
    expect(netErr.isTimeout).toBe(true);
    expect(netErr.isUnknownOutcome).toBe(true);
  });
});

describe('Lossless PKR decimal & accounting-date helpers', () => {
  it('validates and formats PKR without floating-point drift', () => {
    const a = parseMoneyToMinorUnits('0.10');
    const b = parseMoneyToMinorUnits('0.20');
    expect(formatMinorUnitsToMoney(a + b)).toBe('0.30');

    expect(formatPkr('12500.5')).toBe('PKR 12,500.50');
    expect(formatPkr('-700.00')).toBe('-PKR 700.00');
    expect(formatPkr('1000', { showPlusSign: true })).toBe('+PKR 1,000.00');
    expect(formatPkr('0.00', { showPlusSign: true })).toBe('PKR 0.00');
    expect(formatPkr('999999999999999999.99')).toBe('PKR 999,999,999,999,999,999.99');
  });

  it('rejects excess scale, -0.00, whitespace, and out-of-range decimals', () => {
    expect(validateMoneyString('10.123').ok).toBe(false);
    expect(validateMoneyString('-0.00', { allowNegative: true }).ok).toBe(false);
    expect(validateMoneyString(' 10.00').ok).toBe(false);
    expect(validateMoneyString('1000000000000000000.00').ok).toBe(false);
    expect(validateMoneyString('0.00', { allowZero: false }).error).toBe('ZERO');

    expect(validateQuantityString('2.5000')).toEqual({ ok: true, normalized: '2.5000' });
    expect(validateQuantityString('0').error).toBe('ZERO');
    expect(validateQuantityString('1.12345').ok).toBe(false);

    expect(validateUnitPriceString('15.555000')).toEqual({ ok: true, normalized: '15.555000' });
    expect(validateUnitPriceString('1.1234567').ok).toBe(false);

    expect(validateTaxRateString('17.5')).toEqual({ ok: true, normalized: '17.5000' });
    expect(validateTaxRateString('100.0001').error).toBe('RANGE');
  });

  it('enforces Phase 09 accounting date range and allocation/reversal chronological floors', () => {
    expect(validateAccountingDate('2026-12-19')).toBe(true);
    expect(validateAccountingDate('2024-02-29')).toBe(true);
    expect(validateAccountingDate('2026-02-29')).toBe(false);
    expect(validateAccountingDate('1969-12-31')).toBe(false);
    expect(validateAccountingDate('2101-01-01')).toBe(false);

    // Allocation must be >= max(paymentDate, targetDate)
    expect(isAllocationDateValid('2026-12-08', '2026-12-05', '2026-12-08')).toBe(true);
    expect(isAllocationDateValid('2026-12-07', '2026-12-05', '2026-12-08')).toBe(false);

    // Reversal must be >= max(originalDate, latestExternalDate)
    expect(isReversalDateValid('2026-12-10', '2026-12-01', '2026-12-09')).toBe(true);
    expect(isReversalDateValid('2026-12-08', '2026-12-01', '2026-12-09')).toBe(false);
  });
});

describe('Permission catalog, composite rules, and navigation', () => {
  it('maintains all 39 active TENANT permission codes and composite guards', () => {
    expect(ACTIVE_TENANT_PERMISSIONS).toHaveLength(39);
    const owner = toPermissionSet(ACTIVE_TENANT_PERMISSIONS);
    expect(hasPermission(owner, 'dashboard.read')).toBe(true);
    expect(hasAllPermissions(owner, ['customers.read', 'ledger.read'])).toBe(true);
    expect(compositePermissions.canPostTransfer(owner)).toBe(true);
    expect(compositePermissions.canPostCashKhataOrManual(owner)).toBe(true);

    // Closeout guard: TRANSFER & MANUAL cash require payments.record
    const ledgerOnly = toPermissionSet(['transactions.post', 'ledger.post']);
    expect(compositePermissions.canPostTransfer(ledgerOnly)).toBe(false);
    expect(compositePermissions.canPostCashKhataOrManual(ledgerOnly)).toBe(false);
    expect(compositePermissions.canPostAdjustment(ledgerOnly)).toBe(true);

    // Payment methods allow ANY of payments.read, expenses.read, ledger.read
    expect(compositePermissions.canReadPaymentMethods(toPermissionSet(['expenses.read']))).toBe(
      true,
    );
    expect(compositePermissions.canReadPaymentMethods(toPermissionSet(['customers.read']))).toBe(
      false,
    );

    // Navigation filtering for Staff vs Owner
    const staffNav = getAuthorizedNavItems([
      'business.switch',
      'business.read',
      'customers.read',
      'suppliers.read',
      'invoices.read',
      'invoices.create',
      'payments.read',
      'expenses.read',
    ]);
    const staffIds = staffNav.map((i) => i.id);
    expect(staffIds).toContain('dashboard');
    expect(staffIds).toContain('customers');
    expect(staffIds).not.toContain('reports');
    expect(staffIds).not.toContain('staff');
    expect(staffIds).not.toContain('roles');
    expect(hasAnyPermission(toPermissionSet(['business.switch']), ['business.switch'])).toBe(true);
  });
});

describe('Safe redirect, tenant ID, idempotency, locale, env & query cache isolation', () => {
  it('blocks open redirects, protocol-relative URLs, backslashes, auth loops and /platform', () => {
    expect(sanitizeNextPath('/b/11111111-1111-4111-8111-111111111111')).toBe(
      '/b/11111111-1111-4111-8111-111111111111',
    );
    expect(sanitizeNextPath('/account?tab=sessions')).toBe('/account?tab=sessions');
    expect(sanitizeNextPath('https://evil.example/phish')).toBe('/business/select');
    expect(sanitizeNextPath('//evil.example/phish')).toBe('/business/select');
    expect(sanitizeNextPath('/\\evil.example')).toBe('/business/select');
    expect(sanitizeNextPath('/%2f%2fevil.example')).toBe('/business/select');
    expect(sanitizeNextPath('/login?next=/account')).toBe('/business/select');
    expect(sanitizeNextPath('/platform/login')).toBe('/business/select');
    expect(sanitizeNextPath('javascript:alert(1)')).toBe('/business/select');

    expect(isValidTenantId('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(isValidTenantId('not-a-uuid')).toBe(false);
    expect(slugifyBusinessName('  Al-Noor Hardware & Co! ')).toBe('al-noor-hardware-co');
  });

  it('reuses Idempotency-Key for unchanged payload and rotates on edited payload', () => {
    const first = resolveIdempotentIntent(null, { name: 'Shop A', slug: 'shop-a' });
    const same = resolveIdempotentIntent(first, { slug: 'shop-a', name: 'Shop A' });
    const changed = resolveIdempotentIntent(first, { name: 'Shop B', slug: 'shop-b' });
    expect(same.key).toBe(first.key);
    expect(changed.key).not.toBe(first.key);
    expect(stablePayloadSignature({ b: 1, a: 2 })).toBe(stablePayloadSignature({ a: 2, b: 1 }));
    expect(generateIdempotencyKey()).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('handles locales, directions, and loopback server env validation', () => {
    expect(DEFAULT_LOCALE).toBe('en');
    expect(isAppLocale('ur')).toBe(true);
    expect(normalizeLocale('fr')).toBe('en');
    expect(getDirection('en')).toBe('ltr');
    expect(getDirection('ur')).toBe('rtl');
    expect(getServerEnv({ API_INTERNAL_URL: 'http://127.0.0.1:3001' }).API_INTERNAL_URL).toBe(
      'http://127.0.0.1:3001',
    );
    expect(() => getServerEnv({ API_INTERNAL_URL: 'https://evil.example' })).toThrow();
  });

  it('constructs user+tenant scoped query keys and evicts single-tenant or all private caches', async () => {
    const qc: QueryClient = makeQueryClient();
    const u1 = '11111111-1111-4111-8111-111111111111';
    const tA = '22222222-2222-4222-8222-222222222222';
    const tB = '33333333-3333-4333-8333-333333333333';

    qc.setQueryData(queryKeys.me.memberships(u1), [{ tenantId: tA }]);
    qc.setQueryData(queryKeys.tenant.context(tA, u1), { name: 'Biz A' });
    qc.setQueryData(queryKeys.tenant.dashboard(tA, u1), { totalReceivables: '100.00' });
    qc.setQueryData(queryKeys.tenant.context(tB, u1), { name: 'Biz B' });

    await evictTenantCache(qc, tA);
    expect(qc.getQueryData(queryKeys.tenant.context(tA, u1))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.tenant.dashboard(tA, u1))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.tenant.context(tB, u1))).toEqual({ name: 'Biz B' });
    expect(qc.getQueryData(queryKeys.me.memberships(u1))).toBeDefined();

    await clearPrivateCaches(qc);
    expect(qc.getQueryData(queryKeys.tenant.context(tB, u1))).toBeUndefined();
    expect(qc.getQueryData(queryKeys.me.memberships(u1))).toBeUndefined();
  });
});
