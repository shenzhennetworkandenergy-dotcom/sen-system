import Link from "next/link";
import { notFound } from "next/navigation";
import MoneyReceiptDocument from "@/components/sales/MoneyReceiptDocument";
import SaleDocument from "@/components/sales/SaleDocument";
import { requireProfile } from "@/lib/auth/session";
import { getPurchaseDocument } from "@/lib/sales/customer-documents";

type DocumentParams = { id: string; kind: string; documentId: string };
export const dynamic = "force-dynamic";

export default async function CustomerSaleDocumentPage({ params }: { params: Promise<DocumentParams> }) {
  const { profile } = await requireProfile(["customer", "admin"]);
  const { id, kind, documentId } = await params;
  if (!await getPurchaseDocument(id, profile.id, kind, documentId)) notFound();

  return <>
    <nav className="mx-auto max-w-3xl px-4 pt-4 print:hidden">
      <Link href={`/account/orders/${id}#purchase-documents`} className="text-sm font-semibold">← Purchase documents</Link>
    </nav>
    {kind === "invoice" || kind === "delivery_challan"
      ? <SaleDocument sharedDocumentType={kind} saleId={id} documentId={documentId} sharedCustomerId={profile.id} />
      : <MoneyReceiptDocument saleId={id} paymentId={documentId} sharedCustomerId={profile.id} />}
  </>;
}
