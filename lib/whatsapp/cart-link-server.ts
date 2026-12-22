import "server-only";
import { normalizeSignInEmail } from "@/lib/auth/customer-email-code";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isOrderId } from "./cart-link";

// Used only by the email-code actions. Never put this address into the link or the signed-out page.
export async function orderLoginCustomer(id: string) {
  if (!isOrderId(id)) return null;
  const db = createSupabaseAdminClient();
  const { data: link } = await db.from("whatsapp_cart_links").select("profile_id")
    .eq("id", id).is("order_id", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!link) return null;
  return cartCustomer(link.profile_id);
}

export async function cartCustomer(profileId: string) {
  const db = createSupabaseAdminClient();
  const { data: customer } = await db.from("profiles").select("id,email,full_name,company_name")
    .eq("id", profileId).eq("role", "customer").eq("status", "active").is("archived_at", null).maybeSingle();
  const email = normalizeSignInEmail(customer?.email);
  if (!customer || !email) return null;
  const { data: { user } } = await db.auth.admin.getUserById(customer.id);
  if (!user?.email_confirmed_at || user.email?.toLowerCase() !== email) return null;
  return { id: customer.id, email, name: [customer.company_name, customer.full_name].filter(Boolean).join(" · ") };
}
