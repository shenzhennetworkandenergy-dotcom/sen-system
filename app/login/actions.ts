"use server";
import { createClient } from "@supabase/supabase-js";
import { accountPortals, isAccountPortal } from "@/lib/auth/portals";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { normalizeAccountPhone } from "@/lib/auth/customer-phone";
import { customerPhoneAuthEnabled } from "@/lib/auth/customer-phone-access";
import { rememberCustomerLoginMethod } from "@/lib/auth/customer-login-method";
import { allowCustomerPinAttempt, clearCustomerPinAttempts, customerPinEnabled, customerPinIdentity, customerPinPassword, findCustomerPinLogin } from "@/lib/auth/customer-pin";
import { normalizeCustomerPin } from "@/lib/auth/customer-pin-format";
import { normalizePowerSemiUsername, powerSemiAuthDomain } from "@/lib/auth/powersemi-credentials";
import { clientIpHash, rateLimit } from "@/lib/chatbot/security";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { dashboardPathForRole } from "@/lib/constants/routes";
import { writeAuditLog } from "@/lib/audit/log";
import { safeEpsProductResume } from "@/lib/orders/eps-product-checkout";
import { accountDeletionPath } from "@/lib/auth/account-deletion";

function passwordClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

async function loginEmail(identifier: string) {
  if (identifier.length > 254) return null;
  if (identifier.includes("@")) return identifier.toLowerCase();
  if (!/^[A-Z][A-Z0-9-]{2,39}$/i.test(identifier)) return null;
  const db = createSupabaseAdminClient();
  const { data: employee, error } = await db.from("hr_employee_records").select("profile_id")
    .ilike("employee_number", identifier).is("archived_at", null).maybeSingle();
  if (error || !employee) return null;
  const { data: profile } = await db.from("profiles").select("email").eq("id", employee.profile_id)
    .in("role", ["employee", "admin"]).eq("status", "active").is("archived_at", null).maybeSingle();
  return profile?.email ?? null;
}

async function accountForLogin(profileId: string) {
  const { data, error } = await createSupabaseAdminClient().from("profiles").select("id,role,status,archived_at")
    .eq("id", profileId).maybeSingle();
  return !error && data && isAccountPortal(data.role) && data.status === "active" && !data.archived_at
    ? { ...data, role: data.role } : null;
}

export async function previewStaffPortals(form: FormData) {
  const identifier = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!identifier || identifier.length > 254 || !password || password.length > 4096) return [];
  const ip = clientIpHash({ headers: await headers() });
  if (!rateLimit([`login-portal:${ip}`], 18, 300_000)) return [];
  const email = await loginEmail(identifier);
  if (!email || email.endsWith(powerSemiAuthDomain)) return [];
  const auth = passwordClient().auth;
  const { data, error } = await auth.signInWithPassword({ email, password });
  if (error || !data.user) return [];
  try {
    const account = await accountForLogin(data.user.id);
    return account && account.role !== "customer" ? accountPortals(account.role) : [];
  } finally {
    await auth.signOut({ scope: "local" });
  }
}

export async function loginAction(formData: FormData) {
  const nextInput = formData.get("next");
  const next = nextInput === accountDeletionPath ? accountDeletionPath : safeEpsProductResume(nextInput);
  const usernameInput = formData.get("username");
  const phoneInput = formData.get("phone");
  const method = usernameInput !== null ? "username" : phoneInput !== null ? "phone" : "email";
  if (method === "phone" && !customerPhoneAuthEnabled()) {
    const query = new URLSearchParams({ method: "email" });
    if (next) query.set("next", next);
    redirect(`/login?${query}`);
  }
  const auth = passwordClient().auth;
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
  } else if (method === "email") {
    const resolved = await loginEmail(email);
    if (!resolved) return fail("Email, employee ID or password is incorrect.");
    if (resolved.endsWith(powerSemiAuthDomain)) fail("Use your PowerSemi username to sign in.");
    email = resolved;
  }
  const credentials = method === "phone" && phone ? { phone } : { email };
  let { data: signIn, error } = await auth.signInWithPassword({ ...credentials, password });
  const pin = customerPinEnabled() ? normalizeCustomerPin(password) : null;
  let pinIdentity: string | null = null;
  const submittedIdentity = pin && error?.code === "invalid_credentials" ? customerPinIdentity(credentials) : null;
  if (submittedIdentity && pin) {
    pinIdentity = await findCustomerPinLogin(credentials);
    const ip = clientIpHash({ headers: await headers() });
    if (!(await allowCustomerPinAttempt(pinIdentity ?? submittedIdentity, ip))) {
      fail(method === "email" ? "Unable to sign in. Wait a while before trying your PIN again." : "কিছুক্ষণ পরে আবার PIN দিয়ে চেষ্টা করুন।");
    }
    if (pinIdentity) {
      ({ data: signIn, error } = await auth.signInWithPassword({
        ...credentials,
        password: customerPinPassword(pinIdentity, pin),
      }));
    }
  }
  if (error || !signIn.user || !signIn.session) {
    if (method === "username") fail(usernameError);
    fail(method === "phone" ? "ফোন নম্বর বা পাসওয়ার্ড সঠিক হয়নি।" : error?.message ?? "Unable to sign in.");
  }
  const account = await accountForLogin(signIn.user.id);
  if (!account || (pinIdentity && account.role !== "customer")) {
    await auth.signOut({ scope: "local" });
    fail(method === "email" ? "Unable to sign in with these credentials." : usernameError);
  }
  const selected = formData.get("portal");
  const portal = selected === null ? account.role : selected;
  if (!isAccountPortal(portal) || !accountPortals(account.role).includes(portal)) {
    await auth.signOut({ scope: "local" });
    fail("This account does not have access to the selected portal.");
  }
  const claims = await auth.getClaims(signIn.session.access_token);
  const sessionId = claims.data?.claims.session_id;
  if (typeof sessionId !== "string") {
    await auth.signOut({ scope: "local" });
    fail("Unable to start this portal session.");
  }
  const binding = await createSupabaseAdminClient().rpc("bind_sen_portal_session", {
    requested_session: sessionId, requested_profile: account.id, requested_portal: portal,
  });
  if (binding.error) {
    await auth.signOut({ scope: "local" });
    fail("Unable to start this portal session.");
  }
  const privatePortal = portal !== account.role;
  // Clear the other cookie namespace so signing out cannot uncover an older staff session.
  const other = await createSupabaseServerClient({ privatePortal: !privatePortal });
  await other.auth.signOut({ scope: "local" });
  const supabase = await createSupabaseServerClient({ privatePortal });
  const { error: sessionError } = await supabase.auth.setSession({
    access_token: signIn.session.access_token, refresh_token: signIn.session.refresh_token,
  });
  if (sessionError) {
    await auth.signOut({ scope: "local" });
    fail("Unable to start this portal session.");
  }
  if (pinIdentity) await clearCustomerPinAttempts(pinIdentity);
  await rememberCustomerLoginMethod(method);
  await writeAuditLog({ actorId: account.id, actorRole: portal, action: "auth.login", module: "auth",
    entityType: "profile", entityId: account.id, targetProfileId: account.id, description: "User signed in.",
    metadata: { account_role: account.role, portal } });

  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
  revalidatePath("/employee", "layout");
  revalidatePath("/account", "layout");
  if (next && (portal === "customer" || portal === "admin")) redirect(next);
  redirect(dashboardPathForRole(portal));
}
