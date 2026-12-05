"use server";

import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { accountDeletionLogin, accountDeletionPath } from "@/lib/auth/account-deletion";

export async function requestAccountDeletion(formData: FormData) {
  const { profile } = await getCurrentProfile();
  if (!profile) redirect(accountDeletionLogin);
  if ((profile.accountRole ?? profile.role) !== "customer" || profile.status !== "active" || profile.archived_at) {
    redirect(accountDeletionPath);
  }
  if (formData.get("confirm") !== "yes") redirect(accountDeletionPath + "?error=confirm");

  const { error } = await createSupabaseAdminClient()
    .from("customer_account_deletion_requests")
    .upsert({ profile_id: profile.id }, { onConflict: "profile_id", ignoreDuplicates: true });
  redirect(error ? accountDeletionPath + "?error=save" : accountDeletionPath);
}
