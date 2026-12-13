import Link from "next/link";
import { connection } from "next/server";
import { randomUUID } from "node:crypto";
import { DashboardShell } from "@/components/dashboard/Shell";
import { getBusinessDate } from "@/lib/accounting/cashbook";
import { dateTime, money } from "@/lib/orders/types";
import { getSalesReturnPage } from "@/lib/sales/returns";
import { ReceiveReturnForm, ReturnSubmitButton } from "./ReceiveReturnForm";
import { receiveSalesReturn, recordSalesReturnRefund } from "./actions";

const panel = "rounded-2xl border bg-[var(--surface)] p-4 sm:p-5";
const field = "min-w-0 rounded-lg border bg-[var(--surface)] px-3 py-2";
const channels = { cash: "Cash", bank: "Bank", mfs: "Mobile financial service" };

export default async function SalesReturnPage({ params, searchParams }: {
  params: Promise<{ saleId: string }>;
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  await connection();
  const [{ saleId }, notice] = await Promise.all([params, searchParams]);
  const { sale, profile, permissions, invoice, history, eligible, totals, canRecordRefund } = await getSalesReturnPage(saleId);
  const format = (amount: number) => money(amount, sale.currency);
  const creditBalance = Math.max(0, Number(sale.total_amount) - totals.credited);
  const paidBalance = Number(sale.paid_amount) - totals.refunded;
  const today = getBusinessDate();

  return (
    <DashboardShell admin={profile.role === "admin"} employeePermissions={profile.role === "employee" ? permissions : undefined} title="Sales Return" subtitle={sale.order_number}>
      <nav className="mb-4 flex flex-wrap gap-2 text-sm font-semibold">
        <Link href={`/admin/sales/${saleId}`} className="rounded-lg border px-3 py-2">← Sale details</Link>
        {invoice && <Link href={`/admin/sales/${saleId}/documents/${invoice.id}`} className="rounded-lg border px-3 py-2">Sales Invoice · {invoice.document_number}</Link>}
      </nav>
      {notice.error && <p role="alert" className="mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-red-900">{notice.error}</p>}
      {notice.success && <p role="status" className="mb-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-emerald-900">{notice.success}</p>}
      <dl className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          ["Invoice total", format(Number(sale.total_amount))],
          ["Return credit", format(totals.credited)],
          ["Refunds paid", format(totals.refunded)],
          ["Outstanding", format(Math.max(0, creditBalance - paidBalance))],
        ].map(([name, value]) => (
          <div key={name} className={panel}>
            <dt className="text-sm text-[var(--muted-text)]">{name}</dt>
            <dd className="mt-1 text-lg font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section className={panel} aria-labelledby="receive-return">
          <h2 id="receive-return" className="text-lg font-bold">Receive returned products</h2>
          {invoice && eligible.length > 0 ? (
            <>
              <p className="mt-1 text-sm text-[var(--muted-text)]">Choose quantities or original SEN serials for a partial return. Use Select all remaining for a full return.</p>
              <ReceiveReturnForm key={`${invoice.id}:${history.length}`} invoiceId={invoice.id}
                operationId={randomUUID()} lines={eligible} action={receiveSalesReturn.bind(null, saleId)} />
            </>
          ) : (
            <p className="mt-2 text-sm text-[var(--muted-text)]">{invoice ? "There are no released products left to receive on this invoice." : "Generate the Sales Invoice before receiving a return."}</p>
          )}
        </section>
        <section className={panel} aria-labelledby="return-history">
          <h2 id="return-history" className="text-lg font-bold">Return history & refunds</h2>
          <p className="mt-1 text-sm text-[var(--muted-text)]">Return credit clears the unpaid balance first. After you pay the customer, record the refund in your personal Quick Cashbook.</p>
          {history.length === 0 && <p className="mt-4 rounded-xl border p-3 text-sm">No returns received for this Sale.</p>}
          <div className="space-y-3">
            {history.map((returned) => {
              const refunded = returned.sales_return_refunds.reduce((sum, refund) => sum + Number(refund.amount), 0);
              const cap = Math.max(0, Math.min(Number(returned.credit_amount) - refunded, paidBalance - creditBalance));
              const visibleCap = Number(cap.toFixed(2));
              return (
                <article key={returned.id} className="mt-4 rounded-xl border p-3 sm:p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold">{returned.return_number}</h3>
                      <p className="text-xs text-[var(--muted-text)]">{returned.sale_documents.document_number} · {dateTime(returned.received_at)}</p>
                    </div>
                    <strong className="rounded-full bg-emerald-100 px-3 py-1 text-sm text-emerald-950">{format(returned.credit_amount)} credit</strong>
                  </div>
                  <p className="mt-2 text-sm">{returned.reason}</p>
                  <ul className="mt-2 space-y-1 text-sm">
                    {returned.sales_return_items.map((line) => (
                      <li key={line.id}>
                        {line.quantity} × {line.sales_order_items.product_name_snapshot} · {line.disposition === "sellable" ? "Restocked" : "On inspection hold"}
                        {line.sales_return_serials.length > 0 && <p className="text-xs text-[var(--muted-text)]">{line.sales_return_serials.map((serial) => serial.serial_snapshot).join(", ")}</p>}
                      </li>
                    ))}
                  </ul>
                  {returned.sales_return_refunds.length > 0 && (
                    <ul className="mt-3 space-y-1 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-950">
                      {returned.sales_return_refunds.map((refund) => (
                        <li key={refund.id}>
                          {format(refund.amount)} paid via {channels[refund.channel as keyof typeof channels]} · {getBusinessDate(new Date(refund.paid_at))}
                          {refund.reference && ` · ${refund.reference}`}
                          {refund.profiles?.full_name && ` · ${refund.profiles.full_name}`}
                        </li>
                      ))}
                    </ul>
                  )}
                  {visibleCap > 0 && (
                    <p className="mt-3 text-sm font-semibold">Available to refund {format(visibleCap)}</p>
                  )}
                  {visibleCap > 0 && canRecordRefund && sale.currency === "BDT" && (
                    <form action={recordSalesReturnRefund.bind(null, saleId, returned.id)} className="mt-2 space-y-3"
                      aria-label={`Record refund for ${returned.return_number}`}>
                      <input type="hidden" name="operation_id" value={randomUUID()} />
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="grid gap-1 text-sm font-semibold">Refund amount
                          <input name="amount" className={field} type="number" step=".01" min=".01" max={visibleCap} defaultValue={visibleCap} required />
                        </label>
                        <label className="grid gap-1 text-sm font-semibold">Payment channel
                          <select name="channel" className={field}>{Object.entries(channels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select>
                        </label>
                        <label className="grid gap-1 text-sm font-semibold">Payment date
                          <input name="date" className={field} type="date" defaultValue={today} min={getBusinessDate(new Date(returned.received_at))} max={today} required />
                        </label>
                        <label className="grid gap-1 text-sm font-semibold">Payment reference
                          <input name="reference" className={field} maxLength={150} placeholder="Required for Bank or MFS" />
                        </label>
                      </div>
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="paid" value="yes" required />
                        I paid this refund from my Quick Cashbook.
                      </label>
                      <ReturnSubmitButton>Record paid refund</ReturnSubmitButton>
                    </form>
                  )}
                  {visibleCap > 0 && sale.currency !== "BDT" && <p className="mt-1 text-sm">Quick Cashbook refunds are available in BDT.</p>}
                </article>
              );
            })}
          </div>
          {canRecordRefund && (
            <Link href={`/admin/accounting?cashbook_date=${today}`} className="mt-4 inline-block text-sm font-semibold underline">Open my Quick Cashbook →</Link>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
