import { AuthShell } from '@/components/layout/auth-shell';

export default function AuthGroupLayout({ children }: { readonly children: React.ReactNode }) {
  return <AuthShell>{children}</AuthShell>;
}
