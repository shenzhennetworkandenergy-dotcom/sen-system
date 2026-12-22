import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { billingChoice, type BillingRecord } from "./billing";

export async function customerBilling(profileId: string): Promise<BillingRecord> {
  const { data, error } = await createSupabaseAdminClient().from("customer_billing_identities")
    .select("main,personal,revision").eq("profile_id", profileId).single();
  if (error || !data) throw new Error("Unable to load billing identities.");
  return data;
}

// Checkout receives only the two labels, and only for the signed-in account.
export async function checkoutBillingChoice(profileId: string) {
  return billingChoice(await customerBilling(profileId));
}
