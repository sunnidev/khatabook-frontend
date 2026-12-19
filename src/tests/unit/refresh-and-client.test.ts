import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '@/lib/api/client';
import { clearCsrfToken, getCsrfToken, setCsrfToken } from '@/lib/api/csrf';
import { ApiError, StaleSessionError } from '@/lib/api/errors';
import { AuthRefreshCoordinator, type AuthUserProfile } from '@/lib/api/refresh-lock';

const USER: AuthUserProfile = {
  userId: '11111111-1111-4111-8111-111111111111',
  sessionId: '22222222-2222-4222-8222-222222222222',
  client: 'web',
  emailVerified: true,
  authenticatedAt: Date.now(),
  email: 'owner@khataflow.test',
};

function createSerializedLocks() {
  let chain: Promise<unknown> = Promise.resolve();
  return {
    request<T>(_name: string, cb: () => Promise<T>): Promise<T> {
      const next = chain.then(
        () => cb(),
        () => cb(),
      );
      chain = next.catch(() => undefined);
      return next;
    },
  };
}

function createFakeChannelBus() {
  const listeners = new Set<(ev: MessageEvent<unknown>) => void>();
  return () => {
    const ch = {
      onmessage: null as ((ev: MessageEvent<unknown>) => void) | null,
      postMessage(data: unknown) {
        for (const fn of listeners) {
          if (fn !== handler) fn({ data } as MessageEvent<unknown>);
        }
      },
      close() {
        listeners.delete(handler);
      },
    };
    const handler = (ev: MessageEvent<unknown>) => ch.onmessage?.(ev);
    listeners.add(handler);
    return ch;
  };
}

afterEach(() => {
  clearCsrfToken();
});

describe('AuthRefreshCoordinator & cross-tab single-flight refresh (§19)', () => {
  it('deduplicates concurrent in-tab refreshes into a single POST /auth/refresh', async () => {
    let refreshCalls = 0;
    let meCalls = 0;
    let refreshed = false;

    const fakeFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/v1/me') {
        meCalls++;
        if (!refreshed) return new Response(null, { status: 401 });
        return Response.json(USER, { status: 200 });
      }
      if (url === '/api/v1/auth/csrf') {
        return Response.json({ csrfToken: 'csrf-fresh-1' }, { status: 200 });
      }
      if (url === '/api/v1/auth/refresh') {
        refreshCalls++;
        await new Promise((r) => setTimeout(r, 25));
        refreshed = true;
        return Response.json(
          { sessionId: USER.sessionId, csrfToken: 'csrf-rotated-2' },
          { status: 200 },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as unknown as typeof fetch;

    const coord = new AuthRefreshCoordinator({
      fetchImpl: fakeFetch,
      locks: createSerializedLocks(),
      createChannel: createFakeChannelBus(),
    });

    const results = await Promise.all([coord.refresh(), coord.refresh(), coord.refresh()]);
    expect(refreshCalls).toBe(1);
    expect(meCalls).toBe(2); // 1 pre-probe (401) + 1 post-probe (200)
    expect(results.every((r) => r.ok && r.user.email === USER.email)).toBe(true);
    expect(getCsrfToken()).toBe('csrf-rotated-2');
  });

  it('coordinates two tabs via Web Lock so Tab 2 revalidates /me and skips duplicate /refresh', async () => {
    const sharedLocks = createSerializedLocks();
    const sharedBus = createFakeChannelBus();
    let refreshCalls = 0;
    let sessionRenewed = false;

    const fakeFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/v1/me') {
        if (!sessionRenewed) return new Response(null, { status: 401 });
        return Response.json(USER, { status: 200 });
      }
      if (url === '/api/v1/auth/csrf') {
        return Response.json(
          { csrfToken: sessionRenewed ? 'csrf-after-rotate' : 'csrf-before-rotate' },
          { status: 200 },
        );
      }
      if (url === '/api/v1/auth/refresh') {
        refreshCalls++;
        await new Promise((r) => setTimeout(r, 30));
        sessionRenewed = true;
        return Response.json(
          { sessionId: USER.sessionId, csrfToken: 'csrf-after-rotate' },
          { status: 200 },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as unknown as typeof fetch;

    const tab1 = new AuthRefreshCoordinator({
      fetchImpl: fakeFetch,
      locks: sharedLocks,
      createChannel: sharedBus,
    });
    const tab2 = new AuthRefreshCoordinator({
      fetchImpl: fakeFetch,
      locks: sharedLocks,
      createChannel: sharedBus,
    });

    const [r1, r2] = await Promise.all([tab1.refresh(), tab2.refresh()]);
    expect(refreshCalls).toBe(1);
    expect(r1).toMatchObject({ ok: true, reusedSiblingRefresh: false });
    expect(r2).toMatchObject({ ok: true, reusedSiblingRefresh: true });
    expect(getCsrfToken()).toBe('csrf-after-rotate');
  });

  it('never retries on lost/ambiguous refresh response and aborts if logout occurs mid-refresh', async () => {
    let refreshCalls = 0;
    const lostFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/v1/me') return new Response(null, { status: 401 });
      if (url === '/api/v1/auth/csrf') return Response.json({ csrfToken: 'c1' }, { status: 200 });
      if (url === '/api/v1/auth/refresh') {
        refreshCalls++;
        throw new TypeError('Failed to fetch');
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as unknown as typeof fetch;

    const coord = new AuthRefreshCoordinator({
      fetchImpl: lostFetch,
      locks: createSerializedLocks(),
      createChannel: () => null,
    });

    const lostOutcome = await coord.refresh();
    expect(refreshCalls).toBe(1);
    expect(lostOutcome).toEqual({ ok: false, reason: 'AMBIGUOUS_FAILURE' });

    // Logout during in-flight refresh
    const slowFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/v1/me') return new Response(null, { status: 401 });
      if (url === '/api/v1/auth/csrf') return Response.json({ csrfToken: 'c1' }, { status: 200 });
      if (url === '/api/v1/auth/refresh') {
        await new Promise((r) => setTimeout(r, 30));
        return Response.json({ sessionId: USER.sessionId, csrfToken: 'c2' }, { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as unknown as typeof fetch;

    const coord2 = new AuthRefreshCoordinator({
      fetchImpl: slowFetch,
      locks: createSerializedLocks(),
      createChannel: () => null,
    });
    const pending = coord2.refresh();
    coord2.bumpEpoch(); // simulates concurrent logout
    const outcomeAfterLogout = await pending;
    expect(outcomeAfterLogout).toEqual({ ok: false, reason: 'LOGGED_OUT' });
  });

  it('uses safe reauthentication fallback when Web Locks API is unavailable', async () => {
    let refreshCalls = 0;
    const fakeFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/v1/me') return new Response(null, { status: 401 });
      if (url === '/api/v1/auth/refresh') {
        refreshCalls++;
        return new Response(null, { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as unknown as typeof fetch;

    const coord = new AuthRefreshCoordinator({
      fetchImpl: fakeFetch,
      locks: null,
      createChannel: () => null,
    });

    const outcome = await coord.refresh();
    expect(refreshCalls).toBe(0);
    expect(outcome).toEqual({ ok: false, reason: 'LOCKS_UNAVAILABLE_REAUTH_REQUIRED' });
  });

  it('propagates SESSION_ENDED over BroadcastChannel and clears CSRF', () => {
    const sharedBus = createFakeChannelBus();
    const tab1 = new AuthRefreshCoordinator({ createChannel: sharedBus });
    const tab2 = new AuthRefreshCoordinator({ createChannel: sharedBus });
    const received: string[] = [];

    const stop = tab2.startListening((ev) => received.push(ev.type));
    setCsrfToken('secret-csrf');
    const prevEpoch = tab2.currentEpoch;
    tab1.broadcast({ type: 'SESSION_ENDED', reason: 'LOGOUT', at: Date.now() });

    expect(received).toEqual(['SESSION_ENDED']);
    expect(tab2.currentEpoch).toBe(prevEpoch + 1);
    expect(getCsrfToken()).toBeNull();
    stop();
  });
});

describe('Centralized API client transport, headers, late-response guard & API-046', () => {
  it('omits Content-Type on empty-body DELETE, attaches CSRF, and never sends Bearer or X-KF-Client', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fakeFetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      calls.push({ url: String(input), init });
      if (String(input) === '/api/v1/auth/csrf') {
        return Response.json({ csrfToken: 'csrf-tok' }, { status: 200 });
      }
      return Response.json({ accepted: true }, { status: 200 });
    }) as unknown as typeof fetch;

    const coord = new AuthRefreshCoordinator({
      fetchImpl: fakeFetch,
      locks: createSerializedLocks(),
      createChannel: () => null,
    });
    const client = createApiClient({ fetchImpl: fakeFetch, coordinator: coord });

    await client.revokeSession('33333333-3333-4333-8333-333333333333', false);
    const delCall = calls.find((c) => c.init.method === 'DELETE');
    expect(delCall).toBeDefined();
    const headers = delCall?.init.headers as Record<string, string>;
    expect(delCall?.init.credentials).toBe('include');
    expect(headers['x-csrf-token']).toBe('csrf-tok');
    expect(headers['content-type']).toBeUndefined();
    expect(headers['authorization']).toBeUndefined();
    expect(headers['x-kf-client']).toBeUndefined();
  });

  it('discards late responses after session epoch changes (StaleSessionError) and maps API-046 404 safely', async () => {
    const fakeFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/operations/')) {
        return Response.json(
          {
            type: 'urn:khataflow:not-found',
            code: 'RESOURCE_UNAVAILABLE',
            title: 'Not found',
            status: 404,
            detail: 'Not found',
            instance: 'urn:uuid:1',
            requestId: 'req-1',
          },
          { status: 404, headers: { 'content-type': 'application/problem+json' } },
        );
      }
      await new Promise((r) => setTimeout(r, 25));
      return Response.json(USER, { status: 200 });
    }) as unknown as typeof fetch;

    const coord = new AuthRefreshCoordinator({
      fetchImpl: fakeFetch,
      locks: createSerializedLocks(),
      createChannel: () => null,
    });
    const client = createApiClient({ fetchImpl: fakeFetch, coordinator: coord });

    const pending = client.getMe();
    coord.bumpEpoch();
    await expect(pending).rejects.toBeInstanceOf(StaleSessionError);

    const outcome = await client.lookupOperationOutcome(
      '11111111-1111-4111-8111-111111111111',
      'invoice.issue',
      'key-12345678',
    );
    expect(outcome).toEqual({
      status: 'NOT_COMMITTED_OR_UNKNOWN',
      operation: 'invoice.issue',
      key: 'key-12345678',
    });

    // Ensure 401 on login does NOT call refresh
    const loginFetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/v1/auth/csrf') return Response.json({ csrfToken: 'c' });
      return Response.json(
        {
          type: 'urn:khataflow:authentication',
          code: 'AUTHENTICATION_REQUIRED',
          title: 'Unauthorized',
          status: 401,
          detail: 'Authentication is required.',
          instance: 'urn:uuid:2',
          requestId: 'req-2',
        },
        { status: 401, headers: { 'content-type': 'application/problem+json' } },
      );
    });

    const c2 = createApiClient({ fetchImpl: loginFetchSpy as unknown as typeof fetch });
    await expect(c2.login({ email: 'a@b.test', password: 'wrong' })).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(loginFetchSpy.mock.calls.some((c) => String(c[0]).includes('/refresh'))).toBe(false);
  });
});
