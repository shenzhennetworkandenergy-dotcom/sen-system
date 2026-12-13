"use server";

import { revalidatePath } from "next/cache";
import { getCurrentProfile } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const modules = ["orders", "support", "quotations", "purchasing"] as const;
export type AdminWorkModule = (typeof modules)[number];

export async function recordAdminWorkView(module: AdminWorkModule, id: string, messageAt: string | null) {
  const { profile } = await getCurrentProfile();
  if (profile?.role !== "admin" || profile.status !== "active" || profile.archived_at) return false;
  if (!modules.includes(module) || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return false;
  if (module === "support" && (typeof messageAt !== "string" || !Number.isFinite(Date.parse(messageAt)))) return false;

  const { data, error } = await createSupabaseAdminClient().rpc("record_admin_work_item_view", {
    actor_id: profile.id,
    requested_module: module,
    requested_id: id,
    displayed_message_at: module === "support" ? messageAt : null,
  });
  if (error) {
    console.error("Unable to record admin work view", { module, code: error.code });
    return false;
  }
  if (data === true) revalidatePath("/admin");
  return data === true;
}
