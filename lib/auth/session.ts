import { brandRequest, classifyCustomer } from "@/lib/attara/access";
import { redirect } from "next/navigation";
import { cache } from "react";
import { accountPortals, isAccountPortal } from "@/lib/auth/portals";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { dashboardPathForRole, routes, type AccountRole, type AccountStatus } from "@/lib/constants/routes";

export type Profile = {
  id: string; email: string | null; full_name: string | null; role: AccountRole; status: AccountStatus;
  phone: string | null; country_code: string | null; country_name: string | null; customer_type: "individual" | "company" | null; company_name: string | null;
  accountRole?: AccountRole;
  avatar_kind: "emoji" | "upload"; avatar_emoji: string | null; avatar_path: string | null; archived_at: string | null;
};

function logSafeAuthDiagnostic(message: string, details?: Record<string, string | null | undefined>) {
  console.error(`[auth] ${message}`, details ?? {});
}

export const getCurrentProfile = cache(async function getCurrentProfile() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();

  if (userError && userError.name !== "AuthSessionMissingError") {
    logSafeAuthDiagnostic("Unable to read authenticated user from Supabase.", { code: userError.code, name: userError.name });
  }

  if (!user) return { user: null, profile: null, supabase };
  if (user.app_metadata.powersemi_username) {
    const { data: active } = await supabase.rpc("current_powersemi_session_active");
    if (!active) return { user: null, profile: null, supabase };
  }

  const [{ data, error: profileError }, { data: portal, error: portalError }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.rpc("current_sen_portal_role"),
  ]);

  if (profileError || portalError) {
    logSafeAuthDiagnostic("Unable to read authenticated user profile.", { code: (profileError ?? portalError)?.code, userId: user.id });
    return { user, profile: null, supabase };
  }

  const account = data as Profile | null;
  const profile = account && isAccountPortal(portal) && accountPortals(account.role).includes(portal)
    ? { ...account, accountRole: account.role, role: portal } : null;
  if(profile?.role==="customer" && profile.accountRole==="customer" && profile.status==="active" && !profile.archived_at && await brandRequest()) await classifyCustomer(profile.id);
  return { user, profile, supabase };
});

export async function requireProfile(roles?: AccountRole[]) {
  const ctx = await getCurrentProfile();
  if (!ctx.user) {
    const staffOnly = roles && !roles.includes("customer");
    redirect(staffOnly ? `${routes.login}?portal=staff` : routes.login);
  }
  if (!ctx.profile || ctx.profile.status !== "active") redirect(routes.logout);
  if (roles && !roles.includes(ctx.profile.role)) redirect(dashboardPathForRole(ctx.profile.role));
  return ctx as typeof ctx & { user: NonNullable<typeof ctx.user>; profile: Profile };
}

export async function redirectAuthenticatedUser(checkoutPath?: string | null) {
  const { user, profile } = await getCurrentProfile();
  if (user && checkoutPath && profile?.status === "active" && !profile.archived_at &&
      ["customer", "admin"].includes(profile.role)) redirect(checkoutPath);
  if (user) redirect(dashboardPathForRole(profile?.role));
}
