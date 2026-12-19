import { PlatformShell } from '@/components/layout/platform-shell';

export default function PlatformGroupLayout({ children }: { readonly children: React.ReactNode }) {
  return (
    <PlatformShell enabled={process.env.PLATFORM_ENABLED === 'true'}>{children}</PlatformShell>
  );
}
