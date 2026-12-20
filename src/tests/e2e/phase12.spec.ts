import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

const MAIL_URL = process.env.E2E_MAIL_URL || 'http://127.0.0.1:8029';
const SCREENSHOTS_DIR = process.env.E2E_SCREENSHOTS_DIR || '';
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

async function saveShot(page: Page, filename: string) {
  if (!SCREENSHOTS_DIR) return;
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, filename), fullPage: false });
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `Horizontal overflow at ${label}`).toBeLessThanOrEqual(innerWidth + 1);
}

async function registerAndVerifyViaUI(
  page: Page,
  email: string,
  password: string,
  captureShots = false,
) {
  await page.goto('/register');
  if (captureShots) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await saveShot(page, '03-registration.png');
  }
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

async function loginViaUI(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel(/email address/i).fill(email);
  await page.getByLabel(/^password/i).fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/business\/select|\/b\//);
}

const owner = 'business@example.test',
  staff = 'analyst@example.test';
const password = 'Local-only-' + crypto.randomUUID() + '!';
let p: Page, root: string, customer: string, supplier: string, invoice: string;
const main = () => p.getByRole('main');
const button = (name: string) => main().getByRole('button', { name, exact: true });
const field = (name: string) => main().getByLabel(new RegExp('^' + name + '( \\*)?$', 'i'));
const see = async (value: string) => expect(main()).toContainText(value);
async function option(input: Locator, text: string) {
  const opt = input.locator('option').filter({ hasText: text }).first();
  await expect(opt).toBeAttached();
  await input.selectOption((await opt.getAttribute('value')) ?? '');
}
async function go(path: string) {
  await p.goto(root + '/' + path);
  await expect(main().locator('[data-screen-id]')).toBeVisible();
}
async function confirm(name: string) {
  await button(name).click();
  const dialog = p.getByRole('dialog');
  await expect(dialog).toContainText(name);
  await expect.poll(() => dialog.evaluate((x) => x.contains(document.activeElement))).toBe(true);
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(dialog).toBeHidden();
}
async function create(name: string) {
  await p.goto('/business/new');
  await p.getByLabel(/business name/i).fill(name);
  await p.getByRole('button', { name: /create business/i }).click();
  await expect(p).toHaveURL(/\/b\/[0-9a-f-]{36}$/);
  await expect(p.getByRole('heading', { name })).toBeVisible();
  return p.url();
}
async function addParty(kind: string, name: string, code: string) {
  await go(kind + 's');
  await button('New ' + kind).click();
  await field('Code').fill(code);
  await field('Name').fill(name);
  await button('Add address').click();
  await field('Address').fill('Ledger Street');
  await confirm('Create ' + kind);
  await expect(main().getByRole('heading', { name, exact: true })).toBeVisible();
  await see('Closing balance');
  return p.url();
}
async function post(opening: boolean, who: string, amount: string, desc: string) {
  await go('khata');
  await button('New entry').click();
  if (!opening) await field('Entry type').selectOption('KHATA');
  await field('For').selectOption(who.toUpperCase());
  await option(field(who), who === 'Supplier' ? 'Supp B' : 'Cust A');
  await field('Posting date').fill(opening ? '2026-12-01' : '2026-12-08');
  await field('Description').fill(desc);
  if (!opening) await option(field('Account'), '4000');
  await field('Amount').fill(amount);
  await confirm('Post entry');
  await see(desc);
}
async function draft(first: boolean) {
  await go('invoices/new');
  await option(field('Customer'), 'Cust A');
  await field('Invoice date').fill(first ? '2026-12-02' : '2026-12-05');
  await field('Due date').fill('2026-12-15');
  await field('Billing address').fill('Ledger Street');
  if (first) await button('Add line').click();
  for (let i = 0; i < (first ? 2 : 1); i++) {
    await field('Description')
      .nth(i)
      .fill('Service ' + i);
    await field('Unit price')
      .nth(i)
      .fill(first ? '500' : '300');
    if (first) await field('Tax rate').nth(i).fill('10');
  }
  await see(first ? 'PKR 1,100.00' : 'PKR 300.00');
  await confirm('Save draft');
  await see('DRAFT');
  if (first) {
    await main().getByRole('link', { name: 'Edit draft' }).click();
    await field('Description').first().fill('Service updated');
    await confirm('Update draft');
    await see('Service updated');
  }
  await confirm('Issue invoice');
  await see('ISSUED');
  await expect(main().getByRole('heading', { level: 1 })).toHaveText(/INV.*\d/);
  await expect(main().getByText('Edit draft')).toHaveCount(0);
  await expect(button('Delete draft')).toHaveCount(0);
  return p.url();
}
async function pay(out: boolean, amount: string, when: string, ref: string, allocated: string) {
  await go('payments');
  await button('New payment').click();
  if (out) await field('Direction').selectOption('OUT');
  await option(field(out ? 'Supplier' : 'Customer'), out ? 'Supp B' : 'Cust A');
  await option(field('Payment method'), out ? 'Bank' : 'Cash');
  await field('Payment date').fill(when);
  await field('Amount').fill(amount);
  await field('Reference').fill(ref);
  await button('Allocate').click();
  const action = out ? 'Record disbursement' : 'Record collection';
  await main()
    .getByLabel(/^Allocation ·/)
    .fill('9000');
  await expect(button(action)).toBeDisabled();
  await expect(button('Allocate')).toBeDisabled();
  await main()
    .getByLabel(/^Allocation ·/)
    .fill(allocated);
  await confirm(action);
  await see('Unapplied');
  await see(ref);
}
async function expense(credit: boolean) {
  await go('expenses');
  await button('New expense').click();
  if (credit) {
    await field('Settlement').selectOption('CREDIT');
    await option(field('Supplier'), 'Supp B');
  } else await option(field('Payment method'), 'Cash');
  await option(field('Category'), credit ? 'Services' : 'Delivery');
  await field('Description').fill(credit ? 'December services' : 'Delivery fee');
  await field('Expense date').fill(credit ? '2026-12-06' : '2026-12-07');
  await field('Amount').fill(credit ? '600' : '120');
  await confirm('Save draft');
  await confirm('Post expense');
  await see('POSTED');
}
test.describe.serial('Phase 12 business workflows', () => {
  let windowStart = 0;
  test.beforeAll(async ({ browser }) => {
    windowStart = Date.now();
    const context = await browser.newContext({
      baseURL: BASE_URL,
      ignoreHTTPSErrors: true,
      viewport: { width: 1440, height: 900 },
    });
    p = await context.newPage();
    p.on('response', (r) => {
      if (r.status() >= 400 && r.url().includes('/api/v1/'))
        console.log(
          r.status(),
          new URL(r.url()).pathname.replace(/\/operations\/.+/, '/operations'),
        );
    });
  });
  test.afterAll(async () => {
    await p.context().close();
  });
  test('A · verified owner, new business and defaults', async () => {
    await registerAndVerifyViaUI(p, owner, password);
    await loginViaUI(p, owner, password);
    const dashboard = p.waitForResponse(
      (r) => r.url().includes('/api/v1/tenants/') && r.url().endsWith('/dashboard'),
    );
    root = await create('Ledger Works');
    const { data } = await (await dashboard).json();
    const tenantDay = new Intl.DateTimeFormat('sv-SE', { timeZone: data.timezone }).format(
      new Date(),
    );
    expect(data.today).toBe(tenantDay);
    expect(Math.abs(Date.parse(data.asOf) - Date.now())).toBeLessThan(60000);
    await see(tenantDay);
    await see('PKR 0.00');
    await go('settings');
    await see('Opening Balance');
    await see('Cash');
    await see('Delivery');
  });
  test('B · customer and supplier openings with statements', async () => {
    customer = await addParty('customer', 'Cust A', 'CA');
    supplier = await addParty('supplier', 'Supp B', 'SB');
    await post(true, 'Customer', '500', 'Opening customer');
    await post(true, 'Supplier', '900', 'Opening supplier');
    for (const [url, amount] of [
      [customer, '500.00'],
      [supplier, '900.00'],
    ] as const) {
      await p.goto(url);
      await see('Closing balance');
      await see('PKR ' + amount);
      await expect(main().getByRole('row').filter({ hasText: 'Opening' }).first()).toContainText(
        amount,
      );
    }
  });
  test('C · issue immutable invoice, partial and full settlement', async () => {
    invoice = await draft(true);
    await pay(false, '400', '2026-12-03', 'Collection one', '400');
    await p.goto(invoice);
    await see('PARTIAL');
    await see('PKR 700.00');
    await pay(false, '800', '2026-12-04', 'Collection two', '700');
    await see('PKR 100.00');
    await p.goto(invoice);
    await see('PAID');
  });
  test('D · apply excess collection to a later invoice', async () => {
    const later = await draft(false);
    await go('payments');
    await button('Collection two').click();
    await button('Allocate advance').click();
    await field('Allocation date').fill('2026-12-05');
    await button('Allocate').click();
    await main()
      .getByLabel(/^Allocation ·/)
      .fill('100');
    await confirm('Apply advance');
    await see('PKR 0.00');
    await p.goto(later);
    await see('PARTIAL');
    await see('PKR 200.00');
  });
  test('E · supplier credit, bank settlement and paid cash expense', async () => {
    await expense(true);
    await pay(true, '250', '2026-12-07', 'Bank transfer', '250');
    await go('expenses');
    await button('December services').click();
    await see('PKR 350.00');
    await expense(false);
  });
  test('G · eight server reports reconcile the ten worked events', async () => {
    await go('reports');
    for (const [kind, values] of Object.entries({
      'trial-balance': ['2,900.00', '1,080.00'],
      'income-expense': ['1,300.00', '720.00', '580.00'],
      'cash-flow': ['1,200.00', '370.00', '830.00'],
      receivables: ['700.00'],
      payables: ['1,250.00'],
      invoices: ['1,400.00', '200.00'],
      payments: ['1,200.00', '250.00'],
      'general-ledger': ['500.00', '900.00'],
    })) {
      await field('Report').selectOption(kind);
      if (['trial-balance', 'receivables', 'payables'].includes(kind))
        await field('As of').fill('2026-12-07');
      else {
        await field('From').fill('2026-12-01');
        await field('To').fill('2026-12-07');
      }
      await expect(main().getByRole('heading', { name: /PKR.*2026-12-07/ })).toBeVisible();
      for (const v of values) await see('PKR ' + v);
    }
  });

  test('F · linked correction and chronology', async () => {
    // Respect the inherited 500 requests/minute budget across this single browser IP.
    const remaining = windowStart + 65000 - Date.now();
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
    await post(false, 'Customer', '40', 'Khata service');
    await p.goto(customer);
    await see('PKR 740.00');
    await go('transactions');
    await button('Khata service').click();
    await button('Reverse posting').click();
    await field('Reason').fill('Incorrect service');
    await field('Reversal date').fill('2026-12-07');
    await expect(button('Reverse posting')).toBeDisabled();
    await field('Reversal date').fill('2026-12-08');
    await confirm('Reverse posting');
    await see('Reversed by');
    await expect(button('Reverse posting')).toHaveCount(0);
    await p.goto(customer);
    await see('PKR 700.00');
  });
  test('J · lost committed response, API-046, stale version and failed read', async () => {
    await go('khata');
    await button('New entry').click();
    await field('Entry type').selectOption('KHATA');
    await option(field('Customer'), 'Cust A');
    await option(field('Account'), '4000');
    await field('Description').fill('Lost response');
    await field('Amount').fill('11');
    let calls = 0;
    await p.route('**/ledger/entries', async (route) => {
      calls++;
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      await route.abort('failed');
    });
    await button('Post entry').click();
    await p.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
    await expect(p.getByRole('dialog')).toContainText('Outcome unknown');
    await p.getByRole('button', { name: 'Check outcome' }).click();
    await see('Lost response');
    expect(calls).toBe(1);
    await p.unroute('**/ledger/entries');
    await p.goto(customer);
    await see('PKR 711.00');
    await button('Edit').click();
    await field('Phone').fill('03000000000');
    const tab = await p.context().newPage();
    await tab.goto(customer);
    await tab.getByRole('button', { name: 'Edit', exact: true }).click();
    await tab.getByLabel(/^Phone/).fill('03001111111');
    await tab.getByRole('button', { name: 'Save changes' }).click();
    await tab.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(tab.getByRole('main')).toContainText('03001111111');
    await tab.close();
    await button('Save changes').click();
    await p.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(p.getByRole('dialog')).toContainText('Conflict');
    await p.getByRole('dialog').getByRole('button', { name: 'Back' }).click();
    await expect(field('Phone')).toHaveValue('03000000000');
    await button('Cancel').click();
    await expect(main().getByText('03001111111')).toBeVisible();
    await p.route('**/customers?*', (route) => route.abort('failed'), { times: 1 });
    await go('customers');
    await button('Retry').click();
    await see('Cust A');
  });
  test('H · role creation, invitation, assignment and live permission loss', async ({
    browser,
  }) => {
    await go('roles');
    await button('New role').click();
    await field('Role name').fill('Directory viewer');
    for (const code of ['business.switch', 'business.read', 'customers.read'])
      await main().getByLabel(code, { exact: true }).check();
    await confirm('Create role');
    await see('Directory viewer');
    await go('staff');
    await button('Invite staff').click();
    await field('Staff email').fill(staff);
    await main().getByLabel('Directory viewer').check();
    await confirm('Send invitation');
    const proof = await waitForMail(staff, 'INVITE');
    const other = await browser.newPage({ baseURL: BASE_URL, ignoreHTTPSErrors: true });
    await registerAndVerifyViaUI(other, staff, password);
    await loginViaUI(other, staff, password);
    await other.goto('/invitations/accept');
    await other.getByLabel(/invitation proof/i).fill(proof);
    await other.getByRole('button', { name: /accept invitation/i }).click();
    await expect(other.getByText(/invitation accepted/i)).toBeVisible();
    await other.goto(root + '/customers');
    await expect(other.getByRole('main')).toContainText('Cust A');
    await expect(other.getByRole('button', { name: 'New customer' })).toHaveCount(0);
    await go('staff');
    await button(staff).click();
    await main().getByLabel('Staff', { exact: true }).check();
    await confirm('Assign roles');
    await button(staff).click();
    await main().getByLabel('Staff', { exact: true }).uncheck();
    await confirm('Assign roles');
    await go('roles');
    await button('Directory viewer').click();
    await main().getByLabel('customers.read', { exact: true }).uncheck();
    await confirm('Update role');
    await other.bringToFront();
    await other.goto(root + '/customers');
    await expect(other.getByRole('main')).toContainText('Access unavailable');
    await expect(other.getByRole('main')).not.toContainText('Cust A');
    await other.close();
  });
  test('I · second tenant, switch, foreign ID and platform separation', async () => {
    const a = root;
    root = await create('Separate Shop');
    await addParty('customer', 'Private name', 'SECOND');
    await go('khata');
    await button('New entry').click();
    await option(field('Customer'), 'Private name');
    await field('Description').fill('Private opening');
    await field('Amount').fill('31');
    await confirm('Post entry');
    await see('Private opening');
    await p.getByTestId('business-switcher-trigger').click();
    await p.getByRole('option', { name: /Ledger Works/ }).click();
    await expect(p).toHaveURL(a);
    root = a;
    await go('customers');
    await see('Cust A');
    await expect(main()).not.toContainText('Private name');
    await go('khata');
    await see('Lost response');
    await expect(main()).not.toContainText('Private opening');
    await field('Order').selectOption('asc');
    await see('Opening customer');
    await expect(main()).not.toContainText('Private opening');
    const otherId = customer.split('/').at(-1)!;
    await p.getByTestId('business-switcher-trigger').click();
    await p.getByRole('option', { name: /Separate Shop/ }).click();
    await expect(p.getByRole('heading', { name: 'Separate Shop' })).toBeVisible();
    const forbidden = p.waitForResponse(
      (r) =>
        new URL(r.url()).pathname.startsWith('/api/v1/tenants/') &&
        r.url().endsWith('/customers/' + otherId),
    );
    await p.goto(p.url() + '/customers/' + otherId);
    expect([403, 404]).toContain((await forbidden).status());
    await expect(main().getByRole('alert')).toBeVisible();
    await expect(main()).not.toContainText('Cust A');
    await p.goto('/platform');
    await expect(p).toHaveURL(/platform\/login/);
  });

  test('J2 · dependency outage, missing intent and deliberate same-key retry', async () => {
    await go('transactions');
    await button('New transaction').click();
    await field('Entry type').selectOption('TRANSFER');
    await option(field('Source account'), '1000');
    await option(field('Other account'), '1010');
    await field('Description').fill('Internal transfer');
    await field('Amount').fill('15.25');
    const attempts: { key: string | undefined; body: string | null }[] = [];
    await p.route('**/transactions', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      attempts.push({ key: request.headers()['idempotency-key'], body: request.postData() });
      if (attempts.length === 1)
        return route.fulfill({
          status: 503,
          contentType: 'application/problem+json',
          json: {
            type: 'about:blank',
            title: 'Unavailable',
            status: 503,
            code: 'DEPENDENCY_UNAVAILABLE',
            detail: 'Simulated unavailable service',
          },
        });
      return route.continue();
    });
    await button('Post transaction').click();
    const dialog = p.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await expect(dialog).toContainText('Outcome unknown');
    await expect(dialog.getByText('Retry unchanged')).toHaveCount(0);
    const lookup = p.waitForResponse((r) => r.url().includes('/operations/transactions.post/'));
    await dialog.getByText('Check outcome').click();
    expect((await lookup).status()).toBe(404);
    await expect(dialog).toContainText('may still commit');
    await dialog.getByText('Retry unchanged').click();
    await expect(dialog).toBeHidden();
    await expect(button('Internal transfer')).toHaveCount(1);
    expect(attempts).toHaveLength(2);
    expect(attempts[0]?.key).toBeTruthy();
    expect(attempts[1]).toEqual(attempts[0]);
    await p.unroute('**/transactions');
  });
  for (const offset of [0, 8])
    test('Visual · six widths and axe · group ' + (offset / 8 + 1), async () => {
      const screens = [
        root,
        root + '/customers',
        customer,
        root + '/suppliers',
        supplier,
        root + '/khata',
        root + '/transactions',
        root + '/invoices',
        root + '/invoices/new',
        invoice,
        root + '/payments',
        root + '/expenses',
        root + '/reports',
        root + '/staff',
        root + '/roles',
        root + '/settings',
      ];
      for (const [i, path] of screens.entries()) {
        if (i < offset || i >= offset + 8) continue;
        const id = 'WEB-B-' + String(i === 15 ? 24 : i + 7).padStart(3, '0');
        await p.goto(path);
        await expect(main().locator('[data-screen-id="' + id + '"]')).toBeVisible();
        await expect(main()).not.toContainText('Loading…');
        await expect(main().getByRole('alert')).toHaveCount(0);
        for (const width of [360, 390, 768, 1024, 1920, 1440]) {
          await p.setViewportSize({ width, height: 960 });
          await assertNoHorizontalOverflow(p, id + '-' + width);
        }
        await saveShot(p, id + '.png');
        const result = await new AxeBuilder({ page: p }).analyze();
        expect
          .soft(
            result.violations.map((v) => [v.id, v.nodes.slice(0, 2).map((n) => n.target)]),
            id,
          )
          .toEqual([]);
      }
    });
  test('Visual · keyboard, mobile drawer and enlarged Urdu dark invoice', async () => {
    await go('invoices/new');
    await p.setViewportSize({ width: 390, height: 844 });
    await p.keyboard.press('Tab');
    await expect
      .poll(() => p.evaluate(() => !!document.querySelector(':focus-visible')))
      .toBe(true);
    // Leave the focused skip link via keyboard before opening the drawer.
    await p.keyboard.press('Tab');
    await expect(p.getByTestId('mobile-menu-trigger')).toBeFocused();
    await p.keyboard.press('Enter');
    await expect(p.getByTestId('mobile-nav-drawer')).toBeVisible();
    await saveShot(p, 'mobile-drawer.png');
    await p.keyboard.press('Escape');
    await expect(p.getByTestId('mobile-nav-drawer')).toBeHidden();
    await p.getByTestId('theme-toggle').click();
    await expect(p.locator('html')).toHaveClass(/dark/);
    await p.getByTestId('language-toggle').click();
    await expect(p.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(main().locator('[data-screen-id="WEB-B-015"]')).toBeVisible();
    await assertNoHorizontalOverflow(p, 'urdu invoice');
    await saveShot(p, 'invoice-urdu-dark.png');
    await p.setViewportSize({ width: 768, height: 920 });
    await p.evaluate(() => {
      document.documentElement.style.fontSize = '125%';
    });
    await assertNoHorizontalOverflow(p, 'enlarged');
  });
});
