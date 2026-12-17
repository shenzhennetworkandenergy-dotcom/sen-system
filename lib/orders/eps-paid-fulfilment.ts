import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function processEpsPaidFulfilments() {
  try {
    const { error } = await createSupabaseAdminClient().rpc("process_eps_paid_fulfilments");
    if (error) console.error("Unable to process paid EPS fulfilments", { code: error.code });
  } catch {
    console.error("Paid EPS fulfilment queue unavailable");
  }
}

export async function getAssignedEpsDeliveryForEmployee(assignmentId: string, profileId: string) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(assignmentId)) return null;
  const { data, error } = await createSupabaseAdminClient().from("eps_paid_fulfilments")
    .select("order_id,paid_at,stock_out_request_id,challan_id,courier_packed_at,work_scheduler_assignments!inner(effective_profile_id),sales_orders!inner(customer_profile_id,order_number,status),sales_stock_out_requests!inner(status)")
    .eq("assignment_id", assignmentId)
    .eq("status", "assigned")
    .eq("work_scheduler_assignments.effective_profile_id", profileId)
    .maybeSingle();
  if (error) throw new Error("Unable to load the assigned delivery.");
  if (!data) return null;

  const order = data.sales_orders as unknown as { customer_profile_id: string; order_number: string; status: string };
  const request = data.sales_stock_out_requests as unknown as { status: string };
  return {
    orderId: data.order_id as string,
    orderNumber: order.order_number,
    packedAt: data.courier_packed_at as string | null,
    customerId: order.customer_profile_id,
    requestId: data.stock_out_request_id as string,
    challanId: data.challan_id as string,
    requestStatus: request.status,
    cancelled: order.status === "cancelled" || request.status === "cancelled",
  };
}

export async function getStockOutEpsDeliveryForEmployee(requestId: string, profileId: string) {
  const { data, error } = await createSupabaseAdminClient().from("eps_paid_fulfilments")
    .select("assignment_id,work_scheduler_assignments!inner(effective_profile_id),sales_stock_out_requests!inner(status)")
    .eq("status", "assigned")
    .eq("stock_out_request_id", requestId)
    .eq("work_scheduler_assignments.effective_profile_id", profileId)
    .maybeSingle();
  if (error) throw new Error("Unable to load the Stock Out delivery assignment.");
  if (!data) return null;
  const request = data.sales_stock_out_requests as unknown as { status: string };
  return { assignmentId: data.assignment_id as string, requestId, requestStatus: request.status, cancelled: request.status === "cancelled" };
}

export async function getAssignedEpsChallan(assignmentId: string, profileId: string) {
  const delivery = await getAssignedEpsDeliveryForEmployee(assignmentId, profileId);
  if (!delivery || delivery.cancelled) return null;
  const { data, error } = await createSupabaseAdminClient().from("sale_documents")
    .select("id,document_number")
    .eq("order_id", delivery.orderId)
    .eq("document_type", "delivery_challan")
    .eq("status", "generated")
    .order("revision_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error("Unable to load the delivery challan.");
  return data ? { ...delivery, challanId: data.id as string, number: data.document_number as string } : null;
}

export async function getOverdueEpsDeliveryIds(profileId: string, today: string) {
  const { data, error } = await createSupabaseAdminClient().from("eps_paid_fulfilments")
    .select("assignment_id,work_scheduler_assignments!inner(effective_profile_id,occurrence_date,status),sales_orders!inner(status)")
    .eq("status", "assigned")
    .eq("work_scheduler_assignments.effective_profile_id", profileId)
    .eq("work_scheduler_assignments.status", "PENDING")
    .lt("work_scheduler_assignments.occurrence_date", today)
    .neq("sales_orders.status", "cancelled")
    .order("paid_at");
  if (error) throw new Error("Unable to load overdue delivery assignments.");
  return (data ?? []).map(({ assignment_id }) => assignment_id as string);
}
