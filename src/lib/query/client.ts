import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/errors';
import { queryKeys } from './keys';

/**
 * Creates an isolated QueryClient instance.
 * Must be called per-request on the server (never shared across SSR users)
 * and once per mounted browser app tree (never persisted to localStorage/IndexedDB).
 */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          // Bounded safe read retries only on transient network or 503 failures (§29)
          if (failureCount >= 2) return false;
          if (error instanceof ApiError) {
            return error.status === 503 || error.isNetworkError;
          }
          return false;
        },
      },
      mutations: {
        // Never blindly auto-retry arbitrary mutations (§29)
        retry: false,
      },
    },
  });
}

/**
 * Cancels in-flight queries and removes all cached data for a single tenant on business switch (§25, §27).
 */
export async function evictTenantCache(queryClient: QueryClient, tenantId: string): Promise<void> {
  const key = queryKeys.tenant.scope(tenantId);
  await queryClient.cancelQueries({ queryKey: key });
  queryClient.removeQueries({ queryKey: key });
}

/**
 * Cancels all pending private requests and clears all cached private data
 * on logout, user switch, password change, or authentication failure (§27).
 */
export async function clearPrivateCaches(queryClient: QueryClient): Promise<void> {
  await queryClient.cancelQueries();
  queryClient.clear();
}
