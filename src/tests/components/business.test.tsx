import { vi, beforeEach, describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { ACTIVE_TENANT_PERMISSIONS } from '@/lib/permissions/catalog';
import { BusinessBoundary, useReview } from '@/features/business/review';
import { change } from '@/features/business/api';
import { InvoiceEditor, InvoiceDetail } from '@/features/business/invoices';
import { PaymentForm } from '@/features/business/payments';
import { ExpenseEditor } from '@/features/business/expenses';
import { Reversal } from '@/features/business/reversal';
import { Directory, PartyDetail } from '@/features/business/parties';
import { Results } from '@/features/business/reports';
import { Roles, Staff } from '@/features/business/team';
import { Khata, Transactions } from '@/features/business/ledger';
import { Settings } from '@/features/business/settings';
const state = vi.hoisted(() => ({
  tenantId: 'a',
  permissions: new Set<string>(),
  push: vi.fn(),
  request: vi.fn(),
  lookup: vi.fn(),
  invalidateContext: vi.fn(),
  dirty: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock('next-intl', () => ({ useLocale: () => 'en' }));
vi.mock('@/lib/api/client', () => ({
  apiClient: { request: state.request, lookupOperationOutcome: state.lookup },
}));
vi.mock('@/lib/tenant/provider', () => ({
  useTenant: () => ({
    ...state,
    context: { business: { name: 'First store', timezone: 'Asia/Karachi' } },
    setHasUnsavedChanges: state.dirty,
  }),
}));
vi.mock('@/lib/auth/provider', () => ({ useAuth: () => ({ user: { userId: 'u' } }) }));
const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const result = (data: unknown) => ({
  data: { data, meta: { total: 16, totalPages: 2, page: 1, limit: 15 } },
});
function mount(child: ReactNode) {
  const client = new QueryClient();
  const wrap = () => (
    <QueryClientProvider client={client}>
      <BusinessBoundary>{child}</BusinessBoundary>
    </QueryClientProvider>
  );
  const view = render(wrap());
  return { client, refresh: () => view.rerender(wrap()) };
}
function Archive() {
  const review = useReview();
  return (
    <button
      onClick={() =>
        review(
          change('post', 'customers/{id}/archive', undefined, 'cust'),
          'Archive',
          'Preserve history',
        )
      }
    >
      Review
    </button>
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  state.tenantId = 'a';
  state.permissions = new Set(ACTIVE_TENANT_PERMISSIONS);
  state.request.mockResolvedValue(result([]));
});
describe('Business forms and guards', () => {
  it('clears local draft input and removes previous queries on tenant switch', async () => {
    const { refresh, client } = mount(<InvoiceEditor />);
    await waitFor(() => expect(state.request).toHaveBeenCalled());
    fill(/^Description/, 'Private');
    expect(state.dirty).toHaveBeenCalledWith(true);
    state.tenantId = 'b';
    refresh();
    expect(screen.getByLabelText(/^Description/)).toHaveValue('');
    expect(client.getQueryCache().findAll({ queryKey: ['tenant', 'a'] })).toHaveLength(0);
  });
  it('shows line preview, tax choice, precision errors and blocks invalid save', () => {
    mount(<InvoiceEditor />);
    fill(/^Unit price/, '30.05');
    fill(/^Tax rate/, '10');
    expect(screen.getAllByText('PKR 33.06')).toHaveLength(2);
    fill(/^Tax basis/, 'tax');
    fill(/^Tax amount/, '3.001');
    expect(screen.getByRole('alert')).toHaveTextContent(/precision/);
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  });
  it.each(['DRAFT', 'ISSUED'])('gates invoice mutations for %s', async (status) => {
    state.request.mockResolvedValue(
      result({
        status,
        id: 'i',
        partyId: 'p',
        total: '20',
        subtotal: '20',
        discountTotal: '0',
        taxTotal: '0',
        outstanding: '20',
        allocatedTotal: '0',
        lines: [],
        allocations: [],
      }),
    );
    mount(<InvoiceDetail id="i" edit={false} />);
    await screen.findByText(status);
    expect(!!screen.queryByText('Issue invoice')).toBe(status === 'DRAFT');
    expect(!!screen.queryByText('Edit draft')).toBe(status === 'DRAFT');
    expect(!!screen.queryByText('Delete draft')).toBe(status === 'DRAFT');
  });
  it('requires a supplier instead of a payment method on credit expenses', async () => {
    mount(<ExpenseEditor close={vi.fn()} />);
    expect(await screen.findByLabelText(/^Payment method/)).toBeRequired();
    fill(/^Settlement/, 'CREDIT');
    expect(screen.getByLabelText(/^Supplier/)).toBeRequired();
    expect(screen.queryByLabelText(/^Payment method/)).toBeNull();
  });
  it('switches parties with payment direction and rejects negative money', () => {
    mount(<PaymentForm done={vi.fn()} />);
    expect(screen.getByLabelText(/^Customer/)).toBeRequired();
    fill(/^Direction/, 'OUT');
    fill(/^Amount/, '-1');
    expect(screen.getByLabelText(/^Supplier/)).toBeRequired();
    expect(screen.getByRole('button', { name: 'Record disbursement' })).toBeDisabled();
  });
  it('does not request ledger data when access is lost', () => {
    state.permissions.clear();
    mount(<Khata />);
    expect(screen.getByRole('alert')).toHaveTextContent('Access unavailable');
    expect(apiClient.request).not.toHaveBeenCalled();
  });
  it('removes role mutations outside delegation and management authority', async () => {
    state.permissions.delete('roles.manage');
    mount(<Roles />);
    await screen.findByText('No records to display.');
    expect(screen.queryByText('New role')).toBeNull();
  });
  it('hides accounting controls and audit from business readers', async () => {
    state.permissions = new Set(['business.read']);
    state.request.mockResolvedValue(
      result({ name: 'First', slug: 'first', version: 1, currency: 'PKR' }),
    );
    mount(<Settings />);
    await screen.findByText('Business profile');
    expect(screen.queryByText('Update business')).toBeNull();
    expect(screen.queryByText('Audit history')).toBeNull();
  });
  it('preserves account codes while formatting signed report amounts', () => {
    mount(
      <Results
        d={{
          kind: 'trial-balance',
          from: null,
          to: '2026-12-01',
          asOf: '2026-12-01',
          currency: 'PKR',
          summary: { totalDebit: '100' },
          rows: [{ code: '1100', debit: '-100.00' }],
        }}
      />,
    );
    expect(screen.getByText('1100')).toBeVisible();
    expect(screen.getByText('-PKR 100.00')).toBeVisible();
  });
  it('requests the next page and resets server pagination for search', async () => {
    mount(<Directory path="customers" />);
    await screen.findByText('No records to display.');
    click('Next');
    await waitFor(() => expect(state.request.mock.lastCall?.[0]).toContain('page=2'));
    fill(/^Search/, 'Lahore');
    await waitFor(() => expect(state.request.mock.lastCall?.[0]).toContain('search=Lahore'));
    expect(state.request.mock.lastCall?.[0]).toContain('page=1');
  });
});
describe('Submission review', () => {
  it('requires a reason and a valid date before linked correction', () => {
    mount(<Reversal source="payments" id="p" date="2026-11-01" amount="32" reference="Receipts" />);
    click('Reverse posting');
    fill(/^Reversal date/, '2026-10-01');
    expect(screen.getByRole('button', { name: 'Reverse posting' })).toBeDisabled();
    fill(/^Reversal date/, '2026-11-01');
    fill(/^Reason/, 'Duplicate');
    click('Reverse posting');
    expect(screen.getByRole('dialog')).toHaveTextContent('Duplicate');
    expect(state.request).not.toHaveBeenCalled();
  });
  it('keeps a single intent across unknown response, inconclusive lookup and retry', async () => {
    state.request
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(result({ id: 'cust' }));
    state.lookup.mockResolvedValue({ status: 'NOT_COMMITTED_OR_UNKNOWN' });
    mount(<Archive />);
    click('Review');
    expect(screen.getByRole('dialog')).toHaveTextContent('Preserve history');
    click('Confirm');
    await screen.findByText('Check outcome');
    expect(screen.queryByText('Retry unchanged')).toBeNull();
    click('Check outcome');
    await screen.findByText('Retry unchanged');
    expect(screen.getByRole('dialog')).toHaveTextContent('may still commit');
    click('Retry unchanged');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const [a, b] = state.request.mock.calls;
    expect(a).toEqual(b);
    expect(state.lookup).toHaveBeenCalledWith('a', 'customers.archive', a![1].idempotencyKey);
  });
  it('keeps editing explicit after conflict and revalidates context', async () => {
    state.request.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'CONFLICT',
        detail: 'Revision changed',
        title: 'Conflict',
      }),
    );
    mount(<Archive />);
    click('Review');
    click('Confirm');
    const dialog = within(screen.getByRole('dialog'));
    await dialog.findByText(/Revision changed/);
    expect(dialog.getByText('Confirm')).toBeDisabled();
    expect(state.invalidateContext).toHaveBeenCalled();
    click('Back');
    expect(state.request).toHaveBeenCalledTimes(1);
  });
});

describe('Authorization and payload integration at the client boundary', () => {
  const accounts = [
    { id: 'bank', kind: 'ASSET', control: 'BANK', code: '1010', name: 'Bank', system: true },
    { id: 'cash', kind: 'ASSET', control: 'CASH', code: '1000', name: 'Cash', system: true },
    {
      id: 'ar',
      kind: 'ASSET',
      control: 'RECEIVABLE',
      code: '1100',
      name: 'Receivables',
      system: true,
    },
    { id: 'tax', kind: 'LIABILITY', control: 'GENERAL', code: '2200', name: 'Tax', system: true },
    { id: 'sales', kind: 'INCOME', control: 'GENERAL', code: '4000', name: 'Sales', system: true },
    { id: 'rent', kind: 'EXPENSE', control: 'GENERAL', code: '5030', name: 'Rent', system: false },
  ];
  function routes(data: Record<string, unknown> = {}) {
    const records: Record<string, unknown> = {
      accounts,
      customers: [{ id: 'customer', name: 'Cust A', code: 'CA' }],
      suppliers: [{ id: 'supplier', name: 'Supp B', code: 'SB' }],
      'expense-categories': [{ id: 'cat', name: 'Services', accountName: 'Services' }],
      'payment-methods': [{ id: 'm', name: 'Till', accountName: 'Cash' }],
      ...data,
    };
    state.request.mockImplementation(async (path: string, options: { method: string }) =>
      options.method === 'GET'
        ? result(records[path.split('?')[0]!.split('/tenants/a/')[1]!] ?? [])
        : result({ id: 'created' }),
    );
  }
  async function posted() {
    click('Confirm');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    return state.request.mock.calls.find(([, o]) => o.method === 'POST')?.[1];
  }
  it('filters protected controls, blocks unbalanced lines and submits balanced journals without derived totals', async () => {
    routes();
    mount(<Khata />);
    click('New entry');
    await screen.findByLabelText('Entry type');
    fill(/^Entry type/, 'MANUAL');
    fill(/^Description/, 'Reclassify');
    const rows = screen.getAllByRole('group');
    const first = within(rows[0]!),
      second = within(rows[1]!);
    expect(first.queryByText(/Receivables|2200/)).toBeNull();
    fireEvent.change(first.getByLabelText(/^Account/), { target: { value: 'rent' } });
    fireEvent.change(second.getByLabelText(/^Account/), { target: { value: 'sales' } });
    fireEvent.change(first.getByLabelText(/^Amount/), { target: { value: '50' } });
    expect(screen.getByRole('button', { name: 'Post entry' })).toBeDisabled();
    fireEvent.change(second.getByLabelText(/^Amount/), { target: { value: '50' } });
    click('Post entry');
    const payload = await posted();
    expect(payload.body.lines).toEqual([
      { accountId: 'rent', side: 'DEBIT', amount: '50' },
      { accountId: 'sales', side: 'CREDIT', amount: '50' },
    ]);
    expect(payload.body).not.toHaveProperty('total');
  });
  it('restricts transfers to distinct cash and bank accounts', async () => {
    routes();
    mount(<Transactions />);
    click('New transaction');
    await screen.findByLabelText('Entry type');
    fill(/^Description/, 'Float');
    fill(/^Source account/, 'cash');
    expect(within(screen.getByLabelText(/^Other account/)).queryByText(/Cash|Rent/)).toBeNull();
    fill(/^Other account/, 'bank');
    fill(/^Amount/, '25');
    click('Post transaction');
    expect((await posted()).body).toMatchObject({
      kind: 'TRANSFER',
      fromAccountId: 'cash',
      toAccountId: 'bank',
      amount: '25',
    });
  });
  it('filters the grant matrix and sends only checked tenant codes', async () => {
    routes({
      permissions: [
        { code: 'customers.read', scope: 'TENANT', delegableByCaller: true },
        { code: 'roles.manage', scope: 'TENANT', delegableByCaller: false },
        { code: 'platform.read', scope: 'PLATFORM', delegableByCaller: true },
        { code: 'billing.read', scope: 'TENANT', delegableByCaller: true },
      ],
    });
    mount(<Roles />);
    click('New role');
    await screen.findByLabelText(/^Role name/);
    expect(screen.getByLabelText(/roles.manage/)).toBeDisabled();
    expect(screen.queryByText(/platform.read|billing.read/)).toBeNull();
    fill(/^Role name/, 'Reader');
    fireEvent.click(screen.getByLabelText('customers.read'));
    click('Create role');
    expect((await posted()).body).toEqual({ name: 'Reader', permissions: ['customers.read'] });
  });
  it('invites only with delegated roles, excluding protected owner target', async () => {
    routes({
      roles: [
        { id: 'owner', name: 'Business Owner', permissions: [] },
        { id: 'viewer', name: 'Viewer', permissions: ['customers.read'] },
      ],
    });
    mount(<Staff />);
    click('Invite staff');
    await screen.findByLabelText('Viewer');
    expect(screen.queryByText('Business Owner')).toBeNull();
    fill(/^Staff email/, 'reader@example.test');
    fireEvent.click(screen.getByLabelText('Viewer'));
    click('Send invitation');
    expect((await posted()).body).toEqual({ email: 'reader@example.test', roleId: 'viewer' });
  });
  it('retains historical statement opening, running amount and advance independently of page totals', async () => {
    routes({
      'customers/c': {
        id: 'c',
        name: 'Cust A',
        code: 'CA',
        addresses: [],
        balance: { receivable: '30', advance: '8', netPosition: '22' },
      },
      'customers/c/statement': {
        openingBalance: '10',
        openingAdvance: '5',
        closingBalance: '30',
        closingAdvance: '8',
        closingNetPosition: '22',
        lines: [
          {
            journalId: 'j',
            description: 'Entry',
            bookDate: '2026-01-01',
            accountCode: '1100',
            debit: '20',
            credit: '0',
            runningBalance: '30',
            runningAdvance: '8',
          },
        ],
      },
    });
    mount(<PartyDetail path="customers" id="c" />);
    await screen.findByText('PKR 10.00');
    expect(screen.getByText('PKR 5.00')).toBeVisible();
    const row = screen.getByRole('row', { name: /Entry/ });
    expect(row).toHaveTextContent('PKR 30.00');
    expect(row).toHaveTextContent('PKR 8.00');
    click('Archive');
    expect(screen.getByRole('dialog')).toHaveTextContent('existing debt settlement only');
    click('Back');
    expect(state.request.mock.calls.every(([, o]) => o.method === 'GET')).toBe(true);
  });
  it('sends no method on a supplier credit draft', async () => {
    routes();
    mount(<ExpenseEditor close={vi.fn()} />);
    fill(/^Settlement/, 'CREDIT');
    await screen.findByText(/Supp B/);
    fill(/^Supplier/, 'supplier');
    fill(/^Category/, 'cat');
    fill(/^Description/, 'Services');
    fill(/^Amount/, '600');
    click('Save draft');
    expect((await posted()).body).toMatchObject({
      methodId: null,
      supplierId: 'supplier',
      amount: '600',
    });
  });
  it('excludes wrong-party and draft targets and sends only one invoice allocation', async () => {
    const invoice = {
      partyId: 'customer',
      bookDate: '2026-01-01',
      status: 'ISSUED',
      outstanding: '20',
    };
    routes({
      invoices: [
        { ...invoice, id: 'x', formattedNumber: 'INV-1' },
        { ...invoice, id: 'foreign', formattedNumber: 'INV-2', partyId: 'other' },
        { ...invoice, id: 'draft', formattedNumber: 'INV-3', status: 'DRAFT' },
      ],
    });
    mount(<PaymentForm done={vi.fn()} />);
    await screen.findByText(/Cust A/);
    fill(/^Customer/, 'customer');
    fill(/^Amount/, '25');
    fill(/^Payment method/, 'm');
    fill(/^Payment date/, '2026-01-02');
    await screen.findByText('INV-1');
    expect(screen.queryByText(/INV-2|INV-3/)).toBeNull();
    click('Allocate');
    expect(screen.getByRole('button', { name: 'Allocate' })).toBeDisabled();
    expect(screen.getByText('PKR 5.00')).toBeVisible();
    click('Record collection');
    expect((await posted()).body.allocations).toEqual([{ invoiceId: 'x', amount: '20' }]);
  });
  it('prevents archiving protected accounts and limits the new method to cash or bank', async () => {
    routes({
      business: {
        name: 'First',
        slug: 'first',
        version: 1,
        currency: 'PKR',
        timezone: 'Asia/Karachi',
      },
    });
    mount(<Settings />);
    await screen.findByText('1010');
    expect(screen.getAllByRole('button', { name: 'Archive' })).toHaveLength(1);
    expect(within(screen.getByLabelText(/^Cash or bank/)).queryByText(/Sales|Rent/)).toBeNull();
    fill(/^Method name/, 'Deposit');
    fill(/^Cash or bank/, 'bank');
    click('Add payment method');
    expect((await posted()).body).toEqual({ name: 'Deposit', accountId: 'bank' });
  });
});
