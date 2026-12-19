import type { paths } from '@/lib/api/schema';
import { ApiError, parseProblemResponse, StaleSessionError } from '@/lib/api/errors';
type Base = '/api/v1/platform/';
type Route = keyof paths extends infer K ? (K extends `${Base}${infer R}` ? R : never) : never;
type Op<R extends Route, M extends string> = M extends keyof paths[`${Base}${R}`]
  ? NonNullable<paths[`${Base}${R}`][M]>
  : never;
export type ReadRoute = { [R in Route]: [Op<R, 'get'>] extends [never] ? never : R }[Route];
type Output<R extends Route, M extends string> =
  Op<R, M> extends { responses: { 200: { content: { 'application/json': infer T } } } } ? T : never;
export type Result<R extends ReadRoute> = Output<R, 'get'>;
type Body<R extends Route, M extends string> =
  Op<R, M> extends { requestBody: { content: { 'application/json': infer T } } } ? T : undefined;
export type Profile = Result<'me'>;
export type Params = Record<string, string | number | undefined>;

export function makePlatformClient(onEnd: () => void) {
  let session: Profile | undefined,
    epoch = 0,
    refreshing: Promise<Profile> | undefined;
  function clear() {
    session = undefined;
    epoch++;
    refreshing = undefined;
  }
  async function send<R extends Route, M extends string>(
    method: M,
    path: R,
    params: Params = {},
    body?: unknown,
    csrf?: string,
    key?: string,
  ): Promise<Output<R, M>> {
    const generation = epoch;
    const { id, ...rest } = params;
    const url = new URL(
      '/api/v1/platform/' + path.replace('{id}', encodeURIComponent(String(id))),
      location.origin,
    );
    for (const [name, value] of Object.entries(rest))
      if (value !== undefined && value !== '') url.searchParams.set(name, String(value));
    const res = await fetch(url, {
      method: method.toUpperCase(),
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(csrf ? { 'x-csrf-token': csrf } : {}),
        ...(key ? { 'idempotency-key': key } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (epoch !== generation) throw new StaleSessionError();
    if (!res.ok) throw await parseProblemResponse(res);
    const result = (await res.json()) as Output<R, M>;
    if (epoch !== generation) throw new StaleSessionError();
    return result;
  }
  function adopt(p: Profile) {
    if (
      session &&
      (session.sessionId !== p.sessionId ||
        session.id !== p.id ||
        session.permissions.join() !== p.permissions.join())
    ) {
      clear();
      onEnd();
      throw new StaleSessionError();
    }
    session = p;
    return p;
  }
  const unauthorized = (e: unknown) => e instanceof ApiError && e.status === 401;
  async function recover() {
    if (refreshing) return refreshing;
    const generation = epoch;
    const task = async () => {
      if (!navigator.locks) throw new StaleSessionError();
      return navigator.locks.request('khataflow:platform-refresh', async () => {
        if (epoch !== generation) throw new StaleSessionError();
        try {
          return adopt(await send('get', 'me'));
        } catch (e) {
          if (!unauthorized(e)) throw e;
        }
        const { refreshCsrf } = await send('get', 'csrf');
        await send('post', 'sessions/refresh', {}, {}, refreshCsrf);
        return adopt(await send('get', 'me'));
      });
    };
    refreshing = task()
      .catch((e: unknown) => {
        if (epoch === generation) {
          clear();
          onEnd();
        }
        throw e;
      })
      .finally(() => {
        if (epoch === generation) refreshing = undefined;
      });
    return refreshing;
  }
  async function me() {
    try {
      return adopt(await send('get', 'me'));
    } catch (e) {
      if (!unauthorized(e)) throw e;
      return recover();
    }
  }
  return {
    clear,
    me,
    async login(body: Body<'sessions', 'post'>) {
      clear();
      const proof = await send('get', 'csrf');
      await send('post', 'sessions', {}, body, proof.csrfToken);
      return adopt(await send('get', 'me'));
    },
    async read<R extends ReadRoute>(path: R, params: Params = {}): Promise<Result<R>> {
      try {
        return await send('get', path, params);
      } catch (e) {
        if (e instanceof ApiError && e.status === 403) {
          clear();
          onEnd();
        }
        if (!unauthorized(e)) throw e;
        await recover();
        return send('get', path, params);
      }
    },
    async write<R extends Route, M extends 'patch' | 'post' | 'delete'>(
      method: M,
      path: R,
      body: Body<R, M>,
      id?: string,
      key?: string,
    ) {
      const profile = await me();
      try {
        return await send(method, path, { id }, body, profile.csrfToken, key);
      } catch (e) {
        if (unauthorized(e) && path !== 'sessions/step-up') {
          clear();
          onEnd();
        }
        if (e instanceof ApiError && e.status === 403) await me();
        throw e;
      }
    },
  };
}
