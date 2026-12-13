import "server-only";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/permissions";
import { assertCustomerVisibleToActor } from "@/lib/customers/visibility";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const salesReturnPermission = "sales.manage_returns";
export const salesReturnUuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export type ReturnLine = {
  order_item_id: string;
  product_name: string;
  sku: string | null;
  available_quantity: number;
  serial_required: boolean;
  serials: { id: string; number: string }[];
};

type ReturnRecord = {
  id: string;
  return_number: string;
  reason: string;
  credit_amount: number;
  received_at: string;
  sale_documents: { document_number: string };
  sales_return_items: {
    id: string;
    quantity: number;
    disposition: "sellable" | "inspection";
    sales_order_items: { product_name_snapshot: string };
    sales_return_serials: { serial_snapshot: string }[];
  }[];
  sales_return_refunds: { id: string; amount: number; channel: string; reference: string | null; paid_at: string; profiles: { full_name: string | null } | null }[];
};

export async function getSalesReturnTotals(saleId: string) {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("sales_return_totals", { sale_key: saleId }).single<{ credited: number; refunded: number }>();
  if (error || !data) throw new Error("Unable to load Sales Return totals.");
  return { credited: Number(data.credited), refunded: Number(data.refunded) };
}

export async function requireSalesReturnAccess(saleId: string) {
  const { profile, permissions } = await requirePermission(salesReturnPermission);
  if (!salesReturnUuid.test(saleId) || profile.archived_at) notFound();

  const db = createSupabaseAdminClient();
  const { data: sale, error } = await db.from("sales_orders")
    .select("id,order_number,created_by,customer_profile_id,paid_amount,total_amount,currency,status")
    .eq("id", saleId).maybeSingle();
  if (error) throw new Error("Unable to load this Sale.");
  if (!sale) notFound();
  if (profile.role !== "admin" && !permissions.has("sales.view") && !permissions.has("sales.view_all") &&
    !(permissions.has("sales.view_own") && sale.created_by === profile.id)) notFound();
  try {
    await assertCustomerVisibleToActor(profile, sale.customer_profile_id);
  } catch {
    notFound();
  }

  const canRecordRefund = profile.role === "admin" || permissions.has("accounting.create_entry") || permissions.has("accounting.manage_cashbook");
  return { db, profile, permissions, sale, canRecordRefund };
}

export async function getSalesReturnPage(saleId: string) {
  const { db, profile, permissions, sale, canRecordRefund } = await requireSalesReturnAccess(saleId);
  const [invoice, history, totals] = await Promise.all([
    db.from("sale_documents").select("id,document_number").eq("order_id", saleId)
      .eq("document_type", "invoice").eq("status", "generated")
      .order("revision_number", { ascending: false }).limit(1).maybeSingle(),
    db.from("sales_returns").select(`
      id,return_number,reason,credit_amount,received_at,sale_documents(document_number),
      sales_return_items(id,quantity,disposition,sales_order_items(product_name_snapshot),sales_return_serials(serial_snapshot)),
      sales_return_refunds(id,amount,channel,reference,paid_at,profiles!sales_return_refunds_paid_by_fkey(full_name))
    `).eq("order_id", saleId).order("received_at", { ascending: false }).returns<ReturnRecord[]>(),
    getSalesReturnTotals(saleId),
  ]);
  if (invoice.error || history.error) throw new Error("Unable to load Sales Return details.");

  let eligible: ReturnLine[] = [];
  if (invoice.data && !["draft", "cancelled"].includes(sale.status)) {
    const { data, error } = await db.rpc("sales_return_available_lines", { invoice_key: invoice.data.id });
    if (error || !Array.isArray(data)) throw new Error("Unable to load returnable products.");
    eligible = (data as ReturnLine[]).map((line) => ({
      ...line,
      available_quantity: line.serial_required
        ? Math.min(Number(line.available_quantity), line.serials.length)
        : Number(line.available_quantity),
    })).filter((line) => line.available_quantity > 0);
  }
  return { sale, profile, permissions, invoice: invoice.data, history: history.data ?? [], eligible, totals, canRecordRefund };
}
