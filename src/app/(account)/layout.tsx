import { AccountShell } from '@/components/layout/account-shell';
import { RequireAuth } from '@/components/auth/route-guards';

export default function AccountGroupLayout({ children }: { readonly children: React.ReactNode }) {
  return (
    <AccountShell>
      <RequireAuth>{children}</RequireAuth>
    </AccountShell>
  );
}
