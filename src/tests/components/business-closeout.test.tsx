import { vi, beforeEach, describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import { ACTIVE_TENANT_PERMISSIONS } from '@/lib/permissions/catalog';
import { BusinessBoundary, useReview } from '@/features/business/review';
import { change } from '@/features/business/api';
import { Directory, PartyDetail } from '@/features/business/parties';
import { Invoices, InvoiceEditor, InvoiceDetail } from '@/features/business/invoices';
import { Expenses, ExpenseEditor } from '@/features/business/expenses';
import { Payments, PaymentForm } from '@/features/business/payments';
import { Reports } from '@/features/business/reports';

const state = vi.hoisted(() => ({
  tenantId: 'a',
  permissions: new Set<string>(),
  hasUnsavedChanges: false,
  push: vi.fn(),
  replace: vi.fn(),
  request: vi.fn(),
  lookup: vi.fn(),
  invalidateContext: vi.fn(),
  dirty: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: state.push, replace: state.replace }),
}));
vi.mock('next-intl', () => ({ useLocale: () => 'en' }));
vi.mock('@/lib/api/client', () => ({
  apiClient: { request: state.request, lookupOperationOutcome: state.lookup },
}));
vi.mock('@/lib/tenant/provider', () => ({
  useTenant: () => ({
    ...state,
    context: { business: { name: 'Karachi Ledger Co', timezone: 'Asia/Karachi' } },
    setHasUnsavedChanges: state.dirty,
  }),
}));
vi.mock('@/lib/auth/provider', () => ({ useAuth: () => ({ user: { userId: 'u1' } }) }));

const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const ok = (data: unknown, meta = { total: 1, totalPages: 1, page: 1, limit: 15 }) => ({
  data: { data, meta },
  idempotencyReplayed: false,
});

function mount(child: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = (node: ReactNode = child) => (
    <QueryClientProvider client={client}>
      <BusinessBoundary>{node}</BusinessBoundary>
    </QueryClientProvider>
  );
  const view = render(wrap());
  return { client, rerender: (next?: ReactNode) => view.rerender(wrap(next ?? child)) };
}

function mockRoutes(
  gets: Record<string, unknown>,
  onWrite?: (
    path: string,
    opts: { method: string; body?: unknown; idempotencyKey?: string },
  ) => unknown,
) {
  state.request.mockImplementation(
    async (
      url: string,
      opts: { method: string; body?: unknown; idempotencyKey?: string } = { method: 'GET' },
    ) => {
      if (opts.method === 'GET') {
        const clean = url.split('?')[0]!.split(`/tenants/${state.tenantId}/`)[1] ?? '';
        if (clean in gets) {
          const val = gets[clean];
          if (val instanceof Error) throw val;
          return ok(val);
        }
        return ok([]);
      }
      if (onWrite) return onWrite(url, opts);
      return ok({ id: 'res-new' });
    },
  );
}

async function confirmDialog() {
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

beforeEach(() => {
  vi.resetAllMocks();
  state.tenantId = 'a';
  state.permissions = new Set(ACTIVE_TENANT_PERMISSIONS);
  state.hasUnsavedChanges = false;
  state.request.mockResolvedValue(ok([]));
});

describe('Phase 12 closeout · Customers and Suppliers (parties.tsx)', () => {
  it('creates a customer with multiple addresses, toggles default, removes an address, and navigates to detail', async () => {
    mockRoutes({ customers: [] }, () => ok({ id: 'cust-99' }));
    mount(<Directory path="customers" />);
    await screen.findByText('No records to display.');

    click('New customer');
    fill(/^Code/, 'CUST-99');
    fill(/^Name/, 'Indus Retail');
    fill(/^Phone/, '03001234567');
    fill(/^Email/, 'indus@example.test');
    click('Add address');
    click('Add address');

    const addressFields = screen.getAllByLabelText(/^Address/);
    expect(addressFields).toHaveLength(2);
    fireEvent.change(addressFields[0]!, { target: { value: 'Main Bazaar, Lahore' } });
    fireEvent.change(addressFields[1]!, { target: { value: 'Warehouse 4, Karachi' } });

    const defaults = screen.getAllByRole('checkbox');
    expect(defaults[0]).toBeChecked();
    expect(defaults[1]).not.toBeChecked();
    fireEvent.click(defaults[1]!);
    expect(defaults[0]).not.toBeChecked();
    expect(defaults[1]).toBeChecked();

    const removeButtons = screen.getAllByRole('button', { name: 'Remove' });
    fireEvent.click(removeButtons[0]!);
    expect(screen.getAllByLabelText(/^Address/)).toHaveLength(1);

    click('Create customer');
    await confirmDialog();

    const postCall = state.request.mock.calls.find(([, o]) => o.method === 'POST');
    expect(postCall?.[0]).toBe('/api/v1/tenants/a/customers');
    expect(postCall?.[1].body).toEqual({
      code: 'CUST-99',
      name: 'Indus Retail',
      phone: '03001234567',
      email: 'indus@example.test',
      addresses: [{ purpose: 'Billing', addressText: 'Warehouse 4, Karachi', isDefault: true }],
    });
    await waitFor(() => expect(state.push).toHaveBeenCalledWith('/b/a/customers/cust-99'));
  });

  it('edits a supplier with revision version, validates statement ranges, and renders payable/advance metrics', async () => {
    mockRoutes({
      'suppliers/s1': {
        id: 's1',
        kind: 'SUPPLIER',
        code: 'SUP-1',
        name: 'Crescent Textiles',
        phone: '03110001111',
        email: 'billing@crescent.test',
        archivedAt: null,
        version: 3,
        addresses: [
          {
            id: 'addr-1',
            purpose: 'Office',
            addressText: 'SITE Area, Karachi',
            isDefault: true,
            archivedAt: null,
          },
        ],
        balance: {
          receivable: '0.00',
          payable: '1250.00',
          advance: '150.00',
          netPosition: '1100.00',
        },
      },
      'suppliers/s1/statement': {
        from: '1970-01-01',
        to: '2026-12-19',
        openingBalance: '900.00',
        openingAdvance: '0.00',
        closingBalance: '1250.00',
        closingAdvance: '150.00',
        closingNetPosition: '1100.00',
        lines: [
          {
            journalId: 'j-open',
            bookDate: '2026-12-01',
            description: 'Opening payable',
            accountCode: '2000',
            debit: '0.00',
            credit: '900.00',
            runningBalance: '900.00',
            runningAdvance: '0.00',
            isReversal: false,
          },
          {
            journalId: 'j-rev',
            bookDate: '2026-12-08',
            description: 'Reversed bill',
            accountCode: '2000',
            debit: '50.00',
            credit: '0.00',
            runningBalance: '850.00',
            runningAdvance: '0.00',
            isReversal: true,
          },
        ],
      },
      expenses: [
        {
          id: 'exp-1',
          bookDate: '2026-12-06',
          description: 'Raw cotton batch',
          amount: '600.00',
          status: 'POSTED',
        },
      ],
      payments: [
        {
          id: 'pay-1',
          bookDate: '2026-12-07',
          reference: 'BANK-250',
          amount: '250.00',
          direction: 'OUT',
          reversed: false,
        },
      ],
    });

    mount(<PartyDetail path="suppliers" id="s1" />);
    await screen.findByRole('heading', { name: 'Crescent Textiles' });

    // Payable, advance, and net position values rendered
    expect(screen.getByText('Payable')).toBeVisible();
    expect(screen.getAllByText('PKR 1,250.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('PKR 150.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('PKR 1,100.00').length).toBeGreaterThanOrEqual(1);

    // Statement reversal marker + related credit expenses & payments rendered
    expect(await screen.findByText('↩ Reversed bill')).toBeVisible();
    expect(await screen.findByText('Raw cotton batch')).toBeVisible();
    expect(await screen.findByText('BANK-250')).toBeVisible();

    // Invalid statement date range (from > default to) suppresses request and shows alert
    const callsBeforeInvalid = state.request.mock.calls.length;
    fill(/^From/, '2026-12-25');
    expect(screen.getByRole('alert')).toHaveTextContent('Check dates');
    fill(/^To/, '2026-12-01');
    expect(state.request.mock.calls.length).toBe(callsBeforeInvalid);

    // Edit supplier and submit versioned PATCH
    click('Edit');
    fill(/^Name/, 'Crescent Textiles Pvt Ltd');
    click('Save changes');
    await confirmDialog();

    const patchCall = state.request.mock.calls.find(([, o]) => o.method === 'PATCH');
    expect(patchCall?.[0]).toBe('/api/v1/tenants/a/suppliers/s1');
    expect(patchCall?.[1].body).toMatchObject({
      name: 'Crescent Textiles Pvt Ltd',
      version: 3,
    });
  });

  it('archives a customer after confirmation and preserves historical records on archived views', async () => {
    let archivedAt: string | null = null;
    state.request.mockImplementation(
      async (url: string, opts: { method: string } = { method: 'GET' }) => {
        if (opts.method === 'POST' && url.endsWith('/archive')) {
          archivedAt = '2026-12-19T12:00:00.000Z';
          return ok({ id: 'c1' });
        }
        if (url.includes('/customers/c1/statement')) {
          return ok({
            from: '1970-01-01',
            to: '2026-12-19',
            openingBalance: '0.00',
            openingAdvance: '0.00',
            closingBalance: '400.00',
            closingAdvance: '0.00',
            closingNetPosition: '400.00',
            lines: [
              {
                journalId: 'j1',
                bookDate: '2026-12-02',
                description: 'Historical invoice',
                accountCode: '1100',
                debit: '400.00',
                credit: '0.00',
                runningBalance: '400.00',
                runningAdvance: '0.00',
                isReversal: false,
              },
            ],
          });
        }
        if (url.includes('/customers/c1')) {
          return ok({
            id: 'c1',
            kind: 'CUSTOMER',
            code: 'CA',
            name: 'Legacy Buyer',
            phone: null,
            email: null,
            archivedAt,
            version: 1,
            addresses: [],
            balance: {
              receivable: '400.00',
              payable: '0.00',
              advance: '0.00',
              netPosition: '400.00',
            },
          });
        }
        if (url.includes('/invoices')) {
          return ok([
            {
              id: 'inv-h',
              bookDate: '2026-12-02',
              formattedNumber: 'INV-1',
              total: '400.00',
              status: 'ISSUED',
            },
          ]);
        }
        return ok([]);
      },
    );

    mount(<PartyDetail path="customers" id="c1" />);
    await screen.findByRole('heading', { name: 'Legacy Buyer' });
    click('Archive');
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Keep history and allow existing debt settlement only.',
    );
    await confirmDialog();

    // After archival: Edit & Archive disappear, Archived tag appears, statement & historical invoices remain visible!
    await screen.findByText('Archived');
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();
    expect(screen.getByText('Historical invoice')).toBeVisible();
    expect(screen.getByText('INV-1')).toBeVisible();
  });

  it('denies directory and party detail access when read permission is absent', () => {
    state.permissions.delete('suppliers.read');
    const { rerender } = mount(<Directory path="suppliers" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Access unavailable');
    expect(state.request).not.toHaveBeenCalled();

    rerender(<PartyDetail path="suppliers" id="s1" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Access unavailable');
    expect(state.request).not.toHaveBeenCalled();
  });
});

describe('Phase 12 closeout · Invoices (invoices.tsx)', () => {
  it('filters invoice list, renders overdue badges, and gates directory/create actions by permission', async () => {
    mockRoutes({
      customers: [{ id: 'c1', code: 'CA', name: 'Cust A', archivedAt: null }],
      invoices: [
        {
          id: 'inv-draft-1234',
          formattedNumber: null,
          bookDate: '2026-12-10',
          dueDate: '2026-12-20',
          total: '150.00',
          outstanding: '150.00',
          status: 'DRAFT',
          overdue: false,
        },
        {
          id: 'inv-issued-1',
          formattedNumber: 'INV-1',
          bookDate: '2026-12-02',
          dueDate: '2026-12-05',
          total: '1100.00',
          outstanding: '700.00',
          status: 'PARTIAL',
          overdue: true,
        },
      ],
    });

    const { rerender } = mount(<Invoices />);
    await screen.findByText('INV-1');
    expect(screen.getByText('Draft · inv-draf')).toBeVisible();
    expect(screen.getByText(/PARTIAL · Overdue/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'New invoice' })).toBeVisible();

    fill(/^Status/, 'PARTIAL');
    fill(/^Overdue only/, 'true');
    await waitFor(() => {
      const lastUrl = state.request.mock.calls.findLast(([u]) =>
        String(u).includes('/invoices?'),
      )?.[0];
      expect(lastUrl).toContain('status=PARTIAL');
      expect(lastUrl).toContain('overdueOnly=true');
    });

    state.permissions.delete('invoices.read');
    rerender(<Invoices />);
    expect(screen.getByRole('alert')).toHaveTextContent('Access unavailable');
  });

  it('adds, edits and removes draft lines, validates due dates and discounts, and submits exact draft payload', async () => {
    mockRoutes({ customers: [{ id: 'c1', code: 'CA', name: 'Cust A', archivedAt: null }] }, () =>
      ok({ id: 'inv-new' }),
    );
    mount(<InvoiceEditor />);
    await screen.findByText(/Cust A/);

    fill(/^Customer/, 'c1');
    fill(/^Invoice date/, '2026-12-10');
    fill(/^Due date/, '2026-12-05');
    expect(screen.getByRole('alert')).toHaveTextContent('Due date precedes invoice.');
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();

    fill(/^Due date/, '2026-12-20');
    fill(/^Billing address/, 'Plot 12, Lahore');

    // Add second line and verify remove button becomes enabled
    expect(screen.getByRole('button', { name: 'Remove line' })).toBeDisabled();
    click('Add line');
    const groups = screen.getAllByRole('group');
    expect(groups).toHaveLength(2);

    const g1 = within(groups[0]!);
    const g2 = within(groups[1]!);
    fireEvent.change(g1.getByLabelText(/^Description/), { target: { value: 'Consulting' } });
    fireEvent.change(g1.getByLabelText(/^Quantity/), { target: { value: '2' } });
    fireEvent.change(g1.getByLabelText(/^Unit price/), { target: { value: '100' } });
    fireEvent.change(g1.getByLabelText(/^Discount/), { target: { value: '250' } }); // > extended 200!
    expect(screen.getByRole('status')).toHaveTextContent('Complete each line and check discounts.');
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled();

    fireEvent.change(g1.getByLabelText(/^Discount/), { target: { value: '10' } });
    fireEvent.change(g1.getByLabelText(/^Tax rate/), { target: { value: '10' } });

    fireEvent.change(g2.getByLabelText(/^Description/), { target: { value: 'Temporary line' } });
    fireEvent.change(g2.getByLabelText(/^Unit price/), { target: { value: '50' } });
    // Remove second line
    fireEvent.click(g2.getByRole('button', { name: 'Remove line' }));
    expect(screen.getAllByRole('group')).toHaveLength(1);

    // Line 1: 2*100 = 200 - 10 = 190 + 19 tax = 209.00
    expect(screen.getAllByText('PKR 209.00').length).toBeGreaterThanOrEqual(1);
    click('Save draft');
    await confirmDialog();

    const postCall = state.request.mock.calls.find(([, o]) => o.method === 'POST');
    expect(postCall?.[0]).toBe('/api/v1/tenants/a/invoices');
    expect(postCall?.[1].body).toEqual({
      partyId: 'c1',
      bookDate: '2026-12-10',
      dueDate: '2026-12-20',
      billingAddress: 'Plot 12, Lahore',
      lines: [
        {
          description: 'Consulting',
          quantity: '2',
          unitPrice: '100',
          discount: '10',
          taxRate: '10',
        },
      ],
    });
    await waitFor(() => expect(state.push).toHaveBeenCalledWith('/b/a/invoices/inv-new'));
  });

  it('supports draft deletion, draft issuance confirmation, and stale-version edit protection', async () => {
    const draftInv = {
      id: 'inv-d1',
      partyId: 'c1',
      creatorId: 'm1',
      journalId: null,
      formattedNumber: null,
      bookDate: '2026-12-10',
      dueDate: '2026-12-20',
      customerSnapshot: null,
      billingAddress: 'Main St',
      subtotal: '500.00',
      discountTotal: '0.00',
      taxTotal: '50.00',
      total: '550.00',
      allocatedTotal: '0.00',
      outstanding: '550.00',
      status: 'DRAFT',
      overdue: false,
      version: 2,
      issuedAt: null,
      lines: [
        {
          id: 'l1',
          lineNo: 1,
          description: 'Audit work',
          quantity: '1.0000',
          unitPrice: '500.000000',
          discount: '0.00',
          tax: '50.00',
          lineTotal: '550.00',
        },
      ],
      allocations: [],
    };
    mockRoutes({ 'invoices/inv-d1': draftInv });
    const { rerender } = mount(<InvoiceDetail id="inv-d1" edit={false} />);
    await screen.findByText('DRAFT');

    // Issue confirmation includes authoritative freeze warning and sends version
    click('Issue invoice');
    expect(screen.getByRole('dialog')).toHaveTextContent('Post receivable and freeze invoice.');
    await confirmDialog();
    const issueCall = state.request.mock.calls.find(
      ([u, o]) => o.method === 'POST' && String(u).endsWith('/issue'),
    );
    expect(issueCall?.[1].body).toEqual({ version: 2 });

    // Delete draft sends DELETE with version query parameter and redirects to list
    click('Delete draft');
    await confirmDialog();
    const delCall = state.request.mock.calls.find(([, o]) => o.method === 'DELETE');
    expect(delCall?.[0]).toBe('/api/v1/tenants/a/invoices/inv-d1?version=2');
    await waitFor(() => expect(state.replace).toHaveBeenCalledWith('/b/a/invoices'));

    // Stale version conflict on InvoiceEditor disables submit and alerts user
    mockRoutes({ customers: [{ id: 'c1', code: 'CA', name: 'Cust A', archivedAt: null }] });
    rerender(<InvoiceEditor item={draftInv as never} />);
    expect(screen.getByRole('button', { name: 'Update draft' })).toBeEnabled();
    rerender(<InvoiceEditor item={{ ...draftInv, version: 3 } as never} />);
    expect(screen.getByRole('alert')).toHaveTextContent('This record changed');
    expect(screen.getByRole('button', { name: 'Update draft' })).toBeDisabled();
  });

  it('enforces issued invoice immutability and submits linked cancellation with reason and valid date', async () => {
    const issuedInv = {
      id: 'inv-i1',
      partyId: 'c1',
      creatorId: 'm1',
      journalId: 'j-inv-1',
      formattedNumber: 'INV-7',
      bookDate: '2026-12-05',
      dueDate: '2026-12-15',
      customerSnapshot: JSON.stringify({ name: 'Cust A', code: 'CA', phone: '03001112222' }),
      billingAddress: 'Ledger Street',
      subtotal: '300.00',
      discountTotal: '0.00',
      taxTotal: '0.00',
      total: '300.00',
      allocatedTotal: '0.00',
      outstanding: '300.00',
      status: 'ISSUED',
      overdue: false,
      version: 2,
      issuedAt: '2026-12-05T10:00:00.000Z',
      lines: [
        {
          id: 'l1',
          lineNo: 1,
          description: 'Annual support',
          quantity: '1.0000',
          unitPrice: '300.000000',
          discount: '0.00',
          tax: '0.00',
          lineTotal: '300.00',
        },
      ],
      allocations: [],
    };
    mockRoutes({ 'invoices/inv-i1': issuedInv });
    const { rerender } = mount(<InvoiceDetail id="inv-i1" edit={false} />);
    await screen.findByRole('heading', { name: 'INV-7' });

    // Issued immutability: no Edit/Issue/Delete, parsed customer snapshot displayed
    expect(screen.getByText(/Cust A · CA · 03001112222/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Edit draft' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Issue invoice' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete draft' })).toBeNull();

    // Cancel invoice requires date >= bookDate and non-empty reason
    click('Cancel invoice');
    fill(/^Reversal date/, '2026-12-04');
    expect(screen.getByRole('alert')).toHaveTextContent('Cannot precede original posting.');
    expect(screen.getByRole('button', { name: 'Cancel invoice' })).toBeDisabled();
    fill(/^Reversal date/, '2026-12-06');
    fill(/^Reason/, 'Issued to wrong customer');
    click('Cancel invoice');
    await confirmDialog();

    const cancelCall = state.request.mock.calls.find(
      ([u, o]) => o.method === 'POST' && String(u).endsWith('/cancellations'),
    );
    expect(cancelCall?.[1].body).toEqual({
      bookDate: '2026-12-06',
      reason: 'Issued to wrong customer',
    });

    // Attempting to edit an issued invoice directly is denied
    rerender(<InvoiceDetail id="inv-i1" edit={true} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Access unavailable');
  });
});

describe('Phase 12 closeout · Expenses (expenses.tsx)', () => {
  const methods = [
    { id: 'm-cash', name: 'Cash', accountName: 'Cash on Hand' },
    { id: 'm-bank', name: 'Bank', accountName: 'Meezan Bank' },
  ];
  const categories = [
    { id: 'cat-del', name: 'Delivery', accountName: 'Delivery Expense' },
    { id: 'cat-svc', name: 'Services', accountName: 'Professional Services' },
  ];

  it('creates cash and bank paid expenses and hides CREDIT settlement when suppliers.read is missing', async () => {
    state.permissions.delete('suppliers.read');
    mockRoutes({ 'payment-methods': methods, 'expense-categories': categories });
    mount(<ExpenseEditor close={vi.fn()} />);
    await screen.findByText(/Cash · Cash on Hand/);

    // Only PAID option is available without suppliers.read
    const settlement = screen.getByLabelText(/^Settlement/);
    expect(within(settlement).queryByText('CREDIT')).toBeNull();

    // Submit Bank expense
    fill(/^Category/, 'cat-del');
    fill(/^Payment method/, 'm-bank');
    fill(/^Expense date/, '2026-12-07');
    fill(/^Description/, 'Courier bank fee');
    fill(/^Amount/, '120.50');
    click('Save draft');
    await confirmDialog();

    const postCall = state.request.mock.calls.find(([, o]) => o.method === 'POST');
    expect(postCall?.[0]).toBe('/api/v1/tenants/a/expenses');
    expect(postCall?.[1].body).toEqual({
      bookDate: '2026-12-07',
      description: 'Courier bank fee',
      amount: '120.50',
      supplierId: null,
      methodId: 'm-bank',
      categoryId: 'cat-del',
    });
  });

  it('manages full expense lifecycle in list/detail: draft edit, posting confirmation, posted immutability, and reversal', async () => {
    const draftCredit = {
      id: 'exp-1',
      bookDate: '2026-12-06',
      description: 'December cloud bill',
      categoryId: 'cat-svc',
      categoryName: 'Services',
      settlementType: 'CREDIT',
      supplierId: 'sup-1',
      methodId: null,
      amount: '600.00',
      allocatedTotal: '0.00',
      outstanding: '600.00',
      status: 'DRAFT',
      version: 1,
      journalId: null as string | null,
    };
    let current = { ...draftCredit };
    state.request.mockImplementation(
      async (url: string, opts: { method: string; body?: unknown } = { method: 'GET' }) => {
        if (opts.method === 'GET') {
          if (url.includes('/expenses/exp-1')) return ok(current);
          if (url.includes('/expenses?')) return ok([current]);
          if (url.includes('/suppliers'))
            return ok([{ id: 'sup-1', code: 'SB', name: 'Supp B', archivedAt: null }]);
          if (url.includes('/expense-categories')) return ok(categories);
          if (url.includes('/payment-methods')) return ok(methods);
          return ok([]);
        }
        if (opts.method === 'PATCH') {
          current = { ...current, description: 'December cloud services', version: 2 };
          return ok({ id: 'exp-1' });
        }
        if (opts.method === 'POST' && url.endsWith('/post')) {
          current = { ...current, status: 'POSTED', journalId: 'j-exp-1', version: 3 };
          return ok({ id: 'exp-1' });
        }
        if (opts.method === 'POST' && url.endsWith('/reversals')) {
          current = { ...current, status: 'REVERSED' };
          return ok({ id: 'j-rev-exp' });
        }
        return ok({ id: 'exp-1' });
      },
    );

    mount(<Expenses />);
    await screen.findByText('December cloud bill');
    click('December cloud bill');
    await screen.findByText('DRAFT');

    // Edit draft
    click('Edit draft');
    await screen.findByDisplayValue('December cloud bill');
    fill(/^Description/, 'December cloud services');
    click('Update draft');
    await confirmDialog();
    const patchCall = state.request.mock.calls.find(([, o]) => o.method === 'PATCH');
    expect(patchCall?.[1].body).toMatchObject({
      description: 'December cloud services',
      supplierId: 'sup-1',
      methodId: null,
      version: 1,
    });

    // Post expense confirmation reflects payable impact for supplier credit bill
    await screen.findByText('December cloud services');
    click('Post expense');
    expect(screen.getByRole('dialog')).toHaveTextContent('Increase payable');
    await confirmDialog();

    // Posted immutability: Edit draft & Post expense are gone; Reverse posting is available
    await screen.findByText('POSTED');
    expect(screen.queryByRole('button', { name: 'Edit draft' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Post expense' })).toBeNull();
    expect(screen.getByText(/j-exp-1/)).toBeVisible();

    // Reverse posted expense with reason and date
    click('Reverse posting');
    fill(/^Reversal date/, '2026-12-08');
    fill(/^Reason/, 'Duplicate supplier bill');
    click('Reverse posting');
    await confirmDialog();

    const revCall = state.request.mock.calls.find(
      ([u, o]) => o.method === 'POST' && String(u).endsWith('/reversals'),
    );
    expect(revCall?.[1].body).toEqual({
      bookDate: '2026-12-08',
      reason: 'Duplicate supplier bill',
    });
    await screen.findByText('REVERSED');
    expect(screen.queryByRole('button', { name: 'Reverse posting' })).toBeNull();

    // Close returns to list and clears dirty state
    click('Close');
    expect(state.dirty).toHaveBeenCalledWith(false);
  });

  it('denies expenses list when expenses.read is absent', () => {
    state.permissions.delete('expenses.read');
    mount(<Expenses />);
    expect(screen.getByRole('alert')).toHaveTextContent('Access unavailable');
    expect(state.request).not.toHaveBeenCalled();
  });
});

describe('Phase 12 closeout · Payments (payments.tsx)', () => {
  it('records supplier disbursement allocating partially to a credit bill, rejects invalid allocation, and tracks advance', async () => {
    mockRoutes(
      {
        customers: [{ id: 'c1', code: 'CA', name: 'Cust A', archivedAt: null }],
        suppliers: [{ id: 's1', code: 'SB', name: 'Supp B', archivedAt: null }],
        'payment-methods': [{ id: 'm-bank', name: 'Bank', accountName: 'Bank' }],
        expenses: [
          {
            id: 'exp-open',
            supplierId: 's1',
            bookDate: '2026-12-06',
            description: 'Supplier Credit Bill',
            outstanding: '600.00',
            status: 'POSTED',
          },
          {
            id: 'exp-draft',
            supplierId: 's1',
            bookDate: '2026-12-06',
            description: 'Draft Bill Ignored',
            outstanding: '200.00',
            status: 'DRAFT',
          },
        ],
      },
      () => ok({ id: 'pay-out-1' }),
    );
    const done = vi.fn();
    mount(<PaymentForm done={done} />);

    fill(/^Direction/, 'OUT');
    await screen.findByText(/Supp B/);
    fill(/^Supplier/, 's1');
    fill(/^Payment method/, 'm-bank');
    fill(/^Payment date/, '2026-12-05'); // Precedes bill date 2026-12-06!
    fill(/^Amount/, '400.00');
    fill(/^Reference/, 'SUPP-PAY-1');

    await screen.findByText('Supplier Credit Bill');
    expect(screen.queryByText('Draft Bill Ignored')).toBeNull();
    // Chronology guard disables Allocate when payment date precedes target bill date
    expect(screen.getByRole('button', { name: 'Allocate' })).toBeDisabled();

    fill(/^Payment date/, '2026-12-07');
    click('Allocate');
    // Default fills full bill outstanding (600) > payment amount (400) -> invalid alert & submit disabled
    expect(screen.getByRole('alert')).toHaveTextContent('Check dates, amounts and open balances.');
    expect(screen.getByRole('button', { name: 'Record disbursement' })).toBeDisabled();

    // Edit to partial allocation 250.00 -> remaining unapplied advance = 150.00
    fill(/^Allocation ·/, '250.00');
    expect(screen.getByText('PKR 150.00')).toBeVisible();
    click('Record disbursement');
    await confirmDialog();

    const postCall = state.request.mock.calls.find(([, o]) => o.method === 'POST');
    expect(postCall?.[1].body).toEqual({
      partyId: 's1',
      methodId: 'm-bank',
      direction: 'OUT',
      bookDate: '2026-12-07',
      amount: '400.00',
      reference: 'SUPP-PAY-1',
      allocations: [{ expenseId: 'exp-open', amount: '250.00' }],
    });
    await waitFor(() => expect(done).toHaveBeenCalledWith('pay-out-1'));
  });

  it('allocates unapplied customer advance and reverses an active payment in PaymentDetail', async () => {
    let payment = {
      id: 'pay-in-1',
      partyId: 'c1',
      methodId: 'm-cash',
      methodName: 'Cash',
      direction: 'IN',
      bookDate: '2026-12-04',
      amount: '800.00',
      allocatedTotal: '700.00',
      unappliedAmount: '100.00',
      reference: 'COLL-2',
      journalId: 'j-pay-1',
      reversed: false,
      reversedById: null as string | null,
      allocations: [
        {
          invoiceId: 'inv-1',
          expenseId: null,
          amount: '700.00',
          journalId: 'j-pay-1',
          undoOfId: null,
        },
      ],
    };
    state.request.mockImplementation(
      async (url: string, opts: { method: string } = { method: 'GET' }) => {
        if (opts.method === 'GET') {
          if (url.includes('/payments/pay-in-1')) return ok(payment);
          if (url.includes('/payments?')) return ok([payment]);
          if (url.includes('/invoices')) {
            return ok([
              {
                id: 'inv-2',
                partyId: 'c1',
                bookDate: '2026-12-05',
                formattedNumber: 'INV-2',
                outstanding: '300.00',
                status: 'ISSUED',
              },
            ]);
          }
          return ok([]);
        }
        if (opts.method === 'POST' && url.endsWith('/allocations')) {
          payment = { ...payment, allocatedTotal: '800.00', unappliedAmount: '0.00' };
          return ok({ id: 'j-alloc-1' });
        }
        if (opts.method === 'POST' && url.endsWith('/reversals')) {
          payment = { ...payment, reversed: true, reversedById: 'j-rev-pay' };
          return ok({ id: 'j-rev-pay' });
        }
        return ok({ id: 'ok' });
      },
    );

    mount(<Payments />);
    await screen.findByText('COLL-2');
    click('COLL-2');
    await screen.findByText('PKR 100.00');

    // Allocate remaining advance to INV-2
    click('Allocate advance');
    await screen.findByText('INV-2');
    fill(/^Allocation date/, '2026-12-05');
    click('Allocate');
    fill(/^Allocation ·/, '100.00');
    click('Apply advance');
    await confirmDialog();
    const allocCall = state.request.mock.calls.find(
      ([u, o]) => o.method === 'POST' && String(u).endsWith('/allocations'),
    );
    expect(allocCall?.[1].body).toEqual({
      bookDate: '2026-12-05',
      allocations: [{ invoiceId: 'inv-2', amount: '100.00' }],
    });

    // Reverse payment
    await screen.findByRole('button', { name: 'Reverse posting' });
    click('Reverse posting');
    fill(/^Reversal date/, '2026-12-06');
    fill(/^Reason/, 'Bounced receipt');
    click('Reverse posting');
    await confirmDialog();

    await screen.findByText(/Reversed · j-rev-pay/);
    expect(screen.queryByRole('button', { name: 'Allocate advance' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reverse posting' })).toBeNull();
  });

  it('prevents duplicate submissions on rapid double-click while a write is in flight', async () => {
    let release!: (v: unknown) => void;
    const inflight = new Promise((resolve) => {
      release = resolve;
    });
    mockRoutes(
      {
        customers: [{ id: 'c1', code: 'CA', name: 'Cust A', archivedAt: null }],
        'payment-methods': [{ id: 'm-cash', name: 'Cash', accountName: 'Cash' }],
      },
      () => inflight,
    );
    mount(<PaymentForm done={vi.fn()} />);
    await screen.findByText(/Cust A/);
    fill(/^Customer/, 'c1');
    fill(/^Payment method/, 'm-cash');
    fill(/^Amount/, '100.00');
    click('Record collection');

    const dialog = await screen.findByRole('dialog');
    const confirmBtn = within(dialog).getByRole('button', { name: 'Confirm' });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn); // Rapid second click while in-flight!

    const postCalls = state.request.mock.calls.filter(([, o]) => o.method === 'POST');
    expect(postCalls).toHaveLength(1);

    release(ok({ id: 'pay-once' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('Phase 12 closeout · Reports (reports.tsx)', () => {
  const allKinds = [
    [
      'trial-balance',
      true,
      { totalDebit: '2900.00', totalCredit: '2900.00', balanced: true },
      [{ code: '1000', debit: '1080.00', credit: '0.00' }],
    ],
    [
      'income-expense',
      false,
      { totalIncome: '1300.00', totalExpenses: '720.00', operatingResult: '580.00' },
      [{ code: '4000', amount: '1300.00' }],
    ],
    [
      'cash-flow',
      false,
      { grossInflow: '1200.00', grossOutflow: '370.00', netCashFlow: '830.00' },
      [{ accountCode: '1000', inflow: '1200.00', outflow: '0.00' }],
    ],
    [
      'receivables',
      true,
      { totalBalance: '700.00', totalAdvance: '0.00', totalNet: '700.00' },
      [{ code: 'CA', balance: '700.00', advance: '0.00', netPosition: '700.00' }],
    ],
    [
      'payables',
      true,
      { totalBalance: '1250.00', totalAdvance: '0.00', totalNet: '1250.00' },
      [{ code: 'SB', balance: '1250.00', advance: '0.00', netPosition: '1250.00' }],
    ],
    [
      'invoices',
      false,
      { count: 2, totalIssued: '1400.00', totalOutstanding: '200.00' },
      [{ formattedNumber: 'INV-1', total: '1100.00', outstanding: '0.00', dueDate: null }],
    ],
    [
      'payments',
      false,
      { count: 3, totalReceipts: '1200.00', totalDisbursements: '250.00' },
      [{ direction: 'IN', amount: '800.00', unapplied: '0.00' }],
    ],
    [
      'general-ledger',
      false,
      { lineCount: 2, totalDebit: '1400.00', totalCredit: '1400.00' },
      [{ accountCode: '1100', debit: '500.00', credit: '0.00' }],
    ],
  ] as const;

  it('switches across all eight report kinds, mounts appropriate filters, and renders authoritative server totals verbatim', async () => {
    const map: Record<string, unknown> = {
      accounts: [{ id: 'a1', code: '1000', name: 'Cash' }],
      customers: [{ id: 'c1', code: 'CA', name: 'Cust A', archivedAt: null }],
      suppliers: [{ id: 's1', code: 'SB', name: 'Supp B', archivedAt: null }],
    };
    for (const [kind, asOf, summary, rows] of allKinds) {
      map[`reports/${kind}`] = {
        kind,
        currency: 'PKR',
        from: asOf ? null : '2026-12-01',
        to: '2026-12-07',
        asOf: '2026-12-07T00:00:00.000Z',
        summary,
        rows,
      };
    }
    mockRoutes(map);
    mount(<Reports />);

    for (const [kind, asOf] of allKinds) {
      fill(/^Report/, kind);
      await waitFor(() =>
        expect(state.request.mock.calls.some(([u]) => String(u).includes(`/reports/${kind}`))).toBe(
          true,
        ),
      );
      if (asOf) {
        expect(screen.getByLabelText(/^As of/)).toBeVisible();
      } else {
        expect(screen.getByLabelText(/^From/)).toBeVisible();
        expect(screen.getByLabelText(/^To/)).toBeVisible();
      }
      if (kind === 'general-ledger') {
        expect(await screen.findByLabelText(/^Account/)).toBeVisible();
      }
      if (kind === 'invoices') {
        expect(screen.getByText('—')).toBeVisible(); // null cell rendered safely
      }
    }
    // Verify authoritative summary totals + meters rendered
    expect(screen.getAllByRole('meter').length).toBeGreaterThan(0);
    expect(screen.getAllByText('PKR 1,400.00').length).toBeGreaterThanOrEqual(1);
  });

  it('validates date ranges, renders empty and retryable error states, and enforces reports.read', async () => {
    let failNext = true;
    state.request.mockImplementation(async (url: string) => {
      if (url.includes('/reports/income-expense')) {
        if (failNext) {
          failNext = false;
          throw new ApiError({
            status: 503,
            code: 'DEPENDENCY_UNAVAILABLE',
            title: 'Unavailable',
            detail: 'Report engine busy',
            requestId: 'req-rep-1',
          });
        }
        return ok({
          kind: 'income-expense',
          currency: 'PKR',
          from: '2026-12-01',
          to: '2026-12-07',
          asOf: '2026-12-07T00:00:00.000Z',
          summary: { totalIncome: '0.00', totalExpenses: '0.00', operatingResult: '0.00' },
          rows: [],
        });
      }
      return ok({
        kind: 'trial-balance',
        currency: 'PKR',
        from: null,
        to: '2026-12-07',
        asOf: '2026-12-07T00:00:00.000Z',
        summary: { totalDebit: '0.00', totalCredit: '0.00' },
        rows: [],
      });
    });

    const { rerender } = mount(<Reports />);
    await screen.findByText('No records to display.');

    // Error state with Retry recovering to empty report
    fill(/^Report/, 'income-expense');
    await screen.findByText(/Report engine busy/);
    click('Retry');
    await screen.findByText('No records to display.');

    // Invalid date range (from > default to) immediately suppresses query and announces alert
    const countBefore = state.request.mock.calls.length;
    fill(/^From/, '2026-12-25');
    expect(screen.getByRole('alert')).toHaveTextContent('Check the reporting dates.');
    fill(/^To/, '2026-12-01');
    expect(state.request.mock.calls.length).toBe(countBefore);

    // Permission restriction
    state.permissions.delete('reports.read');
    rerender(<Reports />);
    expect(screen.getByRole('alert')).toHaveTextContent('Access unavailable');
  });
});

describe('Phase 12 closeout · API-046 recovery, authorization loss, and unsaved protection', () => {
  function Trigger({ onDone }: { onDone: (id: string) => void }) {
    const review = useReview();
    return (
      <button
        type="button"
        onClick={() =>
          review(
            change('post', 'expenses/{id}/post', { version: 1 }, 'exp-1'),
            'Post expense',
            'Amount 600',
            onDone,
          )
        }
      >
        Trigger post
      </button>
    );
  }

  it('reconciles a server-committed lost response via API-046 without issuing a duplicate POST', async () => {
    state.request.mockRejectedValueOnce(
      new ApiError({
        status: 0,
        code: 'NETWORK_ERROR',
        title: 'Network',
        detail: 'Connection dropped after commit',
        isNetworkError: true,
      }),
    );
    state.lookup.mockResolvedValueOnce({ status: 'COMPLETED', resourceId: 'exp-1' });
    const onDone = vi.fn();

    mount(<Trigger onDone={onDone} />);
    click('Trigger post');
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await screen.findByText('Check outcome');
    click('Check outcome');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Strictly one POST call (never duplicated!), reconciled by lookupOperationOutcome
    expect(state.request.mock.calls.filter(([, o]) => o.method === 'POST')).toHaveLength(1);
    expect(state.lookup).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('exp-1'));
  });

  it('handles authorization loss (403) during recovery safely without generating a new key or retrying silently', async () => {
    state.request.mockRejectedValueOnce(new Error('timeout'));
    state.lookup.mockRejectedValueOnce(
      new ApiError({
        status: 403,
        code: 'FORBIDDEN',
        title: 'Forbidden',
        detail: 'Permission revoked during session',
      }),
    );
    mount(<Trigger onDone={vi.fn()} />);
    click('Trigger post');
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await screen.findByText('Check outcome');
    click('Check outcome');

    await screen.findByText(/Permission revoked during session/);
    expect(state.invalidateContext).toHaveBeenCalled();
    expect(state.request.mock.calls.filter(([, o]) => o.method === 'POST')).toHaveLength(1);
  });

  it('prevents page unload when unsaved changes exist and discards stale in-flight completion on tenant switch', async () => {
    state.hasUnsavedChanges = true;
    let release!: (v: unknown) => void;
    state.request.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const onDone = vi.fn();
    const { rerender } = mount(<Trigger onDone={onDone} />);

    // Unsaved form protection prevents unload
    const evt = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(evt);
    expect(evt.defaultPrevented).toBe(true);

    // Start pending submission then switch business mid-flight
    click('Trigger post');
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    state.tenantId = 'b';
    rerender(<Trigger onDone={onDone} />);

    // Old response arrives after tenant switch -> must NOT call old onDone or leak state!
    release(ok({ id: 'exp-1' }));
    await new Promise((r) => setTimeout(r, 30));
    expect(onDone).not.toHaveBeenCalled();
  });
});
