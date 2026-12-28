"use client";

import Link from "next/link";
import { CourierTrackingRefresh } from "@/components/orders/CourierTrackingRefresh";
import { courierStages } from "@/lib/orders/courier-tracking";

import type { DashboardOrder } from "@/lib/orders/customer-dashboard";
import styles from "./customer-dashboard.module.css";

const scanTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Dhaka" });
const steps = ["Placed", "Processing", "Shipped", "Delivered"];
const paymentLabels: Record<DashboardOrder["payment"], { label: string; tone: string }> = {
  verified: { label: "EPS verified", tone: styles.green },
  paid: { label: "Paid", tone: styles.green },
  pending: { label: "Payment verifying", tone: styles.amber },
  unpaid: { label: "Awaiting payment", tone: styles.neutral },
  sandbox: { label: "Sandbox payment", tone: styles.violet },
};

function orderTone(order: DashboardOrder) {
  if (order.salesReturn?.kind === "full") return styles.returned;
  if (order.closed) return styles.neutral;
  if (order.stage === 3) return styles.green;
  if (order.payment === "pending" || order.courier?.stage === "on_hold") return styles.amber;
  return styles.blue;
}

function RecentOrder({ order }: { order: DashboardOrder }) {
  const content = (
    <>
      <span className="min-w-0">
        <span className="block break-words font-semibold">{order.product}</span>
        <span className={styles.secondary}>{order.number} · {order.date}</span>
      </span>
      <span className="flex flex-wrap items-center gap-1">
        <span className={styles.badge + " " + orderTone(order)}>{order.status}</span>
        {order.salesReturn?.kind === "partial" && (
          <span className={styles.badge + " " + styles.amber}>Partially returned</span>
        )}
        {order.salesReturn && <span className={styles.secondary}>{order.salesReturn.date}</span>}
      </span>
      <span className="whitespace-nowrap text-right font-semibold">{order.total}</span>
      {!order.closed && <span className={styles.arrow} aria-hidden="true">›</span>}
    </>
  );
  return order.closed
    ? <div className={styles.orderButton} data-closed>{content}</div>
    : <Link href={"/account/orders/" + order.id} prefetch={false} className={styles.orderButton}>{content}</Link>;
}

export function CustomerDashboardOrders({ orders, trackingActive }: { orders: DashboardOrder[]; trackingActive: boolean }) {
  const selected = orders.find((order) => !order.closed && order.stage < 3) ?? orders.find((order) => !order.closed);
  const refreshPending = orders.some((order) => !order.closed && order.payment === "pending");
  const payment = selected ? paymentLabels[selected.payment] : null;
  const orderHref = selected ? "/account/orders/" + selected.id : "/account/orders";

  return (
    <>
      <CourierTrackingRefresh active={trackingActive} paymentPending={refreshPending} />
      {selected && payment && (
        <div className={styles.workspace} id="customer-order-summary" aria-live="polite">
          <section className={styles.panel + " " + styles.trackingPanel} aria-labelledby="customer-order-tracking">
            <div className={styles.panelHeading}>
              <h2 id="customer-order-tracking">Order tracking</h2>
              <span className={styles.badge + " " + payment.tone}>{payment.label}</span>
            </div>
            <div className={styles.spread}>
              <div className="min-w-0">
                <p className="break-words font-semibold">
                  {selected.product}{selected.itemCount > 1 ? " +" + (selected.itemCount - 1) + " more" : ""}
                </p>
                <p className={styles.secondary}>{selected.number}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-semibold">{selected.total}</p>
                <p className={styles.secondary}>{selected.date}</p>
              </div>
            </div>
            {selected.salesReturn && (
              <span className={styles.badge + " " + styles.amber}>Partially returned · {selected.salesReturn.date}</span>
            )}
            <ol data-delivered={selected.stage === 3} className={styles.progress} aria-label="Order progress">
              {steps.map((step, index) => {
                const current = index === selected.stage;
                const firstStep = selected.payment === "verified" ? "Payment verified"
                  : selected.payment === "pending" ? "Verifying payment" : step;
                return (
                  <li key={step} aria-current={current ? "step" : undefined}
                    data-state={index < selected.stage ? "done" : current ? "current" : "upcoming"}
                    data-verifying={index === 0 && selected.payment === "pending" ? "true" : undefined}>
                    {index === 0 ? firstStep : step}
                  </li>
                );
              })}
            </ol>
            <div className={styles.trackingNote}>
              {selected.courier ? (
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>Steadfast</strong>
                    <span className={styles.badge + " " + orderTone(selected)}>
                      {selected.stage === 3 || !selected.courier.stage ? selected.status : courierStages[selected.courier.stage]}
                    </span>
                  </div>
                  <p className={styles.secondary + " mt-1 break-all"}>{selected.courier.trackingCode}</p>
                  {selected.stage < 3 && selected.courier.latestMessage &&
                    <p className="my-1 wrap-anywhere">{selected.courier.latestMessage}</p>}
                  {selected.courier.latestAt && <time dateTime={selected.courier.latestAt}>
                    {scanTime.format(new Date(selected.courier.latestAt))} · Bangladesh time
                  </time>}
                  {selected.courier.delayed && <p>Showing saved tracking updates</p>}
                </div>
              ) : <p>{selected.description}</p>}
              <Link href={selected.courier ? orderHref + "#shipment-tracking" : orderHref} prefetch={false}>{selected.courier ? "Tracking history" : "View order"} <span aria-hidden="true">→</span></Link>
            </div>
          </section>
          <section className={styles.panel} aria-labelledby="customer-dashboard-documents">
            <div className={styles.panelHeading}>
              <h2 id="customer-dashboard-documents">Purchase documents</h2>
              {selected.documents.length > 0 && selected.payment !== "pending" && (
                <span className={styles.badge + " " + styles.green}>
                  {selected.documents.length === 1 ? "1 available" : selected.documents.length + " available"}
                </span>
              )}
            </div>
            {selected.documents.length ? (
              <ul className={styles.documents}>
                {selected.documents.map(({ id, title, number, href }) => (
                  <li key={id} className={styles.document}>
                    <span aria-hidden="true" className={styles.icon + " " + (title === "Sales invoice" ? styles.blue : styles.green)}>▤</span>
                    <div className="min-w-0">
                      <p className="font-semibold">{title}</p>
                      <p className={styles.secondary + " break-all"}>{number}</p>
                    </div>
                    <div className={styles.documentActions}>
                      <Link href={href} className={styles.action} aria-label={"View " + title.toLowerCase() + " " + number}>View</Link>
                      <a href={href + "/pdf"} download className={styles.action + " " + styles.blue}
                        aria-label={"Download " + title.toLowerCase() + " " + number + " PDF"}>Download PDF</a>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.document + " " + styles.secondary}>
                {selected.payment === "pending"
                  ? "Your invoice and receipt will appear here after EPS confirms the payment."
                  : "No purchase documents are available for this order."}
              </p>
            )}
          </section>
        </div>
      )}
      <section className={styles.panel} aria-labelledby="customer-recent-orders">
        <div className={styles.panelHeading}>
          <h2 id="customer-recent-orders">Recent orders</h2>
          <Link href="/account/orders" className={styles.textLink}>View all orders <span aria-hidden="true">→</span></Link>
        </div>
        {orders.length ? (
          <ul className={styles.orders}>
            {orders.map((order) => (
              <li key={order.id}>
                <RecentOrder order={order} />
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>Your orders will appear here. <Link href="/products" className={styles.textLink}>Browse products →</Link></p>
        )}
      </section>
    </>
  );
}
