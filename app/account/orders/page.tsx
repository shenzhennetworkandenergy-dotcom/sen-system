import { connection } from "next/server";

import { DashboardShell } from "@/components/dashboard/Shell";
import { requireProfile } from "@/lib/auth/session";
import { normalizeCustomerOrderStatus } from "@/lib/orders/customer-status";
import { orderProgressCopy } from "@/components/orders/OrderProgress";
import { getCourierStagesForCustomerOrders } from "@/lib/orders/courier-tracking-data";
import { courierOrderStatus } from "@/lib/orders/courier-tracking";
import { getOrders } from "@/lib/orders/data";
import { dateTime, label, money } from "@/lib/orders/types";
import { getPendingEpsCheckoutChanges } from "@/lib/payments/eps-server";

export const dynamic = "force-dynamic";

export default async function CustomerOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  await connection();
  const { profile } = await requireProfile(["customer", "admin"]);
  const params = await searchParams;
  const [{ orders, count, page, size }, { requests }] = await Promise.all([
    getOrders(params, profile.id),
    getPendingEpsCheckoutChanges(profile.id),
  ]);

  const stages = await getCourierStagesForCustomerOrders(orders.map((order) => order.id), profile.id);

  return (
    <DashboardShell
      title="My Orders"
      subtitle="View your orders and track their delivery."
    >
      {requests.length > 0 ? (
        <section id="checkout-requests" className="mb-5 scroll-m-4 rounded-xl border p-4" aria-labelledby="checkout-requests-title">
          <h2 id="checkout-requests-title" className="font-bold">EPS checkout requests</h2>
          <ul className="mt-2 divide-y">
            {requests.map(request => (
              <li key={request.order_id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="text-sm">
                  <b>{request.sales_orders.order_number}</b>{" "}
                  {request.requested_change === "remove" ? "Removed from cart · Payment review pending" : "Cart edit · Payment review pending"}
                </span>
                <a href={`/account/orders/${request.order_id}/pay`} className="text-sm font-bold text-[var(--primary)] underline">View request</a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="mb-5 flex flex-wrap gap-3">
        <a href="/account" className="font-semibold text-[var(--primary)]">
          ← My Account
        </a>
        <a
          href="/account/addresses"
          className="font-semibold text-[var(--primary)]"
        >
          Shipping Addresses
        </a>
        <form className="ml-auto">
          <select
            name="status"
            defaultValue={params.status}
            className="rounded-xl border px-4 py-2"
          >
            <option value="">All orders</option>
            {[
              "draft",
              "confirmed",
              "processing",
              "allocated",
              "packing",
              "partially_shipped",
              "shipped",
              "delivered",
              "cancelled",
            ].map((status) => (
              <option key={status} value={status}>
                {status === "draft" ? "Awaiting confirmation" : label(status)}
              </option>
            ))}
          </select>
          <button className="ml-2 rounded-xl border px-4 py-2 font-semibold">
            Filter
          </button>
        </form>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {orders.map((order) => {
          const status = normalizeCustomerOrderStatus(
            order.customer_status,
            order.status,
          );
          const progress = order.status === "cancelled" ? "cancelled" : courierOrderStatus(status, stages.get(order.id));
          const copy = orderProgressCopy(progress);
          return (
            <article
              key={order.id}
              className="overflow-hidden rounded-2xl border bg-[var(--surface)] shadow-sm"
            >
              <div className="flex items-center justify-between gap-3 border-b bg-[var(--muted-surface)] px-5 py-4">
                <div>
                  <b>{order.order_number}</b>
                  <p className="text-xs text-[var(--muted-text)]">
                    {dateTime(order.created_at)}
                  </p>
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                  {copy.label}
                </span>
              </div>
              <div className="p-5">
                <p className="text-sm text-[var(--muted-text)]">Order total</p>
                <strong className="mt-1 block text-2xl">
                  {money(order.total_amount, order.currency)}
                </strong>
                <p className="mt-3 text-sm">
                  {copy.description}
                </p>
                <p className="mt-2 text-sm">
                  Deliver to:{" "}
                  {String(
                    (
                      order.shipping_address_snapshot as Record<string, unknown>
                    ).city ?? "Saved address",
                  )}
                </p>
                <a
                  href={`/account/orders/${order.id}`}
                  className="mt-5 block rounded-xl bg-[var(--primary)] px-4 py-3 text-center font-semibold text-[var(--primary-foreground)]"
                >
                  View order and tracking
                </a>
              </div>
            </article>
          );
        })}
      </div>
      {!orders.length ? (
        <p className="rounded-2xl border bg-[var(--surface)] p-12 text-center text-[var(--muted-text)]">
          You do not have any orders yet.
        </p>
      ) : null}
      <div className="mt-4 flex justify-between text-sm">
        <span>{count} order(s)</span>
        <div>
          {page > 1 ? (
            <a
              href={`?page=${page - 1}`}
              className="mr-2 rounded border px-3 py-1"
            >
              Previous
            </a>
          ) : null}
          {page * size < count ? (
            <a href={`?page=${page + 1}`} className="rounded border px-3 py-1">
              Next
            </a>
          ) : null}
        </div>
      </div>
    </DashboardShell>
  );
}
