import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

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

async function getCsrfFromContext(context: BrowserContext): Promise<string> {
  const res = await context.request.get(`${BASE_URL}/api/v1/auth/csrf`, {
    headers: { Origin: BASE_URL },
  });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { csrfToken: string };
  return body.csrfToken;
}

test.describe('Phase 10 real-backend end-to-end verification', () => {
  const ownerEmail = 'owner-e2e@al-noor.test';
  const ownerPass = 'Karachi-Owner-Passphrase-2026!';
  const ownerPass2 = 'Lahore-Rotated-Passphrase-2026!';
  const staffEmail = 'staff-e2e@al-noor.test';
  const staffPass = 'Islamabad-Staff-Passphrase-2026!';

  let bizAId = '';
  let bizBId = '';

  test('1. Positive journey: register, verify, login, cookie flags, restore, 2-tab refresh, onboarding A+B, switch & cache isolation, theme, Urdu RTL, responsive, a11y, sessions, logout', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      baseURL: BASE_URL,
      ignoreHTTPSErrors: true,
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    // Verify desktop & mobile login screenshots + a11y + Light default
    await page.goto('/login');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await saveShot(page, '01-desktop-login.png');

    const loginAxe = await new AxeBuilder({ page }).analyze();
    expect(loginAxe.violations).toEqual([]);

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, 'login-390');
    await saveShot(page, '02-mobile-login.png');
    await page.setViewportSize({ width: 1440, height: 900 });

    // Platform login disabled notice (WEB-P-001)
    await page.goto('/platform/login');
    await expect(page.getByText(/API-006 Disabled/i)).toBeVisible();

    // 1-3: Register, read synthetic verification proof, verify email
    await registerAndVerifyViaUI(page, ownerEmail, ownerPass, true);

    // 4-5: Login using real backend & inspect actual HttpOnly/Secure/SameSite/Path cookies
    await loginViaUI(page, ownerEmail, ownerPass);

    const cookies = await context.cookies(BASE_URL);
    const accessCookie = cookies.find((c) => c.name === '__Host-kf-access');
    const stateCookie = cookies.find((c) => c.name === '__Host-kf-state');
    const refreshCookies = await context.cookies(`${BASE_URL}/api/v1/auth/refresh`);
    const refreshCookie = refreshCookies.find((c) => c.name === '__Secure-kf-refresh');

    expect(accessCookie?.httpOnly).toBe(true);
    expect(accessCookie?.secure).toBe(true);
    expect(accessCookie?.sameSite).toBe('Lax');
    expect(accessCookie?.path).toBe('/');
    expect(stateCookie?.httpOnly).toBe(true);
    expect(stateCookie?.secure).toBe(true);
    expect(refreshCookie?.httpOnly).toBe(true);
    expect(refreshCookie?.secure).toBe(true);
    expect(refreshCookie?.path).toBe('/api/v1/auth');

    // Confirm browser JS cannot read auth cookies or tokens in storage
    const storageLeak = await page.evaluate(() => ({
      docCookie: document.cookie,
      lsKeys: Object.keys(localStorage),
      ssKeys: Object.keys(sessionStorage),
    }));
    expect(storageLeak.docCookie).not.toContain('__Host-kf-access');
    expect(storageLeak.docCookie).not.toContain('__Secure-kf-refresh');
    expect(storageLeak.docCookie).not.toContain('__Host-kf-state');
    expect(storageLeak.lsKeys.filter((k) => /token|refresh|access|csrf|pass/i.test(k))).toEqual([]);
    expect(storageLeak.ssKeys).toEqual([]);

    // 6: Reload & verify authoritative session restoration
    await page.reload();
    await expect(page.getByRole('heading', { name: /select a business/i })).toBeVisible();

    // 7: Two-tab real cross-tab Web Locks refresh coordination
    const page2 = await context.newPage();
    await page2.goto('/business/select');
    await expect(page2.getByRole('heading', { name: /select a business/i })).toBeVisible();

    let refreshRequestCount = 0;
    const countRefresh = (req: { url: () => string; method: () => string }) => {
      if (req.url().includes('/api/v1/auth/refresh') && req.method() === 'POST') {
        refreshRequestCount++;
      }
    };
    page.on('request', countRefresh);
    page2.on('request', countRefresh);

    // Expire ONLY __Host-kf-access so BOTH tabs hit 401 simultaneously while __Secure-kf-refresh is valid
    await context.clearCookies({ name: '__Host-kf-access' });

    await Promise.all([page.reload(), page2.reload()]);
    await expect(page.getByRole('heading', { name: /select a business/i })).toBeVisible();
    await expect(page2.getByRole('heading', { name: /select a business/i })).toBeVisible();
    // Critical: Web Locks + /me revalidation prevented concurrent duplicate refresh & family revocation!
    expect(refreshRequestCount).toBe(1);
    await page2.close();

    // 8: Create Business A via /business/new
    await page.goto('/business/new');
    await saveShot(page, '04-business-onboarding.png');
    await page.getByLabel(/business name/i).fill('Al-Noor Hardware Traders');
    await expect(page.getByLabel(/business slug/i)).toHaveValue('al-noor-hardware-traders');
    await page.getByRole('button', { name: /create business/i }).click();
    await expect(page).toHaveURL(/\/b\/[0-9a-f-]{36}$/);
    bizAId = page.url().split('/b/')[1] ?? '';
    await expect(page.getByRole('heading', { name: 'Al-Noor Hardware Traders' })).toBeVisible();

    // 9: Create Business B via /business/new
    await page.goto('/business/new');
    await page.getByLabel(/business name/i).fill('Karachi Textile Wholesale');
    await page.getByRole('button', { name: /create business/i }).click();
    await expect(page).toHaveURL(/\/b\/[0-9a-f-]{36}$/);
    bizBId = page.url().split('/b/')[1] ?? '';
    expect(bizBId).not.toBe(bizAId);
    await expect(page.getByRole('heading', { name: 'Karachi Textile Wholesale' })).toBeVisible();

    // Business selection screenshot (showing both A and B)
    await page.goto('/business/select');
    await expect(page.getByText('Al-Noor Hardware Traders')).toBeVisible();
    await expect(page.getByText('Karachi Textile Wholesale')).toBeVisible();
    await saveShot(page, '05-business-selection.png');

    // 10-11: Open Business A, switch to Business B via BusinessSwitcher, verify live context switch & zero bleed
    await page.goto(`/b/${bizAId}`);
    await expect(page.getByRole('heading', { name: 'Al-Noor Hardware Traders' })).toBeVisible();
    await expect(page.getByText(/PKR 0\.00/).first()).toBeVisible();
    await saveShot(page, '06-business-shell-light.png');

    const shellAxe = await new AxeBuilder({ page }).analyze();
    expect(shellAxe.violations).toEqual([]);

    await page.getByTestId('business-switcher-trigger').click();
    await page.getByRole('option', { name: /Karachi Textile Wholesale/i }).click();
    await expect(page).toHaveURL(new RegExp(`/b/${bizBId}$`));
    await expect(page.getByRole('heading', { name: 'Karachi Textile Wholesale' })).toBeVisible();
    await expect(page.locator('main')).not.toContainText('Al-Noor Hardware Traders');

    // 19-21: Light/Dark theme, Urdu RTL, Collapsed sidebar, Mobile drawer, 6 viewports + 200% zoom
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await saveShot(page, '07-business-shell-dark.png');
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);

    // Switch to Urdu RTL
    await page.getByTestId('language-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ur');
    await assertNoHorizontalOverflow(page, 'urdu-1440');
    await saveShot(page, '08-business-shell-urdu-rtl.png');

    // Verify 200% zoom equivalence (640px logical viewport / font scale) without horizontal overflow
    await page.setViewportSize({ width: 720, height: 600 });
    await assertNoHorizontalOverflow(page, 'urdu-200pct');

    // Switch back to English LTR
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId('language-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    // Collapsed sidebar at 1024px
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.getByTestId('sidebar-collapse-toggle').click();
    await expect(page.getByTestId('business-sidebar')).toHaveAttribute('data-collapsed', 'true');
    await assertNoHorizontalOverflow(page, 'collapsed-1024');
    await saveShot(page, '09-collapsed-sidebar.png');
    await page.getByTestId('sidebar-collapse-toggle').click();

    // Check remaining required viewports (360, 390, 768, 1920)
    for (const width of [360, 390, 768, 1920]) {
      await page.setViewportSize({ width, height: 844 });
      await assertNoHorizontalOverflow(page, `shell-${width}`);
    }

    // Mobile drawer screenshot at 390px
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('mobile-menu-trigger').click();
    await expect(page.getByTestId('mobile-nav-drawer')).toBeVisible();
    await saveShot(page, '10-mobile-nav-drawer.png');
    await page.keyboard.press('Escape');

    // 14-15: Inspect active sessions on /account (with screenshot) & revoke a second device session
    await page.setViewportSize({ width: 1440, height: 900 });
    // Create a second session in an isolated context so we can revoke it individually
    const secondDevice = await browser.newContext({ baseURL: BASE_URL, ignoreHTTPSErrors: true });
    const pOther = await secondDevice.newPage();
    await loginViaUI(pOther, ownerEmail, ownerPass);
    await pOther.close();

    await page.goto('/account');
    await expect(page.getByRole('heading', { name: /personal account/i })).toBeVisible();
    const revokeBtns = page.getByRole('button', { name: /^revoke$/i });
    await expect(revokeBtns).toHaveCount(2);
    await saveShot(page, '12-account-and-sessions.png');

    // Revoke the non-current session (the one without "Current" badge)
    const nonCurrentRow = page
      .locator('[data-testid^="session-row-"]:not([data-testid="session-row-current"])')
      .first();
    await nonCurrentRow.getByRole('button', { name: /^revoke$/i }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: /^revoke$/i })
      .click();
    await expect(revokeBtns).toHaveCount(1);

    // Negative: Revoked second-device session cannot access protected workspace and redirects to /login
    const revokedPage = await secondDevice.newPage();
    await revokedPage.goto(`/b/${bizAId}`);
    await expect(revokedPage).toHaveURL(/\/login/);
    await secondDevice.close();

    // 16-17: Logout & confirm protected route no longer exposes data
    await page.getByRole('button', { name: /sign out of this device/i }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto(`/b/${bizAId}`);
    await expect(page).toHaveURL(/\/login/);

    // 18: Account recovery & password reset
    await page.goto('/forgot-password');
    await page.getByLabel(/email address/i).fill(ownerEmail);
    await page.getByRole('button', { name: /send recovery instructions/i }).click();
    await expect(page.getByText(/recovery request received/i)).toBeVisible();

    const resetProof = await waitForMail(ownerEmail, 'RESET');
    await page.goto('/reset-password');
    await page.getByLabel(/recovery proof/i).fill(resetProof);
    await page.getByLabel(/^new passphrase/i).fill(ownerPass2);
    await page.getByLabel(/confirm new passphrase/i).fill(ownerPass2);
    await page.getByRole('button', { name: /reset passphrase/i }).click();
    await expect(page.getByText(/passphrase updated/i)).toBeVisible();

    // Sign back in with the new password
    await loginViaUI(page, ownerEmail, ownerPass2);
    await expect(page.getByRole('heading', { name: /select a business/i })).toBeVisible();
    await context.close();
  });

  test('2. Invitation acceptance, Staff RBAC navigation, suspended membership denial, and negative security tests', async ({
    browser,
  }) => {
    const ownerCtx = await browser.newContext({
      baseURL: BASE_URL,
      ignoreHTTPSErrors: true,
      viewport: { width: 1440, height: 900 },
    });
    const ownerPage = await ownerCtx.newPage();
    await loginViaUI(ownerPage, ownerEmail, ownerPass2);

    const staffCtx = await browser.newContext({
      baseURL: BASE_URL,
      ignoreHTTPSErrors: true,
      viewport: { width: 1440, height: 900 },
    });
    const staffPage = await staffCtx.newPage();
    await registerAndVerifyViaUI(staffPage, staffEmail, staffPass);

    // Owner invites staffEmail to Business A as Staff using real API-018
    const csrf = await getCsrfFromContext(ownerCtx);
    const rolesRes = await ownerCtx.request.get(`${BASE_URL}/api/v1/tenants/${bizAId}/roles`, {
      headers: { Origin: BASE_URL },
    });
    const rolesBody = (await rolesRes.json()) as { data: { id: string; name: string }[] };
    const staffRole = rolesBody.data.find((r) => r.name === 'Staff');
    expect(staffRole).toBeDefined();

    const invRes = await ownerCtx.request.post(`${BASE_URL}/api/v1/tenants/${bizAId}/invitations`, {
      headers: {
        Origin: BASE_URL,
        'X-CSRF-Token': csrf,
        'Idempotency-Key': 'e2e-invite-staff-00001',
      },
      data: { email: staffEmail, roleId: staffRole!.id },
    });
    expect(invRes.status()).toBe(201);
    const inviteProof = await waitForMail(staffEmail, 'INVITE');

    // Negative: unauthenticated visitor on /invitations/accept sees sign-in prompt
    await staffPage.goto('/invitations/accept');
    await expect(staffPage.getByText(/sign in with the invited verified email/i)).toBeVisible();

    // Staff signs in and accepts invitation via /invitations/accept
    await loginViaUI(staffPage, staffEmail, staffPass);
    await staffPage.goto('/invitations/accept');
    await staffPage.getByLabel(/invitation proof/i).fill(inviteProof);
    await staffPage.getByRole('button', { name: /accept invitation/i }).click();
    await expect(staffPage.getByText(/invitation accepted/i)).toBeVisible();

    // Staff enters Business A -> verifies Staff-restricted navigation (no Reports, no dashboard KPIs)
    await staffPage.getByRole('link', { name: /open business workspace/i }).click();
    await expect(staffPage).toHaveURL(new RegExp(`/b/${bizAId}$`));
    await expect(staffPage.getByText(/do not include dashboard\.read/i)).toBeVisible();
    await expect(staffPage.getByTestId('business-sidebar')).not.toContainText('Reports');

    // Negative: Foreign tenant access (Staff tries Business B -> safe BusinessUnavailable 404)
    await staffPage.goto(`/b/${bizBId}`);
    await expect(staffPage.getByText(/business unavailable/i)).toBeVisible();

    // Owner suspends Staff membership via real API-022 -> Staff gets 403 PermissionDenied
    const membersRes = await ownerCtx.request.get(`${BASE_URL}/api/v1/tenants/${bizAId}/members`, {
      headers: { Origin: BASE_URL },
    });
    const membersBody = (await membersRes.json()) as {
      data: { id: string; email: string; version: number }[];
    };
    const staffMember = membersBody.data.find((m) => m.email === staffEmail);
    expect(staffMember).toBeDefined();

    const suspRes = await ownerCtx.request.patch(
      `${BASE_URL}/api/v1/tenants/${bizAId}/members/${staffMember!.id}`,
      {
        headers: { Origin: BASE_URL, 'X-CSRF-Token': csrf },
        data: { version: staffMember!.version, status: 'SUSPENDED' },
      },
    );
    expect(suspRes.status()).toBe(200);

    await staffPage.goto(`/b/${bizAId}`);
    await expect(staffPage.getByText(/access restricted/i)).toBeVisible();
    await saveShot(staffPage, '11-permission-denied.png');

    // Negative: Duplicate business slug onboarding -> 409 conflict handled safely
    await ownerPage.goto('/business/new');
    await ownerPage.getByLabel(/business name/i).fill('Duplicate Shop');
    await ownerPage.getByLabel(/business slug/i).fill('al-noor-hardware-traders');
    await ownerPage.getByRole('button', { name: /create business/i }).click();
    await expect(ownerPage.getByText(/slug is already in use/i)).toBeVisible();

    // Negative: Invalid CSRF and unauthorized Origin rejected 403 by real backend through proxy
    const badCsrf = await ownerCtx.request.post(`${BASE_URL}/api/v1/tenants`, {
      headers: {
        Origin: BASE_URL,
        'X-CSRF-Token': 'invalid-csrf-token',
        'Idempotency-Key': 'e2e-bad-csrf-00001',
      },
      data: { name: 'Bad CSRF', slug: 'bad-csrf-shop', timezone: 'Asia/Karachi', currency: 'PKR' },
    });
    expect(badCsrf.status()).toBe(403);

    const badOrigin = await ownerCtx.request.post(`${BASE_URL}/api/v1/tenants`, {
      headers: {
        Origin: 'https://evil.example',
        'X-CSRF-Token': csrf,
        'Idempotency-Key': 'e2e-bad-origin-0001',
      },
      data: {
        name: 'Bad Origin',
        slug: 'bad-origin-shop',
        timezone: 'Asia/Karachi',
        currency: 'PKR',
      },
    });
    expect(badOrigin.status()).toBe(403);

    // Negative: Unsafe external redirect URL sanitized away on login
    const anonCtx = await browser.newContext({ baseURL: BASE_URL, ignoreHTTPSErrors: true });
    const anonPage = await anonCtx.newPage();
    await anonPage.goto('/login?next=https%3A%2F%2Fevil.example%2Fphish');
    await anonPage.getByLabel(/email address/i).fill(ownerEmail);
    await anonPage.getByLabel(/^password/i).fill(ownerPass2);
    await anonPage.getByRole('button', { name: /sign in/i }).click();
    await expect(anonPage).toHaveURL(/\/business\/select$/);

    // Negative: Invalid credentials show generic safe error
    const badCtx = await browser.newContext({ baseURL: BASE_URL, ignoreHTTPSErrors: true });
    const badPage = await badCtx.newPage();
    await badPage.goto('/login');
    await badPage.getByLabel(/email address/i).fill(ownerEmail);
    await badPage.getByLabel(/^password/i).fill('Wrong-Passphrase-999999!');
    await badPage.getByRole('button', { name: /sign in/i }).click();
    await expect(badPage.getByText(/invalid email address or password/i)).toBeVisible();

    // Negative: Backend unavailable (503) surfaces safe localized error without crashing
    await badPage.route('**/api/v1/auth/sessions', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          type: 'about:blank',
          title: 'Service Unavailable',
          status: 503,
          detail: 'Backend database dependency unavailable.',
          code: 'DEPENDENCY_UNAVAILABLE',
          requestId: 'req-e2e-503',
        }),
      }),
    );
    await badPage.getByRole('button', { name: /sign in/i }).click();
    await expect(badPage.getByText(/temporarily unavailable/i)).toBeVisible();
    await badPage.unroute('**/api/v1/auth/sessions');

    // Negative: Failed/expired refresh clears session cleanly and redirects to /login (zero retry loop)
    let failedRefreshCount = 0;
    anonPage.on('request', (req) => {
      if (req.url().includes('/api/v1/auth/refresh') && req.method() === 'POST') {
        failedRefreshCount++;
      }
    });
    await anonCtx.clearCookies({ name: '__Host-kf-access' });
    await anonCtx.clearCookies({ name: '__Secure-kf-refresh' });
    await anonPage.goto(`/b/${bizAId}`);
    await expect(anonPage).toHaveURL(/\/login/);
    expect(failedRefreshCount).toBeLessThanOrEqual(1);

    // Negative: Cross-user cache isolation in the same browser tab (Owner signs out -> Staff signs in -> zero Owner businesses visible)
    await ownerPage.goto('/account');
    await ownerPage.getByRole('button', { name: /sign out of this device/i }).click();
    await expect(ownerPage).toHaveURL(/\/login/);
    await loginViaUI(ownerPage, staffEmail, staffPass);
    await ownerPage.goto('/business/select');
    await expect(ownerPage.locator('main')).not.toContainText('Karachi Textile Wholesale');

    await Promise.all([ownerCtx.close(), staffCtx.close(), anonCtx.close(), badCtx.close()]);
  });
});
