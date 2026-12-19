/**
 * Centralized TanStack Query key factories enforcing strict user & tenant cache isolation (§27).
 *
 * Every global identity key carries userId (where known);
 * every tenant-scoped key carries BOTH tenantId and userId plus resource & filters.
 */

export const queryKeys = {
  auth: {
    all: ['auth'] as const,
    me: () => ['auth', 'me'] as const,
  },
  me: {
    all: (userId: string) => ['me', userId] as const,
    sessions: (userId: string) => ['me', userId, 'sessions'] as const,
    memberships: (userId: string) => ['me', userId, 'memberships'] as const,
  },
  tenant: {
    scope: (tenantId: string) => ['tenant', tenantId] as const,
    userScope: (tenantId: string, userId: string) => ['tenant', tenantId, userId] as const,
    context: (tenantId: string, userId: string) => ['tenant', tenantId, userId, 'context'] as const,
    dashboard: (tenantId: string, userId: string, params: { from?: string; to?: string } = {}) =>
      ['tenant', tenantId, userId, 'dashboard', params] as const,
    operationOutcome: (tenantId: string, userId: string, operation: string, key: string) =>
      ['tenant', tenantId, userId, 'operations', operation, key] as const,
  },
} as const;
