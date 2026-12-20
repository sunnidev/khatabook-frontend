import { PartyDetail } from '@/features/business/parties';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <PartyDetail path="suppliers" id={(await params).id} />;
}
