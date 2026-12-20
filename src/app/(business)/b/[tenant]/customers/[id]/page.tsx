import { PartyDetail } from '@/features/business/parties';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <PartyDetail path="customers" id={(await params).id} />;
}
