import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { destinationDistrict, type DeliverySummary } from "./delivery-schedule";

export async function getDeliverySummaries(profileId: string, assignmentIds: string[]) {
  const summaries = new Map<string, DeliverySummary>();
  if (!assignmentIds.length) return summaries;
  const db = createSupabaseAdminClient();
  // Bound the length of the PostgREST filter even for large backlogs.
  for (let start = 0; start < assignmentIds.length; start += 80) {
    const { data, error } = await db.from("delivery_schedule")
      .select("assignment_id,queued_at,order_number,request_status,invoice_revision_pending,challan_id,destination,items")
      .eq("effective_profile_id", profileId).in("assignment_id", assignmentIds.slice(start, start + 80));
    if (error) throw new Error("Unable to load assigned delivery summaries.");
    for (const row of data) {
      summaries.set(row.assignment_id, {
        orderNumber: row.order_number,
        queuedAt: row.queued_at,
        district: destinationDistrict(row.destination),
        hasChallan: !!row.challan_id && !row.invoice_revision_pending,
        stockReleased: row.request_status === "fully_released" && !row.invoice_revision_pending,
        items: row.items,
      });
    }
  }
  return summaries;
}

export async function saleDeliverySummary(orderId: string) {
  const { data, error } = await createSupabaseAdminClient().from("sale_delivery_jobs")
    .select("assignment_id,work_scheduler_assignments(status,assignee:profiles!effective_profile_id(full_name))")
    .eq("order_id", orderId).maybeSingle();
  if (error) throw new Error("Unable to check delivery assignment.");
  if (!data) return null;
  const task = data.work_scheduler_assignments as unknown as { status: string; assignee: { full_name: string | null } } | null;
  return { assigned: !!data.assignment_id, employee: task?.assignee?.full_name, status: task?.status };
}

async function assignedDelivery(key: "assignment_id" | "request_id", id: string, profileId: string) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  const { data, error } = await createSupabaseAdminClient().from("delivery_work")
    .select("source,order_id,order_number,order_status,payment_status,customer_profile_id,assignment_id,request_id,request_status,invoice_revision_pending,invoice_number,challan_id,courier_packed_at")
    .eq(key, id).eq("effective_profile_id", profileId).maybeSingle();
  if (error) throw new Error("Unable to load the assigned delivery.");
  if (!data) return null;
  return {
    source: data.source as "sales" | "eps",
    assignmentId: data.assignment_id as string,
    orderId: data.order_id as string,
    orderNumber: data.order_number as string,
    orderStatus: data.order_status as string,
    paymentStatus: data.payment_status as string,
    packedAt: data.courier_packed_at as string | null,
    customerId: data.customer_profile_id as string,
    requestId: data.request_id as string | null,
    challanId: data.challan_id as string | null,
    invoiceNumber: data.invoice_number as string | null,
    requestStatus: data.source === "sales" && data.invoice_revision_pending ? "revision_pending" : data.request_status as string | null,
    cancelled: data.order_status === "cancelled" || data.request_status === "cancelled",
  };
}

export type AssignedDelivery = NonNullable<Awaited<ReturnType<typeof assignedDelivery>>>;

export const getAssignedDeliveryForEmployee = (assignmentId: string, profileId: string) =>
  assignedDelivery("assignment_id", assignmentId, profileId);

export const getStockOutDeliveryForEmployee = (requestId: string, profileId: string) =>
  assignedDelivery("request_id", requestId, profileId);

export async function getAssignedChallan(assignmentId: string, profileId: string) {
  const delivery = await getAssignedDeliveryForEmployee(assignmentId, profileId);
  if (!delivery?.challanId || delivery.cancelled || delivery.requestStatus === "revision_pending") return null;
  const { data, error } = await createSupabaseAdminClient().from("sale_documents")
    .select("id,document_number").eq("id", delivery.challanId).eq("order_id", delivery.orderId)
    .eq("document_type", "delivery_challan").eq("status", "generated").maybeSingle();
  if (error) throw new Error("Unable to load the delivery challan.");
  return data ? { ...delivery, challanId: data.id as string, number: data.document_number as string } : null;
}

export async function getOverdueDeliveryIds(profileId: string, today: string) {
  const { data, error } = await createSupabaseAdminClient().from("delivery_work").select("assignment_id")
    .eq("effective_profile_id", profileId).eq("task_status", "PENDING").lt("occurrence_date", today)
    .neq("order_status", "cancelled").order("queued_at");
  if (error) throw new Error("Unable to load overdue delivery assignments.");
  return data.map(({ assignment_id }) => assignment_id as string);
}
