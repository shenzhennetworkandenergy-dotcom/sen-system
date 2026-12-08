import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function customerCashOnDeliveryEnabled() {
  const { data } = await createSupabaseAdminClient()
    .from("payment_gateways")
    .select("id")
    .eq("code", "cash_on_delivery")
    .eq("adapter", "manual")
    .eq("enabled", true)
    .maybeSingle();
  return Boolean(data);
}
