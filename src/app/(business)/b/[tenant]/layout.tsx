import { RequireAuth, RequireTenantContext } from '@/components/auth/route-guards';
import { BusinessShell } from '@/components/layout/business-shell';
import { TenantProvider } from '@/lib/tenant/provider';

export default async function BusinessTenantLayout({
  children,
  params,
}: {
  readonly children: React.ReactNode;
  readonly params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;

  return (
    <RequireAuth>
      <TenantProvider tenantId={tenant}>
        <BusinessShell>
          <RequireTenantContext>{children}</RequireTenantContext>
        </BusinessShell>
      </TenantProvider>
    </RequireAuth>
  );
}
