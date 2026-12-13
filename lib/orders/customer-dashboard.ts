import "server-only";

import { customerOrderStatusCopy, normalizeCustomerOrderStatus } from "@/lib/orders/customer-status";
import { money } from "@/lib/orders/types";
import { purchaseDocumentLinks, visiblePurchaseDocuments, type PurchaseDocumentLink } from "@/lib/sales/customer-documents";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type DashboardOrder = {
  id: string;
  number: string;
  product: string;
  itemCount: number;
  date: string;
  total: string;
  status: string;
  description: string;
  stage: number;
  payment: "verified" | "paid" | "pending" | "unpaid" | "sandbox";
  cancelled: boolean;
  documents: PurchaseDocumentLink[];
};

const recentOrderCount = 5;
const pendingAttemptStatuses = new Set(["initializing", "ready", "unknown", "pending", "review_required"]);
const orderDate = new Intl.DateTimeFormat("en-BD", { dateStyle: "medium", timeZone: "Asia/Dhaka" });

export async function getCustomerDashboardOrders(customerId: string) {
  const db = createSupabaseAdminClient();
  const [recent, active, delivered, invoices, receipts] = await Promise.all([
    db.from("sales_orders")
      .select("id,order_number,created_at,status,customer_status,payment_status,total_amount,currency,sales_order_items(product_name_snapshot),sale_documents(id,document_number,document_type,status,revision_number),sale_payments(id,amount,payment_date,status),eps_payment_attempts(status,test_mode)")
      .eq("customer_profile_id", customerId).order("created_at", { ascending: false }).order("id").limit(recentOrderCount),
    db.from("sales_orders").select("id", { count: "exact", head: true })
      .eq("customer_profile_id", customerId).not("status", "in", "(draft,delivered,cancelled)"),
    db.from("sales_orders").select("id", { count: "exact", head: true })
      .eq("customer_profile_id", customerId).eq("status", "delivered"),
    db.from("sale_documents").select("id,sales_orders!inner(customer_profile_id,status)", { count: "exact", head: true })
      .eq("sales_orders.customer_profile_id", customerId).neq("sales_orders.status", "cancelled")
      .eq("document_type", "invoice").eq("status", "generated"),
    db.from("sale_payments").select("id,sales_orders!inner(customer_profile_id)", { count: "exact", head: true })
      .eq("sales_orders.customer_profile_id", customerId).eq("status", "received").gt("amount", 0),
  ]);
  if ([recent, active, delivered, invoices, receipts].some(({ error }) => error)) {
    throw new Error("Unable to load customer dashboard orders.");
  }

  const orders = (recent.data ?? []).map((order): DashboardOrder => {
    const liveAttempts = order.eps_payment_attempts.filter((attempt) => !attempt.test_mode);
    const payment = liveAttempts.some(({ status }) => status === "paid") ? "verified"
      : order.payment_status === "paid" ? "paid"
      : liveAttempts.some(({ status }) => pendingAttemptStatuses.has(status)) ? "pending"
      : order.eps_payment_attempts.some(({ status }) => status === "sandbox_paid") ? "sandbox"
      : "unpaid";
    const cancelled = order.status === "cancelled";
    const status = normalizeCustomerOrderStatus(order.customer_status, order.status);
    const { label, description } = customerOrderStatusCopy[status];
    const stage = status === "delivered" || status === "received" ? 4
      : status === "on_the_way" ? 2
      : status === "preparing_delivery" || payment === "verified" || payment === "paid" ? 1
      : 0;
    return {
      id: order.id,
      number: order.order_number,
      product: order.sales_order_items[0]?.product_name_snapshot ?? order.order_number,
      itemCount: order.sales_order_items.length,
      date: orderDate.format(new Date(order.created_at)),
      total: money(order.total_amount, order.currency),
      status: cancelled ? "Cancelled" : payment === "pending" ? "Payment verifying" : label,
      description: cancelled ? "This order has been cancelled."
        : payment === "pending" ? "EPS is verifying the payment." : description,
      stage,
      payment,
      cancelled,
      documents: purchaseDocumentLinks(order.id, visiblePurchaseDocuments(order)),
    };
  });
  return {
    orders,
    metrics: { active: active.count ?? 0, delivered: delivered.count ?? 0, documents: (invoices.count ?? 0) + (receipts.count ?? 0) },
  };
}
