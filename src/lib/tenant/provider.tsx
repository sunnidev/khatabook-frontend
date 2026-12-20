'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, type TenantContextDto } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { useAuth } from '@/lib/auth/provider';
import { isValidTenantId } from '@/lib/auth/redirect';
import { toPermissionSet } from '@/lib/permissions/catalog';
import { evictTenantCache } from '@/lib/query/client';
import { queryKeys } from '@/lib/query/keys';

export type TenantStatus = 'loading' | 'ready' | 'unavailable' | 'forbidden' | 'error';

export interface TenantContextValue {
  readonly tenantId: string;
  readonly status: TenantStatus;
  readonly context: TenantContextDto | null;
  readonly permissions: ReadonlySet<string>;
  readonly error: ApiError | null;
  readonly hasUnsavedChanges: boolean;
  readonly setHasUnsavedChanges: (dirty: boolean) => void;
  readonly invalidateContext: () => Promise<void>;
  readonly switchTenant: (targetTenantId: string) => Promise<void>;
}

const TenantContext = React.createContext<TenantContextValue | null>(null);

export function TenantProvider({
  tenantId,
  children,
}: {
  readonly tenantId: string;
  readonly children: React.ReactNode;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { status: authStatus, user } = useAuth();
  const [dirtyTenantId, setDirtyTenantId] = React.useState<string | null>(null);
  const hasUnsavedChanges = dirtyTenantId === tenantId;
  const setHasUnsavedChanges = React.useCallback(
    (dirty: boolean) => {
      setDirtyTenantId(dirty ? tenantId : null);
    },
    [tenantId],
  );

  const validId = isValidTenantId(tenantId);
  const enabled = authStatus === 'authenticated' && user !== null && validId;

  const query = useQuery({
    queryKey: user ? queryKeys.tenant.context(tenantId, user.userId) : ['tenant', 'anonymous'],
    queryFn: async ({ signal }) => {
      const res = await apiClient.getTenantContext(tenantId, signal);
      return res.data.data;
    },
    enabled,
    staleTime: 0,
    refetchInterval: 30000,
    refetchOnWindowFocus: 'always',
  });

  const invalidateContext = React.useCallback(async () => {
    if (!user) return;
    await queryClient.invalidateQueries({
      queryKey: queryKeys.tenant.context(tenantId, user.userId),
    });
  }, [queryClient, tenantId, user]);

  const switchTenant = React.useCallback(
    async (targetTenantId: string) => {
      if (!isValidTenantId(targetTenantId) || targetTenantId === tenantId) return;
      // 1. Cancel previous tenant queries & remove previous tenant cache (§25, §27)
      await evictTenantCache(queryClient, tenantId);
      // 2. Reset tenant-specific form state
      setHasUnsavedChanges(false);
      // 3. Navigate to selected tenant route (stateless path-based selection)
      router.push(`/b/${targetTenantId}`);
    },
    [queryClient, router, setHasUnsavedChanges, tenantId],
  );

  const status: TenantStatus = React.useMemo(() => {
    if (!validId) return 'unavailable';
    if (authStatus === 'loading' || query.isLoading) return 'loading';
    if (query.isError) {
      const err = query.error;
      if (err instanceof ApiError) {
        if (err.status === 404) return 'unavailable';
        if (err.status === 403) return 'forbidden';
      }
      return 'error';
    }
    if (query.data) return 'ready';
    return 'loading';
  }, [authStatus, query.data, query.error, query.isError, query.isLoading, validId]);

  const permissions = React.useMemo(
    () => toPermissionSet(query.data?.permissions),
    [query.data?.permissions],
  );

  const apiError = query.error instanceof ApiError ? query.error : null;

  const value = React.useMemo<TenantContextValue>(
    () => ({
      tenantId,
      status,
      context: query.data ?? null,
      permissions,
      error: apiError,
      hasUnsavedChanges,
      setHasUnsavedChanges,
      invalidateContext,
      switchTenant,
    }),
    [
      tenantId,
      status,
      query.data,
      permissions,
      apiError,
      hasUnsavedChanges,
      setHasUnsavedChanges,
      invalidateContext,
      switchTenant,
    ],
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export function useTenant(): TenantContextValue {
  const ctx = React.useContext(TenantContext);
  if (!ctx) {
    throw new Error('useTenant must be used inside TenantProvider');
  }
  return ctx;
}
