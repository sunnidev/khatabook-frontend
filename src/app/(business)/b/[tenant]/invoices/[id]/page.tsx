import { InvoiceDetail } from '@/features/business/invoices';
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  return <InvoiceDetail id={(await params).id} edit={(await searchParams).edit === '1'} />;
}
