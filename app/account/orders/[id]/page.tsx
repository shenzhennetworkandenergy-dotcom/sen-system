import Link from "next/link";
import { CustomerPurchaseDocuments } from "@/components/sales/CustomerPurchaseDocuments";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { DashboardShell } from "@/components/dashboard/Shell";
import { CourierTrackingRefresh } from "@/components/orders/CourierTrackingRefresh";
import { CourierTrackingPanel } from "@/components/orders/CourierTrackingPanel";
import { OrderProgress } from "@/components/orders/OrderProgress";
import { ShipmentTrackingCard } from "@/components/orders/ShipmentTrackingCard";
import { OrderOnlinePayment } from "@/components/payments/OrderOnlinePayment";
import { requireProfile } from "@/lib/auth/session";
import { getSteadfastHistory } from "@/lib/orders/steadfast-api";
import { latestSteadfastStage, mergeSteadfastEvents } from "@/lib/orders/steadfast-events";
import { getOrderCourierDelivery, getSteadfastDeliveryEvents, isCustomerCourierOrderPacked } from "@/lib/orders/courier-tracking-data";
import { customerProgress, isClosedOrder } from "@/lib/orders/customer-progress";
import { getCustomerSalesReturns } from "@/lib/orders/customer-returns";
import { getOrder, getShipment } from "@/lib/orders/data";
import { label, money, type RoutePoint } from "@/lib/orders/types";

export const dynamic = "force-dynamic";

export default async function CustomerOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { profile } = await requireProfile(["customer", "admin"]);
  const { id } = await params;
  const [data, returns] = await Promise.all([getOrder(id, profile.id), getCustomerSalesReturns(profile.id, [id])]);
  if (!data) notFound();

  const returned = returns.get(id);
  const closed = isClosedOrder(customerProgress(data.order, returned));
  const [shipments, courier, courierPacked] = await Promise.all([
    Promise.all((closed ? [] : data.shipments)
      .filter((shipment) => shipment.customer_visible)
      .map((shipment) => getShipment(shipment.id, profile.id))),
    closed ? null : getOrderCourierDelivery(id, profile.id),
    data.order.payment_status === "paid" && !closed ? isCustomerCourierOrderPacked(id, profile.id) : false,
  ]);
  const details = shipments.filter(Boolean);
  const [courierUpdates, courierHistory] = courier && !courier.is_demo ? await Promise.all([
    getSteadfastDeliveryEvents(id, profile.id, courier.consignment_id),
    getSteadfastHistory(data.order.order_number, courier.consignment_id),
  ]) : [[], []];
  const carrierStatus = courierUpdates.find((event) => event.provider_status)?.provider_status ?? "";
  const carrierEvents = mergeSteadfastEvents(courierUpdates, courierHistory);
  const carrierStage = latestSteadfastStage(carrierEvents);
  const address = data.order.shipping_address_snapshot as Record<
    string,
    unknown
  >;
  const visibleAllocations = data.allocations.filter((allocation) =>
    ["shipped", "delivered"].includes(allocation.status),
  );

  const packed = courierPacked || (data.items.length > 0
    && data.items.every((item) => Number(item.packed_quantity) >= Number(item.quantity))
    && data.packages.length > 0
    && data.packages.every((entry) => ["complete", "assigned", "dispatched", "cancelled"].includes(entry.status)));
  const progress = customerProgress(data.order, returned, carrierStage ?? courier?.events[0]?.stage, packed);

  return (
    <DashboardShell
      title={data.order.order_number}
      subtitle={closed ? "Closed order · Purchase history" : "Order items, shipment progress and your authorized delivery information."}
    >
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Link
          href="/account/orders"
          className="font-semibold text-[var(--primary)]"
        >
          ← My Orders
        </Link>
        {!closed && <a href="#shipment-tracking" className="rounded-lg border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-800">Track delivery ↓</a>}
      </div>
      <OrderProgress status={progress} packed={packed} />
      {returned && (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950">
          {returned.kind === "full" ? "Sales return completed" : "Partially returned"} · {returned.date}
        </p>
      )}
      {!closed && <section id="shipment-tracking" className="mt-6 scroll-mt-32 space-y-4">
        <h2 className="text-xl font-semibold">Shipment tracking</h2>
        {courier ? <CourierTrackingPanel delivery={courier} carrierEvents={carrierEvents} carrierStage={carrierStage} carrierStatus={carrierStatus} /> : null}
        {data.order.payment_status === "paid" && !["cancelled", "delivered", "received", "courier_returned"].includes(progress)
          ? <CourierTrackingRefresh /> : null}
        {details.map((detail) =>
          detail ? (
            <article key={detail.shipment.id} className="space-y-3">
              <ShipmentTrackingCard
                shipment={detail.shipment}
                events={detail.events as never[]}
                points={detail.points as RoutePoint[]}
              />
            </article>
          ) : null,
        )}
        {!details.length && !courier ? (
          <p className="rounded-2xl border bg-[var(--surface)] p-8 text-center text-[var(--muted-text)]">
            Courier tracking will appear here after SEN hands over your parcel.
          </p>
        ) : null}
      </section>}
      <CustomerPurchaseDocuments orderId={id} customerId={profile.id} />
      {!closed && <OrderOnlinePayment orderId={id} customerId={profile.id} total={data.order.total_amount} paid={data.order.paid_amount} />}
      <section className="mt-5 grid gap-4 lg:grid-cols-[1.2fr_.8fr]">
        <div className="rounded-2xl border bg-[var(--surface)] p-5">
          <h2 className="text-xl font-semibold">Products</h2>
          <div className="mt-4 space-y-3">
            {data.items.map((item) => (
              <article
                key={item.id}
                className="flex flex-wrap justify-between gap-3 rounded-xl border p-4"
              >
                <div>
                  <b>{item.product_name_snapshot}</b>
                  {returned?.quantities.has(item.id) && (
                    <p className="text-sm font-semibold text-amber-800">Returned {returned.quantities.get(item.id)} of {item.quantity}</p>
                  )}
                  <p className="text-sm text-[var(--muted-text)]">
                    SKU {item.sku_snapshot}
                    {item.model_number_snapshot
                      ? ` · Model ${item.model_number_snapshot}`
                      : ""}
                  </p>
                </div>
                <div className="text-right">
                  <b>
                    {item.quantity} × {money(item.unit_price, item.currency)}
                  </b>
                  <p className="text-sm">
                    {money(item.line_total, item.currency)}
                  </p>
                </div>
              </article>
            ))}
          </div>
          <div className="mt-5 border-t pt-4 text-right">
            <p>
              Subtotal: {money(data.order.subtotal, data.order.currency)}
            </p>
            <p>
              Shipping:{" "}
              {money(data.order.shipping_amount, data.order.currency)}
            </p>
            <p>Tax: {money(data.order.tax_amount, data.order.currency)}</p>
            <strong className="mt-2 block text-xl">
              Total: {money(data.order.total_amount, data.order.currency)}
            </strong>
          </div>
        </div>
        <aside className="space-y-4">
          <div className="rounded-2xl border bg-[var(--surface)] p-5">
            <h2 className="font-semibold">Delivery address</h2>
            <p className="mt-3 text-sm">
              <b>{String(address.recipient_name ?? "Recipient")}</b>
              <br />
              {String(address.address_line_1 ?? "")}
              <br />
              {String(address.city ?? "")}, {String(address.country_code ?? "")}
              <br />
              {String(address.phone ?? "")}
            </p>
          </div>
          {(!closed || visibleAllocations.length > 0) && <div className="rounded-2xl border bg-[var(--surface)] p-5">
            <h2 className="font-semibold">Assigned SEN serials</h2>
            <p className="mt-1 text-xs text-[var(--muted-text)]">
              Visible after dispatch. Internal lifecycle history is not exposed.
            </p>
            {visibleAllocations.map((allocation) => {
              const serial = allocation.serial_numbers as unknown as {
                sen_serial: string;
                manufacturer_serial: string | null;
              } | null;
              return (
                <p
                  key={allocation.id}
                  className="mt-2 rounded-lg bg-[var(--muted-surface)] p-3 text-sm"
                >
                  <b>{serial?.sen_serial}</b>
                  {serial?.manufacturer_serial ? (
                    <>
                      <br />
                      Manufacturer: {serial.manufacturer_serial}
                    </>
                  ) : null}
                </p>
              );
            })}
            {!closed && !visibleAllocations.length ? (
              <p className="mt-3 text-sm text-[var(--muted-text)]">
                Serial assignments will appear after dispatch.
              </p>
            ) : null}
          </div>}
        </aside>
      </section>
      <section className="mt-6 rounded-2xl border bg-[var(--surface)] p-5">
        <h2 className="text-xl font-semibold">Documents</h2>
        <p className="mt-1 text-sm text-[var(--muted-text)]">
          Only warranty documents and purchase invoices authorized for this
          order are available.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          {data.documents
            .filter(
              (document) =>
                document.visibility === "customer_order_restricted" &&
                ["warranty_document", "purchase_invoice"].includes(
                  document.document_type,
                ),
            )
            .map((document) => (
              <Link
                key={document.id}
                href={`/account/orders/${id}/documents/${document.id}`}
                className="rounded-xl border px-4 py-3 font-semibold"
              >
                {label(document.document_type)} ↓
              </Link>
            ))}
          {!data.documents.some(
            (document) =>
              document.visibility === "customer_order_restricted",
          ) ? (
            <span className="text-sm text-[var(--muted-text)]">
              No documents are available.
            </span>
          ) : null}
        </div>
      </section>
    </DashboardShell>
  );
}
