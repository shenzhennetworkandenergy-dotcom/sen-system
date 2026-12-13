import "server-only";

import { getUnreadChatbotInquiryCount } from "@/lib/crm/chatbot-inquiries";
import { getDonationDueReminderCount } from "@/lib/donation-expenses/data";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type DashboardWorkCounts = Record<string, number>;

async function unresolvedCount(
  table: string,
  statuses: readonly string[],
): Promise<number> {
  const db = createSupabaseAdminClient();
  const { count, error } = await db
    .from(table)
    .select("id", { count: "exact", head: true })
    .in("status", [...statuses]);
  if (error) {
    console.error("Dashboard work count unavailable", {
      table,
      code: error.code,
    });
    return 0;
  }
  return count ?? 0;
}

async function getAdminQueueCounts() {
  const { data, error } = await createSupabaseAdminClient().rpc("admin_unviewed_work_counts");
  if (!error && data) {
    const { orders, support, quotations, purchasing } = data;
    return { orders, support, quotations, purchasing };
  }
  console.error("Admin unviewed work counts unavailable", { code: error?.code });

  // Keep the outstanding-work badges available if the read tracking migration is unavailable.
  const [orders, support, quotations, purchasing] = await Promise.all([
    unresolvedCount("sales_orders", [
      "draft",
      "confirmed",
      "processing",
      "partially_allocated",
      "allocated",
      "packing",
      "partially_shipped",
    ]),
    unresolvedCount("support_conversations", ["open", "waiting_sen"]),
    unresolvedCount("quotation_requests", ["submitted", "reviewing"]),
    unresolvedCount("purchase_orders", [
      "draft",
      "pending_approval",
      "approved",
      "ordered",
      "ready_for_shipment",
      "shipped",
      "received",
      "partially_received",
    ]),
  ]);
  return { orders, support, quotations, purchasing };
}

export async function getDashboardWorkCounts(): Promise<DashboardWorkCounts> {
  const [crm, { orders, support, quotations, purchasing }, shipments, donations] = await Promise.all([
    getUnreadChatbotInquiryCount(),
    getAdminQueueCounts(),
    unresolvedCount("shipments", [
      "draft",
      "confirmed",
      "packing",
      "ready",
      "dispatched",
      "in_transit",
      "arrived",
      "out_for_delivery",
    ]),
    getDonationDueReminderCount(),
  ]);
  return { crm, orders, support, quotations, shipments, purchasing, "donation-expenses": donations };
}
