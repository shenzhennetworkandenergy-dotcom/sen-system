import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { steadfastStage, type SteadfastEvent } from "./steadfast-events";
import type { CourierDelivery, CourierEvent, CourierStage } from "./courier-tracking";

export async function getOrderCourierDelivery(orderId: string, customerId?: string): Promise<CourierDelivery | null> {
  const db = createSupabaseAdminClient();
  let query = db.from("order_courier_deliveries")
    .select("tracking_code,tracking_path,consignment_id,handed_off_at,is_demo,sales_orders!inner(customer_profile_id),order_courier_events(id,stage,location,recorded_at)")
    .eq("order_id", orderId);
  if (customerId) query = query.eq("sales_orders.customer_profile_id", customerId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error("Unable to load courier tracking.");
  if (!data) return null;
  return {
    tracking_code: data.tracking_code,
    tracking_path: data.tracking_path,
    consignment_id: data.consignment_id,
    handed_off_at: data.handed_off_at,
    is_demo: data.is_demo,
    events: (data.order_courier_events as CourierEvent[]).sort((a, b) => b.id - a.id),
  };
}

export async function getSteadfastDeliveryEvents(orderId: string, customerId: string, consignmentId: string | null) {
  if (!consignmentId) return [];
  const { data, error } = await createSupabaseAdminClient().from("steadfast_delivery_events")
    .select("occurred_at,message,provider_status,order_courier_deliveries!inner(sales_orders!inner(customer_profile_id))")
    .eq("order_id", orderId).eq("consignment_id", consignmentId)
    .eq("order_courier_deliveries.sales_orders.customer_profile_id", customerId)
    .order("occurred_at", { ascending: false }).order("id", { ascending: false }).limit(100);
  if (error) throw new Error("Unable to load Steadfast updates.");
  return data.map(({ occurred_at, message, provider_status }) => ({ occurred_at, message, provider_status }) satisfies SteadfastEvent);
}

export async function getReleasedCourierOrder(orderId: string) {
  const db = createSupabaseAdminClient();
  const [payment, stockOut, sale] = await Promise.all([
    db.from("eps_payment_attempts").select("id,sale_payments!inner(status)")
      .eq("order_id", orderId).eq("status", "paid").eq("test_mode", false)
      .eq("sale_payments.status", "received").limit(1).maybeSingle(),
    db.from("sales_stock_out_requests").select("id").eq("sales_order_id", orderId)
      .eq("status", "fully_released").limit(1).maybeSingle(),
    db.from("delivery_work").select("order_id").eq("order_id", orderId).eq("source", "sales")
      .eq("request_status", "fully_released").eq("invoice_revision_pending", false)
      .not("invoice_number", "is", null).maybeSingle(),
  ]);
  if (payment.error || stockOut.error || sale.error) throw new Error("Unable to check courier handoff eligibility.");
  return Boolean((payment.data && stockOut.data) || sale.data);
}

export async function getCourierStagesForCustomerOrders(orderIds: string[], customerId: string) {
  if (orderIds.length === 0) return new Map<string, CourierStage>();
  const { data, error } = await createSupabaseAdminClient().from("order_courier_deliveries")
    .select("order_id,consignment_id,sales_orders!inner(customer_profile_id),order_courier_events(stage),steadfast_delivery_events(consignment_id,provider_status)")
    .in("order_id", orderIds)
    .eq("sales_orders.customer_profile_id", customerId)
    .order("id", { referencedTable: "order_courier_events", ascending: false })
    .limit(1, { referencedTable: "order_courier_events" })
    .neq("steadfast_delivery_events.provider_status", "")
    .order("occurred_at", { referencedTable: "steadfast_delivery_events", ascending: false })
    .order("id", { referencedTable: "steadfast_delivery_events", ascending: false });
  if (error) throw new Error("Unable to load order delivery stages.");
  const stages = new Map<string, CourierStage>();
  for (const row of data) {
    const event = row.order_courier_events[0];
    const courierStatus = row.steadfast_delivery_events.find((entry) => entry.consignment_id === row.consignment_id);
    const stage = steadfastStage(courierStatus?.provider_status ?? "") ?? (event?.stage as CourierStage | undefined);
    if (stage) stages.set(row.order_id, stage);
  }
  return stages;
}

export async function isCustomerCourierOrderPacked(orderId: string, customerId: string) {
  const { data, error } = await createSupabaseAdminClient().from("delivery_work")
    .select("courier_packed_at").eq("order_id", orderId).eq("customer_profile_id", customerId).maybeSingle();
  if (error) throw new Error("Unable to load packing status.");
  return Boolean(data?.courier_packed_at);
}
