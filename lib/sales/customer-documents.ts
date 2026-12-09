import "server-only";

import { moneyReceiptNumber } from "@/lib/sales/payment-receipt";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const purchaseDocumentKind = (value: string) => value === "invoice" || value === "receipt";

export function purchaseDocumentHref(orderId: string, kind: string, documentId: string) {
  return `/account/orders/${orderId}/purchase-documents/${kind}/${documentId}`;
}

export async function getPurchaseDocuments(orderId: string, customerId: string) {
  if (!uuid.test(orderId)) return null;
  const { data, error } = await createSupabaseAdminClient().from("sales_orders")
    .select("status,sale_documents(id,document_number,document_type,status,revision_number),sale_payments(id,amount,payment_date,status)")
    .eq("id", orderId).eq("customer_profile_id", customerId).maybeSingle();
  if (error) throw new Error("Unable to load purchase documents.");
  if (!data) return null;
  const invoice = data.status === "cancelled" ? null : data.sale_documents
    .filter((doc) => doc.document_type === "invoice" && doc.status === "generated")
    .sort((first, second) => second.revision_number - first.revision_number)[0] ?? null;
  const receipts = data.sale_payments.filter((payment) => payment.status === "received" && Number(payment.amount) > 0)
    .sort((first, second) => second.payment_date.localeCompare(first.payment_date));
  return { invoice, receipts };
}

export async function getPurchaseDocument(orderId: string, customerId: string, kind: string, documentId: string) {
  if (!purchaseDocumentKind(kind) || !uuid.test(documentId)) return null;
  const documents = await getPurchaseDocuments(orderId, customerId);
  if (kind === "invoice") return documents?.invoice?.id === documentId ? documents.invoice.document_number : null;
  const payment = documents?.receipts.find(({ id }) => id === documentId);
  return payment ? moneyReceiptNumber(payment.payment_date, payment.id) : null;
}
