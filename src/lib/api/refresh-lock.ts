/**
 * Cross-tab single-flight authentication refresh & identity-transition coordinator (§19).
 *
 * Why this is security-critical:
 *  - Fastify enforces single-use rotating refresh tokens (__Secure-kf-refresh on /api/v1/auth)
 *    with zero reuse grace. Confirmed reuse immediately revokes the entire session family.
 *
 * Guarantees:
 *  1. In-tab single-flight: simultaneous 401s inside one tab await one shared promise.
 *  2. Origin-wide mutual exclusion: acquires Web Lock `khataflow:auth-refresh` before calling
 *     POST /api/v1/auth/refresh.
 *  3. Authoritative lock-held revalidation: after acquiring the lock, calls GET /api/v1/me
 *     BEFORE calling /auth/refresh. If another tab already rotated the session, this tab
 *     syncs its in-memory CSRF token via GET /api/v1/auth/csrf and reuses the renewed session
 *     without ever calling /auth/refresh twice.
 *  4. Logout/identity coordination: logout, logout-all, change-password, and login bump
 *     sessionEpoch and serialize on the same lock so an in-flight refresh can never resurrect
 *     a signed-out session.
 *  5. BroadcastChannel notifications inform sibling tabs to revalidate or clear caches —
 *     messages are strictly advisory hints, never proof of authentication.
 *  6. No blind retry on ambiguous/lost refresh responses.
 *  7. Safe fallback when Web Locks API is unavailable: revalidates GET /api/v1/me once;
 *     if still 401, does NOT use an unsafe localStorage lease — returns LOCKS_UNAVAILABLE
 *     so the user cleanly reauthenticates without triggering token-family revocation.
 */

import { clearCsrfToken, fetchCsrfToken, setCsrfToken, type FetchLike } from './csrf';

export interface AuthUserProfile {
  readonly userId: string;
  readonly sessionId: string;
  readonly client: 'web' | 'mobile';
  readonly emailVerified: true;
  readonly authenticatedAt: number;
  readonly email: string;
}

export type AuthBroadcastEvent =
  | { readonly type: 'SESSION_REFRESHED'; readonly at: number }
  | { readonly type: 'SESSION_STARTED'; readonly at: number }
  | { readonly type: 'SESSION_ENDED'; readonly reason: 'LOGOUT' | 'REVOKED'; readonly at: number };

export type RefreshFailureReason =
  | 'UNAUTHORIZED'
  | 'LOGGED_OUT'
  | 'AMBIGUOUS_FAILURE'
  | 'LOCKS_UNAVAILABLE_REAUTH_REQUIRED'
  | 'UNAVAILABLE';

export type RefreshOutcome =
  | {
      readonly ok: true;
      readonly user: AuthUserProfile;
      readonly reusedSiblingRefresh: boolean;
    }
  | {
      readonly ok: false;
      readonly reason: RefreshFailureReason;
    };

const LOCK_NAME = 'khataflow:auth-refresh';
const CHANNEL_NAME = 'khataflow:auth';

interface WebLockManagerLike {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

interface BroadcastChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
}

export interface RefreshCoordinatorDeps {
  readonly fetchImpl?: FetchLike;
  readonly locks?: WebLockManagerLike | null;
  readonly createChannel?: () => BroadcastChannelLike | null;
}

function defaultLocks(): WebLockManagerLike | null {
  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    return navigator.locks;
  }
  return null;
}

function defaultChannel(): BroadcastChannelLike | null {
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      return new BroadcastChannel(CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return null;
}

export class AuthRefreshCoordinator {
  private readonly fetchImpl: FetchLike;
  private readonly getLocks: () => WebLockManagerLike | null;
  private readonly createChannel: () => BroadcastChannelLike | null;
  private inFlightRefresh: Promise<RefreshOutcome> | null = null;
  private epoch = 0;
  private channel: BroadcastChannelLike | null = null;
  private readonly listeners = new Set<(event: AuthBroadcastEvent) => void>();

  constructor(deps: RefreshCoordinatorDeps = {}) {
    this.fetchImpl = deps.fetchImpl ?? ((...args) => fetch(...args));
    this.getLocks = deps.locks !== undefined ? () => deps.locks ?? null : () => defaultLocks();
    this.createChannel = deps.createChannel ?? defaultChannel;
  }

  get currentEpoch(): number {
    return this.epoch;
  }

  bumpEpoch(): number {
    this.epoch += 1;
    return this.epoch;
  }

  startListening(listener: (event: AuthBroadcastEvent) => void): () => void {
    this.listeners.add(listener);
    if (!this.channel) {
      this.channel = this.createChannel();
      if (this.channel) {
        this.channel.onmessage = (ev: MessageEvent<unknown>) => {
          const msg = ev.data as Partial<AuthBroadcastEvent> | null;
          if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
          if (
            msg.type === 'SESSION_REFRESHED' ||
            msg.type === 'SESSION_STARTED' ||
            msg.type === 'SESSION_ENDED'
          ) {
            if (msg.type === 'SESSION_ENDED') {
              this.bumpEpoch();
            }
            // Clear cached in-memory CSRF so this tab re-syncs with the updated __Host-kf-state cookie
            clearCsrfToken();
            for (const fn of this.listeners) fn(msg as AuthBroadcastEvent);
          }
        };
      }
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0 && this.channel) {
        this.channel.close();
        this.channel = null;
      }
    };
  }

  broadcast(event: AuthBroadcastEvent): void {
    if (this.channel) {
      try {
        this.channel.postMessage(event);
      } catch {
        // Ignore closed channel
      }
      return;
    }
    const ch = this.createChannel();
    if (!ch) return;
    try {
      ch.postMessage(event);
    } finally {
      ch.close();
    }
  }

  /**
   * Serializes identity-changing actions (login, logout, logout-all, change-password)
   * against cross-tab refresh using the same origin lock when available.
   */
  async withAuthLock<T>(work: () => Promise<T>): Promise<T> {
    const locks = this.getLocks();
    if (!locks) return work();
    return locks.request(LOCK_NAME, work);
  }

  async probeMe(): Promise<
    | { readonly status: 'AUTHENTICATED'; readonly user: AuthUserProfile }
    | { readonly status: 'UNAUTHENTICATED' }
    | { readonly status: 'UNAVAILABLE' }
  > {
    let res: Response;
    try {
      res = await this.fetchImpl('/api/v1/me', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: { accept: 'application/json' },
      });
    } catch {
      return { status: 'UNAVAILABLE' };
    }
    if (res.status === 200) {
      const user = (await res.json()) as AuthUserProfile;
      return { status: 'AUTHENTICATED', user };
    }
    if (res.status === 401 || res.status === 403) {
      return { status: 'UNAUTHENTICATED' };
    }
    return { status: 'UNAVAILABLE' };
  }

  /**
   * Performs single-flight, origin-locked refresh with authoritative lock-held revalidation.
   */
  async refresh(): Promise<RefreshOutcome> {
    if (this.inFlightRefresh) return this.inFlightRefresh;

    const startedEpoch = this.epoch;
    this.inFlightRefresh = this.executeRefresh(startedEpoch);
    try {
      return await this.inFlightRefresh;
    } finally {
      this.inFlightRefresh = null;
    }
  }

  private async executeRefresh(startedEpoch: number): Promise<RefreshOutcome> {
    const locks = this.getLocks();

    if (!locks) {
      // Safe fallback when Web Locks API is absent (§19):
      // Revalidate GET /api/v1/me first; if still unauthenticated, do NOT risk concurrent
      // multi-tab token rotation via an unverified localStorage lease.
      const probe = await this.probeMe();
      if (this.epoch !== startedEpoch) return { ok: false, reason: 'LOGGED_OUT' };
      if (probe.status === 'AUTHENTICATED') {
        try {
          await fetchCsrfToken(this.fetchImpl);
        } catch {
          // Next mutation will re-bootstrap CSRF
        }
        return { ok: true, user: probe.user, reusedSiblingRefresh: true };
      }
      if (probe.status === 'UNAVAILABLE') {
        return { ok: false, reason: 'UNAVAILABLE' };
      }
      return { ok: false, reason: 'LOCKS_UNAVAILABLE_REAUTH_REQUIRED' };
    }

    return locks.request(LOCK_NAME, async (): Promise<RefreshOutcome> => {
      if (this.epoch !== startedEpoch) {
        return { ok: false, reason: 'LOGGED_OUT' };
      }

      // 1. Authoritative lock-held revalidation: check if a sibling tab already renewed the session
      const preProbe = await this.probeMe();
      if (this.epoch !== startedEpoch) {
        return { ok: false, reason: 'LOGGED_OUT' };
      }
      if (preProbe.status === 'AUTHENTICATED') {
        try {
          await fetchCsrfToken(this.fetchImpl);
        } catch {
          // Mutation caller will re-bootstrap CSRF if needed
        }
        return { ok: true, user: preProbe.user, reusedSiblingRefresh: true };
      }
      if (preProbe.status === 'UNAVAILABLE') {
        return { ok: false, reason: 'UNAVAILABLE' };
      }

      // 2. Sync fresh CSRF proof matching the current __Host-kf-state cookie
      let csrfToken: string;
      try {
        csrfToken = await fetchCsrfToken(this.fetchImpl);
      } catch {
        return { ok: false, reason: 'AMBIGUOUS_FAILURE' };
      }

      if (this.epoch !== startedEpoch) {
        return { ok: false, reason: 'LOGGED_OUT' };
      }

      // 3. Single attempt at POST /api/v1/auth/refresh — NEVER blindly retry on network/lost response!
      let refreshRes: Response;
      try {
        refreshRes = await this.fetchImpl('/api/v1/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: '{}',
        });
      } catch {
        // Network dropped or response lost: outcome is ambiguous; do NOT replay refresh token!
        return { ok: false, reason: 'AMBIGUOUS_FAILURE' };
      }

      if (this.epoch !== startedEpoch) {
        return { ok: false, reason: 'LOGGED_OUT' };
      }

      if (refreshRes.status === 401 || refreshRes.status === 403) {
        clearCsrfToken();
        this.broadcast({ type: 'SESSION_ENDED', reason: 'REVOKED', at: Date.now() });
        return { ok: false, reason: 'UNAUTHORIZED' };
      }

      if (!refreshRes.ok) {
        return {
          ok: false,
          reason: refreshRes.status === 503 ? 'UNAVAILABLE' : 'AMBIGUOUS_FAILURE',
        };
      }

      try {
        const body = (await refreshRes.json()) as { csrfToken?: unknown };
        if (typeof body.csrfToken === 'string') {
          setCsrfToken(body.csrfToken);
        }
      } catch {
        return { ok: false, reason: 'AMBIGUOUS_FAILURE' };
      }

      // 4. Authoritatively revalidate the renewed session via GET /api/v1/me
      const postProbe = await this.probeMe();
      if (this.epoch !== startedEpoch) {
        return { ok: false, reason: 'LOGGED_OUT' };
      }
      if (postProbe.status !== 'AUTHENTICATED') {
        clearCsrfToken();
        return {
          ok: false,
          reason: postProbe.status === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'UNAUTHORIZED',
        };
      }

      this.broadcast({ type: 'SESSION_REFRESHED', at: Date.now() });
      return { ok: true, user: postProbe.user, reusedSiblingRefresh: false };
    });
  }
}

export const authRefreshCoordinator = new AuthRefreshCoordinator();
