import { Business } from '@/components/platform/directory';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Business id={(await params).id} />;
}
