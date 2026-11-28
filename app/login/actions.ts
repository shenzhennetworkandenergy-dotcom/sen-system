"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { normalizeAccountPhone } from "@/lib/auth/customer-phone";
import { customerPhoneAuthEnabled } from "@/lib/auth/customer-phone-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { dashboardPathForRole } from "@/lib/constants/routes";
import { writeAuditLog } from "@/lib/audit/log";
import { safeEpsProductResume } from "@/lib/orders/eps-product-checkout";

export async function loginAction(formData: FormData) {
  const next = safeEpsProductResume(formData.get("next"));
  const phoneInput = formData.get("phone");
  if (phoneInput !== null && !customerPhoneAuthEnabled()) {
    const query = new URLSearchParams({ method: "email" });
    if (next) query.set("next", next);
    redirect(`/login?${query}`);
  }
  const supabase = await createSupabaseServerClient();
  const phone = normalizeAccountPhone(phoneInput);
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const errorMessage = phoneInput !== null && !phone
    ? "সঠিক মোবাইল নম্বর লিখুন।"
    : (await supabase.auth.signInWithPassword(phone ? { phone, password } : { email, password })).error?.message;
  if (errorMessage) {
    const query = new URLSearchParams({
      error: phoneInput !== null && phone ? "ফোন নম্বর বা পাসওয়ার্ড সঠিক হয়নি।" : errorMessage,
      method: phoneInput !== null ? "phone" : "email",
    });
    if (next) query.set("next", next);
    redirect(`/login?${query}`);
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
  revalidatePath("/employee", "layout");
  revalidatePath("/account", "layout");
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("id,role,status,archived_at").eq("id", user?.id).maybeSingle();
  if (profile) await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "auth.login", module: "auth", entityType: "profile", entityId: profile.id, targetProfileId: profile.id, description: "User signed in." });
  if (next && profile?.status === "active" && !profile.archived_at && ["customer", "admin"].includes(profile.role)) redirect(next);
  redirect(dashboardPathForRole(profile?.role));
}
