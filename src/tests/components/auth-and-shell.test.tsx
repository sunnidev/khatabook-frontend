/**
 * Isolated component test suite (mocked API/router layer — clearly distinct from live E2E).
 * Covers auth forms, onboarding, selection, business switcher, permission-aware sidebar,
 * sessions/account, all reusable states, theme toggle, Urdu RTL rendering, and axe-core checks (§31).
 */
import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { NextIntlClientProvider } from 'next-intl';
import { ThemeProvider } from 'next-themes';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import enMessages from '../../../messages/en.json';
import urMessages from '../../../messages/ur.json';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LanguageToggle, ThemeToggle } from '@/components/layout/controls';
import { BusinessShell } from '@/components/layout/business-shell';
import { MoneyDisplay } from '@/components/money';
import {
  BusinessUnavailable,
  ConflictState,
  EmptyState,
  ErrorState,
  FeatureUnavailable,
  LoadingState,
  PermissionDenied,
  ReadOnlyState,
  SessionExpired,
} from '@/components/states';
import LoginPage from '@/app/(auth)/login/page';
import RegisterPage from '@/app/(auth)/register/page';
import ForgotPasswordPage from '@/app/(auth)/forgot-password/page';
import ResetPasswordPage from '@/app/(auth)/reset-password/page';
import VerifyEmailPage from '@/app/(auth)/verify-email/page';
import BusinessOnboardingPage from '@/app/(account)/business/new/page';
import BusinessSelectPage from '@/app/(account)/business/select/page';
import AccountPage from '@/app/(account)/account/page';
import PlatformLoginPage from '@/app/(platform)/platform/login/page';
import { apiClient, type MeProfile, type TenantContextDto } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { AuthProvider } from '@/lib/auth/provider';
import { makeQueryClient } from '@/lib/query/client';
import { TenantProvider } from '@/lib/tenant/provider';

const routerMock = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  prefetch: vi.fn(),
};

let currentPathname = '/login';
let currentSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => routerMock,
  usePathname: () => currentPathname,
  useSearchParams: () => currentSearchParams,
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const MOCK_USER: MeProfile = {
  userId: '11111111-1111-4111-8111-111111111111',
  sessionId: '22222222-2222-4222-8222-222222222222',
  client: 'web',
  emailVerified: true,
  authenticatedAt: Date.now(),
  email: 'owner@al-noor.pk',
};

const TENANT_A = '33333333-3333-4333-8333-333333333333';
const TENANT_B = '44444444-4444-4444-8444-444444444444';

function renderWithProviders(ui: React.ReactElement, options: { locale?: 'en' | 'ur' } = {}) {
  const locale = options.locale ?? 'en';
  const messages = locale === 'ur' ? urMessages : enMessages;
  const queryClient = makeQueryClient();
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ur' ? 'rtl' : 'ltr';

  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <AuthProvider>{ui}</AuthProvider>
          </TooltipProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  currentPathname = '/login';
  currentSearchParams = new URLSearchParams();
  document.documentElement.className = '';
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Authentication forms (isolated mocked component tests)', () => {
  it('renders login form, toggles password visibility, shows generic 401 and rate-limit errors, and passes axe-core', async () => {
    vi.spyOn(apiClient, 'getMe').mockRejectedValue(
      new ApiError({
        status: 401,
        code: 'AUTHENTICATION_REQUIRED',
        title: 'Unauthorized',
        detail: 'Authentication is required.',
      }),
    );
    const loginSpy = vi
      .spyOn(apiClient, 'login')
      .mockRejectedValueOnce(
        new ApiError({
          status: 401,
          code: 'AUTHENTICATION_REQUIRED',
          title: 'Unauthorized',
          detail: 'Authentication is required.',
          requestId: 'req-401',
        }),
      )
      .mockRejectedValueOnce(
        new ApiError({
          status: 429,
          code: 'RATE_LIMITED',
          title: 'Too many requests',
          detail: 'Rate limited',
          retryAfterSeconds: 30,
        }),
      );

    const { container } = renderWithProviders(<LoginPage />);
    const user = userEvent.setup();

    const emailInput = screen.getByLabelText(/email address/i);
    const pwdInput = screen.getByLabelText(/^password/i);
    expect(pwdInput).toHaveAttribute('type', 'password');

    await user.click(screen.getByRole('button', { name: /show password/i }));
    expect(pwdInput).toHaveAttribute('type', 'text');

    await user.type(emailInput, 'owner@al-noor.pk');
    await user.type(pwdInput, 'valid-passphrase-12345');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/invalid email address or password/i)).toBeInTheDocument();
    expect(loginSpy).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText(/wait 30 seconds/i)).toBeInTheDocument();

    const a11y = await axe.run(container);
    expect(a11y.violations).toEqual([]);
  });

  it('validates registration passphrase policy, sends only { email, password }, and displays enumeration-safe acknowledgement', async () => {
    vi.spyOn(apiClient, 'getMe').mockRejectedValue(
      new ApiError({ status: 401, code: 'AUTHENTICATION_REQUIRED', title: '401', detail: '401' }),
    );
    const regSpy = vi.spyOn(apiClient, 'register').mockResolvedValue({
      data: { accepted: true },
      status: 200,
      requestId: 'req-reg',
      idempotencyReplayed: false,
    });

    renderWithProviders(<RegisterPage />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email address/i), 'new-owner@al-noor.pk');
    await user.type(screen.getByLabelText(/^passphrase/i), 'short');
    await user.type(screen.getByLabelText(/confirm passphrase/i), 'short');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText(/15 to 256 characters/i)).toBeInTheDocument();
    expect(regSpy).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText(/^passphrase/i));
    await user.clear(screen.getByLabelText(/confirm passphrase/i));
    await user.type(screen.getByLabelText(/^passphrase/i), 'Karachi-Ledger-Safe-2026!');
    await user.type(screen.getByLabelText(/confirm passphrase/i), 'Karachi-Ledger-Safe-2026!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText(/check your email to verify/i)).toBeInTheDocument();
    expect(regSpy).toHaveBeenCalledWith({
      email: 'new-owner@al-noor.pk',
      password: 'Karachi-Ledger-Safe-2026!',
    });
  });

  it('handles forgot-password, reset-password, and email verification/resend flows', async () => {
    vi.spyOn(apiClient, 'getMe').mockRejectedValue(
      new ApiError({ status: 401, code: 'AUTHENTICATION_REQUIRED', title: '401', detail: '401' }),
    );
    vi.spyOn(apiClient, 'requestRecovery').mockResolvedValue({
      data: { accepted: true },
      status: 200,
      requestId: null,
      idempotencyReplayed: false,
    });
    vi.spyOn(apiClient, 'resetPassword').mockRejectedValueOnce(
      new ApiError({ status: 401, code: 'AUTHENTICATION_REQUIRED', title: '401', detail: 'bad' }),
    );
    vi.spyOn(apiClient, 'verifyEmail').mockResolvedValue({
      data: { accepted: true },
      status: 200,
      requestId: null,
      idempotencyReplayed: false,
    });

    const user = userEvent.setup();

    const forgot = renderWithProviders(<ForgotPasswordPage />);
    await user.type(screen.getByLabelText(/email address/i), 'owner@al-noor.pk');
    await user.click(screen.getByRole('button', { name: /send recovery instructions/i }));
    expect(await screen.findByText(/recovery request received/i)).toBeInTheDocument();
    forgot.unmount();

    const validProof = 'A'.repeat(43);
    const reset = renderWithProviders(<ResetPasswordPage />);
    await user.type(screen.getByLabelText(/recovery proof/i), validProof);
    await user.type(screen.getByLabelText(/^new passphrase/i), 'Lahore-Khata-Passphrase-99!');
    await user.type(
      screen.getByLabelText(/confirm new passphrase/i),
      'Lahore-Khata-Passphrase-99!',
    );
    await user.click(screen.getByRole('button', { name: /reset passphrase/i }));
    expect(await screen.findByText(/invalid, expired, or already used/i)).toBeInTheDocument();
    reset.unmount();

    renderWithProviders(<VerifyEmailPage />);
    await user.type(screen.getByLabelText(/verification proof/i), validProof);
    await user.click(screen.getByRole('button', { name: /verify email/i }));
    expect(await screen.findByText(/email verified/i)).toBeInTheDocument();
  });
});

describe('Business onboarding, selection, account, sidebar RBAC, states, theme & Urdu RTL', () => {
  it('reuses the exact same Idempotency-Key across unknown network retry on /business/new', async () => {
    vi.spyOn(apiClient, 'getMe').mockResolvedValue({
      data: MOCK_USER,
      status: 200,
      requestId: null,
      idempotencyReplayed: false,
    });
    const keysUsed: string[] = [];
    vi.spyOn(apiClient, 'createTenant')
      .mockImplementationOnce(async (_payload, key) => {
        keysUsed.push(key);
        throw new ApiError({
          status: 0,
          code: 'NETWORK_ERROR',
          title: 'Network error',
          detail: 'Dropped',
          isNetworkError: true,
        });
      })
      .mockImplementationOnce(async (payload, key) => {
        keysUsed.push(key);
        return {
          data: {
            data: {
              id: TENANT_A,
              slug: payload.slug,
              name: payload.name,
              status: 'ACTIVE',
              currency: 'PKR',
              timezone: payload.timezone ?? 'Asia/Karachi',
              version: 1,
              onboardingStatus: 'COMPLETE',
              createdAt: '2026-12-19T00:00:00Z',
              archivedAt: null,
            },
            meta: { requestId: 'req-biz' },
          },
          status: 201,
          requestId: 'req-biz',
          idempotencyReplayed: false,
        };
      });

    renderWithProviders(<BusinessOnboardingPage />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/business name/i), 'Al-Noor Hardware');
    expect(screen.getByLabelText(/business slug/i)).toHaveValue('al-noor-hardware');
    expect(screen.getByLabelText(/functional book currency/i)).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /create business/i }));
    expect(await screen.findByText(/network connection dropped/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /safely retry submission/i }));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith(`/b/${TENANT_A}`));
    expect(keysUsed).toHaveLength(2);
    expect(keysUsed[0]).toBe(keysUsed[1]);
  });

  it('displays selectable and suspended businesses on /business/select and blocks suspended navigation', async () => {
    vi.spyOn(apiClient, 'getMe').mockResolvedValue({
      data: MOCK_USER,
      status: 200,
      requestId: null,
      idempotencyReplayed: false,
    });
    vi.spyOn(apiClient, 'getMemberships').mockResolvedValue({
      data: {
        data: [
          {
            tenantId: TENANT_A,
            slug: 'active-shop',
            name: 'Active Shop',
            businessStatus: 'ACTIVE',
            membershipId: '55555555-5555-4555-8555-555555555555',
            membershipStatus: 'ACTIVE',
            membershipVersion: 1,
            roles: ['Business Owner'],
            selectable: true,
            availableActions: ['switch'],
          },
          {
            tenantId: TENANT_B,
            slug: 'suspended-shop',
            name: 'Suspended Shop',
            businessStatus: 'SUSPENDED',
            membershipId: '66666666-6666-4666-8666-666666666666',
            membershipStatus: 'ACTIVE',
            membershipVersion: 1,
            roles: ['Staff'],
            selectable: false,
            availableActions: [],
          },
        ],
        meta: { requestId: 'req-m' },
      },
      status: 200,
      requestId: 'req-m',
      idempotencyReplayed: false,
    });

    renderWithProviders(<BusinessSelectPage />);
    expect(await screen.findByText('Active Shop')).toBeInTheDocument();
    expect(screen.getByText('Suspended Shop')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open workspace/i })).toHaveAttribute(
      'href',
      `/b/${TENANT_A}`,
    );
    expect(screen.getByRole('button', { name: /open workspace/i })).toBeDisabled();
  });

  it('filters sidebar navigation strictly by live API-015 permissions and renders BusinessSwitcher', async () => {
    currentPathname = `/b/${TENANT_A}`;
    vi.spyOn(apiClient, 'getMe').mockResolvedValue({
      data: MOCK_USER,
      status: 200,
      requestId: null,
      idempotencyReplayed: false,
    });
    const staffCtx: TenantContextDto = {
      business: {
        id: TENANT_A,
        slug: 'karachi-mart',
        name: 'Karachi Mart',
        status: 'ACTIVE',
        currency: 'PKR',
        timezone: 'Asia/Karachi',
        version: 1,
        onboardingStatus: 'COMPLETE',
        createdAt: '2026-12-19T00:00:00Z',
        archivedAt: null,
      },
      membership: {
        id: '77777777-7777-4777-8777-777777777777',
        status: 'ACTIVE',
        version: 1,
        roles: [{ id: '88888888-8888-4888-8888-888888888888', name: 'Staff' }],
      },
      permissions: ['business.switch', 'business.read', 'customers.read', 'invoices.read'],
    };
    vi.spyOn(apiClient, 'getTenantContext').mockResolvedValue({
      data: { data: staffCtx, meta: { requestId: 'req-ctx' } },
      status: 200,
      requestId: 'req-ctx',
      idempotencyReplayed: false,
    });
    vi.spyOn(apiClient, 'getMemberships').mockResolvedValue({
      data: { data: [], meta: { requestId: 'req-m' } },
      status: 200,
      requestId: 'req-m',
      idempotencyReplayed: false,
    });

    renderWithProviders(
      <TenantProvider tenantId={TENANT_A}>
        <BusinessShell>
          <div>Workspace Body</div>
        </BusinessShell>
      </TenantProvider>,
    );

    expect(await screen.findByText('Workspace Body')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Customers')).toBeInTheDocument());
    expect(screen.getAllByText('Invoices').length).toBeGreaterThanOrEqual(1);
    // Staff lacks reports.read, staff.read, roles.read
    expect(screen.queryByText('Reports')).not.toBeInTheDocument();
    expect(screen.queryByText('Roles & permissions')).not.toBeInTheDocument();
  });

  it('renders /account sessions, recent-auth logout-all 403 handling, platform disabled notice, states, theme & Urdu RTL', async () => {
    vi.spyOn(apiClient, 'getMe').mockResolvedValue({
      data: MOCK_USER,
      status: 200,
      requestId: null,
      idempotencyReplayed: false,
    });
    vi.spyOn(apiClient, 'getSessions').mockResolvedValue({
      data: [
        {
          id: MOCK_USER.sessionId,
          device: 'Web browser',
          current: true,
          createdAt: '2026-12-19T05:00:00Z',
          lastActiveAt: '2026-12-19T05:05:00Z',
          expiresAt: '2026-12-26T05:00:00Z',
        },
      ],
      status: 200,
      requestId: null,
      idempotencyReplayed: false,
    });
    vi.spyOn(apiClient, 'logoutAll').mockRejectedValue(
      new ApiError({
        status: 403,
        code: 'ACTION_DENIED',
        title: 'Forbidden',
        detail: 'Recent auth',
      }),
    );

    const user = userEvent.setup();
    const acct = renderWithProviders(<AccountPage />);
    expect(await screen.findByText('Web browser')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /sign out all devices/i }));
    await user.click(await screen.findByRole('button', { name: /^confirm$/i }));
    expect(await screen.findByText(/recent sign-in required/i)).toBeInTheDocument();
    acct.unmount();

    // Platform disabled screen
    const plat = renderWithProviders(<PlatformLoginPage />);
    expect(screen.getByText(/API-006 Disabled/i)).toBeInTheDocument();
    plat.unmount();

    // Theme default Light + toggle + Urdu RTL + all 9 state components + axe check
    const rtl = renderWithProviders(
      <div>
        <h1>KhataFlow</h1>
        <ThemeToggle />
        <LanguageToggle />
        <MoneyDisplay amount="2900.00" kind="receivable" />
        <LoadingState />
        <EmptyState />
        <ErrorState requestId="req-99" />
        <PermissionDenied />
        <SessionExpired />
        <ConflictState />
        <BusinessUnavailable />
        <FeatureUnavailable />
        <ReadOnlyState />
      </div>,
      { locale: 'ur' },
    );

    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ur');
    expect(screen.getByText('PKR 2,900.00')).toHaveAttribute('dir', 'ltr');

    const toggle = screen.getByTestId('theme-toggle');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');

    const a11y = await axe.run(rtl.container);
    expect(a11y.violations).toEqual([]);
  });
});
