/* eslint-disable @next/next/no-html-link-for-pages */
import { CourierTrackingRefresh } from "@/components/orders/CourierTrackingRefresh";
import { hasActiveCourier } from "@/lib/orders/customer-progress";
import { connection } from "next/server";
import { DashboardShell } from "@/components/dashboard/Shell";
import { requireProfile } from "@/lib/auth/session";
import { getCustomerSalesHistory } from "@/lib/sales/data";
import { dateTime, label, money } from "@/lib/orders/types";
import { customerOrderCounts, isClosedOrder, orderProgressCopy } from "@/lib/orders/customer-progress";
import { getCustomerOrderStates } from "@/lib/orders/customer-returns";

export const dynamic = "force-dynamic";

export default async function CustomerSalesPage() {
  await connection();
  const { profile } = await requireProfile(["customer", "admin"]);
  const [data, states] = await Promise.all([getCustomerSalesHistory(profile.id), getCustomerOrderStates(profile.id)]);
  const total = data.orders.reduce((n, x) => n + Number(x.total_amount), 0);
  const paid = data.orders.reduce((n, x) => n + Number(x.paid_amount), 0);
  const outstanding = data.orders.reduce((n, x) => n + x.outstanding, 0);
  const { active, delivered } = customerOrderCounts(states.values());
  return (
    <DashboardShell title="My Sales History" subtitle="Your purchases, payments, outstanding balances, products and assigned serial numbers.">
      <CourierTrackingRefresh active={hasActiveCourier(states.values())} />
      <div className="mb-3 flex gap-3">
        <a href="/account" className="font-semibold text-[var(--primary)]">← My Account</a>
        <a href="/account/orders" className="font-semibold text-[var(--primary)]">Order tracking</a>
      </div>
      <section className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {[
          ["Total purchases", money(total)], ["Total paid", money(paid)],
          ["Outstanding", money(outstanding)], ["Open / completed", `${active} / ${delivered}`],
        ].map(([name, value]) => (
          <article key={name} className="rounded-xl border bg-[var(--surface)] p-4">
            <p className="text-sm text-[var(--muted-text)]">{name}</p>
            <b className="text-xl">{value}</b>
          </article>
        ))}
      </section>
      <section className="mt-4 grid gap-3 md:grid-cols-2">
        {data.orders.map((order) => {
          const state = states.get(order.id);
          const closed = isClosedOrder(state?.progress ?? order.status);
          return (
            <article key={order.id} className="rounded-xl border bg-[var(--surface)] p-4">
              <div className="flex flex-wrap justify-between gap-3">
                <div><b>{order.order_number}</b><p className="text-xs">{dateTime(order.created_at)}</p></div>
                <span className={closed ? "font-semibold text-rose-700" : undefined}>
                  {state ? orderProgressCopy(state.progress).label : label(order.status)}
                </span>
              </div>
              {state?.returned && <p className="mt-2 text-sm font-semibold text-amber-800">
                {state.returned.kind === "full" ? "Sales return completed" : "Partially returned"} · {state.returned.date}
              </p>}
              <p className="mt-3">Total {money(order.total_amount, order.currency)} · Paid {money(order.paid_amount, order.currency)}</p>
              <ul className="mt-2 text-sm">
                {order.sales_order_items.map((item, index) => <li key={index}>{item.product_name_snapshot} × {item.quantity}</li>)}
              </ul>
              {!closed && <a href={`/account/orders/${order.id}`} className="mt-3 inline-block font-semibold text-[var(--primary)]">View order and documents →</a>}
            </article>
          );
        })}
      </section>
      <section className="mt-4 rounded-xl border bg-[var(--surface)] p-4">
        <h2 className="font-bold">Payment history</h2>
        {data.payments.map(payment => (
          <p key={payment.id} className="mt-2 border-t pt-2 text-sm">
            {payment.payment_date} · {money(payment.amount)} · {label(payment.method)} · {label(payment.status)}
          </p>
        ))}
        {!data.payments.length && <p className="mt-2 text-sm text-[var(--muted-text)]">No payment records yet.</p>}
      </section>
      <section className="mt-4 rounded-xl border bg-[var(--surface)] p-4">
        <h2 className="font-bold">Assigned serial numbers</h2>
        {data.allocations.map(allocation => {
          const serial = allocation.serial_numbers as unknown as { sen_serial: string; manufacturer_serial: string | null };
          return (
            <p key={allocation.id} className="mt-2 rounded bg-[var(--muted-surface)] p-2 text-sm">
              <b>{serial.sen_serial}</b>{serial.manufacturer_serial ? ` · ${serial.manufacturer_serial}` : ""} · {label(allocation.status)}
            </p>
          );
        })}
        {!data.allocations.length && <p className="mt-2 text-sm text-[var(--muted-text)]">Assigned serials appear after packing or dispatch.</p>}
      </section>
    </DashboardShell>
  );
}
