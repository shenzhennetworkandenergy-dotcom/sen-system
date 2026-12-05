import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { PayrollVoucher } from "@/components/hr/PayrollVoucher";
import QuotationDocument from "@/components/quotations/QuotationDocument";
import MoneyReceiptDocument from "@/components/sales/MoneyReceiptDocument";
import SaleDocument from "@/components/sales/SaleDocument";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getHrPayrollVoucher } from "@/lib/hr/operational";
import { payrollPrintProofHeader, verifyPayrollPrintProof, verifyWhatsappDocumentToken } from "@/lib/whatsapp/document-link";
import { whatsappInboxConfiguration } from "@/lib/whatsapp/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "SEN document", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function SharedWhatsappDocumentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const config = whatsappInboxConfiguration();
  if (!config) notFound();
  const grant = verifyWhatsappDocumentToken(token, config.appSecret);
  if (!grant) notFound();

  if (grant.kind === "payroll_voucher") {
    const proof = (await headers()).get(payrollPrintProofHeader);
    if (!verifyPayrollPrintProof(proof, token, config.appSecret)) notFound();
    const voucher = await getHrPayrollVoucher(grant.id, grant.customerId);
    if (!voucher) notFound();
    return <PayrollVoucher voucher={voucher} printOnly />;
  }

  const db = createSupabaseAdminClient();
  const { data: customer, error } = await db.from("profiles").select("id")
    .eq("id", grant.customerId).eq("role", "customer").eq("status", "active").is("archived_at", null).maybeSingle();
  if (error || !customer) notFound();

  if (grant.kind === "quotation") return <QuotationDocument id={grant.id} sharedCustomerId={grant.customerId} />;
  if (grant.kind === "draft_invoice") return <SaleDocument
    saleId={grant.id} documentId={grant.id} sharedCustomerId={grant.customerId} draftInvoice />;

  if (grant.kind === "money_receipt") {
    const { data: payment, error: paymentError } = await db.from("sale_payments").select("order_id")
      .eq("id", grant.id).eq("status", "received").maybeSingle();
    if (paymentError || !payment) notFound();
    return <MoneyReceiptDocument saleId={payment.order_id} paymentId={grant.id} sharedCustomerId={grant.customerId} />;
  }

  const { data: document, error: documentError } = await db.from("sale_documents").select("order_id")
    .eq("id", grant.id).eq("document_type", grant.kind).eq("status", "generated").maybeSingle();
  if (documentError || !document) notFound();
  return <SaleDocument saleId={document.order_id} documentId={grant.id} sharedCustomerId={grant.customerId} sharedDocumentType={grant.kind} />;
}
