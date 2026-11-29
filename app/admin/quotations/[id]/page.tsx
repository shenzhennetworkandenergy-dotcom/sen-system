import QuotationDocument from "@/components/quotations/QuotationDocument";

export const dynamic = "force-dynamic";

export default async function QuotationDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <QuotationDocument id={id} />;
}
