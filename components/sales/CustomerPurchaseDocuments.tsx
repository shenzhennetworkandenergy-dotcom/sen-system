import Link from "next/link";
import { getPurchaseDocuments, purchaseDocumentHref } from "@/lib/sales/customer-documents";
import { moneyReceiptNumber } from "@/lib/sales/payment-receipt";

export async function CustomerPurchaseDocuments({ orderId, customerId }: { orderId: string; customerId: string }) {
  const documents = await getPurchaseDocuments(orderId, customerId);
  if (!documents?.invoice && !documents?.receipts.length) return null;
  const invoice = documents.invoice;
  const rows = [
    ...(invoice ? [{ key: invoice.id, title: "Sales invoice", number: invoice.document_number,
      href: purchaseDocumentHref(orderId, "invoice", invoice.id) }] : []),
    ...documents.receipts.map((payment) => ({ key: payment.id, title: "Payment receipt",
      number: moneyReceiptNumber(payment.payment_date, payment.id),
      href: purchaseDocumentHref(orderId, "receipt", payment.id) })),
  ];
  return <section id="purchase-documents" className="mt-5 rounded-2xl border bg-[var(--surface)] p-5">
    <h2 className="text-xl font-semibold">Purchase documents</h2>
    <ul className="mt-3 divide-y">
      {rows.map(({ key, title, number, href }) => (
        <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><p className="font-semibold">{title}</p><p className="text-sm text-[var(--muted-text)]">{number}</p></div>
          <div className="flex gap-3">
            <Link href={href} className="rounded-lg border px-3 py-2 text-sm font-semibold" aria-label={`View ${title.toLowerCase()} ${number}`}>View</Link>
            <a href={`${href}/pdf`} className="rounded-lg border px-3 py-2 text-sm font-semibold"
              aria-label={`Download ${title.toLowerCase()} ${number} PDF`}>Download PDF</a>
          </div>
        </li>
      ))}
    </ul>
  </section>;
}
