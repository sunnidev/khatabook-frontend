import fs from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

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
  expect.soft(scrollWidth, `Horizontal overflow at ${label}`).toBeLessThanOrEqual(innerWidth + 1);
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

import { randomUUID, createHmac } from 'node:crypto';

const accounts = JSON.parse(process.env.KF_TEST_OPERATORS ?? '[]') as {
  email: string;
  password: string;
  seed: string;
  id: string;
}[];
function otp(hex: string) {
  const time = Buffer.alloc(8);
  time.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac('sha1', Buffer.from(hex, 'hex')).update(time).digest();
  return String((h.readUInt32BE(h.readUInt8(19) & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}
test.use({ trace: 'off', screenshot: 'off' });
const lastCounter = new Map<number, number>();
async function fresh(index: number) {
  const previous = lastCounter.get(index);
  if (previous !== undefined) while (Math.floor(Date.now() / 30000) <= previous) await delay(300);
  lastCounter.set(index, Math.floor(Date.now() / 30000));
  return otp(accounts[index]!.seed);
}
async function login(page: Page, index: number) {
  const user = accounts[index]!;
  await page.goto('/platform/login');
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill(user.password);
  await page.getByLabel('Authenticator code').fill(await fresh(index));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/platform$/);
  await expect(page.getByText('Registered businesses', { exact: true })).toBeVisible();
}
async function evidence(page: Page, index: number) {
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('alert').filter({ hasText: /could not load/i })).toHaveCount(0);
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 950 });
    await assertNoHorizontalOverflow(page, 'WEB-P-' + index + ' at ' + width);
  }
  await page.setViewportSize({ width: 1440, height: 950 });
  await assertNoHorizontalOverflow(page, 'page ' + index);
  const issues = (await new AxeBuilder({ page }).analyze()).violations;
  expect.soft(issues.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)])).toEqual([]);
  await page.screenshot({
    path: path.join(SCREENSHOTS_DIR, 'WEB-P-' + String(index).padStart(3, '0') + '.png'),
    fullPage: true,
  });
}
async function confirm(page: Page) {
  const dialog = page.getByRole('dialog').last();
  const reason = dialog.getByLabel(/Reason/);
  if (await reason.count()) await reason.fill('Owner requested lifecycle review');
  if (await dialog.getByLabel('Authenticator code').count()) {
    const code = otp(accounts[0]!.seed);
    await dialog.getByLabel('Password', { exact: true }).fill(accounts[0]!.password);
    await dialog.getByLabel('Authenticator code').fill(code);
  }
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(dialog).not.toBeVisible();
}
test.describe('Phase 11 operator console', () => {
  test.skip(!accounts.length, 'Use the isolated --platform runner');
  test('provisioning, isolation, real business suspension, 11 screens, settings, permissions and logout', async ({
    browser,
  }) => {
    test.setTimeout(720000);
    const create = () =>
      browser.newContext({
        baseURL: BASE_URL,
        ignoreHTTPSErrors: true,
        viewport: { width: 1440, height: 950 },
      });
    const customer = await create(),
      owner = await customer.newPage();
    const email = randomUUID() + '@example.test',
      password = randomUUID();
    await registerAndVerifyViaUI(owner, email, password);
    await loginViaUI(owner, email, password);
    await owner.goto('/business/new');
    await owner.getByLabel(/business name/i).fill('Lahore Paper Company');
    await expect(owner.getByLabel(/business slug/i)).toHaveValue('lahore-paper-company');
    await owner.getByRole('button', { name: /create business/i }).click();
    await expect(owner).toHaveURL(/\/b\/[0-9a-f-]{36}$/);
    const url = owner.url(),
      id = url.split('/b/')[1]!;
    await expect(owner.getByText(/PKR 0\.00/).first()).toBeVisible();
    expect((await customer.request.get(BASE_URL + '/api/v1/platform/tenants')).status()).toBe(401);
    const denied = await customer.newPage();
    await denied.goto('/platform');
    await expect(denied).toHaveURL(/platform\/login/);
    await denied.close();
    const operator = await create(),
      page = await operator.newPage();
    page.setDefaultTimeout(18000);
    await page.goto('/platform/login');
    await evidence(page, 1);
    await page.keyboard.press('Tab');
    await expect(page.getByText('Skip to content')).toBeFocused();
    await login(page, 0);
    await evidence(page, 2);
    const cookies = await operator.cookies();
    for (const name of [
      '__Host-kf-plat-access',
      '__Host-kf-plat-state',
      '__Secure-kf-plat-refresh',
    ]) {
      expect(cookies.find((x) => x.name === name)).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: 'Strict',
      });
    }
    expect(
      (await operator.request.get(BASE_URL + '/api/v1/tenants/' + id + '/dashboard')).status(),
    ).toBe(401);
    const sibling = await operator.newPage();
    await sibling.goto('/platform');
    await expect(sibling.getByText('Registered businesses', { exact: true })).toBeVisible();
    let rotations = 0;
    operator.on('request', (r) => {
      if (r.url().endsWith('/platform/sessions/refresh') && r.method() === 'POST') rotations++;
    });
    await operator.clearCookies({ name: '__Host-kf-plat-access' });
    await Promise.all([page.reload(), sibling.reload()]);
    for (const tab of [page, sibling])
      await expect(tab.getByText('Registered businesses', { exact: true })).toBeVisible();
    expect(rotations).toBe(1);
    await sibling.close();
    await page.getByRole('link', { name: 'Businesses', exact: true }).click();
    await page.getByLabel('Search').fill('Lahore');
    await page.getByRole('combobox', { name: 'Status' }).selectOption('ACTIVE');
    await page.getByRole('button', { name: 'Filter', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Lahore Paper Company' })).toBeVisible();
    await evidence(page, 3);
    await page.getByRole('link', { name: 'Lahore Paper Company' }).click();
    await expect(page.getByRole('heading', { name: 'Lahore Paper Company' })).toBeVisible();
    await expect(page.getByText('Business slug', { exact: true })).toBeVisible();
    await evidence(page, 4);
    const suspend = page.getByRole('button', { name: 'Suspend business' });
    await suspend.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).not.toBeVisible();
    await suspend.click();
    await confirm(page);
    await expect(page.getByRole('button', { name: 'Restore business' })).toBeVisible();
    const response = owner.waitForResponse((r) => r.url().includes('/' + id + '/context'), {
      timeout: 25000,
    });
    await owner.reload();
    expect((await response).status()).toBe(403);
    await expect(owner.getByText(/PKR 0\.00/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Restore business' }).click();
    await confirm(page);
    await expect(suspend).toBeVisible();
    await owner.goto(url);
    await expect(owner.getByText(/PKR 0\.00/).first()).toBeVisible();
    for (const [i, name] of [
      'users',
      'roles',
      'analytics',
      'audit',
      'announcements',
      'health',
      'settings',
    ].entries()) {
      await page.goto('/platform/' + name);
      await expect(page.locator('main h1')).toBeVisible();
      await evidence(page, 5 + i);
      if (name === 'users') {
        await page.getByRole('button', { name: email }).click();
        await page.getByRole('button', { name: 'Disable account' }).click();
        await confirm(page);
        await owner.reload();
        await expect(owner).toHaveURL(/\/login/);
        await page.getByRole('button', { name: email }).click();
        await page.getByRole('button', { name: 'Enable account' }).click();
        await confirm(page);
      }
      if (name === 'audit')
        await expect(page.getByText('TENANT_SUSPENDED', { exact: true }).first()).toBeVisible();
      if (name === 'settings') {
        await page.getByLabel('Rows per page').selectOption('10');
        await page.getByRole('button', { name: 'Review change' }).click();
        await confirm(page);
        await expect(page.getByText('Revision 2')).toBeVisible();
      }
    }
    await page.goto('/platform');
    await expect(page.getByText('Registered businesses', { exact: true })).toBeVisible();
    for (const width of [1920, 1440, 1024, 768, 390, 360]) {
      await page.setViewportSize({ width, height: 850 });
      await assertNoHorizontalOverflow(page, 'dashboard ' + width);
      if (width === 1024) {
        await page.getByRole('button', { name: 'Collapse navigation' }).click();
        await page.getByRole('button', { name: 'Expand navigation' }).click();
      }
      if (width === 390) {
        await page.getByRole('button', { name: 'Navigation', exact: true }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await saveShot(page, 'mobile-drawer.png');
        await page.keyboard.press('Escape');
      }
    }
    await page.getByTestId('theme-toggle').click();
    await page.getByTestId('language-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.waitForLoadState('networkidle');
    await assertNoHorizontalOverflow(page, 'RTL 360');
    await saveShot(page, 'mobile-urdu-dark.png');
    await page.setViewportSize({ width: 1280, height: 880 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await assertNoHorizontalOverflow(page, '200% text');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
      document.documentElement.style.zoom = '2';
    });
    await assertNoHorizontalOverflow(page, '200% CSS zoom');
    await page.evaluate(() => {
      document.documentElement.style.zoom = '';
    });
    await page.getByTestId('language-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await page.getByRole('button', { name: 'Operator account' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/platform\/login/);
    await login(page, 1);
    await expect(page.getByRole('link', { name: 'Businesses', exact: true })).toHaveCount(0);
    await expect(page.getByText('Lahore Paper Company')).toHaveCount(0);
    await page.goto('/platform/users');
    await expect(page.locator('main').getByRole('alert')).toContainText(/permission/);
    await operator.close();
    await customer.close();
  });
});

// These requests only check negative policy outcomes through the current HTTPS browser session.
// Successful management actions always run through the UI.
async function deniedWrite(page: Page, path: string, body: object, method = 'PATCH') {
  return page.evaluate(
    async ({ path, body, method }) => {
      const root = '/api/v1/platform/';
      const { csrfToken } = await (await fetch(root + 'me')).json();
      return (
        await fetch(root + path, {
          method,
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
            'idempotency-key': crypto.randomUUID(),
          },
          body: JSON.stringify(body),
        })
      ).status;
    },
    { path, body, method },
  );
}
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
async function verifyEvent(page: Page, action: string, actor: string, target?: string) {
  await page.goto('/platform/audit');
  await page.getByLabel('Action', { exact: true }).fill(action);
  await page.getByLabel('Actor ID').fill(actor);
  if (target) await page.getByLabel('Target ID').fill(target);
  await page.getByRole('combobox', { name: 'Outcome', exact: true }).selectOption('ALLOWED');
  await button(page, 'Filter').click();
  const row = page
    .getByRole('row')
    .filter({ hasText: action })
    .filter({ hasText: 'Allowed' })
    .first();
  await expect(row).toBeVisible();
  await row.locator('summary').click();
  await expect(row).toContainText(actor);
  if (target) await expect(row).toContainText(target);
}
test.describe('Phase 11 closeout', () => {
  test.skip(!accounts.length, 'Use the isolated --platform runner');
  test('roles, active session loss, maker and checker, settings, step-up and device revocation', async ({
    browser,
  }) => {
    test.setTimeout(480000);
    const create = async (index: number) => {
      const page = await browser.newPage({
        baseURL: BASE_URL,
        ignoreHTTPSErrors: true,
        viewport: { width: 1440, height: 950 },
      });
      page.setDefaultTimeout(18000);
      await login(page, index);
      return page;
    };
    const primary = await create(4);
    const author = accounts[4]!.id,
      checker = accounts[0]!.id;
    const title = 'Local maintenance notice';
    await primary.goto('/platform/announcements');
    await primary.getByLabel('Title', { exact: true }).fill(title);
    await primary
      .getByLabel('Message', { exact: true })
      .fill('Maintenance scheduled for the test environment.');
    await button(primary, 'Preview').click();
    const preview = primary.getByRole('dialog');
    await expect(preview).toContainText(title);
    await expect.poll(() => preview.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    const draft = primary.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/platform/announcements'),
    );
    await confirm(primary);
    const { id } = (await (await draft).json()) as { id: string };
    const article = primary.getByRole('article').filter({ hasText: title });
    await expect(article).toContainText('Another operator must approve');
    await expect(button(primary, 'Approve and publish')).toHaveCount(0);
    expect(await deniedWrite(primary, 'announcements/' + id + '/publish', {}, 'POST')).toBe(403);
    const peer = await create(0);
    await peer.goto('/platform/announcements');
    await peer
      .getByRole('article')
      .filter({ hasText: title })
      .getByRole('button', { name: 'Approve and publish' })
      .click();
    await confirm(peer);
    await expect(peer.getByRole('article').filter({ hasText: title })).toContainText('Published');
    await primary.reload();
    await expect(article).toContainText('Published');
    await verifyEvent(primary, 'ANNOUNCEMENT_DRAFT', author, id);
    await verifyEvent(primary, 'ANNOUNCEMENT_PUBLISHED', checker, id);
    const viewer = await create(1);
    await primary.goto('/platform/roles');
    const roles = (await primary.evaluate(
      async () => (await (await fetch('/api/v1/platform/roles')).json()).items,
    )) as { name: string; id: string; version: number }[];
    const administrator = roles.find((r) => r.name === 'Super Admin')!;
    const observer = roles.find((r) => r.name === 'Observer')!;
    const change = {
      permissions: ['platform.health.read'],
      version: observer.version,
      reason: 'Limit the observer to health readings',
    };
    const card = (name: string) =>
      primary.getByRole('heading', { name, exact: true }).locator('..');
    await expect(card('Super Admin')).toContainText('Protected');
    await expect(card('Super Admin').getByRole('button')).toHaveCount(0);
    expect(
      await deniedWrite(primary, 'roles/' + administrator.id, {
        ...change,
        version: administrator.version,
      }),
    ).toBe(403);
    expect(await deniedWrite(viewer, 'roles/' + observer.id, change)).toBe(403);
    await expect(viewer.getByRole('link', { name: 'Roles & permissions' })).toHaveCount(0);
    await card('Observer').getByRole('button').click();
    await primary.getByLabel('platform.analytics.read', { exact: true }).uncheck();
    await primary.getByLabel('platform.health.read', { exact: true }).check();
    await confirm(primary);
    await expect(card('Observer').locator('..')).toContainText('platform.health.read');
    await viewer.reload();
    await expect(viewer).toHaveURL(/platform\/login/);
    await expect(viewer.getByText('Registered businesses', { exact: true })).toHaveCount(0);
    await viewer.close();
    await verifyEvent(primary, 'ROLE_GRANTS_CHANGED', author, observer.id);
    await primary.goto('/platform/settings');
    await peer.goto('/platform/settings');
    const settings = (await primary.evaluate(
      async () => await (await fetch('/api/v1/platform/settings')).json(),
    )) as { version: number; months: number; pageSize: number };
    const reason = 'Review the platform display window';
    expect(await deniedWrite(primary, 'settings', { ...settings, pageSize: 999, reason })).toBe(
      400,
    );
    const propose = async (p: Page, size: string) => {
      await p.getByRole('combobox', { name: 'Rows per page' }).selectOption(size);
      await button(p, 'Review change').click();
      const dialog = p.getByRole('dialog');
      await dialog.getByLabel(/Reason/).fill(reason);
      return dialog;
    };
    const stale = await propose(peer, '50');
    const marker = process.env.KF_TEST_AGE_MARKER!;
    fs.writeFileSync(marker, 'age', { flag: 'wx' });
    await expect.poll(() => fs.existsSync(marker + '.done')).toBe(true);
    expect(await deniedWrite(primary, 'settings', { ...settings, pageSize: 50, reason })).toBe(403);
    await primary.reload();
    const review = await propose(primary, settings.pageSize === 25 ? '10' : '25');
    await expect(review.getByLabel('Authenticator code')).toBeVisible();
    await review.getByLabel('Password', { exact: true }).fill(accounts[4]!.password);
    await review.getByLabel('Authenticator code').fill(await fresh(4));
    const step = primary.waitForResponse((r) => r.url().endsWith('/sessions/step-up'));
    await button(primary, 'Confirm').click();
    expect((await step).ok()).toBe(true);
    await expect(review).not.toBeVisible();
    await expect(
      primary.getByText('Revision ' + (settings.version + 1), { exact: true }),
    ).toBeVisible();
    const conflict = peer.waitForResponse(
      (r) => r.url().endsWith('/platform/settings') && r.request().method() === 'PATCH',
    );
    await button(peer, 'Confirm').click();
    expect((await conflict).status()).toBe(409);
    await expect(stale.getByRole('alert')).toContainText('record changed');
    await expect(button(peer, 'Confirm')).toBeDisabled();
    await button(peer, 'Cancel').click();
    await verifyEvent(primary, 'STEP_UP', author);
    await verifyEvent(primary, 'DISPLAY_SETTINGS', author);
    const device = await create(4);
    const sid = (await device.evaluate(
      async () => (await (await fetch('/api/v1/platform/me')).json()).sessionId,
    )) as string;
    await primary.goto('/platform');
    await primary.getByRole('button', { name: /Operator account/ }).click();
    await expect(primary.getByRole('heading', { name: 'Active sessions' })).toBeVisible();
    const entry = (label: string) =>
      primary
        .getByText(label, { exact: true })
        .locator('..')
        .getByRole('button', { name: 'Revoke' });
    await entry(sid.slice(0, 8)).click();
    const approve = async () => {
      const d = primary.getByRole('dialog').last();
      await d.getByRole('button', { name: 'Confirm', exact: true }).click();
    };
    await approve();
    await expect(entry(sid.slice(0, 8))).toHaveCount(0);
    await device.reload();
    await expect(device).toHaveURL(/platform\/login/);
    await entry('This device').click();
    await approve();
    await expect(primary).toHaveURL(/platform\/login/);
    await primary.goto('/platform');
    await expect(primary).toHaveURL(/platform\/login/);
    await peer.getByRole('button', { name: /Operator account/ }).click();
    await button(peer, 'Sign out').click();
    await expect(peer).toHaveURL(/platform\/login/);
    await peer.goto('/platform/settings');
    await expect(peer).toHaveURL(/platform\/login/);
    await Promise.all([primary.close(), peer.close(), device.close()]);
  });
});
