'use client';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/errors';
import { apiClient } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import { useAuth } from '@/lib/auth/provider';
import { useTenant } from '@/lib/tenant/provider';

type Base = '/api/v1/tenants/{tenantId}/';
type Routes = { [K in keyof paths as K extends `${Base}${infer P}` ? P : never]: paths[K] };
type Method = 'get' | 'post' | 'patch' | 'delete';
type Endpoint<M extends Method> = {
  [P in keyof Routes]: NonNullable<Routes[P][M]> extends never ? never : P;
}[keyof Routes];
type Get = Endpoint<'get'>;
type Json<T> = T extends { content: { 'application/json': infer V } } ? V : never;
type ResponseOf<T> = T extends { responses: infer R } ? Json<R[keyof R & (200 | 201)]> : never;
type Envelope<P extends Get> = ResponseOf<Routes[P]['get']>;
export type Data<P extends Get> = Envelope<P>['data'];
type Write = Exclude<Method, 'get'>;
export type Body<P extends keyof Routes, M extends Write = 'post'> = Routes[P][M] extends {
  requestBody: infer B;
}
  ? Json<B>
  : undefined;
export type Filters = Record<string, string>;
export function endpoint(tenant: string, path: string, id: string, filters: Filters) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) if (value) params.set(name, value);
  return (
    '/api/v1/tenants/' +
    encodeURIComponent(tenant) +
    '/' +
    path.replace(/\{(id|kind)\}/, encodeURIComponent(id)) +
    (params.size ? '?' + params : '')
  );
}
export function scope(tenant: string, user: string, grants: ReadonlySet<string>) {
  return ['tenant', tenant, user, 'business', [...grants].sort().join(',')] as const;
}
export function useRead<P extends Get>(path: P, filters: Filters = {}, id = '', enabled = true) {
  const { user } = useAuth();
  const { tenantId, context, permissions, invalidateContext } = useTenant();
  const route = endpoint(tenantId, path, id, filters);
  return useQuery<Envelope<P>>({
    queryKey: [...scope(tenantId, user?.userId ?? '', permissions), route],
    queryFn: async ({ signal }) => {
      try {
        return (
          await apiClient.request<Envelope<P>>(route, {
            method: 'GET',
            signal,
            allowRefreshRetry: true,
          })
        ).data;
      } catch (error) {
        if (!signal.aborted && error instanceof ApiError && error.status === 403)
          void invalidateContext();
        throw error;
      }
    },
    enabled: !!user && !!context && enabled && (!path.includes('{') || !!id),
    retry: false,
    staleTime: 0,
  });
}
const keyed: Partial<Record<Endpoint<'post'>, string>> = {
  roles: 'roles.create',
  invitations: 'invitations.create',
  customers: 'customers.create',
  suppliers: 'suppliers.create',
  'customers/{id}/archive': 'customers.archive',
  'suppliers/{id}/archive': 'suppliers.archive',
  accounts: 'accounts.create',
  'payment-methods': 'payment-methods.create',
  'expense-categories': 'expense-categories.create',
  'ledger/entries': 'ledger.post',
  transactions: 'transactions.post',
  'transactions/{id}/reversals': 'transactions.reverse',
  invoices: 'invoices.create',
  'invoices/{id}/issue': 'invoices.issue',
  'invoices/{id}/cancellations': 'invoices.cancel',
  payments: 'payments.record',
  'payments/{id}/allocations': 'payments.allocate',
  'payments/{id}/reversals': 'payments.reverse',
  expenses: 'expenses.create',
  'expenses/{id}/post': 'expenses.post',
  'expenses/{id}/reversals': 'expenses.reverse',
};
export function change<M extends Write, P extends Endpoint<M>>(
  method: M,
  path: P,
  body: Body<NoInfer<P>, NoInfer<M>>,
  id = '',
  filters: Filters = {},
) {
  return {
    method: method.toUpperCase() as Uppercase<Write>,
    path,
    body,
    id,
    filters,
    operation: method === 'post' ? keyed[path as Endpoint<'post'>] : undefined,
  };
}
export type Change = Omit<ReturnType<typeof change>, 'body'> & { body: unknown };
