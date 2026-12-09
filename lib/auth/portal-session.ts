import "server-only";

import { createClient } from "@supabase/supabase-js";
import { isAccountPortal } from "@/lib/auth/portals";
import type { AccountRole } from "@/lib/constants/routes";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export function createLoginClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

export async function accountForLogin(profileId: string) {
  const { data, error } = await createSupabaseAdminClient().from("profiles").select("id,role,status,archived_at")
    .eq("id", profileId).maybeSingle();
  return !error && data && isAccountPortal(data.role) && data.status === "active" && !data.archived_at
    ? { ...data, role: data.role } : null;
}

export async function establishPortalSession(
  auth: ReturnType<typeof createLoginClient>["auth"],
  session: { access_token: string; refresh_token: string },
  account: { id: string; role: AccountRole },
  portal: AccountRole,
) {
  const claims = await auth.getClaims(session.access_token);
  const sessionId = claims.data?.claims.session_id;
  if (typeof sessionId !== "string") return false;

  const binding = await createSupabaseAdminClient().rpc("bind_sen_portal_session", {
    requested_session: sessionId, requested_profile: account.id, requested_portal: portal,
  });
  if (binding.error) return false;

  const privatePortal = portal !== account.role;
  const other = await createSupabaseServerClient({ privatePortal: !privatePortal });
  await other.auth.signOut({ scope: "local" });
  const supabase = await createSupabaseServerClient({ privatePortal });
  const { error } = await supabase.auth.setSession(session);
  return !error;
}
