import { customerOrderStatusCopy, customerOrderStatuses, normalizeCustomerOrderStatus, type CustomerOrderStatus } from "./customer-status.ts";
import { courierOrderStatus, type CourierStage } from "./courier-tracking.ts";

export type OrderProgressStatus = CustomerOrderStatus | keyof typeof exceptionCopy;

const exceptionCopy = {
  courier_on_hold: { label: "Delivery on hold", description: "Check the courier timeline for the latest update." },
  courier_returned: { label: "Returned to SEN", description: "The courier returned the parcel to SEN." },
  partial_delivery: { label: "Partially delivered", description: "Steadfast has delivered part of the shipment." },
  courier_cancelled: { label: "Courier delivery cancelled", description: "Check the courier timeline for the latest update." },
  delivery_pending: { label: "Delivery awaiting confirmation", description: "Steadfast is confirming the delivery." },
  sales_returned: { label: "Sales returned", description: "All items were returned to SEN. This order is closed." },
  cancelled: { label: "Cancelled", description: "This order is closed." },
} as const;

export function orderProgressCopy(status: OrderProgressStatus) {
  return status in exceptionCopy ? exceptionCopy[status as keyof typeof exceptionCopy]
    : customerOrderStatusCopy[status as CustomerOrderStatus];
}

type OrderLine = {
  id: string;
  quantity: number | string;
  sales_return_items: { quantity: number | string }[];
};

export type SalesReturnSummary = {
  kind: "full" | "partial";
  date: string;
  quantities: Map<string, number>;
};

const returnDate = new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeZone: "Asia/Dhaka" });

// Compare each original line separately, in the same four decimal places as inventory.
export function summarizeSalesReturns(order: {
  sales_returns: { received_at: string }[];
  sales_order_items: OrderLine[];
}): SalesReturnSummary | undefined {
  if (!order.sales_returns.length) return;
  const quantities = new Map<string, number>();
  let full = true;
  for (const item of order.sales_order_items) {
    const ordered = Math.round(Number(item.quantity) * 10000);
    if (ordered <= 0) continue;
    const returned = item.sales_return_items.reduce((sum, line) => sum + Math.round(Number(line.quantity) * 10000), 0);
    if (returned > 0) quantities.set(item.id, returned / 10000);
    if (returned < ordered) full = false;
  }
  if (!quantities.size) return;
  const latest = order.sales_returns.reduce((last, row) => Math.max(last, Date.parse(row.received_at)), 0);
  return { kind: full ? "full" : "partial", date: returnDate.format(latest), quantities };
}

export function isClosedOrder(status: string) {
  return status === "sales_returned" || status === "cancelled";
}

export type CourierSummary = { trackingCode: string; stage?: CourierStage; latestAt?: string; latestMessage?: string; delayed: boolean };
export type OrderState = { status: string; progress: OrderProgressStatus; returned?: SalesReturnSummary; courier?: CourierSummary };

export function hasActiveCourier(states: Iterable<OrderState>) {
  for (const state of states) {
    if (state.courier && !isClosedOrder(state.progress) && !["delivered", "received", "courier_returned"].includes(state.progress)) return true;
  }
  return false;
}

export function orderMatchesFilter({ status, progress, returned }: OrderState, filter?: string) {
  if (!filter) return true;
  if (filter === "partially_returned") return returned?.kind === "partial";
  if (isClosedOrder(progress)) return filter === progress;
  if (progress === "delivered" || progress === "received") return filter === "delivered";
  if (filter === "delivered") return false;
  if (filter === "active") return status !== "draft";
  if (progress === "on_the_way" && status !== "partially_shipped") return filter === "shipped";
  return filter === status;
}

export function customerOrderCounts(orders: Iterable<OrderState>) {
  let active = 0;
  let delivered = 0;
  for (const order of orders) {
    if (orderMatchesFilter(order, "delivered")) delivered++;
    else if (orderMatchesFilter(order, "active")) active++;
  }
  return { active, delivered };
}

export function customerProgress(
  order: { status: string; customer_status?: string | null },
  returned?: SalesReturnSummary,
  stage?: CourierStage,
  packed = false,
): OrderProgressStatus {
  if (returned?.kind === "full") return "sales_returned";
  if (order.status === "cancelled") return "cancelled";
  const recorded = normalizeCustomerOrderStatus(order.customer_status, order.status);
  const operational = order.status === "processing" ? "preparing_delivery"
    : normalizeCustomerOrderStatus(null, order.status);
  // An old default of awaiting_confirmation must not hide a confirmed or shipped sale.
  const progressIndex = (status: CustomerOrderStatus) => customerOrderStatuses.findIndex((step) => step === status);
  const latest = progressIndex(recorded) >= progressIndex(operational) ? recorded : operational;
  const base = packed && progressIndex(latest) < 1 ? "preparing_delivery" : latest;
  const courier = courierOrderStatus(base, stage);
  return base === "delivered" && courier === "on_the_way" ? base : courier;
}

export function dashboardStage(status: OrderProgressStatus) {
  if (status === "delivered" || status === "received") return 3;
  if (status === "confirmed" || status === "preparing_delivery") return 1;
  if (status === "awaiting_confirmation" || isClosedOrder(status)) return 0;
  return 2;
}
