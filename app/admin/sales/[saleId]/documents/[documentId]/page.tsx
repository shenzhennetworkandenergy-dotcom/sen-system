import SaleDocument from "@/components/sales/SaleDocument";

export const dynamic = "force-dynamic";

export default async function SaleDocumentPage({ params }: { params: Promise<{ saleId: string; documentId: string }> }) {
  const { saleId, documentId } = await params;
  return <SaleDocument saleId={saleId} documentId={documentId} />;
}
