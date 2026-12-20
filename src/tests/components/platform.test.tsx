import * as React from 'react';
import { screen, render, fireEvent, waitFor, within, act } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ThemeProvider } from 'next-themes';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ApiError } from '@/lib/api/errors';
import { PlatformProvider, usePlatform } from '@/lib/platform/provider';
import { OperatorLogin, OperatorAccount } from '@/components/platform/account';
import { Businesses, Business, People, Roles } from '@/components/platform/directory';
import { Settings, Announcements, Audit } from '@/components/platform/operations';
import { Overview, Health } from '@/components/platform/overview';
import { ConsoleLayout } from '@/components/platform/shell';
import messages from '../../../messages/en.json';

function deferred() {
  let resolve!: () => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<void>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}
const api = { login: vi.fn(), read: vi.fn(), write: vi.fn(), me: vi.fn(), clear: vi.fn() };
let path = '/platform';
const router = { replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => path,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/platform/client', () => ({ makePlatformClient: () => api }));
const t = messages.operator;
const time = new Date().toISOString();
const reason = 'Owner requested review';
const id = crypto.randomUUID();
const user = {
  id,
  email: 'agent@example.test',
  sessionId: crypto.randomUUID(),
  authenticatedAt: time,
  roles: ['Observer'],
  permissions: ['platform.analytics.read'],
};
const empty = { items: [], more: false };
let responses: Record<string, unknown>;
function mount(node: React.ReactNode, grants: string[] = ['analytics.read'], extra: object = {}) {
  api.me.mockResolvedValue({ ...user, permissions: grants.map((x) => 'platform.' + x), ...extra });
  return render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
        <TooltipProvider>
          <PlatformProvider>{node}</PlatformProvider>
        </TooltipProvider>
      </ThemeProvider>
    </NextIntlClientProvider>,
  );
}
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const confirm = () => {
  change(t.reason, reason);
  click(t.confirm);
};
const err = (status: number) =>
  new ApiError({ status, title: 'Failure', detail: '', code: 'failure' });
beforeEach(() => {
  path = '/platform';
  vi.resetAllMocks();
  responses = { settings: { pageSize: 25, months: 6, version: 7 } };
  api.read.mockImplementation(async (route: string) => responses[route] ?? empty);
  api.write.mockResolvedValue({ ok: true });
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('requires a six-digit factor and handles invalid and rate limited login before accepting a fresh session', async () => {
  path = '/platform/login';
  api.login.mockRejectedValueOnce(err(401)).mockRejectedValueOnce(err(429)).mockResolvedValue(user);
  mount(<OperatorLogin />);
  change(t.email, user.email);
  change(t.password, crypto.randomUUID());
  change(t.otp, '1');
  click(t.login);
  expect(api.login).not.toHaveBeenCalled();
  change(t.otp, String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1000000).padStart(6, '0'));
  click(t.login);
  await screen.findByText(t.invalid);
  click(t.login);
  await screen.findByText(t.slow);
  click(t.login);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/platform'));
});
it('filters sidebar entries and keeps protected content unmounted on direct entry', async () => {
  path = '/platform/users';
  mount(
    <ConsoleLayout>
      <People />
    </ConsoleLayout>,
  );
  expect((await screen.findByRole('alert')).textContent).toContain(t.denied);
  expect(screen.queryByRole('link', { name: t.users })).toBeNull();
  expect(screen.getByRole('link', { name: t.analytics }).getAttribute('href')).toBe(
    '/platform/analytics',
  );
  expect(api.read).not.toHaveBeenCalled();
  click(t.collapse);
  click(t.expand);
});
it('restores a session-scoped cache and evicts it on operator sign out', async () => {
  let cache: QueryClient | undefined;
  function Probe() {
    cache = useQueryClient();
    const { end } = usePlatform();
    return (
      <>
        <Businesses />
        <button onClick={end}>End session</button>
      </>
    );
  }
  mount(<Probe />, ['tenants.read']);
  await screen.findByText(t.none);
  expect(cache?.getQueriesData({ queryKey: ['platform', user.sessionId, 'tenants'] }).length).toBe(
    1,
  );
  click('End session');
  expect(cache?.getQueryCache().getAll().length).toBe(0);
  expect(api.clear).toHaveBeenCalledTimes(1);
  expect(router.replace).toHaveBeenCalledWith('/platform/login');
});
it('combines literal search, lifecycle filter and ordering in the business directory', async () => {
  responses.tenants = {
    items: [
      { id, name: 'Stationery', slug: 'shop', createdAt: time, status: 'ACTIVE', currency: 'PKR' },
    ],
    more: true,
  };
  mount(<Businesses />, ['tenants.read']);
  await screen.findByRole('link', { name: 'Stationery' });
  change(t.search, '  books & paper  ');
  change(t.status, 'SUSPENDED');
  change(t.sort, 'name');
  click(t.filter);
  const target = new URL(router.replace.mock.calls[0]![0] as string, 'https://example.test');
  expect(target.pathname).toBe('/platform/businesses');
  expect(Object.fromEntries(target.searchParams)).toMatchObject({
    q: 'books & paper',
    status: 'SUSPENDED',
    sort: 'name',
  });
});
it.each([
  ['ACTIVE', 'SUSPENDED', t.suspend],
  ['SUSPENDED', 'ACTIVE', t.restore],
])(
  'confirms %s transition with reason, expected state and a single key',
  async (expected, status, label) => {
    responses['tenants/{id}'] = {
      id,
      name: 'Paper shop',
      slug: 'paper',
      status: expected,
      members: [],
      history: [],
      createdAt: time,
    };
    const pending = deferred();
    api.write.mockReturnValueOnce(pending.promise);
    mount(<Business id={id} />, ['tenants.manage']);
    fireEvent.click(await screen.findByRole('button', { name: label }));
    click(t.confirm);
    expect(api.write).not.toHaveBeenCalled();
    change(t.reason, reason);
    const form = button(t.confirm).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(api.write).toHaveBeenCalledTimes(1);
    expect(api.write).toHaveBeenCalledWith(
      'post',
      'tenants/{id}/transitions',
      { expected, status, reason },
      id,
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
    await act(async () => pending.resolve());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  },
);
it.each([true, false])(
  'applies versioned account state changes for disabled=%s but hides self edits',
  async (disabled) => {
    const person = {
      id,
      email: user.email,
      roles: [],
      verified: true,
      disabled,
      version: 4,
      createdAt: time,
    };
    responses.users = {
      ...empty,
      items: [person, { ...person, id: 'other', email: 'other@example.test' }],
    };
    mount(<People />, ['users.manage']);
    fireEvent.click(await screen.findByRole('button', { name: user.email }));
    expect(screen.queryByRole('button', { name: disabled ? t.enable : t.disable })).toBeNull();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    click('other@example.test');
    click(disabled ? t.enable : t.disable);
    confirm();
    await waitFor(() =>
      expect(api.write).toHaveBeenCalledWith(
        'patch',
        'users/{id}',
        { disabled: !disabled, version: 4, reason },
        'other',
      ),
    );
  },
);
it('protects the bootstrap role and submits only selected subordinate grants', async () => {
  responses.roles = {
    ...empty,
    items: [
      {
        id,
        name: 'Observer',
        version: 2,
        permissions: ['platform.analytics.read'],
        immutable: false,
      },
      { id: 'root', name: 'Super Admin', immutable: true, permissions: [] },
    ],
  };
  mount(<Roles />, ['roles.manage', 'analytics.read', 'health.read']);
  await screen.findByText(t.protected);
  click(t.manage);
  fireEvent.click(screen.getByLabelText('platform.analytics.read'));
  fireEvent.click(screen.getByLabelText('platform.health.read'));
  confirm();
  await waitFor(() =>
    expect(api.write).toHaveBeenCalledWith(
      'patch',
      'roles/{id}',
      { permissions: ['platform.health.read'], version: 2, reason },
      id,
    ),
  );
});
it('shows active devices and ends the current session after explicit revocation', async () => {
  responses.sessions = [{ id: user.sessionId, current: true, createdAt: time }];
  api.write.mockResolvedValueOnce({ current: true });
  mount(<OperatorAccount close={vi.fn()} />);
  await screen.findByText(t.current);
  click(t.revoke);
  click(t.confirm);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/platform/login'));
  expect(api.write).toHaveBeenCalledWith('delete', 'sessions/{id}', undefined, user.sessionId);
});

it('offers only allowed settings and blocks a second write after a stale revision', async () => {
  api.write.mockRejectedValueOnce(err(409));
  mount(<Settings />, ['settings.manage']);
  const rows = await screen.findByLabelText(t.pageSize);
  expect(
    within(rows)
      .getAllByRole('option')
      .map((o) => o.textContent),
  ).toEqual(['10', '25', '50']);
  change(t.months, '12');
  click(t.review);
  confirm();
  await screen.findByText(t.conflict);
  expect(button(t.confirm).hasAttribute('disabled')).toBe(true);
  expect(api.write).toHaveBeenCalledWith('patch', 'settings', {
    version: 7,
    months: 12,
    pageSize: 25,
    reason,
  });
});
it('requires successful step-up before a settings change and reports invalid fields', async () => {
  api.write
    .mockRejectedValueOnce(err(401))
    .mockResolvedValueOnce({ ok: true })
    .mockRejectedValueOnce(err(400));
  mount(<Settings />, ['settings.manage'], {
    authenticatedAt: new Date(Date.now() - 360000).toISOString(),
  });
  await screen.findByText(t.review);
  click(t.review);
  change(t.password, crypto.randomUUID());
  change(t.otp, String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1000000).padStart(6, '0'));
  confirm();
  await screen.findByText(t.invalid);
  expect(api.write.mock.calls.map((c) => c[1])).toEqual(['sessions/step-up']);
  click(t.confirm);
  await screen.findByText(t.bad);
  expect(api.write.mock.calls.map((c) => c[1])).toEqual([
    'sessions/step-up',
    'sessions/step-up',
    'settings',
  ]);
});
it('distinguishes own draft, published and eligible second-person approval', async () => {
  const notice = { title: 'Notice', audience: 'ALL', body: 'Maintenance', authorId: 'other' };
  responses.announcements = {
    ...empty,
    items: [
      { ...notice, id: 'a', authorId: id },
      { ...notice, id: 'b', publishedAt: time },
      { ...notice, id: 'c' },
    ],
  };
  mount(<Announcements />, ['announcements.approve']);
  await screen.findByText(t.second);
  expect(within(screen.getAllByRole('article')[1]!).getByText(t.published)).toBeTruthy();
  click(t.publish);
  await screen.findByText(t.delivery);
  click(t.confirm);
  await waitFor(() =>
    expect(api.write).toHaveBeenCalledWith(
      'post',
      'announcements/{id}/publish',
      {},
      'c',
      expect.any(String),
    ),
  );
});
it('keeps a draft local through preview and submits a unique intent only on confirmation', async () => {
  mount(<Announcements />, ['announcements.create']);
  await screen.findByText(t.none);
  change(t.title, 'New notice');
  change(t.body, 'Scheduled work');
  change(t.audience, 'OWNERS');
  click(t.preview);
  expect(api.write).not.toHaveBeenCalled();
  click(t.confirm);
  await waitFor(() =>
    expect(api.write).toHaveBeenCalledWith(
      'post',
      'announcements',
      { title: 'New notice', body: 'Scheduled work', audience: 'OWNERS' },
      undefined,
      expect.any(String),
    ),
  );
});
it('recovers from an unavailable health query and distinguishes missing telemetry from ready', async () => {
  const pending = deferred();
  api.read.mockReturnValueOnce(pending.promise).mockResolvedValue({
    checkedAt: time,
    signals: [
      { service: 'API', status: 'ready' },
      { service: 'backup', status: 'unavailable' },
    ],
  });
  mount(<Health />);
  await screen.findByRole('button', { name: t.refresh });
  expect(screen.getByRole('status').textContent).toContain(t.loading);
  // Loading can render before the query subscribes to the deferred request.
  await waitFor(() => expect(api.read).toHaveBeenCalled());
  pending.reject(err(503));
  await screen.findByRole('alert');
  click(t.retry);
  await screen.findByText(t.unavailable);
  await screen.findByText(t.ready);
});
it('requests authorized dashboard aggregates and omits restricted panels', async () => {
  responses.dashboard = {
    businesses: 8,
    active: 6,
    suspended: 1,
    archived: 1,
    users: 21,
    operators: 4,
    activeOperators: 3,
  };
  responses.analytics = [{ month: '2026-12', businesses: 8, users: 21 }];
  mount(<Overview />);
  await screen.findByText(t.registered);
  expect(screen.getByRole('table').textContent).toContain('2026-12');
  expect(api.read.mock.calls.map((c) => c[0]).sort()).toEqual(['analytics', 'dashboard']);
});
it('uses the audit outcome and action filter together and renders the empty result', async () => {
  mount(<Audit />, ['audit.read']);
  await screen.findByText(t.none);
  change(t.action, 'STEP_UP');
  change(t.outcome, 'DENIED');
  click(t.filter);
  await waitFor(() =>
    expect(api.read).toHaveBeenCalledWith(
      'audit',
      expect.objectContaining({ page: 1, action: 'STEP_UP', outcome: 'DENIED' }),
    ),
  );
});
