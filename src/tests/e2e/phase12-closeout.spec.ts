import { expect, test, type Locator, type Page } from '@playwright/test';

const MAIL_URL = process.env.E2E_MAIL_URL || 'http://127.0.0.1:8029';
const BASE_URL = process.env.E2E_BASE_URL || 'https://127.0.0.1:8443';

interface MailNotice {
  email: string;
  purpose: 'VERIFY' | 'RESET' | 'INVITE';
  proof: string;
  receivedAt: number;
}

async function waitForMail(email: string, purpose: MailNotice['purpose']): Promise<string> {
  const target = email.toLowerCase();
  for (let i = 0; i < 60; i++) {
    const res = await fetch(
      `${MAIL_URL}/messages?email=${encodeURIComponent(target)}&purpose=${purpose}`,
    );
    if (res.ok) {
      const list = (await res.json()) as MailNotice[];
      const latest = list.at(-1);
      if (latest?.proof) return latest.proof;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${purpose} mail for ${email}`);
}

async function registerAndVerify(page: Page, email: string, password: string) {
  await page.goto('/register');
  await page.getByLabel(/email address/i).fill(email);
  await page.getByLabel(/^passphrase/i).fill(password);
  await page.getByLabel(/confirm passphrase/i).fill(password);
  await page.getByRole('button', { name: /create account/i }).click();
  await expect(page.getByText(/check your email to verify/i)).toBeVisible();

  const proof = await waitForMail(email, 'VERIFY');
  await page.goto('/verify-email');
  await page.getByLabel(/verification proof/i).fill(proof);
  await page.getByRole('button', { name: /verify email/i }).click();
  await expect(page.getByText(/email verified/i)).toBeVisible();
}

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel(/email address/i).fill(email);
  await page.getByLabel(/^password/i).fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/business\/select|\/b\//);
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `Horizontal overflow at ${label}`).toBeLessThanOrEqual(innerWidth + 1);
}

const ownerEmail = 'closeout-owner@example.test';
const viewerEmail = 'closeout-viewer@example.test';
const password = 'Local-closeout-' + crypto.randomUUID() + '!';

let p: Page;
let root = '';
let tenantId = '';
let buyerUrl = '';
let allocatedInvoiceUrl = '';

const main = () => p.getByRole('main');
const button = (name: string) => main().getByRole('button', { name, exact: true });
const field = (name: string) => main().getByLabel(new RegExp('^' + name + '( \\*)?$', 'i'));
const see = async (value: string | RegExp) => expect(main()).toContainText(value);

async function selectByText(input: Locator, text: string) {
  const opt = input.locator('option').filter({ hasText: text }).first();
  await expect(opt).toBeAttached();
  await input.selectOption((await opt.getAttribute('value')) ?? '');
}

async function go(subpath: string) {
  await p.goto(subpath ? `${root}/${subpath}` : root);
  await expect(main().locator('[data-screen-id]')).toBeVisible();
}

async function confirm(name: string) {
  await button(name).click();
  const dialog = p.getByRole('dialog');
  await expect(dialog).toContainText(name);
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(dialog).toBeHidden();
}

test.describe
  .serial('Phase 12 closeout · financial lifecycles, archival, idempotency & 200% zoom', () => {
  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({
      baseURL: BASE_URL,
      ignoreHTTPSErrors: true,
      viewport: { width: 1440, height: 900 },
    });
    p = await context.newPage();
    await registerAndVerify(p, ownerEmail, password);
    await login(p, ownerEmail, password);
    await p.goto('/business/new');
    await p.getByLabel(/business name/i).fill('Closeout Lifecycle Works');
    await p.getByRole('button', { name: /create business/i }).click();
    await expect(p).toHaveURL(/\/b\/[0-9a-f-]{36}$/);
    root = p.url();
    tenantId = root.split('/').at(-1)!;

    // Seed one customer and one supplier for lifecycle scenarios
    await go('customers');
    await button('New customer').click();
    await field('Code').fill('LC-1');
    await field('Name').fill('Lifecycle Buyer');
    await confirm('Create customer');
    await expect(
      main().getByRole('heading', { name: 'Lifecycle Buyer', exact: true }),
    ).toBeVisible();
    buyerUrl = p.url();

    await go('suppliers');
    await button('New supplier').click();
    await field('Code').fill('LV-1');
    await field('Name').fill('Lifecycle Vendor');
    await confirm('Create supplier');
    await expect(
      main().getByRole('heading', { name: 'Lifecycle Vendor', exact: true }),
    ).toBeVisible();
  });

  test.afterAll(async () => {
    await p.context().close();
  });

  test('CL-1 · draft deletion, active-allocation cancellation rejection, and eligible invoice cancellation', async () => {
    // 1. Delete an eligible invoice draft
    await go('invoices/new');
    await selectByText(field('Customer'), 'Lifecycle Buyer');
    await field('Invoice date').fill('2026-12-01');
    await field('Description').first().fill('Temporary Draft Item');
    await field('Unit price').first().fill('180');
    await confirm('Save draft');
    await see('DRAFT');
    const deletedDraftId = p.url().split('/').at(-1)!;
    await confirm('Delete draft');
    await expect(p).toHaveURL(root + '/invoices');
    await expect(main()).not.toContainText(deletedDraftId.slice(0, 8));
    await go('');
    await see('PKR 0.00');

    // 2. Issued invoice with active allocation -> cancellation MUST be rejected (409)
    await go('invoices/new');
    await selectByText(field('Customer'), 'Lifecycle Buyer');
    await field('Invoice date').fill('2026-12-02');
    await field('Due date').fill('2026-12-20');
    await field('Description').first().fill('Allocated Service');
    await field('Unit price').first().fill('300');
    await confirm('Save draft');
    await confirm('Issue invoice');
    await see('ISSUED');
    allocatedInvoiceUrl = p.url();

    await go('payments');
    await button('New payment').click();
    await selectByText(field('Customer'), 'Lifecycle Buyer');
    await selectByText(field('Payment method'), 'Cash');
    await field('Payment date').fill('2026-12-03');
    await field('Amount').fill('100');
    await field('Reference').fill('Partial Alloc Receipt');
    await button('Allocate').click();
    await main()
      .getByLabel(/^Allocation ·/)
      .fill('100');
    await confirm('Record collection');

    await p.goto(allocatedInvoiceUrl);
    await see('PARTIAL');
    await see('PKR 200.00');
    await button('Cancel invoice').click();
    await field('Reversal date').fill('2026-12-04');
    await field('Reason').fill('Attempt cancel with active allocation');
    await button('Cancel invoice').click();
    const rejectDialog = p.getByRole('dialog');
    await rejectDialog.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(rejectDialog).toContainText('Conflict');
    await rejectDialog.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(rejectDialog).toBeHidden();
    await see('PARTIAL');

    // 3. Eligible issued invoice (no allocations) -> linked cancellation succeeds with chronology & reason checks
    await go('invoices/new');
    await selectByText(field('Customer'), 'Lifecycle Buyer');
    await field('Invoice date').fill('2026-12-05');
    await field('Description').first().fill('Cancellable Service');
    await field('Unit price').first().fill('220');
    await confirm('Save draft');
    await confirm('Issue invoice');
    const cancelNumber =
      (await main().getByRole('heading', { level: 1 }).textContent())?.trim() ?? '';
    await p.goto(buyerUrl);
    await see('PKR 420.00');

    await go('invoices');
    await main().getByRole('link', { name: cancelNumber }).click();
    await button('Cancel invoice').click();
    // Chronology guard: cannot precede original 2026-12-05
    await field('Reversal date').fill('2026-12-04');
    await field('Reason').fill('Order cancelled before delivery');
    await expect(button('Cancel invoice')).toBeDisabled();
    // Required reason guard
    await field('Reversal date').fill('2026-12-06');
    await field('Reason').fill('   ');
    await expect(button('Cancel invoice')).toBeDisabled();
    await field('Reason').fill('Order cancelled before delivery');
    await confirm('Cancel invoice');

    await see('CANCELLED');
    await expect(button('Cancel invoice')).toHaveCount(0);

    // Authoritative financial state & linked reversal check (original journal preserved, not deleted!)
    await p.goto(buyerUrl);
    await see('PKR 200.00');
    await go('transactions');
    await see('Reversal: Sales Invoice ' + cancelNumber);
    await see('REVERSED');
  });

  test('CL-2 · reversing eligible customer payment, supplier disbursement, and posted expense', async () => {
    // 1. Reverse eligible customer payment (IN, unallocated PKR 150.00)
    await go('payments');
    await button('New payment').click();
    await selectByText(field('Customer'), 'Lifecycle Buyer');
    await selectByText(field('Payment method'), 'Cash');
    await field('Payment date').fill('2026-12-06');
    await field('Amount').fill('150');
    await field('Reference').fill('Mistaken Customer Receipt');
    await confirm('Record collection');
    await go('');
    await see(/Customer Advances:\s*PKR 150\.00/);
    await see('PKR 250.00'); // Cash: 100 + 150

    await go('payments');
    await button('Mistaken Customer Receipt').click();
    await button('Reverse posting').click();
    await field('Reversal date').fill('2026-12-05');
    await field('Reason').fill('Posted in error');
    await expect(button('Reverse posting')).toBeDisabled();
    await field('Reversal date').fill('2026-12-07');
    await confirm('Reverse posting');
    await see('Reversed ·');
    await expect(button('Reverse posting')).toHaveCount(0);

    await go('');
    await see(/Customer Advances:\s*PKR 0\.00/);
    await see('PKR 100.00'); // Cash back to 100.00

    // 2. Reverse eligible supplier disbursement (OUT, unallocated PKR 90.00)
    await go('payments');
    await button('New payment').click();
    await field('Direction').selectOption('OUT');
    await selectByText(field('Supplier'), 'Lifecycle Vendor');
    await selectByText(field('Payment method'), 'Bank');
    await field('Payment date').fill('2026-12-07');
    await field('Amount').fill('90');
    await field('Reference').fill('Duplicate Supplier Wire');
    await confirm('Record disbursement');
    await go('');
    await see(/Supplier Advances:\s*PKR 90\.00/);

    await go('payments');
    await button('Duplicate Supplier Wire').click();
    await button('Reverse posting').click();
    await field('Reversal date').fill('2026-12-07');
    await field('Reason').fill('Bank wire recalled');
    await confirm('Reverse posting');
    await see('Reversed ·');

    await go('');
    await see(/Supplier Advances:\s*PKR 0\.00/);

    // 3. Reverse eligible posted expense (PAID Cash PKR 75.00)
    await go('expenses');
    await button('New expense').click();
    await selectByText(field('Category'), 'Delivery');
    await selectByText(field('Payment method'), 'Cash');
    await field('Expense date').fill('2026-12-07');
    await field('Description').fill('Erroneous Courier Charge');
    await field('Amount').fill('75');
    await confirm('Save draft');
    await confirm('Post expense');
    await see('POSTED');
    await expect(button('Edit draft')).toHaveCount(0);
    await expect(button('Post expense')).toHaveCount(0);

    await go('');
    await see('PKR 75.00'); // Period Expenses
    await see('PKR 25.00'); // Cash: 100 - 75

    await go('expenses');
    await button('Erroneous Courier Charge').click();
    await button('Reverse posting').click();
    await field('Reversal date').fill('2026-12-08');
    await field('Reason').fill('Duplicate expense posting');
    await confirm('Reverse posting');
    await see('REVERSED');
    await expect(button('Reverse posting')).toHaveCount(0);

    await go('');
    await see('PKR 100.00'); // Cash restored cleanly
    await go('transactions');
    await see('Reversal: Expense');
    await see('Reversal: Supplier Payment');
    await see('Reversal: Customer Receipt');
  });

  test('CL-3 · party archival preserving history, changed-payload key rejection, and reverse permission denial', async ({
    browser,
  }) => {
    // 1. Archive a customer with historical activity and verify historical preservation
    await go('customers');
    await button('New customer').click();
    await field('Code').fill('ARCH-1');
    await field('Name').fill('Archive History Buyer');
    await confirm('Create customer');
    const archiveCustUrl = p.url();

    await go('invoices/new');
    await selectByText(field('Customer'), 'Archive History Buyer');
    await field('Invoice date').fill('2026-12-08');
    await field('Description').first().fill('Historical Supply');
    await field('Unit price').first().fill('50');
    await confirm('Save draft');
    await confirm('Issue invoice');
    const histInvNumber =
      (await main().getByRole('heading', { level: 1 }).textContent())?.trim() ?? '';

    await p.goto(archiveCustUrl);
    await see('PKR 50.00');
    await confirm('Archive');
    await see('Archived');
    await expect(button('Edit')).toHaveCount(0);
    await expect(button('Archive')).toHaveCount(0);
    // Historical statement and related invoice remain intact
    await see('Sales Invoice ' + histInvNumber);
    await see(histInvNumber);

    // Archived customer is excluded from active New invoice customer selector
    await go('invoices/new');
    await expect(
      field('Customer').locator('option', { hasText: 'Archive History Buyer' }),
    ).toHaveCount(0);

    // 2. Verify idempotency same-key replay (200 + Idempotency-Replayed) and changed-payload rejection (409)
    const idemCheck = await p.evaluate(async (tid) => {
      const csrfRes = await fetch('/api/v1/auth/csrf', { credentials: 'include' });
      const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };
      const key = 'closeout-idem-key-0001';
      const send = (body: object) =>
        fetch(`/api/v1/tenants/${tid}/customers`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
            'idempotency-key': key,
          },
          body: JSON.stringify(body),
        });
      const r1 = await send({ code: 'IDEM-1', name: 'Idem Customer', addresses: [] });
      const b1 = await r1.json();
      const r2 = await send({ code: 'IDEM-1', name: 'Idem Customer', addresses: [] });
      const r3 = await send({ code: 'IDEM-1', name: 'Modified Payload Name', addresses: [] });
      const r404 = await fetch(
        `/api/v1/tenants/${tid}/operations/customers.create/nonexistent-key-999999`,
        { credentials: 'include' },
      );
      return {
        s1: r1.status,
        s2: r2.status,
        replayedHeader: r2.headers.get('idempotency-replayed'),
        s3: r3.status,
        s404: r404.status,
        id: b1.data?.id ?? null,
      };
    }, tenantId);
    expect(idemCheck.s1).toBe(201);
    expect(idemCheck.s2).toBe(200);
    expect(idemCheck.replayedHeader).toBe('true');
    expect(idemCheck.s3).toBe(409);
    expect(idemCheck.s404).toBe(404);

    // 3. Permission enforcement: read-only member sees no Cancel/Reverse buttons and receives 403 on direct cancellation
    await go('roles');
    await button('New role').click();
    await field('Role name').fill('Invoice Reader');
    for (const code of ['business.switch', 'invoices.read', 'payments.read', 'expenses.read']) {
      await main().getByLabel(code, { exact: true }).check();
    }
    await confirm('Create role');

    await go('staff');
    await button('Invite staff').click();
    await field('Staff email').fill(viewerEmail);
    await main().getByLabel('Invoice Reader').check();
    await confirm('Send invitation');
    const inviteProof = await waitForMail(viewerEmail, 'INVITE');

    const staffPage = await browser.newPage({ baseURL: BASE_URL, ignoreHTTPSErrors: true });
    await registerAndVerify(staffPage, viewerEmail, password);
    await login(staffPage, viewerEmail, password);
    await staffPage.goto('/invitations/accept');
    await staffPage.getByLabel(/invitation proof/i).fill(inviteProof);
    await staffPage.getByRole('button', { name: /accept invitation/i }).click();
    await expect(staffPage.getByText(/invitation accepted/i)).toBeVisible();

    await staffPage.goto(allocatedInvoiceUrl);
    await expect(staffPage.getByRole('main')).toContainText('PARTIAL');
    await expect(staffPage.getByRole('button', { name: 'Cancel invoice' })).toHaveCount(0);

    const invId = allocatedInvoiceUrl.split('/').at(-1)!;
    const deniedStatus = await staffPage.evaluate(
      async ({ tid, id }) => {
        const csrfRes = await fetch('/api/v1/auth/csrf', { credentials: 'include' });
        const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };
        const res = await fetch(`/api/v1/tenants/${tid}/invoices/${id}/cancellations`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
            'idempotency-key': 'unauthorized-cancel-0001',
          },
          body: JSON.stringify({ bookDate: '2026-12-09', reason: 'Unauthorized attempt' }),
        });
        return res.status;
      },
      { tid: tenantId, id: invId },
    );
    expect(deniedStatus).toBe(403);
    await staffPage.close();
  });

  test('CL-4 · 200% text-resize and 200% page zoom on invoice creation, payment allocations, and reports', async ({
    browser,
  }) => {
    const checkScreens = async (page: Page, mode: string) => {
      // 1. Invoice creation (WEB-B-015)
      await page.goto(root + '/invoices/new');
      await expect(page.getByRole('main').locator('[data-screen-id="WEB-B-015"]')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Add line' })).toBeVisible();
      await assertNoHorizontalOverflow(page, `${mode}-WEB-B-015`);

      // 2. Payment allocations (WEB-B-017 with open invoice allocation panel mounted)
      await page.goto(root + '/payments');
      await expect(page.getByRole('main').locator('[data-screen-id="WEB-B-017"]')).toBeVisible();
      await page
        .getByRole('main')
        .getByRole('button', { name: 'New payment', exact: true })
        .click();
      const custSel = page.getByRole('main').getByLabel(/^Customer( \*)?$/i);
      const opt = custSel.locator('option').filter({ hasText: 'Lifecycle Buyer' }).first();
      await expect(opt).toBeAttached();
      await custSel.selectOption((await opt.getAttribute('value')) ?? '');
      await expect(page.getByRole('main')).toContainText('Allocate to open documents');
      await assertNoHorizontalOverflow(page, `${mode}-WEB-B-017`);

      // 3. Reports (WEB-B-019 trial balance loaded)
      await page.goto(root + '/reports');
      await expect(page.getByRole('main').locator('[data-screen-id="WEB-B-019"]')).toBeVisible();
      await expect(page.getByRole('main')).toContainText('Total Debit');
      await assertNoHorizontalOverflow(page, `${mode}-WEB-B-019`);
    };

    // A. 200% root text resize at desktop 1280x900
    await p.setViewportSize({ width: 1280, height: 900 });
    await p.addInitScript(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await checkScreens(p, 'text-200pct-1280x900');

    // B. 200% browser zoom equivalent (640x450 logical CSS viewport @ deviceScaleFactor: 2 = 1280x900 @ 200% zoom)
    const cookies = await p.context().cookies();
    const zoomCtx = await browser.newContext({
      baseURL: BASE_URL,
      ignoreHTTPSErrors: true,
      viewport: { width: 640, height: 450 },
      deviceScaleFactor: 2,
    });
    await zoomCtx.addCookies(cookies);
    const zoomPage = await zoomCtx.newPage();
    await checkScreens(zoomPage, 'zoom-200pct-640x450-dpr2');
    await zoomCtx.close();
  });
});
