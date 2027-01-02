import "server-only";
import { notFound } from "next/navigation";
import { shenzhenContext, showShenzhen } from "@/lib/customers/shenzhen-server";
import { linkedContactId } from "@/lib/customers/shenzhen-register";
import { uuid, type Session } from "@/lib/customers/shenzhen-scope";
import { activeProducts } from "@/lib/waqia/central";
import { connected, workspace } from "@/lib/waqia/runtime.mjs";
import { requireQuotationView } from "@/lib/quotations/access";
import { assertCustomerVisibleToActor } from "@/lib/customers/visibility";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CommerceError, type Office } from "./commerce";
import type { Copy } from "./model";

export const enabled = () => process.env.SEN_SZ_COMMERCE === "office-v1" && connected(process.env);
export async function showCommerce(session: Session) {
  return enabled() && (await showShenzhen(session));
}
export async function office() {
  if (!enabled()) notFound();
  const ctx = await shenzhenContext();
  return { ...ctx, inventory: workspace() };
}
export async function products() {
  const master = await activeProducts();
  return master.items.filter((p) => !("displayOnly" in p && p.displayOnly));
}
export async function sourceQuote(ctx: Office, id: string): Promise<Copy> {
  if (!uuid.test(id)) throw new CommerceError("copy");
  const { profile } = await requireQuotationView();
  const db = createSupabaseAdminClient();
  const { data: q, error } = await db
    .from("quotation_requests")
    .select("id,reference,profile_id,currency")
    .eq("id", id)
    .eq("currency", "BDT")
    .maybeSingle();
  if (error || !q || q.id !== id || !q.profile_id || q.currency !== "BDT") throw new CommerceError("copy");
  await assertCustomerVisibleToActor(profile, q.profile_id);
  const linked = linkedContactId(ctx.directory, ctx.session, q.profile_id);
  if (!linked) throw new CommerceError("copy");
  const { data: items, error: missing } = await db
    .from("quotation_request_items")
    .select("id,product_id,variation_id,quantity")
    .eq("quotation_id", id)
    .order("created_at")
    .order("id");
  if (missing || !items?.length || items.length > 100) throw new CommerceError("copy");
  const lines = items.map((l) => ({
    key: l.product_id + ":" + (l.variation_id ?? ""),
    quantity: Number(l.quantity),
  }));
  if (
    new Set(lines.map((l) => l.key)).size !== lines.length ||
    lines.some((l) => !Number.isSafeInteger(l.quantity) || l.quantity <= 0 || l.quantity > 100000)
  )
    throw new CommerceError("copy");
  return { id, reference: q.reference, customer: "main:" + linked, lines };
}
