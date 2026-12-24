import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCourierStagesForCustomerOrders } from "@/lib/orders/courier-tracking-data";
import { customerProgress, orderMatchesFilter, summarizeSalesReturns, type OrderState, type SalesReturnSummary } from "@/lib/orders/customer-progress";

export async function getCustomerSalesReturns(customerId: string, orderIds?: string[]) {
  const results = new Map<string, SalesReturnSummary>();
  if (orderIds?.length === 0) return results;
  const db = createSupabaseAdminClient();
  // Dashboard counts cover all orders, including those outside the recent-orders window.
  const size = 200;
  for (let start = 0; ; start += size) {
    let query = db.from("sales_orders")
      .select("id,sales_returns!inner(received_at),sales_order_items(id,quantity,sales_return_items(quantity))")
      .eq("customer_profile_id", customerId).order("id").range(start, start + size - 1);
    if (orderIds) query = query.in("id", orderIds);
    const { data, error } = await query;
    if (error) throw new Error("Unable to load order return status.");
    for (const order of data) {
      const summary = summarizeSalesReturns(order);
      if (summary) results.set(order.id, summary);
    }
    if (data.length < size) return results;
  }
}

// Use the same customer-facing state for totals, filters and badges. Fetch line
// quantities only for returns and courier events only for orders with a parcel.
export async function getCustomerOrderStates(customerId: string) {
  const db = createSupabaseAdminClient();
  const states = new Map<string, OrderState>();
  const returns = await getCustomerSalesReturns(customerId);
  const size = 100;
  for (let start = 0; ; start += size) {
    const { data, error } = await db.from("sales_orders")
      .select("id,status,customer_status,order_courier_deliveries(order_id)")
      .eq("customer_profile_id", customerId).order("created_at", { ascending: false }).order("id")
      .range(start, start + size - 1);
    if (error) throw new Error("Unable to load customer order statuses.");
    const parcelIds = data.filter((row) => row.order_courier_deliveries).map((row) => row.id);
    const stages = await getCourierStagesForCustomerOrders(parcelIds, customerId);
    for (const order of data) {
      const returned = returns.get(order.id);
      const progress = customerProgress(order, returned, stages.get(order.id));
      states.set(order.id, { status: order.status, progress, returned });
    }
    if (data.length < size) return states;
  }
}

export async function getCustomerOrdersPage(customerId: string, params: { status?: string; page?: string }) {
  const page = Math.max(1, Number.parseInt(params.page ?? "1") || 1);
  const size = 20;
  const states = await getCustomerOrderStates(customerId);
  const ids = [...states].filter(([, state]) => orderMatchesFilter(state, params.status)).map(([id]) => id);
  const pageIds = ids.slice((page - 1) * size, page * size);
  const pagination = { states, page, size, count: ids.length };
  if (!pageIds.length) return { ...pagination, orders: [] };
  const { data, error } = await createSupabaseAdminClient().from("sales_orders")
    .select("id,order_number,created_at,total_amount,currency,shipping_address_snapshot")
    .eq("customer_profile_id", customerId).in("id", pageIds)
    .order("created_at", { ascending: false }).order("id");
  if (error) throw new Error("Unable to load customer orders.");
  return { ...pagination, orders: data };
}
