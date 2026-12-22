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
