"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { normalizeAccountPhone } from "@/lib/auth/customer-phone";
import { customerPhoneAuthEnabled } from "@/lib/auth/customer-phone-access";
import { rememberCustomerLoginMethod } from "@/lib/auth/customer-login-method";
import { normalizePowerSemiUsername, powerSemiAuthDomain } from "@/lib/auth/powersemi-credentials";
import { clientIpHash, rateLimit } from "@/lib/chatbot/security";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { dashboardPathForRole } from "@/lib/constants/routes";
import { writeAuditLog } from "@/lib/audit/log";
import { safeEpsProductResume } from "@/lib/orders/eps-product-checkout";

export async function loginAction(formData: FormData) {
  const next = safeEpsProductResume(formData.get("next"));
  const usernameInput = formData.get("username");
  const phoneInput = formData.get("phone");
  const method = usernameInput !== null ? "username" : phoneInput !== null ? "phone" : "email";
  if (method === "phone" && !customerPhoneAuthEnabled()) {
    const query = new URLSearchParams({ method: "email" });
    if (next) query.set("next", next);
    redirect(`/login?${query}`);
  }
  const supabase = await createSupabaseServerClient();
  const phone = normalizeAccountPhone(phoneInput);
  let email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  function fail(error: string): never {
    const query = new URLSearchParams({ error, method });
    if (next) query.set("next", next);
    redirect(`/login?${query}`);
  }

  const usernameError = "ইউজারনেম বা পাসওয়ার্ড সঠিক হয়নি।";
  if (method === "username") {
    const ip = clientIpHash({ headers: await headers() });
    if (!rateLimit([`powersemi:login:${ip}`], 30, 300_000)) {
      fail("অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।");
    }
    const username = normalizePowerSemiUsername(usernameInput);
    if (!username) return fail(usernameError);
    const { data, error } = await createSupabaseAdminClient().from("powersemi_customer_logins")
      .select("auth_email").eq("username", username).maybeSingle();
    if (error || !data) return fail(usernameError);
    email = data.auth_email;
  } else if (method === "phone" && !phone) {
    fail("সঠিক মোবাইল নম্বর লিখুন।");
  } else if (method === "email" && email.toLowerCase().endsWith(powerSemiAuthDomain)) {
    fail("Use your PowerSemi username to sign in.");
  }
  const { data: signIn, error } = await supabase.auth.signInWithPassword(
    method === "phone" && phone ? { phone, password } : { email, password },
  );
  if (error || !signIn.user) {
    if (method === "username") fail(usernameError);
    fail(method === "phone" ? "ফোন নম্বর বা পাসওয়ার্ড সঠিক হয়নি।" : error?.message ?? "Unable to sign in.");
  }
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
  revalidatePath("/employee", "layout");
  revalidatePath("/account", "layout");
  const { data: profile } = await supabase.from("profiles").select("id,role,status,archived_at").eq("id", signIn.user?.id).maybeSingle();
  if (profile) await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "auth.login", module: "auth", entityType: "profile", entityId: profile.id, targetProfileId: profile.id, description: "User signed in." });
  if (method === "username" && (!profile || profile.status !== "active" || profile.archived_at)) {
    await supabase.auth.signOut({ scope: "local" });
    fail("এই অ্যাকাউন্টে এখন লগইন করা যাচ্ছে না। SEN-এর সাথে যোগাযোগ করুন।");
  }
  if (profile?.status === "active" && !profile.archived_at) await rememberCustomerLoginMethod(method);
  if (next && profile?.status === "active" && !profile.archived_at && ["customer", "admin"].includes(profile.role)) redirect(next);
  redirect(dashboardPathForRole(profile?.role));
}
