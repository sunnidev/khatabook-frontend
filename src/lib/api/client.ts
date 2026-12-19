/**
 * Centralized typed API client backed by the OpenAPI 3.1.0 generated contract (§14–19, §29).
 *
 * Security & transport invariants:
 *  - Same-origin /api/v1 requests only; credentials: 'include' always.
 *  - Never attaches Authorization Bearer or X-KF-Client: mobile headers.
 *  - Sets Content-Type: application/json ONLY when a JSON body is actually present.
 *  - Attaches in-memory X-CSRF-Token on all non-GET mutations.
 *  - Coordinates 401 session recovery through authRefreshCoordinator (Web Locks + single-flight)
 *    without blindly retrying credentials, refresh, or ambiguous non-idempotent writes.
 *  - Discards late responses from an earlier session epoch (StaleSessionError).
 */

import type { paths } from './schema';
import {
  clearCsrfToken,
  ensureCsrfToken,
  fetchCsrfToken,
  setCsrfToken,
  type FetchLike,
} from './csrf';
import { ApiError, StaleSessionError, createNetworkError, parseProblemResponse } from './errors';
import type { OperationLookupResult } from './idempotency';
import {
  authRefreshCoordinator,
  type AuthRefreshCoordinator,
  type AuthUserProfile,
} from './refresh-lock';

type JsonResponse<T> = T extends { content: { 'application/json': infer R } } ? R : never;

export type ApiIdentity = JsonResponse<paths['/api/v1']['get']['responses'][200]>;
export type MeProfile = JsonResponse<paths['/api/v1/me']['get']['responses'][200]>;
export type SessionRecord = JsonResponse<
  paths['/api/v1/me/sessions']['get']['responses'][200]
>[number];
export type MembershipsEnvelope = JsonResponse<
  paths['/api/v1/me/memberships']['get']['responses'][200]
>;
export type MembershipSummary = MembershipsEnvelope['data'][number];
export type CreateTenantRequest = NonNullable<
  paths['/api/v1/tenants']['post']['requestBody']
>['content']['application/json'];
export type BusinessEnvelope = JsonResponse<paths['/api/v1/tenants']['post']['responses'][201]>;
export type BusinessDto = BusinessEnvelope['data'];
export type TenantContextEnvelope = JsonResponse<
  paths['/api/v1/tenants/{tenantId}/context']['get']['responses'][200]
>;
export type TenantContextDto = TenantContextEnvelope['data'];
export type DashboardEnvelope = JsonResponse<
  paths['/api/v1/tenants/{tenantId}/dashboard']['get']['responses'][200]
>;
export type DashboardDto = DashboardEnvelope['data'];
export type AcceptInvitationEnvelope = JsonResponse<
  paths['/api/v1/me/invitations/accept']['post']['responses'][200]
>;
export type AcceptInvitationDto = AcceptInvitationEnvelope['data'];
export type OperationOutcomeEnvelope = JsonResponse<
  paths['/api/v1/tenants/{tenantId}/operations/{operation}/{key}']['get']['responses'][200]
>;

export interface ApiResponse<T> {
  readonly data: T;
  readonly status: number;
  readonly requestId: string | null;
  readonly idempotencyReplayed: boolean;
}

export interface RequestOptions {
  readonly method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  readonly body?: unknown;
  readonly signal?: AbortSignal;
  readonly idempotencyKey?: string;
  /** Whether a 401 should attempt coordinated single-flight refresh & single replay. */
  readonly allowRefreshRetry?: boolean;
  /** Whether a 403 CSRF mismatch on a public/safe idempotent call may re-fetch CSRF once. */
  readonly allowCsrfSyncOnce?: boolean;
  /** Skip session-epoch late-response checking (for unauthenticated public endpoints). */
  readonly skipEpochCheck?: boolean;
}

export interface ApiClientDeps {
  readonly fetchImpl?: FetchLike;
  readonly coordinator?: AuthRefreshCoordinator;
}

export function createApiClient(deps: ApiClientDeps = {}) {
  const fetchImpl: FetchLike = deps.fetchImpl ?? ((...args) => fetch(...args));
  const coordinator = deps.coordinator ?? authRefreshCoordinator;

  async function request<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    const method = options.method ?? 'GET';
    const isMutation = method !== 'GET';
    const allowRefreshRetry = options.allowRefreshRetry ?? !isMutation;
    const startedEpoch = coordinator.currentEpoch;

    const executeOnce = async (forceCsrfRefresh = false): Promise<Response> => {
      const headers: Record<string, string> = {
        accept: 'application/json',
      };

      if (isMutation) {
        const csrf = forceCsrfRefresh
          ? await fetchCsrfToken(fetchImpl)
          : await ensureCsrfToken(fetchImpl);
        headers['x-csrf-token'] = csrf;
      }

      if (options.idempotencyKey) {
        headers['idempotency-key'] = options.idempotencyKey;
      }

      const init: RequestInit = {
        method,
        credentials: 'include',
        cache: 'no-store',
        headers,
        signal: options.signal,
      };

      // Strictly set Content-Type: application/json ONLY when a JSON body is present (§15)
      if (options.body !== undefined) {
        headers['content-type'] = 'application/json';
        init.body = JSON.stringify(options.body);
      }

      try {
        return await fetchImpl(path, init);
      } catch (err) {
        const isTimeout = err instanceof DOMException && err.name === 'TimeoutError';
        throw createNetworkError(err, isTimeout);
      }
    };

    let res = await executeOnce(false);

    if (!options.skipEpochCheck && coordinator.currentEpoch !== startedEpoch) {
      throw new StaleSessionError();
    }

    // Coordinated 401 session renewal (never for credential endpoints or non-idempotent writes)
    if (res.status === 401 && allowRefreshRetry) {
      const outcome = await coordinator.refresh();
      if (!options.skipEpochCheck && coordinator.currentEpoch !== startedEpoch) {
        throw new StaleSessionError();
      }
      if (outcome.ok) {
        res = await executeOnce(false);
        if (!options.skipEpochCheck && coordinator.currentEpoch !== startedEpoch) {
          throw new StaleSessionError();
        }
      }
    } else if (res.status === 403 && isMutation && options.allowCsrfSyncOnce) {
      // Only re-sync CSRF once when explicitly safe (e.g. unauthenticated bootstrap where
      // pre-auth __Host-kf-state expired after 10 min, or idempotent K-class call).
      res = await executeOnce(true);
    }

    if (!res.ok) {
      throw await parseProblemResponse(res);
    }

    const data = (await res.json()) as T;
    return {
      data,
      status: res.status,
      requestId: res.headers.get('x-request-id'),
      idempotencyReplayed: res.headers.get('idempotency-replayed') === 'true',
    };
  }

  return {
    request,

    getApiIdentity(signal?: AbortSignal) {
      return request<ApiIdentity>('/api/v1', {
        method: 'GET',
        signal,
        allowRefreshRetry: false,
        skipEpochCheck: true,
      });
    },

    getCsrf() {
      return fetchCsrfToken(fetchImpl);
    },

    async register(payload: { email: string; password: string }) {
      return request<{ accepted: true }>('/api/v1/auth/registrations', {
        method: 'POST',
        body: payload,
        allowRefreshRetry: false,
        allowCsrfSyncOnce: true,
        skipEpochCheck: true,
      });
    },

    async verifyEmail(payload: { proof: string }) {
      return request<{ accepted: true }>('/api/v1/auth/verifications', {
        method: 'POST',
        body: payload,
        allowRefreshRetry: false,
        allowCsrfSyncOnce: true,
        skipEpochCheck: true,
      });
    },

    async resendVerification(payload: { email: string }) {
      return request<{ accepted: true }>('/api/v1/auth/resend-verification', {
        method: 'POST',
        body: payload,
        allowRefreshRetry: false,
        allowCsrfSyncOnce: true,
        skipEpochCheck: true,
      });
    },

    async requestRecovery(payload: { email: string }) {
      return request<{ accepted: true }>('/api/v1/auth/recovery', {
        method: 'POST',
        body: payload,
        allowRefreshRetry: false,
        allowCsrfSyncOnce: true,
        skipEpochCheck: true,
      });
    },

    async resetPassword(payload: { proof: string; password: string }) {
      const res = await request<{ accepted: true }>('/api/v1/auth/resets', {
        method: 'POST',
        body: payload,
        allowRefreshRetry: false,
        allowCsrfSyncOnce: true,
        skipEpochCheck: true,
      });
      clearCsrfToken();
      return res;
    },

    async login(payload: { email: string; password: string }): Promise<AuthUserProfile> {
      return coordinator.withAuthLock(async () => {
        coordinator.bumpEpoch();
        const res = await request<{ sessionId: string; csrfToken?: string }>(
          '/api/v1/auth/sessions',
          {
            method: 'POST',
            body: payload,
            allowRefreshRetry: false,
            allowCsrfSyncOnce: true,
            skipEpochCheck: true,
          },
        );
        if (typeof res.data.csrfToken === 'string') {
          setCsrfToken(res.data.csrfToken);
        } else {
          clearCsrfToken();
        }
        const me = await request<MeProfile>('/api/v1/me', {
          method: 'GET',
          allowRefreshRetry: false,
          skipEpochCheck: true,
        });
        coordinator.broadcast({ type: 'SESSION_STARTED', at: Date.now() });
        return me.data;
      });
    },

    async logout(): Promise<void> {
      await coordinator.withAuthLock(async () => {
        coordinator.bumpEpoch();
        try {
          await request<{ accepted: true }>('/api/v1/auth/logout', {
            method: 'POST',
            body: {},
            allowRefreshRetry: false,
            allowCsrfSyncOnce: true,
            skipEpochCheck: true,
          });
        } catch (err) {
          // Even if the session was already revoked (401), clear client state safely
          if (!(err instanceof ApiError && (err.status === 401 || err.status === 403))) {
            throw err;
          }
        } finally {
          clearCsrfToken();
          coordinator.broadcast({ type: 'SESSION_ENDED', reason: 'LOGOUT', at: Date.now() });
        }
      });
    },

    async logoutAll(): Promise<void> {
      await coordinator.withAuthLock(async () => {
        await request<{ accepted: true }>('/api/v1/auth/logout-all', {
          method: 'POST',
          body: {},
          allowRefreshRetry: false,
          allowCsrfSyncOnce: false,
          skipEpochCheck: true,
        });
        coordinator.bumpEpoch();
        clearCsrfToken();
        coordinator.broadcast({ type: 'SESSION_ENDED', reason: 'LOGOUT', at: Date.now() });
      });
    },

    async changePassword(payload: { currentPassword: string; newPassword: string }): Promise<void> {
      await coordinator.withAuthLock(async () => {
        await request<{ accepted: true }>('/api/v1/auth/change-password', {
          method: 'POST',
          body: payload,
          allowRefreshRetry: false,
          allowCsrfSyncOnce: false,
          skipEpochCheck: true,
        });
        coordinator.bumpEpoch();
        clearCsrfToken();
        coordinator.broadcast({ type: 'SESSION_ENDED', reason: 'LOGOUT', at: Date.now() });
      });
    },

    getMe(signal?: AbortSignal) {
      return request<MeProfile>('/api/v1/me', {
        method: 'GET',
        signal,
        allowRefreshRetry: true,
      });
    },

    getSessions(signal?: AbortSignal) {
      return request<SessionRecord[]>('/api/v1/me/sessions', {
        method: 'GET',
        signal,
        allowRefreshRetry: true,
      });
    },

    async revokeSession(sessionId: string, isCurrent: boolean): Promise<void> {
      await coordinator.withAuthLock(async () => {
        // DELETE /api/v1/me/sessions/:id takes NO body (omit Content-Type: application/json)
        await request<{ accepted: true }>(`/api/v1/me/sessions/${encodeURIComponent(sessionId)}`, {
          method: 'DELETE',
          allowRefreshRetry: false,
          allowCsrfSyncOnce: false,
          skipEpochCheck: true,
        });
        if (isCurrent) {
          coordinator.bumpEpoch();
          clearCsrfToken();
          coordinator.broadcast({ type: 'SESSION_ENDED', reason: 'LOGOUT', at: Date.now() });
        }
      });
    },

    /** API-014 — List authenticated user's business memberships. */
    getMemberships(signal?: AbortSignal) {
      return request<MembershipsEnvelope>('/api/v1/me/memberships', {
        method: 'GET',
        signal,
        allowRefreshRetry: true,
      });
    },

    /** API-013 — Create a business with durable Idempotency-Key. */
    createTenant(payload: CreateTenantRequest, idempotencyKey: string) {
      return request<BusinessEnvelope>('/api/v1/tenants', {
        method: 'POST',
        body: payload,
        idempotencyKey,
        // Safe to replay once after 401 renewal because API-013 is durably idempotent
        allowRefreshRetry: true,
        allowCsrfSyncOnce: false,
      });
    },

    /** API-019 — Accept a verified staff invitation proof (`POST /api/v1/me/invitations/accept`). */
    acceptInvitation(payload: { proof: string }) {
      return request<AcceptInvitationEnvelope>('/api/v1/me/invitations/accept', {
        method: 'POST',
        body: payload,
        allowRefreshRetry: true,
        allowCsrfSyncOnce: false,
      });
    },

    /** API-015 — Resolve live business context and effective tenant permissions. */
    getTenantContext(tenantId: string, signal?: AbortSignal) {
      return request<TenantContextEnvelope>(
        `/api/v1/tenants/${encodeURIComponent(tenantId)}/context`,
        {
          method: 'GET',
          signal,
          allowRefreshRetry: true,
        },
      );
    },

    /** API-066 — Load authorized dashboard financial summary (`GET /api/v1/tenants/{tenantId}/dashboard`). */
    getDashboard(
      tenantId: string,
      params: { from?: string; to?: string } = {},
      signal?: AbortSignal,
    ) {
      const qs = new URLSearchParams();
      if (params.from) qs.set('from', params.from);
      if (params.to) qs.set('to', params.to);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return request<DashboardEnvelope>(
        `/api/v1/tenants/${encodeURIComponent(tenantId)}/dashboard${suffix}`,
        {
          method: 'GET',
          signal,
          allowRefreshRetry: true,
        },
      );
    },

    /** API-046 — Reconcile original operation intent outcome (`GET /api/v1/tenants/{tenantId}/operations/{operation}/{key}`). */
    async lookupOperationOutcome(
      tenantId: string,
      operation: string,
      key: string,
      signal?: AbortSignal,
    ): Promise<OperationLookupResult> {
      try {
        const res = await request<OperationOutcomeEnvelope>(
          `/api/v1/tenants/${encodeURIComponent(tenantId)}/operations/${encodeURIComponent(operation)}/${encodeURIComponent(key)}`,
          {
            method: 'GET',
            signal,
            allowRefreshRetry: true,
          },
        );
        return res.data.data;
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          return { status: 'NOT_COMMITTED_OR_UNKNOWN', operation, key };
        }
        throw err;
      }
    },
  };
}

export const apiClient = createApiClient();
