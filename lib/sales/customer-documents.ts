import "server-only";

import { moneyReceiptNumber } from "@/lib/sales/payment-receipt";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const purchaseDocumentKind = (value: string) => value === "invoice" || value === "receipt" || value === "delivery_challan";

export function purchaseDocumentHref(orderId: string, kind: string, documentId: string) {
  return `/account/orders/${orderId}/purchase-documents/${kind}/${documentId}`;
}

type PurchaseDocumentSource = {
  status: string;
  attara_receipts?: { order_id: string } | null;
  sale_documents: { id: string; document_number: string; document_type: string; status: string; revision_number: number }[];
  sale_payments: { id: string; amount: number | string; payment_date: string; status: string }[];
};

export function visiblePurchaseDocuments(data: PurchaseDocumentSource) {
  const invoice = data.status === "cancelled" ? null : data.sale_documents
    .filter((doc) => doc.document_type === "invoice" && doc.status === "generated")
    .sort((first, second) => second.revision_number - first.revision_number)[0] ?? null;
  const receipts = data.sale_payments.filter((payment) => payment.status === "received" && Number(payment.amount) > 0)
    .sort((first, second) => second.payment_date.localeCompare(first.payment_date));
  const challan = data.status !== "cancelled" && data.attara_receipts ? data.sale_documents
    .filter((doc) => doc.document_type === "delivery_challan" && doc.status === "generated")
    .sort((a, b) => b.revision_number - a.revision_number)[0] ?? null : null;
  return { invoice, challan, receipts };
}

export type PurchaseDocumentLink = { id: string; title: string; number: string; href: string };

export function purchaseDocumentLinks(orderId: string, { invoice, challan, receipts }: ReturnType<typeof visiblePurchaseDocuments>): PurchaseDocumentLink[] {
  return [
    ...(invoice ? [{ id: invoice.id, title: "Sales invoice", number: invoice.document_number,
      href: purchaseDocumentHref(orderId, "invoice", invoice.id) }] : []),
    ...(challan ? [{ id: challan.id, title: "Delivery challan", number: challan.document_number,
      href: purchaseDocumentHref(orderId, "delivery_challan", challan.id) }] : []),
    ...receipts.map((payment) => ({ id: payment.id, title: "Payment receipt",
      number: moneyReceiptNumber(payment.payment_date, payment.id), href: purchaseDocumentHref(orderId, "receipt", payment.id) })),
  ];
}

export async function getPurchaseDocuments(orderId: string, customerId: string) {
  if (!uuid.test(orderId)) return null;
  const { data, error } = await createSupabaseAdminClient().from("sales_orders")
    .select("status,sale_documents(id,document_number,document_type,status,revision_number),sale_payments(id,amount,payment_date,status)")
    .eq("id", orderId).eq("customer_profile_id", customerId).maybeSingle();
  if (error) throw new Error("Unable to load purchase documents.");
  if (!data) return null;
  if (!data.sale_documents.some((doc) => doc.document_type === "delivery_challan")) return visiblePurchaseDocuments(data);
  const brand = await createSupabaseAdminClient().from("attara_receipts").select("order_id").eq("order_id", orderId).maybeSingle();
  if (brand.error) throw new Error("Unable to check delivery documents.");
  return visiblePurchaseDocuments({ ...data, attara_receipts: brand.data });
}

export async function getPurchaseDocument(orderId: string, customerId: string, kind: string, documentId: string) {
  if (!purchaseDocumentKind(kind) || !uuid.test(documentId)) return null;
  const documents = await getPurchaseDocuments(orderId, customerId);
  if (kind === "invoice") return documents?.invoice?.id === documentId ? documents.invoice.document_number : null;
  if (kind === "delivery_challan") return documents?.challan?.id === documentId ? documents.challan.document_number : null;
  const payment = documents?.receipts.find(({ id }) => id === documentId);
  return payment ? moneyReceiptNumber(payment.payment_date, payment.id) : null;
}
