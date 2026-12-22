"use server";

import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit/log";
import {
  customerEmailChallengeCookie, customerEmailCodeHash, newCustomerEmailCode, normalizeSignInEmail, sendCustomerEmailCode,
} from "@/lib/auth/customer-email-code";
import { allowCustomerPinAttempt, clearCustomerPinAttempts, customerPinEnabled, customerPinIdentity, customerPinPassword, findCustomerPinLogin } from "@/lib/auth/customer-pin";
import { normalizeCustomerPin } from "@/lib/auth/customer-pin-format";
import { accountForLogin, createLoginClient, establishPortalSession } from "@/lib/auth/portal-session";
import { accountPortals, isAccountPortal } from "@/lib/auth/portals";
import { clientIpHash, rateLimit } from "@/lib/chatbot/security";
import { dashboardPathForRole, type AccountRole } from "@/lib/constants/routes";
import { orderIdFromPath } from "@/lib/whatsapp/cart-link";
import { orderLoginCustomer } from "@/lib/whatsapp/cart-link-server";
import { safeEpsProductResume } from "@/lib/orders/eps-product-checkout";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type EmailSignInState = { email?: string; sentAt?: number; portals?: readonly AccountRole[]; error?: string };

async function staffRoleForEmail(db: ReturnType<typeof createSupabaseAdminClient>, email: string) {
  const { data, error } = await db.rpc("staff_role_for_sign_in_email", { requested_email: email });
  if (error) throw error;
  return data === "admin" || data === "employee" ? data : null;
}

async function clearCodeChallenge() {
  (await cookies()).set(customerEmailChallengeCookie, "", { path: "/login", maxAge: 0 });
}

async function finishPublicSignIn(
  account: { id: string; role: AccountRole },
  portal: AccountRole,
  method: "email_code" | "password" | "customer_pin",
  next: string | null,
): Promise<never> {
  await writeAuditLog({ actorId: account.id, actorRole: portal, action: "auth.login", module: "auth",
    entityType: "profile", entityId: account.id, targetProfileId: account.id, description: "User signed in.",
    metadata: { account_role: account.role, portal, method } });
  revalidatePath("/", "layout");
  const destination = portal === "customer" && (next === "/cart" || orderIdFromPath(next) ? next : safeEpsProductResume(next));
  redirect(destination || dashboardPathForRole(portal));
}

export async function startEmailSignIn(previous: EmailSignInState, form: FormData): Promise<EmailSignInState> {
  const email = normalizeSignInEmail(form.get("email"));
  if (!email) return { ...previous, error: "Enter a valid email address." };

  const ip = clientIpHash({ headers: await headers() });
  if (!rateLimit([`customer-email-code-send:${ip}`], 20, 900_000)) {
    return { ...previous, error: "Too many requests. Try again in a few minutes." };
  }

  try {
    const db = createSupabaseAdminClient();
    const staffRole = await staffRoleForEmail(db, email);
    if (staffRole) {
      await clearCodeChallenge();
      return { email, portals: accountPortals(staffRole) };
    }

    const code = newCustomerEmailCode();
    const challenge = randomUUID();
    const { data: issued, error } = await db.rpc("issue_customer_email_sign_in_code", {
      requested_email: email, requested_challenge: challenge, requested_hash: customerEmailCodeHash(challenge, code),
    });
    if (error) throw error;
    if (!issued) return { ...previous, error: "Please wait before requesting another code." };

    await sendCustomerEmailCode(email, code);
    (await cookies()).set(customerEmailChallengeCookie, challenge, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/login", maxAge: 300,
    });
    return { email, sentAt: Date.now() };
  } catch {
    return { ...previous, error: "We couldn't start sign-in. Please try again shortly." };
  }
}

export async function startOrderSignIn(next: string, previous: EmailSignInState): Promise<EmailSignInState> {
  const id = orderIdFromPath(next);
  const customer = id && await orderLoginCustomer(id);
  if (!customer) return { error: "This order link is unavailable. Check My Orders or ask SEN for a new link." };
  const form = new FormData();
  form.set("email", customer.email);
  const result = await startEmailSignIn({}, form);
  return result.sentAt ? { sentAt: result.sentAt }
    : { sentAt: previous.sentAt, error: result.error || "Unable to send a code for this order." };
}

export async function signInStaffFromEmail(emailInput: string, next: string | null, _previous: string, form: FormData) {
  const email = normalizeSignInEmail(emailInput);
  const password = form.get("password");
  const portal = form.get("portal");
  const invalid = "Unable to sign in. Check your password and selected portal.";
  if (!email || typeof password !== "string" || !password || password.length > 4096 || !isAccountPortal(portal)) return invalid;

  const ip = clientIpHash({ headers: await headers() });
  if (!rateLimit([`staff-email-login:${ip}`], 18, 300_000)) return "Too many attempts. Please try again shortly.";
  const auth = createLoginClient().auth;
  const { data, error } = await auth.signInWithPassword({ email, password });
  if (error || !data.session || !data.user) return invalid;

  const account = await accountForLogin(data.user.id);
  if (!account || account.role === "customer" || !accountPortals(account.role).includes(portal) ||
      !await establishPortalSession(auth, data.session, account, portal)) {
    await auth.signOut({ scope: "local" });
    return invalid;
  }

  await clearCodeChallenge();
  return finishPublicSignIn(account, portal, "password", next);
}

export async function signInWithCustomerPin(next: string | null, _previous: string, form: FormData) {
  const email = normalizeSignInEmail(form.get("email"));
  const pin = normalizeCustomerPin(form.get("pin"));
  const invalid = "Unable to sign in. Check your email and customer PIN.";
  if (!customerPinEnabled() || !email || !pin) return invalid;

  const ip = clientIpHash({ headers: await headers() });
  const identity = await findCustomerPinLogin({ email });
  const attempt = identity ?? customerPinIdentity({ email });
  if (!attempt || !await allowCustomerPinAttempt(attempt, ip)) {
    return "Too many attempts. Please wait before trying your PIN again.";
  }
  if (!identity) return invalid;

  const auth = createLoginClient().auth;
  const { data, error } = await auth.signInWithPassword({ email, password: customerPinPassword(identity, pin) });
  if (error || !data.session || !data.user) return invalid;
  const account = await accountForLogin(data.user.id);
  if (!account || account.role !== "customer" || !await establishPortalSession(auth, data.session, account, "customer")) {
    await auth.signOut({ scope: "local" });
    return invalid;
  }

  await clearCustomerPinAttempts(identity);
  await clearCodeChallenge();
  return finishPublicSignIn(account, "customer", "customer_pin", next);
}

export async function verifyCustomerEmailCode(next: string | null, _previous: string, form: FormData) {
  const code = form.get("code");
  const invalid = "This code is incorrect or expired. Check it or request a new code.";
  const challenge = (await cookies()).get(customerEmailChallengeCookie)?.value;
  if (typeof code !== "string" || !/^[0-9]{4}$/.test(code) || !challenge || !/^[a-f0-9-]{36}$/.test(challenge)) return invalid;

  const db = createSupabaseAdminClient();
  const { data: email, error } = await db.rpc("consume_customer_email_sign_in_code", {
    requested_challenge: challenge, requested_hash: customerEmailCodeHash(challenge, code),
  });
  if (error || typeof email !== "string") return invalid;
  await clearCodeChallenge();

  const orderId = orderIdFromPath(next);
  const customer = orderId ? await orderLoginCustomer(orderId) : null;
  if (orderId && customer?.email !== email.toLowerCase()) return "Request a new code from your order link.";

  // A staff account may have gained its role after the code was sent.
  const { data: staffRole, error: roleError } = await db.rpc("staff_role_for_sign_in_email", { requested_email: email });
  if (roleError || staffRole) return "Start again with your email to sign in.";

  const link = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error || !link.data.properties.hashed_token) return "Unable to sign in. Request a new code.";
  const auth = createLoginClient().auth;
  const { data: verified, error: authError } = await auth.verifyOtp({
    token_hash: link.data.properties.hashed_token, type: "email",
  });
  if (authError || !verified.user || !verified.session) return "Unable to sign in. Request a new code.";

  const account = await accountForLogin(verified.user.id);
  if (!account || (customer && account.id !== customer.id) || account.role !== "customer" || !await establishPortalSession(auth, verified.session, account, "customer")) {
    await auth.signOut({ scope: "local" });
    return "Unable to sign in with this email.";
  }

  return finishPublicSignIn(account, "customer", "email_code", next);
}
