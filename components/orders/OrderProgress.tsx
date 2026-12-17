import {
  customerOrderStatusCopy,
  customerOrderStatuses,
  type CustomerOrderStatus,
} from "@/lib/orders/customer-status";

export type OrderProgressStatus = CustomerOrderStatus | keyof typeof exceptionCopy;

const exceptionCopy = {
  courier_on_hold: { label: "Delivery on hold", description: "Check the courier timeline for the latest update." },
  courier_returned: { label: "Returned to SEN", description: "The courier returned the parcel to SEN." },
  partial_delivery: { label: "Partially delivered", description: "Steadfast has delivered part of the shipment." },
  courier_cancelled: { label: "Courier delivery cancelled", description: "Check the courier timeline for the latest update." },
  delivery_pending: { label: "Delivery awaiting confirmation", description: "Steadfast is confirming the delivery." },
  cancelled: { label: "Order cancelled", description: "This order is closed." },
} as const;

export function orderProgressCopy(status: OrderProgressStatus) {
  return status in exceptionCopy ? exceptionCopy[status as keyof typeof exceptionCopy]
    : customerOrderStatusCopy[status as CustomerOrderStatus];
}

const steps = [
  { key: "confirmed", label: "Confirmed", icon: "✓" },
  { key: "preparing_delivery", label: "Preparing", icon: "▣" },
  { key: "on_the_way", label: "On the way", icon: "➝" },
  { key: "delivered", label: "Delivered", icon: "⌂" },
  { key: "received", label: "Received", icon: "✓" },
] as const;

export function OrderProgress({ status, packed = false }: { status: OrderProgressStatus; packed?: boolean }) {
  const exception = status in exceptionCopy;
  const activeIndex = status === "cancelled" || status === "awaiting_confirmation" ? -1
    : exception ? 2
    : customerOrderStatuses.findIndex((step) => step === status);
  const copy = packed && status === "preparing_delivery"
    ? { label: "Packed", description: "Your parcel is packed and waiting for dispatch." }
    : orderProgressCopy(status);

  return (
    <section aria-label="Order progress" className="overflow-hidden rounded-2xl border border-sky-200 bg-white text-slate-950 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 bg-linear-to-br from-slate-950 via-blue-950 to-blue-800 px-5 py-5 text-white sm:px-6">
        <div>
          <p className="text-sm font-semibold text-sky-200">Order progress</p>
          <h2 className="mt-1 text-2xl font-bold !text-white">{copy.label}</h2>
          <p className="mt-1 text-sm text-sky-100">{copy.description}</p>
        </div>
        {activeIndex >= 0 && !exception ? <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">Step {activeIndex + 1} of {steps.length}</span> : null}
      </div>
      {status !== "cancelled" ? (
        <ol className="grid gap-2 p-5 sm:grid-cols-5 sm:px-6">
          {steps.map((step, index) => {
            const current = index === activeIndex;
            const complete = index < activeIndex;
            const tone = current && exception ? "border-amber-200 bg-amber-50 text-amber-950"
              : current ? "border-blue-300 bg-blue-50 text-blue-950"
              : complete ? "border-emerald-200 bg-emerald-50 text-emerald-950"
              : "border-slate-200 bg-slate-50 text-slate-600";
            return (
              <li key={step.key} aria-current={current ? "step" : undefined} className={`flex items-center gap-2 rounded-xl border p-2.5 text-sm font-semibold motion-safe:transition-colors sm:flex-col sm:items-start ${tone}`}>
                <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full text-lg leading-none ${complete ? "bg-emerald-100" : "bg-white"}`}>{complete ? "✓" : step.icon}</span>
                <span>{step.key === "preparing_delivery" && packed ? "Packed" : step.label}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
