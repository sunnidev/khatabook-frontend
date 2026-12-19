/**
 * In-memory CSRF token store for the web browser profile (§18).
 *
 * Security invariants:
 *  - Never persists CSRF tokens to localStorage, sessionStorage, or readable cookies.
 *  - Backend pairs the returned JSON csrfToken with the HttpOnly __Host-kf-state cookie.
 *  - GET /api/v1/auth/csrf computes csrfToken from the existing __Host-kf-state binding
 *    (or sets a short-lived pre-auth binding if none exists).
 */

import { createNetworkError, parseProblemResponse } from './errors';

export type FetchLike = typeof fetch;

let inMemoryCsrfToken: string | null = null;
let inFlightCsrfFetch: Promise<string> | null = null;

export function getCsrfToken(): string | null {
  return inMemoryCsrfToken;
}

export function setCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token && token.length > 0 ? token : null;
}

export function clearCsrfToken(): void {
  inMemoryCsrfToken = null;
}

export async function fetchCsrfToken(fetchImpl: FetchLike = fetch): Promise<string> {
  if (inFlightCsrfFetch) return inFlightCsrfFetch;

  inFlightCsrfFetch = (async () => {
    let res: Response;
    try {
      res = await fetchImpl('/api/v1/auth/csrf', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          accept: 'application/json',
        },
      });
    } catch (err) {
      throw createNetworkError(err);
    }

    if (!res.ok) {
      throw await parseProblemResponse(res);
    }

    const data = (await res.json()) as { csrfToken?: unknown };
    if (typeof data.csrfToken !== 'string' || data.csrfToken.length === 0) {
      throw createNetworkError(new Error('Invalid CSRF bootstrap payload'));
    }
    inMemoryCsrfToken = data.csrfToken;
    return data.csrfToken;
  })();

  try {
    return await inFlightCsrfFetch;
  } finally {
    inFlightCsrfFetch = null;
  }
}

export async function ensureCsrfToken(fetchImpl: FetchLike = fetch): Promise<string> {
  if (inMemoryCsrfToken) return inMemoryCsrfToken;
  return fetchCsrfToken(fetchImpl);
}
