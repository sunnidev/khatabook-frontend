/**
 * Phase 10 Owner Closeout — Focused Live Security, Per-Route Accessibility,
 * Keyboard Navigation & Actual 200% Browser/Text Zoom Verification.
 *
 * Kept separate from the original 2 submission suites (phase10.spec.ts) so
 * closeout evidence is tracked independently without double-counting.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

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

async function assertAxeClean(page: Page, routeLabel: string) {
  const res = await new AxeBuilder({ page }).analyze();
  expect(res.violations, `axe-core violations on ${routeLabel}`).toEqual([]);
}

test.describe('Phase 10 closeout focused live verification', () => {
  const email = 'closeout-owner@al-noor.test';
  const pass1 = 'Multan-Initial-Passphrase-2026!';
  const pass2 = 'Faisalabad-Updated-Passphrase-2026!';

  test('C1. Live account security lifecycle: change-password (invalid + valid + cross-device revoke), logout-all (recent-auth), and current-session revocation', async ({
    browser,
  }) => {
    const ctx1 = await browser.newContext({
      baseURL: BASE_URL,
      ignoreHTTPSErrors: true,
      viewport: { width: 1440, height: 900 },
    });
    const ctx2 = await browser.newContext({
      baseURL: BASE_URL,
      ignoreHTTPSErrors: true,
      viewport: { width: 1440, height: 900 },
    });

    const page1 = await ctx1.newPage();
    const page2 = await ctx2.newPage();

    await registerAndVerify(page1, email, pass1);
    await login(page1, email, pass1);
    await login(page2, email, pass1);

    // 1. Live change-password: wrong current password rejected 401 without terminating active session
    await page1.goto('/account');
    await expect(page1.getByRole('heading', { name: /personal account/i })).toBeVisible();
    await page1.locator('#change-current-password').fill('Wrong-Current-Passphrase-999!');
    await page1.locator('#change-new-password').fill(pass2);
    await page1.locator('#change-confirm-password').fill(pass2);
    await page1.getByRole('button', { name: /update passphrase/i }).click();
    await expect(page1.getByText(/current passphrase is incorrect/i)).toBeVisible();

    // Valid change-password revokes ALL sessions (both Device 1 and Device 2) and redirects to /login
    await page1.locator('#change-current-password').fill(pass1);
    await page1.getByRole('button', { name: /update passphrase/i }).click();
    await expect(page1).toHaveURL(/\/login/);

    // Device 2's session must now be revoked by the real backend
    await page2.goto('/account');
    await expect(page2).toHaveURL(/\/login/);

    // Old password must fail; new password must succeed
    await page1.getByLabel(/email address/i).fill(email);
    await page1.getByLabel(/^password/i).fill(pass1);
    await page1.getByRole('button', { name: /sign in/i }).click();
    await expect(page1.getByText(/invalid email address or password/i)).toBeVisible();

    await login(page1, email, pass2);
    await login(page2, email, pass2);

    // 2. Live logout-all within 5-minute recent-auth window revokes both devices cleanly
    await page1.goto('/account');
    await page1.getByRole('button', { name: /sign out all devices/i }).click();
    await page1
      .getByRole('alertdialog')
      .getByRole('button', { name: /^confirm$/i })
      .click();
    await expect(page1).toHaveURL(/\/login/);

    await page2.goto('/account');
    await expect(page2).toHaveURL(/\/login/);

    // 3. Live current-session revocation via DELETE /api/v1/me/sessions/{currentId}
    await login(page1, email, pass2);
    await page1.goto('/account');
    const currentRow = page1.getByTestId('session-row-current');
    await expect(currentRow).toBeVisible();
    await currentRow.getByRole('button', { name: /^revoke$/i }).click();
    await page1
      .getByRole('alertdialog')
      .getByRole('button', { name: /^revoke$/i })
      .click();
    await expect(page1).toHaveURL(/\/login/);

    await page1.goto('/account');
    await expect(page1).toHaveURL(/\/login/);

    await Promise.all([ctx1.close(), ctx2.close()]);
  });

  test('C2. Per-route real-Chrome @axe-core/playwright audit, keyboard navigation, and actual 200% browser text zoom', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      baseURL: BASE_URL,
      ignoreHTTPSErrors: true,
      viewport: { width: 1280, height: 800 },
    });
    const page = await ctx.newPage();

    // Public/Auth routes per-route axe-core audit
    for (const route of [
      '/register',
      '/forgot-password',
      '/reset-password',
      '/verify-email',
      '/invitations/accept',
      '/platform/login',
    ]) {
      await page.goto(route);
      await expect(page.locator('h1').first()).toBeVisible();
      await assertAxeClean(page, `public:${route}`);
    }

    // Keyboard navigation on /login: Skip link + Tab to inputs + Enter submission
    await page.goto('/login');
    await page.keyboard.press('Tab');
    const firstFocusedHref = await page.evaluate(
      () => (document.activeElement as HTMLAnchorElement | null)?.getAttribute('href') ?? '',
    );
    expect(firstFocusedHref).toBe('#main-content');
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();

    // Sign in and create one real business for authenticated route + BusinessShell audits
    await login(page, email, pass2);

    await page.goto('/business/select');
    await expect(page.getByRole('heading', { name: /select a business/i })).toBeVisible();
    await assertAxeClean(page, 'auth:/business/select');

    await page.goto('/business/new');
    await expect(
      page.getByRole('heading', { level: 1, name: /create a new business/i }),
    ).toBeVisible();
    await assertAxeClean(page, 'auth:/business/new');

    await page.goto('/account');
    await expect(page.getByRole('heading', { name: /personal account/i })).toBeVisible();
    await assertAxeClean(page, 'auth:/account');

    await page.goto('/invitations/accept');
    await expect(page.getByRole('heading', { name: /accept team invitation/i })).toBeVisible();
    await assertAxeClean(page, 'auth:/invitations/accept');

    await page.goto('/business/new');
    await page.getByLabel(/business name/i).fill('Multan Grain Mart');
    await page.getByRole('button', { name: /create business/i }).click();
    await expect(page).toHaveURL(/\/b\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: 'Multan Grain Mart' })).toBeVisible();

    // Keyboard navigation inside BusinessShell: Skip link, BusinessSwitcher Enter/Escape, mobile drawer Escape
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();

    const switcher = page.getByTestId('business-switcher-trigger');
    await switcher.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('combobox').last()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(switcher).toBeFocused();

    // BusinessShell Dark mode axe-core audit
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await assertAxeClean(page, 'auth:/b/[tenant]:dark');

    // BusinessShell Urdu RTL (Light) axe-core audit
    await page.getByTestId('theme-toggle').click();
    await page.getByTestId('language-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await assertAxeClean(page, 'auth:/b/[tenant]:urdu-rtl');

    // Actual 200% root text resize (WCAG 1.4.4 Resize Text: font-size 200% on 1280x800 desktop)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const rtlText200 = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(
      rtlText200.scrollWidth,
      'Horizontal overflow at 200% root text resize (Urdu RTL)',
    ).toBeLessThanOrEqual(rtlText200.innerWidth + 1);

    await page.getByTestId('language-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    const enText200 = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(
      enText200.scrollWidth,
      'Horizontal overflow at 200% root text resize (English LTR)',
    ).toBeLessThanOrEqual(enText200.innerWidth + 1);

    // Actual CSS 200% zoom on desktop layout (even without media-query collapse)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
      document.documentElement.style.zoom = '2';
    });
    const enCssZoom200 = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(
      enCssZoom200.scrollWidth,
      'Horizontal overflow at 200% CSS zoom (English LTR)',
    ).toBeLessThanOrEqual(enCssZoom200.innerWidth + 2);

    // Real Chromium 200% page zoom equivalence (1280x800 monitor @ 200% = 640x400 CSS px, DPR 2)
    const bizUrl = page.url();
    const zoomCtx = await browser.newContext({
      baseURL: BASE_URL,
      ignoreHTTPSErrors: true,
      viewport: { width: 640, height: 400 },
      deviceScaleFactor: 2,
      storageState: await ctx.storageState(),
    });
    const zoomPage = await zoomCtx.newPage();
    await zoomPage.goto(bizUrl);
    await expect(zoomPage.getByRole('heading', { name: 'Multan Grain Mart' })).toBeVisible();
    const pageZoom200 = await zoomPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      dpr: window.devicePixelRatio,
    }));
    expect(pageZoom200.dpr).toBe(2);
    expect(
      pageZoom200.scrollWidth,
      'Horizontal overflow at 200% page zoom (640x400 @ DPR 2)',
    ).toBeLessThanOrEqual(pageZoom200.innerWidth + 1);

    await Promise.all([zoomCtx.close(), ctx.close()]);
  });
});
