import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { eventStage, latestSteadfastStage, mergeSteadfastEvents, publicTrackingMessage, type SteadfastEvent } from "./steadfast-events";
import { matchingCache, readSteadfast, type ParcelRef, type TrackingCache } from "./steadfast-api";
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

type CustomerParcel = {
  delivery: CourierDelivery;
  events: SteadfastEvent[];
  stage?: CourierStage;
  status: string;
  latestAt?: string;
  latestMessage?: string;
  checkedAt?: string;
  delayed: boolean;
};

const requests = new Map<string, Promise<TrackingCache>>();

async function refresh(parcel: ParcelRef, cache?: TrackingCache) {
  const apiKey = process.env.STEADFAST_API_KEY;
  const secret = process.env.STEADFAST_SECRET_KEY;
  if (!apiKey || !secret) return cache;
  const key = JSON.stringify(parcel);
  let request = requests.get(key);
  if (!request) {
    request = readSteadfast(parcel, cache, { apiKey, secret }).then(async result => {
      const { error } = await createSupabaseAdminClient().from("steadfast_tracking_cache").upsert(result);
      if (error) console.error("Unable to cache tracking", { code: error.code });
      return result;
    }).finally(() => requests.delete(key));
    requests.set(key, request);
  }
  return request;
}

// Every entry point uses the same ownership check, identity match and status resolution.
export async function getCustomerCouriers(orderIds: string[], customerId: string, budget = { remaining: 4 }) {
  const parcels = new Map<string, CustomerParcel>();
  if (!orderIds.length) return parcels;
  const { data, error } = await createSupabaseAdminClient().from("order_courier_deliveries")
    .select(`order_id,tracking_code,tracking_path,consignment_id,handed_off_at,is_demo,
      sales_orders!inner(customer_profile_id,order_number),
      order_courier_events(id,stage,location,recorded_at),
      steadfast_delivery_events(consignment_id,provider_status,occurred_at,message),
      steadfast_tracking_cache(order_id,tracking_code,consignment_id,checked_at,status_checked_at,delivery_status,history)`)
    .in("order_id", orderIds).eq("sales_orders.customer_profile_id", customerId)
    .order("id", { referencedTable: "order_courier_events", ascending: false })
    .order("occurred_at", { referencedTable: "steadfast_delivery_events", ascending: false })
    .order("id", { referencedTable: "steadfast_delivery_events", ascending: false });
  if (error) throw new Error("Unable to load courier updates.");
  const rows = data.map(row => {
    const { order_id, tracking_code, consignment_id } = row;
    const sale = Array.isArray(row.sales_orders) ? row.sales_orders[0] : row.sales_orders;
    const ref: ParcelRef = { order_id, tracking_code, consignment_id, invoice: sale.order_number };
    const saved = row.steadfast_tracking_cache;
    const cache = row.is_demo ? undefined : matchingCache(ref, Array.isArray(saved) ? saved[0] : saved);
    return { row, ref, cache };
  });
  // Rotate checks across large accounts. Do not fan out one API call per past order.
  rows.sort((a, b) => (a.cache?.checked_at ?? "").localeCompare(b.cache?.checked_at ?? ""));
  await Promise.all(rows.map(async ({ row, ref, cache }) => {
    const delivery: CourierDelivery = {
      tracking_code: row.tracking_code, tracking_path: row.tracking_path, consignment_id: row.consignment_id,
      handed_off_at: row.handed_off_at, is_demo: row.is_demo, events: row.order_courier_events as CourierEvent[],
    };
    const scans: SteadfastEvent[] = row.steadfast_delivery_events
      .filter(event => event.consignment_id === ref.consignment_id)
      .map(({ occurred_at, provider_status, message }) => ({ occurred_at, provider_status, message: publicTrackingMessage(message) }));
    const prior = latestSteadfastStage(mergeSteadfastEvents(scans, cache?.history ?? []), cache?.delivery_status, cache?.status_checked_at ?? "");
    const final = prior === "delivered" || prior === "returned";
    const age = cache ? Date.now() - Date.parse(cache.checked_at) : Infinity;
    const ttl = final && cache?.status_checked_at ? 86_400_000 : 60_000;
    if (!delivery.is_demo && age >= ttl && budget.remaining > 0) {
      budget.remaining--;
      cache = await refresh(ref, cache);
    }
    const events = mergeSteadfastEvents(scans, cache?.history ?? []);
    const provider = latestSteadfastStage(events, cache?.delivery_status, cache?.status_checked_at ?? "");
    const recorded = delivery.events[0]?.stage;
    const stage = (recorded === "delivered" || recorded === "returned") &&
      (!provider || provider === "in_transit" || provider === "out_for_delivery" || provider === "on_hold")
      ? recorded : provider ?? recorded;
    const status = events.find(e => e.provider_status)?.provider_status || cache?.delivery_status || "";
    const latest = events.find(e => eventStage(e) === stage);
    const latestAt = latest?.occurred_at ??
      delivery.events.find(e => e.stage === stage)?.recorded_at;
    parcels.set(ref.order_id, { delivery, events, stage, status, latestAt, latestMessage: latest?.message,
      checkedAt: cache?.status_checked_at ?? undefined,
      delayed: Boolean(cache && cache.status_checked_at !== cache.checked_at) });
  }));
  return parcels;
}

export async function isCustomerCourierOrderPacked(orderId: string, customerId: string) {
  const { data, error } = await createSupabaseAdminClient().from("delivery_work")
    .select("courier_packed_at").eq("order_id", orderId).eq("customer_profile_id", customerId).maybeSingle();
  if (error) throw new Error("Unable to load packing status.");
  return Boolean(data?.courier_packed_at);
}
