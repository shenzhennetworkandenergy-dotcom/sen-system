import type { AssignedDelivery } from "@/lib/orders/delivery-work";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

async function SaleContents({ orderId }: { orderId: string }) {
  const { data, error } = await createSupabaseAdminClient().from("sales_order_items")
    .select("id,product_name_snapshot,sku_snapshot,quantity").eq("order_id", orderId).gt("quantity", 0).order("created_at");
  if (error) throw new Error("Unable to load delivery items.");
  return <ul aria-label="Items to pack" className="mt-3 divide-y divide-emerald-100 rounded-lg border border-emerald-100 bg-white px-3 text-sm text-slate-900">
    {data.map(line => <li key={line.id} className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0 break-words"><strong>{line.product_name_snapshot}</strong>
        <p className="text-xs text-slate-600">{line.sku_snapshot}</p></div>
      <strong className="shrink-0 rounded bg-slate-100 px-2 py-1">× {Number(line.quantity)}</strong>
    </li>)}
  </ul>;
}

export function DeliveryHandoff({ delivery, fromStockOut = false }: {
  delivery: AssignedDelivery;
  fromStockOut?: boolean;
}) {
  const taskPath = `/employee/work/${delivery.assignmentId}`;
  const documentPath = `${taskPath}/delivery-challan`;
  const office = delivery.source === "sales";
  const revision = delivery.requestStatus === "revision_pending";
  const released = delivery.requestStatus === "fully_released";
  const canRelease = delivery.requestStatus === "pending_release" || delivery.requestStatus === "partially_released";
  return <section aria-label={office ? "Sales delivery" : "Paid EPS delivery"} className="my-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
    <h2 className="font-bold text-emerald-950">{office ? `Sales delivery · ${delivery.invoiceNumber ?? "Stock reserved"}` : "EPS payment confirmed"}</h2>
    <p className="mt-1 text-sm text-emerald-900">
      {delivery.cancelled ? "Delivery cancelled."
        : revision ? "Wait for Sales to finalize the revised invoice before releasing stock."
        : !delivery.requestId ? "Waiting for Sales to generate the invoice. You can prepare the items now."
        : released ? "Stock released."
        : "Call the recipient and complete Stock Out before delivery."}
    </p>
    {office && !fromStockOut && !delivery.cancelled && <SaleContents orderId={delivery.orderId} />}
    {!delivery.cancelled && <div className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">
      {fromStockOut
        ? <a href={taskPath} className="rounded-lg border bg-white px-3 py-2">Open delivery task</a>
        : delivery.requestId && canRelease && <a href={`/employee/inventory/stock-out/${delivery.requestId}`} className="rounded-lg bg-emerald-800 px-3 py-2 text-white">Open Stock Out</a>}
      {delivery.challanId && !revision && <>
        <a href={documentPath} className="rounded-lg border bg-white px-3 py-2">View delivery challan</a>
        <a href={`${documentPath}/pdf`} className="rounded-lg border bg-white px-3 py-2">Download challan PDF</a>
      </>}
    </div>}
    {office && !delivery.cancelled && !released && !fromStockOut && <div className="mt-3 border-t border-emerald-200 pt-3 text-sm text-emerald-950">
      <strong>Steadfast courier handoff</strong>
      <p>Available after full Stock Out. Reserving stock does not book a parcel.</p>
    </div>}
  </section>;
}
