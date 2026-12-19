import { afterEach, it, expect, vi } from 'vitest';
import { makePlatformClient } from '@/lib/platform/client';
import { StaleSessionError } from '@/lib/api/errors';

const who = () => ({
  id: crypto.randomUUID(),
  sessionId: crypto.randomUUID(),
  permissions: ['platform.users.read'],
  csrfToken: crypto.randomUUID(),
});
const reply = (data: unknown, status = 200) => Response.json(data, { status });
afterEach(() => {
  vi.unstubAllGlobals();
});

it('uses only operator paths and does not retry an ambiguous write', async () => {
  const subject = who(),
    client = makePlatformClient(vi.fn());
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(reply(subject))
    .mockRejectedValueOnce(new TypeError('connection lost'));
  vi.stubGlobal('fetch', fetch);
  const key = crypto.randomUUID();
  await expect(
    client.write(
      'post',
      'announcements',
      { title: 'Update', body: 'News', audience: 'ALL' },
      undefined,
      key,
    ),
  ).rejects.toThrow('connection lost');
  expect(fetch).toHaveBeenCalledTimes(2);
  expect((fetch.mock.calls[1]?.[0] as URL).pathname).toBe('/api/v1/platform/announcements');
  expect(fetch.mock.calls[1]?.[1]).toMatchObject({
    cache: 'no-store',
    credentials: 'same-origin',
    headers: { 'x-csrf-token': subject.csrfToken, 'idempotency-key': key },
  });
});
it('clears the session on account replacement or permission loss', async () => {
  for (const mode of ['replace', 'permission']) {
    const end = vi.fn(),
      client = makePlatformClient(end),
      p = who();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(reply(p))
        .mockResolvedValueOnce(reply(mode === 'replace' ? who() : { ...p, permissions: [] })),
    );
    await client.me();
    await expect(client.me()).rejects.toBeInstanceOf(StaleSessionError);
    expect(end).toHaveBeenCalledOnce();
  }
});
it('discards late protected data on logout', async () => {
  const client = makePlatformClient(vi.fn());
  let finish: (value: Response) => void = () => {};
  const promise = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const late = { promise, resolve: finish };
  vi.stubGlobal('fetch', vi.fn().mockReturnValue(late.promise));
  const data = client.read('users');
  client.clear();
  late.resolve(reply({ items: [], more: false }));
  await expect(data).rejects.toBeInstanceOf(StaleSessionError);
});
it('requires a new login when Web Locks are unavailable', async () => {
  const end = vi.fn(),
    client = makePlatformClient(end);
  vi.stubGlobal('navigator', {});
  const fetch = vi.fn().mockResolvedValueOnce(reply({}, 401));
  vi.stubGlobal('fetch', fetch);
  await expect(client.me()).rejects.toBeInstanceOf(StaleSessionError);
  expect(fetch).toHaveBeenCalledOnce();
  expect(end).toHaveBeenCalledOnce();
});
it('does not try a second refresh on ambiguous network loss', async () => {
  const end = vi.fn(),
    client = makePlatformClient(end);
  vi.stubGlobal('navigator', {
    locks: {
      request: async (name: string, fn: () => Promise<unknown>) => {
        expect(name).toBe('khataflow:platform-refresh');
        return fn();
      },
    },
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(reply({}, 401))
    .mockResolvedValueOnce(reply({}, 401))
    .mockResolvedValueOnce(reply({ refreshCsrf: crypto.randomUUID() }))
    .mockRejectedValueOnce(new Error('lost'));
  vi.stubGlobal('fetch', fetch);
  await expect(client.me()).rejects.toThrow('lost');
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(end).toHaveBeenCalledOnce();
});
